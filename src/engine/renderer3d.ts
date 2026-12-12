import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CLOTH_PALETTES, DEFAULT_CLOTHING_LAYER, type TankTopShell } from './clothLayer';
import { clamp, DEFAULT_SKIN_LAYER, gauss, lerp, smoothstep } from './deform';
import { DEFAULT_HAIR_LAYER, HAIR_PALETTES, type HairShell } from './hairLayer';
import { DEFAULT_FACE_POSE } from './handRig';
import { ALL_ISOLATION_PARTS, faceMatchesIsolation } from './meshEngine';
import {
  applyFaceArtProfileToPalette,
  PALETTES,
  resolveLayeredPalette,
  type FaceArtProfile,
  type RenderOptions,
} from './renderer2d';
import type { ScalpShell } from './scalpLayer';
import {
  ASTRAL_CAPE_PALETTES,
  DEFAULT_ASTRAL_CAPE_LAYER,
  type AstralCapeShell,
} from './astralCapeLayer';
import {
  DEFAULT_MAGE_OUTFIT_LAYER,
  MAGE_OUTFIT_PALETTES,
  type MageOutfitShell,
  type MagePartName,
} from './mageOutfitLayer';
import { DEFAULT_SHORTS_LAYER, SHORTS_PALETTES, type ShortsShell } from './shortsLayer';
import type { IsolationPart, MeshShell, PaletteKey, SkinLayerState, StudioPalette } from './types';
import { Chanel2KHairPbr3D } from './chanel2kHairPbr3d';
import { getGlobalScannedHairOverlayV2 } from './hair2d';
import { createMiniMagaWingsCanvas } from './miniMagaPainter';
import { setMagaAstralBaseImage, updateMagaAstralExpressionCanvas } from './magaAstralExpressionPainter';

function computeHeadFaceUV(rx: number, ry: number, _rz: number): [number, number] {
  const u = (clamp(rx / 26.0, -1, 1) + 1) * 0.5;
  const v = clamp((ry - 96.0) / 72.0, 0, 1);
  return [u, v];
}

// Reusable module-scope math objects (zero GC in render loop)
const _tmpColor = new THREE.Color();
const _tmpColor2 = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _rigA = new THREE.Vector3();
const _rigB = new THREE.Vector3();
const _rigDir = new THREE.Vector3();
const _rigUp = new THREE.Vector3(0, 1, 0);

const PIN_ZONE_COLORS: Record<string, number> = {
  ombro: 0x38bdf8,
  busto: 0xf472b6,
  costas: 0x2dd4bf,
  cava: 0xfbbf24,
};

function isSoftwareWebGLContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createLinenWeaveTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, size, size);
    // Subtle cross-hatch linen/cotton weave micro-texture
    for (let y = 0; y < size; y += 2) {
      const v = 242 + ((y * 7) % 10);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 2) {
      const v = 236 + ((x * 5) % 12);
      ctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
      ctx.fillRect(x, 0, 1, size);
    }
    // Delicate slub threads
    ctx.fillStyle = 'rgba(218, 214, 208, 0.25)';
    for (let i = 0; i < 42; i++) {
      const sx = (i * 37) % size;
      const sy = (i * 53) % size;
      ctx.fillRect(sx, sy, 8 + (i % 10), 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createDenimTwillTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#efefef';
    ctx.fillRect(0, 0, size, size);
    // Subtle 45-degree diagonal denim/twill weave ribs
    ctx.strokeStyle = 'rgba(210, 214, 220, 0.45)';
    ctx.lineWidth = 1.25;
    for (let k = -size; k < size * 2; k += 4) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + size, size);
      ctx.stroke();
    }
    // Fine horizontal weft grain
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(186,192,200,0.16)';
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedurally paints a 512x512 4-strip Hand-Painted Hair-Card Atlas (RGBA linear data):
 *   R = Painterly flat-brush tonal value (broad warm/cool brush strokes)
 *   G = Broken anisotropic highlight streak mask (Arcane / Anime painted sheen)
 *   B = Illustrated inner ink crease / lock separation lines
 *   A = Crisp feathered brushstroke alpha silhouette with staggered tapered tips
 *
 * Strips along U:
 *   0 [0.00..0.25]: Dense inner painted curtain sheet (3-4 bold tapered brush tips)
 *   1 [0.25..0.50]: Layered painterly lock card (3 crisp tapered tips + edge wisps)
 *   2 [0.50..0.75]: Airy wispy curtain bangs (feathered gaps letting skin show through)
 *   3 [0.75..1.00]: Expressive thin outer flyaway wisps (breaks outer silhouette)
 */
function createPaintedHairCardAtlas(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const stripW = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(W, H);
    const data = img.data;

    interface BrushStrand {
      uRoot: number;
      uTip: number;
      wRoot: number;
      wMid: number;
      vStart: number;
      vEnd: number;
      waveAmp: number;
      waveFreq: number;
      wavePhase: number;
      tone: number; // painted brushstroke brightness (0.28..0.95)
      spec: number; // highlight catch weight
      inkEdge: number; // illustrated dark stroke strength along strand border
    }

    const strips: BrushStrand[][] = [
      // Strip 0: Broad cohesive inner painted curtain sheet (smooth painterly tapered hem, zero frayed broom look!)
      [
        { uRoot: 0.24, uTip: 0.28, wRoot: 0.24, wMid: 0.23, vStart: 0.0, vEnd: 0.92, waveAmp: 0.016, waveFreq: 2.6, wavePhase: 0.4, tone: 0.56, spec: 0.72, inkEdge: 0.44 },
        { uRoot: 0.50, uTip: 0.50, wRoot: 0.27, wMid: 0.26, vStart: 0.0, vEnd: 0.98, waveAmp: 0.014, waveFreq: 2.4, wavePhase: 1.8, tone: 0.86, spec: 0.98, inkEdge: 0.48 },
        { uRoot: 0.76, uTip: 0.72, wRoot: 0.24, wMid: 0.23, vStart: 0.0, vEnd: 0.91, waveAmp: 0.016, waveFreq: 2.7, wavePhase: 3.2, tone: 0.62, spec: 0.76, inkEdge: 0.44 },
      ],
      // Strip 1: Bold Arcane/2D-painted layered lock (2-3 clean broad brush tips tapering smoothly!)
      [
        { uRoot: 0.28, uTip: 0.26, wRoot: 0.19, wMid: 0.18, vStart: 0.0, vEnd: 0.88, waveAmp: 0.018, waveFreq: 2.8, wavePhase: 0.9, tone: 0.64, spec: 0.78, inkEdge: 0.56 },
        { uRoot: 0.52, uTip: 0.50, wRoot: 0.23, wMid: 0.22, vStart: 0.0, vEnd: 0.98, waveAmp: 0.016, waveFreq: 2.5, wavePhase: 2.1, tone: 0.92, spec: 1.00, inkEdge: 0.54 },
        { uRoot: 0.74, uTip: 0.75, wRoot: 0.18, wMid: 0.17, vStart: 0.0, vEnd: 0.90, waveAmp: 0.018, waveFreq: 2.9, wavePhase: 3.6, tone: 0.68, spec: 0.82, inkEdge: 0.56 },
      ],
      // Strip 2: Soft painted curtain bangs & cheek-framing lock (graceful painted tapered shapes with gentle gaps)
      [
        { uRoot: 0.28, uTip: 0.24, wRoot: 0.14, wMid: 0.125, vStart: 0.0, vEnd: 0.84, waveAmp: 0.018, waveFreq: 2.4, wavePhase: 0.5, tone: 0.70, spec: 0.82, inkEdge: 0.58 },
        { uRoot: 0.52, uTip: 0.51, wRoot: 0.18, wMid: 0.165, vStart: 0.0, vEnd: 0.97, waveAmp: 0.014, waveFreq: 2.2, wavePhase: 1.9, tone: 0.94, spec: 1.00, inkEdge: 0.56 },
        { uRoot: 0.74, uTip: 0.77, wRoot: 0.13, wMid: 0.115, vStart: 0.02, vEnd: 0.82, waveAmp: 0.018, waveFreq: 2.6, wavePhase: 3.3, tone: 0.68, spec: 0.80, inkEdge: 0.56 },
      ],
      // Strip 3: Expressive graceful outer painted wisp (2 clean sweeping brush strokes)
      [
        { uRoot: 0.36, uTip: 0.30, wRoot: 0.11, wMid: 0.095, vStart: 0.0, vEnd: 0.86, waveAmp: 0.026, waveFreq: 3.0, wavePhase: 1.0, tone: 0.76, spec: 0.88, inkEdge: 0.62 },
        { uRoot: 0.58, uTip: 0.62, wRoot: 0.13, wMid: 0.115, vStart: 0.0, vEnd: 0.98, waveAmp: 0.022, waveFreq: 2.7, wavePhase: 2.5, tone: 0.94, spec: 1.00, inkEdge: 0.60 },
      ],
    ];

    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const strands = strips[sIdx];
      const xOffset = sIdx * stripW;

      for (let py = 0; py < H; py++) {
        const v = py / (H - 1);
        for (let px = 0; px < stripW; px++) {
          const u = px / (stripW - 1);

          let alpha = 0;
          let toneSum = 0;
          let toneW = 0;
          let specMax = 0;
          let inkMax = 0;

          for (let k = 0; k < strands.length; k++) {
            const st = strands[k];
            if (v < st.vStart || v > st.vEnd) continue;

            const tv = (v - st.vStart) / Math.max(0.001, st.vEnd - st.vStart);
            const centerU =
              lerp(st.uRoot, st.uTip, tv) +
              Math.sin(tv * st.waveFreq + st.wavePhase) * st.waveAmp * smoothstep(0.0, 0.25, tv);

            // Broad painterly flat-brush body holding lush width until v=0.68, then tapering smoothly to a crisp brush point
            const taperTip = Math.pow(Math.max(0, 1.0 - smoothstep(0.62, 1.0, tv)), 0.72);
            const halfW = lerp(st.wRoot, st.wMid, smoothstep(0.0, 0.35, tv)) * taperTip;
            if (halfW < 0.002) continue;

            const dist = Math.abs(u - centerU);
            if (dist >= halfW * 1.15) continue;

            const normD = dist / halfW;
            const cov = 1.0 - smoothstep(0.80, 1.06, normD);
            if (cov <= 0.001) continue;

            // Broad oil/gouache flat-brush streaks (painterly bands, NOT noisy static!)
            const bristle =
              0.52 +
              0.26 * Math.sin(normD * 7.5 + k * 2.1 + v * 3.2) +
              0.16 * Math.cos(u * 22.0 - v * 2.0 + k);
            const localTone = clamp(st.tone * (0.86 + 0.26 * bristle) * (1.0 - 0.14 * normD * normD), 0, 1);

            const edgeInk = smoothstep(0.68, 0.97, normD) * st.inkEdge * cov;
            const innerGroove =
              Math.exp(-Math.pow((normD - 0.48) / 0.10, 2)) * 0.22 * st.inkEdge * cov;

            const specStreak =
              (1.0 - smoothstep(0.16, 0.78, normD)) *
              st.spec *
              (0.68 + 0.32 * Math.sin(u * 34.0 + k * 2.7)) *
              cov;

            alpha = Math.max(alpha, cov);
            toneSum += localTone * cov;
            toneW += cov;
            if (specStreak > specMax) specMax = specStreak;
            const inkVal = Math.max(edgeInk, innerGroove);
            if (inkVal > inkMax) inkMax = inkVal;
          }

          const finalTone = toneW > 0.001 ? toneSum / toneW : 0.5;
          const idx = (py * W + (xOffset + px)) * 4;
          data[idx] = Math.round(clamp(finalTone, 0, 1) * 255);
          data[idx + 1] = Math.round(clamp(specMax, 0, 1) * 255);
          data[idx + 2] = Math.round(clamp(inkMax, 0, 1) * 255);
          data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false; // v = 0 is top (root), v = 1 is bottom (feathered brush tips)
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace; // Linear RGBA painted channels
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedurally paints a 512x512 2x2 Hand-Painted Curly/Afro Brush & Spray Atlas (RGBA linear data):
 *   R = Painterly gouache coiled curl value (bright curl crests + nestled deep coil shadows)
 *   G = Broken curly highlight sparkle mask
 *   B = Illustrated curly C/O ink accent strokes
 *   A = Organic curly-loop + spray-stipple alpha cutout silhouette
 *
 * Quadrants:
 *   0 (TL) & 1 (TR): Lush dense 4C coily puff clusters + airy outer spray stipple
 *   2 (BL): Articulated bouncy corkscrew / O-ringlet curl cluster
 *   3 (BR): Airy spray-mist & delicate baby-hair coil wisps
 */
function createPaintedAfroBrushAtlas(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const Q = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(S, S);
    const data = img.data;

    interface CoilArc {
      cx: number;
      cy: number;
      r: number;
      thick: number;
      a0: number;
      sweep: number;
      tone: number;
      spec: number;
      ink: number;
    }

    interface SprayDot {
      cx: number;
      cy: number;
      r: number;
      tone: number;
      spec: number;
      alpha: number;
    }

    // Deterministic LCG PRNG so every device & preview renders identical brushstrokes
    let seed = 133791;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let qIdx = 0; qIdx < 4; qIdx++) {
      const qx = (qIdx % 2) * Q;
      const qy = Math.floor(qIdx / 2) * Q;
      const isRinglet = qIdx === 2;
      const isMist = qIdx === 3;

      const coils: CoilArc[] = [];
      const dots: SprayDot[] = [];

      // Dense inner-to-outer overlapping C/O curly brush dabs
      const nCoils = isMist ? 26 : isRinglet ? 34 : 52;
      for (let i = 0; i < nCoils; i++) {
        const f = i / nCoils;
        const ang = i * 2.39996323 + rand() * 0.45 + qIdx * 1.1;
        const maxDist = isMist ? 0.34 : isRinglet ? 0.33 : 0.36;
        const dist = Math.sqrt(f) * maxDist * (0.82 + 0.32 * rand());
        const cx = 0.5 + Math.cos(ang) * dist;
        const cy = 0.5 + Math.sin(ang) * dist;

        const r = isMist
          ? 0.042 + rand() * 0.042
          : isRinglet
          ? 0.058 + rand() * 0.046
          : 0.044 + rand() * 0.046;
        const thick = isMist
          ? 0.015 + rand() * 0.012
          : isRinglet
          ? 0.022 + rand() * 0.014
          : 0.023 + rand() * 0.016;
        const a0 = rand() * Math.PI * 2;
        const sweep = (isRinglet ? 3.9 : 3.3) + rand() * 2.2; // 190..315 deg curved C/O coils!

        const edgeBoost = smoothstep(0.10, 0.38, dist);
        const tone = clamp(0.32 + rand() * 0.54 + edgeBoost * 0.14, 0.18, 0.96);
        const spec = clamp(0.45 + rand() * 0.55, 0, 1);
        const ink = (isRinglet ? 0.68 : 0.54) * (0.65 + 0.35 * edgeBoost);

        coils.push({ cx, cy, r, thick, a0, sweep, tone, spec, ink });
      }

      // Painterly spray-brush stipple mist & tiny curled edge freckles
      const nDots = isMist ? 190 : 155;
      for (let i = 0; i < nDots; i++) {
        const ang = rand() * Math.PI * 2;
        // Concentrate spray stipple around the outer curly fringe (0.20..0.47)
        const dist = (isMist ? 0.08 : 0.18) + Math.pow(rand(), 0.72) * (isMist ? 0.39 : 0.29);
        const cx = 0.5 + Math.cos(ang) * dist;
        const cy = 0.5 + Math.sin(ang) * dist;
        const r = (isMist ? 0.008 : 0.010) + rand() * 0.018;
        const tone = 0.26 + rand() * 0.68;
        const spec = rand() > 0.45 ? 0.5 + rand() * 0.5 : 0.15;
        const alpha = (1.0 - smoothstep(0.39, 0.49, dist)) * (0.62 + 0.38 * rand());
        if (alpha > 0.15) {
          dots.push({ cx, cy, r, tone, spec, alpha });
        }
      }

      // Soft central sponge-dab body for non-mist puff stamps so core puffs feel plush, never hollow
      const coreStrength = isMist ? 0.0 : isRinglet ? 0.68 : 0.92;

      for (let py = 0; py < Q; py++) {
        const v = py / (Q - 1);
        for (let px = 0; px < Q; px++) {
          const u = px / (Q - 1);
          const dx0 = u - 0.5;
          const dy0 = v - 0.5;
          const rCenter = Math.hypot(dx0, dy0);

          let alpha = 0;
          let toneSum = 0;
          let toneW = 0;
          let specMax = 0;
          let inkMax = 0;

          if (coreStrength > 0.01 && rCenter < 0.34) {
            // Soft cloudy sponge base inside the puff center with deep coil pockets
            const pocket =
              0.5 +
              0.26 * Math.sin(u * 38.0 + Math.cos(v * 32.0) * 1.8) +
              0.24 * Math.cos(v * 41.0 - Math.sin(u * 29.0) * 1.6);
            const cCov = (1.0 - smoothstep(0.18, 0.33, rCenter)) * coreStrength;
            alpha = Math.max(alpha, cCov);
            const cTone = clamp(0.24 + 0.48 * pocket, 0.16, 0.78);
            toneSum += cTone * cCov * 0.75;
            toneW += cCov * 0.75;
            if (pocket < 0.32) {
              inkMax = Math.max(inkMax, (0.32 - pocket) * 1.2 * cCov);
            }
          }

          // Composite coiled C/O brushstrokes
          for (let k = 0; k < coils.length; k++) {
            const co = coils[k];
            const dx = u - co.cx;
            const dy = v - co.cy;
            const d = Math.hypot(dx, dy);
            const outerR = co.r + co.thick;
            if (d > outerR * 1.15) continue;

            // Inner dark coil hollow shadow (gives unmistakable coiled curl depth!)
            if (d < co.r - co.thick * 0.15) {
              const holeCov = (1.0 - smoothstep(co.r * 0.55, co.r, d)) * 0.52;
              if (holeCov > 0.02) {
                toneSum += 0.15 * holeCov;
                toneW += holeCov;
                alpha = Math.max(alpha, holeCov * 0.85);
              }
            }

            const radialDist = Math.abs(d - co.r);
            if (radialDist >= co.thick * 1.12) continue;

            let ang = Math.atan2(dy, dx) - co.a0;
            while (ang < 0) ang += Math.PI * 2;
            while (ang >= Math.PI * 2) ang -= Math.PI * 2;
            if (ang > co.sweep) continue;

            // Taper both ends of the curled brushstroke cleanly
            const endTaper =
              smoothstep(0.0, 0.42, ang) * smoothstep(co.sweep, Math.max(0.01, co.sweep - 0.48), ang);
            const effThick = co.thick * (0.45 + 0.55 * endTaper);
            const nRad = radialDist / Math.max(0.002, effThick);
            const cov = (1.0 - smoothstep(0.68, 1.04, nRad)) * (0.55 + 0.45 * endTaper);
            if (cov <= 0.01) continue;

            // Painterly curled ridge shading (bright outer arc crest, darker inner curl groove)
            const crest = d >= co.r ? 1.12 : 0.76;
            const localTone = clamp(co.tone * crest * (0.90 + 0.18 * Math.sin(ang * 3.0)), 0.15, 1.0);
            const edgeInk = smoothstep(0.58, 0.96, nRad) * co.ink * cov;
            const specVal =
              (1.0 - smoothstep(0.10, 0.72, nRad)) * co.spec * (d >= co.r ? 1.0 : 0.45) * cov;

            alpha = Math.max(alpha, cov);
            toneSum += localTone * cov * 1.45;
            toneW += cov * 1.45;
            if (specVal > specMax) specMax = specVal;
            if (edgeInk > inkMax) inkMax = edgeInk;
          }

          // Composite airy spray-brush stipple freckles
          for (let k = 0; k < dots.length; k++) {
            const dt = dots[k];
            const dx = u - dt.cx;
            const dy = v - dt.cy;
            const d = Math.hypot(dx, dy);
            if (d >= dt.r * 1.15) continue;
            const cov = (1.0 - smoothstep(dt.r * 0.55, dt.r * 1.08, d)) * dt.alpha;
            if (cov <= 0.02) continue;
            alpha = Math.max(alpha, cov);
            toneSum += dt.tone * cov;
            toneW += cov;
            if (dt.spec * cov > specMax) specMax = dt.spec * cov;
          }

          // Soft circular quadrant boundary safeguard so card edges never clip squarely
          const boundFade = 1.0 - smoothstep(0.44, 0.495, rCenter);
          alpha *= boundFade;

          const finalTone = toneW > 0.001 ? toneSum / toneW : 0.45;
          const idx = ((qy + py) * S + (qx + px)) * 4;
          data[idx] = Math.round(clamp(finalTone, 0, 1) * 255);
          data[idx + 1] = Math.round(clamp(specMax, 0, 1) * 255);
          data[idx + 2] = Math.round(clamp(inkMax, 0, 1) * 255);
          data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(6, 10, 18, 0.52)');
    g.addColorStop(0.5, 'rgba(6, 10, 18, 0.22)');
    g.addColorStop(1, 'rgba(6, 10, 18, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function setRgbSrgb(target: THREE.Color, rgb: [number, number, number]) {
  target.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

interface BodyCustomUniforms {
  uKeyDir: { value: THREE.Vector3 };
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uTermColor: { value: THREE.Color };
  uTermStrength: { value: number };
  uAnimeMix: { value: number };
  uSkinLit: { value: THREE.Color };
  uSkinMid: { value: THREE.Color };
  uSkinTerm: { value: THREE.Color };
  uSkinShd: { value: THREE.Color };
  uSkinDeep: { value: THREE.Color };
  uSkinBounce: { value: THREE.Color };
  uBounceStrength: { value: number };
  uStyleMode: { value: number };
  uFacePaintTex: { value: THREE.Texture };
  uFacePaintMix: { value: number };
  uFlatQuadMix: { value: number };
}

interface HairCustomUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uAtlas: { value: THREE.CanvasTexture };
  uAfroAtlas: { value: THREE.CanvasTexture };
  uKeyDir: { value: THREE.Vector3 };
  uDeep: { value: THREE.Color };
  uShd: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uLit: { value: THREE.Color };
  uSpecColor: { value: THREE.Color };
  uTieColor: { value: THREE.Color };
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uInkColor: { value: THREE.Color };
  uShowInk: { value: number };
  uAnimeMix: { value: number };
}

interface CachedBodyGpuBundle {
  bodyGeo: THREE.BufferGeometry;
  bodyPosAttr: THREE.BufferAttribute;
  bodyNormAttr: THREE.BufferAttribute;
  bodyColorAttr: THREE.BufferAttribute;
  bodySkinMixAttr: THREE.BufferAttribute;
  bodyMesh: THREE.Mesh;
  bodyOutlineMesh: THREE.Mesh;
  bodyWireLines: THREE.LineSegments;
  nailCavWireLines: THREE.LineSegments;
  nailPlateWireLines: THREE.LineSegments;
  bodyPartIndices: Record<IsolationPart, number[]>;
  bodyPartWireIndices: Record<IsolationPart, number[]>;
  nailCavBySide: { all: number[]; handR: number[]; handL: number[]; feet: number[] };
  nailPlateBySide: { all: number[]; handR: number[]; handL: number[]; feet: number[] };
  bodyVertNailTag: Uint8Array;
  bodyVertLipTag: Uint8Array;
  lastIsolationPart: IsolationPart;
  lastColorSig: string;
}

export class StudioRenderer3D {
  public readonly isSoftwareGl: boolean;
  public readonly domElement: HTMLCanvasElement;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget | null = null;

  // Lighting rig
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  // Floor contact grounding
  private contactShadowMesh: THREE.Mesh;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowTex: THREE.CanvasTexture;
  private shadowReceiverMesh: THREE.Mesh;
  private shadowReceiverMat: THREE.ShadowMaterial;

  // Dynamic Body GPU Resources + Multi-Shell Showcase Cache
  private bodyGpuCache = new Map<MeshShell, CachedBodyGpuBundle>();
  private bodyShellRef: MeshShell | null = null;
  private bodyGeo: THREE.BufferGeometry | null = null;
  private bodyPartIndices: Record<IsolationPart, number[]> = {
    full: [],
    head: [],
    hands: [],
    handR: [],
    handL: [],
    arms: [],
    legs: [],
    feet: [],
  };
  private bodyPartWireIndices: Record<IsolationPart, number[]> = {
    full: [],
    head: [],
    hands: [],
    handR: [],
    handL: [],
    arms: [],
    legs: [],
    feet: [],
  };
  private lastIsolationPart: IsolationPart = 'full';
  private bodyPosAttr: THREE.BufferAttribute | null = null;
  private bodyNormAttr: THREE.BufferAttribute | null = null;
  private bodyColorAttr: THREE.BufferAttribute | null = null;
  private bodySkinMixAttr: THREE.BufferAttribute | null = null;
  private bodyVertNailTag: Uint8Array = new Uint8Array(0);
  private bodyVertLipTag: Uint8Array = new Uint8Array(0);
  private bodyMat: THREE.MeshPhysicalMaterial;
  private bodyUniforms: BodyCustomUniforms;
  private bodyMesh: THREE.Mesh | null = null;
  private fallbackFacePaintTex: THREE.DataTexture;
  private facePaintTex: THREE.CanvasTexture | null = null;
  private facePaintSourceCanvas: HTMLCanvasElement | null = null;
  private facePaintVersion = -1;
  private facePaintPixelArt = false;

  // Custom alpha-masked textured prop cards (e.g., Mini Maga staff golden wings)
  private wingGeo: THREE.BufferGeometry | null = null;
  private wingMat: THREE.MeshStandardMaterial | null = null;
  private wingTex: THREE.CanvasTexture | null = null;
  private wingMesh: THREE.Mesh | null = null;

  // Multi-material textured GLB / Textured JSON GPU Resources
  private texturedGeo: THREE.BufferGeometry | null = null;
  private texturedPosAttr: THREE.BufferAttribute | null = null;
  private texturedNormAttr: THREE.BufferAttribute | null = null;
  private texturedMaterials: THREE.Material[] = [];
  private texturedTextures: THREE.Texture[] = [];
  private texturedMesh: THREE.Mesh | null = null;
  private texturedOpaqueOutlineGeo: THREE.BufferGeometry | null = null;
  private texturedOutlineMesh: THREE.Mesh | null = null;
  private onAssetLoaded: (() => void) | null = null;

  // Body Inverted-Hull Ink Outline
  private outlineUniforms = {
    uColor: { value: new THREE.Color(0x220e18) },
    uThickness: { value: 0.72 },
    uCustomOutline: { value: 0.0 },
  };
  private outlineMat: THREE.ShaderMaterial;
  private bodyOutlineMesh: THREE.Mesh | null = null;

  // Body Wireframe Quads (Body + Nail Cavity Coral + Nail Plate Cyan)
  private bodyWireMat: THREE.LineBasicMaterial;
  private nailCavWireMat: THREE.LineBasicMaterial;
  private nailPlateWireMat: THREE.LineBasicMaterial;
  private bodyWireLines: THREE.LineSegments | null = null;
  private nailCavWireLines: THREE.LineSegments | null = null;
  private nailPlateWireLines: THREE.LineSegments | null = null;
  private nailCavBySide: { all: number[]; handR: number[]; handL: number[]; feet: number[] } = {
    all: [],
    handR: [],
    handL: [],
    feet: [],
  };
  private nailPlateBySide: { all: number[]; handR: number[]; handL: number[]; feet: number[] } = {
    all: [],
    handR: [],
    handL: [],
    feet: [],
  };

  // Dynamic Cloth (Camada 2 · Regata Leve) GPU Resources
  private clothShellRef: TankTopShell | null = null;
  private clothPosAttr: THREE.BufferAttribute | null = null;
  private clothNormAttr: THREE.BufferAttribute | null = null;
  private clothUpperGeo: THREE.BufferGeometry | null = null;
  private clothLowerGeo: THREE.BufferGeometry | null = null;
  private clothWireGeo: THREE.BufferGeometry | null = null;
  private clothWeaveTex: THREE.CanvasTexture;
  private clothUpperMat: THREE.MeshPhysicalMaterial;
  private clothLowerOuterMat: THREE.MeshPhysicalMaterial;
  private clothLowerInnerMat: THREE.MeshStandardMaterial;
  private clothWireMat: THREE.LineBasicMaterial;
  private clothUpperMesh: THREE.Mesh | null = null;
  private clothLowerOuterMesh: THREE.Mesh | null = null;
  private clothLowerInnerMesh: THREE.Mesh | null = null;
  private clothOutlineUpperMesh: THREE.Mesh | null = null;
  private clothOutlineLowerMesh: THREE.Mesh | null = null;
  private clothWireLines: THREE.LineSegments | null = null;

  // Dynamic Shorts (Camada 2 · Shorts Curto) GPU Resources
  private shortsShellRef: ShortsShell | null = null;
  private shortsTopoVer = -1;
  private shortsLastColorSig = '';
  private shortsPosAttr: THREE.BufferAttribute | null = null;
  private shortsNormAttr: THREE.BufferAttribute | null = null;
  private shortsColorAttr: THREE.BufferAttribute | null = null;
  private shortsGeo: THREE.BufferGeometry | null = null;
  private shortsWireGeo: THREE.BufferGeometry | null = null;
  private shortsTwillTex: THREE.CanvasTexture;
  private shortsOuterMat: THREE.MeshPhysicalMaterial;
  private shortsInnerMat: THREE.MeshStandardMaterial;
  private shortsWireMat: THREE.LineBasicMaterial;
  private shortsOuterMesh: THREE.Mesh | null = null;
  private shortsInnerMesh: THREE.Mesh | null = null;
  private shortsOutlineMesh: THREE.Mesh | null = null;
  private shortsWireLines: THREE.LineSegments | null = null;

  // Dynamic Procedural Astral Cape (Camada 2 · Capa Astral) GPU Resources
  private capeShellRef: AstralCapeShell | null = null;
  private capeLastColorSig = '';
  private capePosAttr: THREE.BufferAttribute | null = null;
  private capeNormAttr: THREE.BufferAttribute | null = null;
  private capeColorAttr: THREE.BufferAttribute | null = null;
  private capeGeo: THREE.BufferGeometry | null = null;
  private capeWireGeo: THREE.BufferGeometry | null = null;
  private capeOuterMat: THREE.MeshPhysicalMaterial;
  private capeInnerMat: THREE.MeshStandardMaterial;
  private capeWireMat: THREE.LineBasicMaterial;
  private capeOuterMesh: THREE.Mesh | null = null;
  private capeInnerMesh: THREE.Mesh | null = null;
  private capeOutlineMesh: THREE.Mesh | null = null;
  private capeWireLines: THREE.LineSegments | null = null;

  // Dynamic Adaptive Mage Outfit (Camada 2 · Chapéu, Ombreira/Capa, Vestido, Bolsas & Cajado) GPU Resources
  private mageShellRef: MageOutfitShell | null = null;
  private mageLastColorSig = '';
  private mageParts: Partial<
    Record<
      MagePartName,
      {
        posAttr: THREE.BufferAttribute;
        normAttr: THREE.BufferAttribute;
        colAttr: THREE.BufferAttribute;
        geo: THREE.BufferGeometry;
        innerGeo: THREE.BufferGeometry | null;
        wireGeo: THREE.BufferGeometry;
        mesh: THREE.Mesh;
        innerMesh: THREE.Mesh | null;
        outlineMesh: THREE.Mesh | null;
        wireLines: THREE.LineSegments;
      }
    >
  > = {};
  private mageFabricMat: THREE.MeshPhysicalMaterial;
  private mageInnerMat: THREE.MeshStandardMaterial;
  private magePettiInnerMat: THREE.MeshStandardMaterial;
  private mageMetalMat: THREE.MeshStandardMaterial;
  private mageLeatherWoodMat: THREE.MeshStandardMaterial;
  private mageCrystalMat: THREE.MeshPhysicalMaterial;
  private mageWireMat: THREE.LineBasicMaterial;

  // Dynamic Hand-Painted Layered Hair Cards (Camada 2 · Cabelo Pintado) GPU Resources
  private hairShellRef: HairShell | null = null;
  private hairTopoVer = -1;
  private hairPosAttr: THREE.BufferAttribute | null = null;
  private hairNormAttr: THREE.BufferAttribute | null = null;
  private hairGeo: THREE.BufferGeometry | null = null;
  private hairWireGeo: THREE.BufferGeometry | null = null;
  private hairAtlasTex: THREE.CanvasTexture;
  private hairAfroAtlasTex: THREE.CanvasTexture;
  private hairUniforms: HairCustomUniforms;
  private hairMat: THREE.ShaderMaterial;
  private hairWireMat: THREE.LineBasicMaterial;
  private hairMesh: THREE.Mesh | null = null;
  private hairWireLines: THREE.LineSegments | null = null;

  // Conformal Glued Wig-Skin Scalp Cap (Camada no Couro Cabeludo · ZERO holes!)
  private scalpShellRef: ScalpShell | null = null;
  private scalpTopoVer = -1;
  private scalpPosAttr: THREE.BufferAttribute | null = null;
  private scalpNormAttr: THREE.BufferAttribute | null = null;
  private scalpGeo: THREE.BufferGeometry | null = null;
  private scalpWireGeo: THREE.BufferGeometry | null = null;
  private scalpMat: THREE.ShaderMaterial;
  private scalpWireMat: THREE.LineBasicMaterial;
  private scalpMesh: THREE.Mesh | null = null;
  private scalpWireLines: THREE.LineSegments | null = null;

  // True 3D PBR Sculpted Chanel 2K Hair (traced over mold landmarks, anisotropic Kajiya-Kay silk PBR)
  private chanel2kHairPbr3d: Chanel2KHairPbr3D;

  // 3D Magnetic Anchor Pins (InstancedMesh)
  private pinGeo: THREE.SphereGeometry;
  private pinRingGeo: THREE.SphereGeometry;
  private pinMat: THREE.MeshBasicMaterial;
  private pinRingMat: THREE.MeshBasicMaterial;
  private pinMesh: THREE.InstancedMesh;
  private pinRingMesh: THREE.InstancedMesh;

  // 3D Symmetry Guides
  private guidesGroup: THREE.Group;
  private guideCenterMat: THREE.LineDashedMaterial;
  private guideHorizMat: THREE.LineBasicMaterial;

  // 3D Live Armature Rig ("Palito no meio" + Joints & Floating Prop Bone)
  private rigSkeletonGroup: THREE.Group;
  private rigBoneGeo: THREE.CylinderGeometry;
  private rigJointGeo: THREE.SphereGeometry;
  private rigHatTetherGeo: THREE.BufferGeometry;
  private rigSpineMat: THREE.MeshBasicMaterial;
  private rigBridgeMat: THREE.MeshBasicMaterial;
  private rigLeftMat: THREE.MeshBasicMaterial;
  private rigRightMat: THREE.MeshBasicMaterial;
  private rigJointGoldMat: THREE.MeshBasicMaterial;
  private rigJointCyanMat: THREE.MeshBasicMaterial;
  private rigJointLeftMat: THREE.MeshBasicMaterial;
  private rigJointRightMat: THREE.MeshBasicMaterial;
  private rigHatMat: THREE.MeshBasicMaterial;
  private rigHatTetherMat: THREE.LineDashedMaterial;
  private rigHatTetherLine: THREE.Line;
  private rigStaffMat: THREE.MeshBasicMaterial;
  private rigJointStaffMat: THREE.MeshBasicMaterial;
  private boneSpinePW: THREE.Mesh;
  private boneSpineWC: THREE.Mesh;
  private boneSpineCN: THREE.Mesh;
  private boneSpineNH: THREE.Mesh;
  private boneSpineHT: THREE.Mesh;
  private boneClavL: THREE.Mesh;
  private boneClavR: THREE.Mesh;
  private boneHipBridgeL: THREE.Mesh;
  private boneHipBridgeR: THREE.Mesh;
  private boneUpperArmL: THREE.Mesh;
  private boneForearmL: THREE.Mesh;
  private boneHandL: THREE.Mesh;
  private boneUpperArmR: THREE.Mesh;
  private boneForearmR: THREE.Mesh;
  private boneHandR: THREE.Mesh;
  private boneThighL: THREE.Mesh;
  private boneShinL: THREE.Mesh;
  private boneFootL: THREE.Mesh;
  private boneThighR: THREE.Mesh;
  private boneShinR: THREE.Mesh;
  private boneFootR: THREE.Mesh;
  private boneStaffLower: THREE.Mesh;
  private boneStaffUpper: THREE.Mesh;
  private fingerBonesL: Array<{ meta: THREE.Mesh; prox: THREE.Mesh; dist: THREE.Mesh }>;
  private fingerBonesR: Array<{ meta: THREE.Mesh; prox: THREE.Mesh; dist: THREE.Mesh }>;
  private fingerJointsL: Array<{ mcp: THREE.Mesh; pip: THREE.Mesh; tip: THREE.Mesh }>;
  private fingerJointsR: Array<{ mcp: THREE.Mesh; pip: THREE.Mesh; tip: THREE.Mesh }>;
  private jointPelvis: THREE.Mesh;
  private jointWaist: THREE.Mesh;
  private jointChest: THREE.Mesh;
  private jointNeck: THREE.Mesh;
  private jointHead: THREE.Mesh;
  private jointHeadTop: THREE.Mesh;
  private jointShL: THREE.Mesh;
  private jointElL: THREE.Mesh;
  private jointWrL: THREE.Mesh;
  private jointHandL: THREE.Mesh;
  private jointShR: THREE.Mesh;
  private jointElR: THREE.Mesh;
  private jointWrR: THREE.Mesh;
  private jointHandR: THREE.Mesh;
  private jointHipL: THREE.Mesh;
  private jointKneeL: THREE.Mesh;
  private jointAnkleL: THREE.Mesh;
  private jointToeL: THREE.Mesh;
  private jointHipR: THREE.Mesh;
  private jointKneeR: THREE.Mesh;
  private jointAnkleR: THREE.Mesh;
  private jointToeR: THREE.Mesh;
  private jointHatPivot: THREE.Mesh;
  private jointStaffBase: THREE.Mesh;
  private jointStaffGrip: THREE.Mesh;
  private jointStaffTop: THREE.Mesh;

  // Dirty-tracking for vertex color updates (avoids recomputing static skin tint every frame)
  private activeFaceArtProfile: FaceArtProfile | null = null;
  private lastColorSig = '';
  private lastSmoothSkin = true;
  private width = 1;
  private height = 1;
  private disposed = false;

  constructor(container: HTMLElement, onAssetLoaded?: () => void) {
    this.onAssetLoaded = onAssetLoaded ?? null;
    const canvas = document.createElement('canvas');
    const attrs: WebGLContextAttributes = {
      alpha: true,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    };
    const gl =
      (canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (!gl) {
      throw new Error('WebGL indisponível neste navegador — ativando motor 2D Canvas.');
    }

    this.isSoftwareGl = isSoftwareWebGLContext(gl);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl as WebGLRenderingContext,
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);

    this.domElement = this.renderer.domElement;
    this.domElement.style.display = 'block';
    this.domElement.style.width = '100%';
    this.domElement.style.height = '100%';
    container.appendChild(this.domElement);

    this.scene = new THREE.Scene();

    // Studio RoomEnvironment IBL (same environment on every device)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Perspective camera matching StudioRenderer2D (vertical half-FOV 15.5° -> full FOV 31.0°)
    this.camera = new THREE.PerspectiveCamera(31.0, 1, 12, 8000);

    // 3-Point Studio Lighting Rig
    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 2.25);
    this.keyLight.position.set(-280, 320, 420);
    this.keyLight.target.position.set(0, -80, 0);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(512, 512);
    this.keyLight.shadow.camera.near = 80;
    this.keyLight.shadow.camera.far = 1800;
    this.keyLight.shadow.camera.left = -380;
    this.keyLight.shadow.camera.right = 380;
    this.keyLight.shadow.camera.top = 340;
    this.keyLight.shadow.camera.bottom = -420;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.9;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xdce8f8, 0x3b263c, 1.05);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x54ecd8, 1.1);
    this.rimLight.position.set(260, 140, -340);
    this.scene.add(this.rimLight);

    // Soft Contact Shadow + Real Shadow Receiver Ground Plane
    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), this.contactShadowMat);
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.contactShadowMesh.position.set(0, -412.4, 0);
    this.scene.add(this.contactShadowMesh);

    this.shadowReceiverMat = new THREE.ShadowMaterial({ opacity: 0.24 });
    this.shadowReceiverMesh = new THREE.Mesh(new THREE.PlaneGeometry(860, 860), this.shadowReceiverMat);
    this.shadowReceiverMesh.rotation.x = -Math.PI / 2;
    this.shadowReceiverMesh.position.set(0, -412.0, 0);
    this.shadowReceiverMesh.receiveShadow = true;
    this.scene.add(this.shadowReceiverMesh);

    const emptyFacePx = new Uint8Array([0, 0, 0, 0]);
    this.fallbackFacePaintTex = new THREE.DataTexture(emptyFacePx, 1, 1, THREE.RGBAFormat);
    this.fallbackFacePaintTex.needsUpdate = true;

    // Stylized Physical Skin Material (matches exact 2D 5-stop SKIN_TONES ramp + real 3D cast shadows + rim)
    this.bodyUniforms = {
      uKeyDir: { value: new THREE.Vector3(-0.5, 0.56, 0.66).normalize() },
      uRimColor: { value: new THREE.Color(0x54ecd8) },
      uRimStrength: { value: 0.42 },
      uTermColor: { value: new THREE.Color(0xc27068) },
      uTermStrength: { value: 0.28 },
      uAnimeMix: { value: 0.0 },
      uSkinLit: { value: new THREE.Color(0xfce0c8) },
      uSkinMid: { value: new THREE.Color(0xe4ae96) },
      uSkinTerm: { value: new THREE.Color(0xc27068) },
      uSkinShd: { value: new THREE.Color(0x7a405c) },
      uSkinDeep: { value: new THREE.Color(0x361830) },
      uSkinBounce: { value: new THREE.Color(0x4498a0) },
      uBounceStrength: { value: 0.28 },
      uStyleMode: { value: 0.0 },
      uFacePaintTex: { value: this.fallbackFacePaintTex },
      uFacePaintMix: { value: 0.0 },
      uFlatQuadMix: { value: 0.0 },
    };

    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.0,
      clearcoat: 0.08,
      clearcoatRoughness: 0.44,
      sheen: 0.24,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(0xfff1e6),
      envMapIntensity: 0.62,
      flatShading: false,
    });
    this.bodyMat.onBeforeCompile = (shader) => {
      shader.uniforms.uKeyDir = this.bodyUniforms.uKeyDir;
      shader.uniforms.uRimColor = this.bodyUniforms.uRimColor;
      shader.uniforms.uRimStrength = this.bodyUniforms.uRimStrength;
      shader.uniforms.uTermColor = this.bodyUniforms.uTermColor;
      shader.uniforms.uTermStrength = this.bodyUniforms.uTermStrength;
      shader.uniforms.uAnimeMix = this.bodyUniforms.uAnimeMix;
      shader.uniforms.uSkinLit = this.bodyUniforms.uSkinLit;
      shader.uniforms.uSkinMid = this.bodyUniforms.uSkinMid;
      shader.uniforms.uSkinTerm = this.bodyUniforms.uSkinTerm;
      shader.uniforms.uSkinShd = this.bodyUniforms.uSkinShd;
      shader.uniforms.uSkinDeep = this.bodyUniforms.uSkinDeep;
      shader.uniforms.uSkinBounce = this.bodyUniforms.uSkinBounce;
      shader.uniforms.uBounceStrength = this.bodyUniforms.uBounceStrength;
      shader.uniforms.uStyleMode = this.bodyUniforms.uStyleMode;
      shader.uniforms.uFacePaintTex = this.bodyUniforms.uFacePaintTex;
      shader.uniforms.uFacePaintMix = this.bodyUniforms.uFacePaintMix;
      shader.uniforms.uFlatQuadMix = this.bodyUniforms.uFlatQuadMix;

      shader.vertexShader =
        `attribute float aSkinMix;\nattribute vec2 aFaceUv;\nattribute float aHeadMask;\nuniform vec3 uKeyDir;\nvarying float vSkinMix;\nvarying vec2 vFaceUv;\nvarying float vHeadMask;\nvarying vec3 vKeyView;\nvarying vec3 vBodyPosW;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vSkinMix = aSkinMix;
           vFaceUv = aFaceUv;
           vHeadMask = aHeadMask;
           vKeyView = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
           vBodyPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader =
        `uniform vec3 uRimColor;
         uniform float uRimStrength;
         uniform vec3 uSkinLit;
         uniform vec3 uSkinMid;
         uniform vec3 uSkinTerm;
         uniform vec3 uSkinShd;
         uniform vec3 uSkinDeep;
         uniform vec3 uSkinBounce;
         uniform float uBounceStrength;
         uniform float uStyleMode;
         uniform sampler2D uFacePaintTex;
         uniform float uFacePaintMix;
         uniform float uFlatQuadMix;
         varying float vSkinMix;
         varying vec2 vFaceUv;
         varying float vHeadMask;
         varying vec3 vKeyView;
         varying vec3 vBodyPosW;
         vec3 skinToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
         vec3 skinToLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }\n` +
        shader.fragmentShader.replace(
          '#include <tonemapping_fragment>',
          `vec3 vn = normalize(normal);
           if (uFlatQuadMix > 0.01) {
             vec3 dPosX = dFdx(-vViewPosition);
             vec3 dPosY = dFdy(-vViewPosition);
             vec3 flatVn = cross(dPosX, dPosY);
             float fLen = length(flatVn);
             if (fLen > 1e-5) {
               flatVn /= fLen;
               if (dot(flatVn, vn) < 0.0) flatVn = -flatVn;
               vn = normalize(mix(vn, flatVn, uFlatQuadMix));
             }
           }
           vec3 vv = normalize(vViewPosition);
           float wNdotL = dot(vn, normalize(vKeyView));
           float ncz = vn.z;

           vec3 cLit = skinToSrgb(uSkinLit);
           vec3 cMid = skinToSrgb(uSkinMid);
           vec3 cTerm = skinToSrgb(uSkinTerm);
           vec3 cShd = skinToSrgb(uSkinShd);
           vec3 cDeep = skinToSrgb(uSkinDeep);

           if (uStyleMode > 5.5) {
             // NORMAL MAP INSPECTION (Engine 0 Surface Normals RGB)
             vec3 nSrgb = clamp(vn * 0.5 + 0.5, vec3(0.0), vec3(1.0));
             gl_FragColor.rgb = skinToLin(nSrgb);
           } else if (uStyleMode > 4.5) {
             // ANATOMICAL ZONES INSPECTION (Engine 0 Color-Coded Regions + Sculptural Diffuse)
             vec3 zCol = skinToSrgb(vColor.rgb);
             float zDiff = mix(0.42, 1.04, clamp((wNdotL + 0.45) / 1.45, 0.0, 1.0));
             float zRim = pow(1.0 - clamp(dot(vn, vv), 0.0, 1.0), 2.8) * 0.16;
             gl_FragColor.rgb = skinToLin(clamp(zCol * zDiff + vec3(zRim), vec3(0.0), vec3(1.0)));
           } else if (uStyleMode > 3.5) {
             // SCULPTOR CLAY INSPECTION (Engine 0 Matte Warm Terracotta / Argila Escultórica)
             vec3 clayLit = vec3(0.84, 0.72, 0.63);
             vec3 clayMid = vec3(0.68, 0.54, 0.45);
             vec3 clayShd = vec3(0.43, 0.32, 0.27);
             float wrapClay = clamp((wNdotL + 0.45) / 1.45, 0.0, 1.0);
             vec3 clayCol = wrapClay >= 0.5
               ? mix(clayMid, clayLit, (wrapClay - 0.5) * 2.0)
               : mix(clayShd, clayMid, wrapClay * 2.0);
             float fresnelClay = pow(1.0 - clamp(dot(vn, vv), 0.0, 1.0), 3.0);
             clayCol += vec3(0.92, 0.84, 0.76) * fresnelClay * 0.18;
             gl_FragColor.rgb = skinToLin(clamp(clayCol, vec3(0.0), vec3(1.0)));
           } else if (uStyleMode > 2.5) {
             // TRUE REALISTIC PBR SKIN (Physical IBL + Soft Pre-Integrated SSS + Dermal Micro-Pore Sheen)
             vec3 pbrBaseSrgb = mix(cMid, cLit, 0.64);
             vec3 srgbAccentPbr = skinToSrgb(vColor.rgb);
             vec3 albedoSrgb = mix(srgbAccentPbr, pbrBaseSrgb, clamp(vSkinMix, 0.0, 1.0));

             float paintMask = 0.0;
             if (uFacePaintMix > 0.01 && vHeadMask > 0.01) {
               vec4 fp = texture2D(uFacePaintTex, vFaceUv);
               paintMask = clamp(fp.a * vHeadMask * uFacePaintMix, 0.0, 1.0);
               albedoSrgb = mix(albedoSrgb, skinToSrgb(fp.rgb), paintMask);
             }

             // Subtle procedural dermal micro-pore grain for organic skin realism
             float poreA = sin(vBodyPosW.x * 2.35 + vBodyPosW.y * 1.95) * cos(vBodyPosW.z * 2.15 - vBodyPosW.y * 2.65);
             float poreB = sin(vBodyPosW.x * 5.20 - vBodyPosW.z * 4.85) * sin(vBodyPosW.y * 5.60 + vBodyPosW.x * 3.10);
             float microGrain = (poreA * 0.55 + poreB * 0.45) * 0.018 * clamp(vSkinMix, 0.0, 1.0);
             vec3 albedoLin = skinToLin(clamp(albedoSrgb + vec3(microGrain), vec3(0.0), vec3(1.0)));

             // Soft physical wrap diffuse + pre-integrated warm dermal subsurface scattering (SSS)
             float ndlClamped = clamp(wNdotL, 0.0, 1.0);
             float wrapNdl = clamp((wNdotL + 0.34) / 1.34, 0.0, 1.0);
             float sssBand = exp(-pow((wNdotL + 0.06) / 0.36, 2.0)) * (1.0 - paintMask * 0.52);
             vec3 sssTint = skinToLin(mix(cMid, vec3(0.96, 0.64, 0.56), 0.42));

             // Extract shadow visibility softly from Three.js real 3D shadow map
             float directLumaPbr = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
             float diffLumaPbr = max(0.05, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
             float expectedDirPbr = max(0.0, wNdotL) * 0.68 * diffLumaPbr;
             float shadowVisPbr = 1.0;
             if (wNdotL > 0.08 && expectedDirPbr > 0.01) {
               shadowVisPbr = clamp(directLumaPbr / expectedDirPbr, 0.48, 1.0);
             }

             // Combine physical key diffuse, soft studio ambient/hemi bounce, and warm dermal SSS
             float keyTerm = mix(0.46, 1.04, mix(wrapNdl, ndlClamped, 0.42)) * mix(0.76, 1.0, shadowVisPbr);
             vec3 pbrLin = albedoLin * keyTerm + sssTint * albedoLin * sssBand * 0.19;

             // Real PBR skin oil specular + IBL environment reflections + peach-fuzz grazing sheen
             float fresnelPbr = pow(1.0 - clamp(dot(vn, vv), 0.0, 1.0), 3.4);
             float specWeight = mix(0.72, 0.34, clamp(vSkinMix, 0.0, 1.0)) * (1.0 + poreB * 0.16);
             pbrLin += reflectedLight.directSpecular * specWeight;
             pbrLin += reflectedLight.indirectSpecular * mix(0.42, 0.22, clamp(vSkinMix, 0.0, 1.0));
             pbrLin += mix(vec3(0.96, 0.91, 0.88), uRimColor, 0.18) * fresnelPbr * (0.06 + 0.08 * uRimStrength);

             gl_FragColor.rgb = pbrLin * 0.98;
           } else {
             vec3 srgbSkin;
             if (uStyleMode > 1.5) {
               // Anime cel shading matching 2D renderer
               vec3 celLit = mix(cMid, cLit, 0.84);
               vec3 celShd = mix(cTerm, cMid, 0.46);
               vec3 celDeep = mix(cShd, cTerm, 0.45);
               if (wNdotL >= 0.04) {
                 srgbSkin = mix(celShd, celLit, smoothstep(0.04, 0.16, wNdotL));
               } else if (wNdotL >= -0.45) {
                 srgbSkin = celShd;
               } else {
                 srgbSkin = mix(celDeep, celShd, smoothstep(-0.62, -0.42, wNdotL));
               }
             } else if (uStyleMode > 0.5) {
               // Humana wrapped shading matching 2D renderer
               float wrap = clamp((wNdotL + 0.55) / 1.55, 0.0, 1.0);
               vec3 warmShd = mix(cTerm, cMid, 0.35);
               vec3 coolShd = mix(cShd, cTerm, 0.30);
               if (wrap >= 0.55) {
                 srgbSkin = mix(cMid, cLit, (wrap - 0.55) / 0.45);
               } else if (wrap >= 0.25) {
                 srgbSkin = mix(warmShd, cMid, (wrap - 0.25) / 0.30);
               } else {
                 srgbSkin = mix(coolShd, warmShd, wrap / 0.25);
               }
             } else {
               // Fortiche 5-stop painterly ramp matching 2D renderer
               if (wNdotL >= 0.24) {
                 srgbSkin = mix(cMid, cLit, (wNdotL - 0.24) / 0.76);
               } else if (wNdotL >= -0.06) {
                 srgbSkin = mix(cTerm, cMid, (wNdotL + 0.06) / 0.30);
               } else if (wNdotL >= -0.42) {
                 srgbSkin = mix(cShd, cTerm, (wNdotL + 0.42) / 0.36);
               } else {
                 srgbSkin = mix(cDeep, cShd, (wNdotL + 1.0) / 0.58);
               }
             }

             if (uBounceStrength > 0.01 && ncz < 0.48 && wNdotL < 0.08) {
               float bw = smoothstep(0.48, 0.04, ncz) * smoothstep(0.08, -0.42, wNdotL) * uBounceStrength;
               srgbSkin = mix(srgbSkin, skinToSrgb(uSkinBounce), bw);
             }

             float accentShade = 0.52 + 0.52 * smoothstep(-0.35, 0.75, wNdotL);
             vec3 srgbAccent = skinToSrgb(vColor.rgb) * mix(1.0, accentShade, smoothstep(0.55, 0.15, vSkinMix));
             vec3 srgbFinal = mix(srgbAccent, srgbSkin, clamp(vSkinMix, 0.0, 1.0));
             if (uFacePaintMix > 0.01 && vHeadMask > 0.01) {
               vec4 fp = texture2D(uFacePaintTex, vFaceUv);
               float fpMix = clamp(fp.a * vHeadMask * uFacePaintMix, 0.0, 1.0);
               vec3 fpSrgb = skinToSrgb(fp.rgb);
               float paintLight = uFlatQuadMix > 0.5
                 ? mix(0.76, 1.07, smoothstep(-0.35, 0.55, wNdotL))
                 : mix(0.88, 1.03, smoothstep(-0.42, 0.72, wNdotL));
               srgbFinal = mix(srgbFinal, clamp(fpSrgb * paintLight, vec3(0.0), vec3(1.0)), fpMix);
             }
             vec3 linSkin = skinToLin(srgbFinal);

             // Preserve 3D cast shadows gently without washing out dark skin tones
             float directLuma = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
             float diffLuma = max(0.05, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
             float expectedDirect = max(0.0, wNdotL) * 0.68 * diffLuma;
             if (wNdotL > 0.08 && expectedDirect > 0.01) {
               float shadowVis = clamp(directLuma / expectedDirect, 0.35, 1.0);
               linSkin *= mix(0.78, 1.0, shadowVis);
             }

             // Subtle specular accent (richer on nail plates, micro-sheen on skin without milky veil)
             float specScale = mix(0.65, 0.10, clamp(vSkinMix, 0.0, 1.0));
             linSkin += reflectedLight.directSpecular * specScale;

             if (uRimStrength > 0.01) {
               float fresnel = pow(1.0 - clamp(dot(vn, vv), 0.0, 1.0), 2.8);
               float oppSide = smoothstep(0.35, -0.55, wNdotL);
               linSkin += uRimColor * fresnel * (0.28 + 0.72 * oppSide) * uRimStrength;
             }

             gl_FragColor.rgb = linSkin * 0.96;
           }
           #include <tonemapping_fragment>`
        );
    };

    // Crisp Distance-Scaled Inverted-Hull Ink Outline Shader
    // Suppresses outline extrusion inside recessed nail cavities/plates (aSkinMix < 0.75)
    // so micro-creases around nail beds never poke black lines through the front skin!
    this.outlineMat = new THREE.ShaderMaterial({
      uniforms: this.outlineUniforms,
      side: THREE.BackSide,
      depthWrite: true,
      vertexShader: `
        attribute float aSkinMix;
        uniform float uThickness;
        uniform float uCustomOutline;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float distScale = clamp(length(mvPos.xyz) / 920.0, 0.28, 1.65);
          float nailMask = mix(smoothstep(0.55, 0.85, aSkinMix), 0.78, uCustomOutline);
          vec3 extruded = position + normalize(normal) * (uThickness * distScale * nailMask);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
        }
      `,
    });

    // Wireframe Materials + slight polygonOffset on bodyMat so quad edges render crisply
    this.bodyMat.polygonOffset = true;
    this.bodyMat.polygonOffsetFactor = 1;
    this.bodyMat.polygonOffsetUnits = 1;

    this.bodyWireMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.44,
      depthTest: true,
    });
    this.nailCavWireMat = new THREE.LineBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.82,
      depthTest: true,
    });
    this.nailPlateWireMat = new THREE.LineBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.78,
      depthTest: true,
    });

    // Cloth Materials (PBR Linen/Cotton with soft sheen + weave texture + GPU polygonOffset)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.clothWeaveTex = createLinenWeaveTexture(maxAniso);

    this.clothUpperMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2ebe0,
      map: this.clothWeaveTex,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.5,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.clothLowerOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2ebe0,
      map: this.clothWeaveTex,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.5,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.clothLowerInnerMat = new THREE.MeshStandardMaterial({
      color: 0x6c6662,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.25,
      side: THREE.BackSide,
    });

    this.clothWireMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.58,
      depthTest: true,
    });

    // Shorts Materials (Diagonal Denim/Twill PBR + tailored per-vertex shading & stitching)
    this.shortsTwillTex = createDenimTwillTexture(maxAniso);
    this.shortsOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.shortsTwillTex,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(0xdbeafe),
      envMapIntensity: 0.45,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.shortsInnerMat = new THREE.MeshStandardMaterial({
      color: 0x1c283a,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.BackSide,
    });
    this.shortsWireMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.55,
      depthTest: true,
    });

    // Procedural Astral Cape Materials (double-sided velvet/linen outer with gold trim + celestial inner lining)
    this.capeOuterMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.clothWeaveTex,
      roughness: 0.76,
      metalness: 0.08,
      sheen: 0.52,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xc7d2fe),
      envMapIntensity: 0.55,
      side: THREE.FrontSide,
    });
    this.capeInnerMat = new THREE.MeshStandardMaterial({
      color: 0x4b3882,
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: 0.35,
      side: THREE.BackSide,
    });
    this.capeWireMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.52,
      depthTest: true,
    });

    // Adaptive Mage Outfit Materials (velvety fabric, contrasting linings, antique metal, leather/wood, luminous crystal)
    this.mageFabricMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.clothWeaveTex,
      roughness: 0.80,
      metalness: 0.0,
      sheen: 0.48,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xe9d5ff),
      envMapIntensity: 0.52,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.mageInnerMat = new THREE.MeshStandardMaterial({
      color: 0x222a5c,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.28,
      side: THREE.BackSide,
    });
    this.magePettiInnerMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0f2,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.30,
      side: THREE.BackSide,
    });
    this.mageMetalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.82,
      envMapIntensity: 0.95,
      side: THREE.FrontSide,
    });
    this.mageLeatherWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.45,
      side: THREE.FrontSide,
    });
    this.mageCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.15,
      emissive: new THREE.Color(0x5e6cf2),
      emissiveIntensity: 0.36,
      side: THREE.FrontSide,
    });
    this.mageWireMat = new THREE.LineBasicMaterial({
      color: 0xc4b5fd,
      transparent: true,
      opacity: 0.48,
      depthTest: true,
    });

    // Hand-Painted Gouache / Arcane / Spider-Verse Hair ShaderMaterial
    // Uses Unified Head-Dome Normals + 4-stop artist color ramp + 512x512 straight & curly/spray brush atlases
    // (Eliminates 3D clay/plastic shading completely!)
    this.hairAtlasTex = createPaintedHairCardAtlas(maxAniso);
    this.hairAfroAtlasTex = createPaintedAfroBrushAtlas(maxAniso);
    this.chanel2kHairPbr3d = new Chanel2KHairPbr3D(maxAniso);
    this.scene.add(this.chanel2kHairPbr3d.scalpMesh);
    this.scene.add(this.chanel2kHairPbr3d.volumeMesh);
    this.scene.add(this.chanel2kHairPbr3d.mesh);
    this.scene.add(this.chanel2kHairPbr3d.wispyMesh);
    this.scene.add(this.chanel2kHairPbr3d.wireLines);
    this.hairUniforms = {
      uAtlas: { value: this.hairAtlasTex },
      uAfroAtlas: { value: this.hairAfroAtlasTex },
      uKeyDir: { value: new THREE.Vector3(-0.5, 0.56, 0.66).normalize() },
      uDeep: { value: new THREE.Color(0x160d0e) },
      uShd: { value: new THREE.Color(0x2c1a16) },
      uMid: { value: new THREE.Color(0x4e3125) },
      uLit: { value: new THREE.Color(0x84563e) },
      uSpecColor: { value: new THREE.Color(0xecc2a2) },
      uTieColor: { value: new THREE.Color(0xba545c) },
      uRimColor: { value: new THREE.Color(0x54ecd8) },
      uRimStrength: { value: 0.42 },
      uInkColor: { value: new THREE.Color(0x1e0e18) },
      uShowInk: { value: 1.0 },
      uAnimeMix: { value: 0.0 },
    };
    this.hairMat = new THREE.ShaderMaterial({
      uniforms: this.hairUniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float aShade;
        attribute float aHalo;
        attribute float aCardType;
        varying vec2 vUv;
        varying float vShade;
        varying float vHalo;
        varying float vCardType;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vShade = aShade;
          vHalo = aHalo;
          vCardType = aCardType;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform sampler2D uAfroAtlas;
        uniform vec3 uKeyDir;
        uniform vec3 uDeep;
        uniform vec3 uShd;
        uniform vec3 uMid;
        uniform vec3 uLit;
        uniform vec3 uSpecColor;
        uniform vec3 uTieColor;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform vec3 uInkColor;
        uniform float uShowInk;
        uniform float uAnimeMix;
        varying vec2 vUv;
        varying float vShade;
        varying float vHalo;
        varying float vCardType;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNorm);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uKeyDir);
          float ndl = dot(N, L);
          float ndv = abs(dot(N, V));

          // Case 2: Solid painted fabric hair tie (ponytail)
          if (vCardType > 1.5 && vCardType < 2.5) {
            float tieLit = smoothstep(-0.35, 0.65, ndl);
            vec3 tieCol = uTieColor * (0.52 + 0.56 * tieLit) * vShade;
            if (uShowInk > 0.5) {
              float tEdge = smoothstep(0.32, 0.14, ndv);
              tieCol = mix(tieCol, uInkColor, tEdge * 0.72);
            }
            gl_FragColor = vec4(tieCol, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }

          float brushTone = 0.55;
          float specStreak = 0.65;
          float inkCrease = 0.0;
          float tipInk = 0.0;
          bool isAfro = vCardType > 2.5;

          if (vCardType < 0.5) {
            // Case 0: Painted Scalp Base with lush broad brushwork + clean soft hairline
            float ang = vUv.x * 6.2831853;
            float stroke =
              0.52 +
              0.18 * sin(ang * 10.0 + vUv.y * 3.0) +
              0.12 * cos(ang * 21.0 - vUv.y * 4.5);
            brushTone = clamp(stroke, 0.28, 0.88);
            specStreak = 0.58 + 0.42 * smoothstep(0.35, 0.82, stroke);
            inkCrease = smoothstep(0.38, 0.20, stroke) * 0.22;

            float hairlineWave = 0.96 + 0.018 * sin(ang * 9.0) + 0.010 * cos(ang * 17.0);
            if (vUv.y > hairlineWave) discard;
            tipInk = smoothstep(hairlineWave - 0.03, hairlineWave, vUv.y) * 0.25;
          } else if (vCardType < 1.5) {
            // Case 1: 512x512 Hand-Painted Straight/Wavy Brush Card
            vec4 tex = texture2D(uAtlas, vUv);
            float alpha = tex.a;
            if (alpha < 0.36) discard;

            brushTone = tex.r;
            specStreak = tex.g;
            float rootBlend = smoothstep(0.02, 0.20, vUv.y);
            inkCrease = tex.b * rootBlend;
            tipInk = smoothstep(0.56, 0.36, alpha) * 0.65 * smoothstep(0.08, 0.26, vUv.y);
          } else if (vCardType < 3.5) {
            // Case 3: Afro Cloud Core painted with procedural sponge-coil & spray-stipple dabs
            float ang = vUv.x * 6.2831853;
            float sx = sin(ang) * sin(vUv.y * 2.5);
            float sz = cos(ang) * sin(vUv.y * 2.5);
            float sy = cos(vUv.y * 2.5);
            float coil1 = sin(sx * 24.0 + cos(sy * 22.0) * 1.7) * cos(sz * 24.0 + sin(sx * 19.0) * 1.5);
            float coil2 = sin((sx + sy) * 38.0 - sz * 29.0) * cos((sz - sy) * 34.0 + sx * 27.0);
            float spray = sin(sx * 64.0 + sy * 53.0) * sin(sz * 61.0 - sx * 49.0);
            float dab = 0.46 + 0.28 * coil1 + 0.16 * coil2 + 0.10 * spray;
            brushTone = clamp(dab, 0.12, 0.94);
            specStreak = smoothstep(0.46, 0.88, dab);
            inkCrease = smoothstep(0.36, 0.14, dab) * 0.64;

            // Organic curly scalloped hairline right around forehead/temples/nape
            float curlLine = 0.96 + 0.018 * sin(ang * 28.0) + 0.011 * cos(ang * 49.0);
            if (vUv.y > curlLine) discard;
            tipInk = smoothstep(curlLine - 0.032, curlLine, vUv.y) * 0.44;
          } else {
            // Case 4: 512x512 Hand-Painted Curly/Afro Brush & Spray Puff Card
            vec4 tex = texture2D(uAfroAtlas, vUv);
            float alpha = tex.a;
            if (alpha < 0.30) discard;

            brushTone = tex.r;
            specStreak = tex.g;
            inkCrease = tex.b;
            // Delicate curly illustrated border ink along coil loops & spray wisps
            tipInk = smoothstep(0.54, 0.30, alpha) * 0.60;
          }

          // Unified Painterly Gouache / Arcane Value Mapping (zero plastic/clay 3D look!)
          float lit01 = clamp(ndl * 0.52 + 0.52, 0.0, 1.0);
          float brushWeight = isAfro ? 0.52 : 0.30;
          float paintedVal = lit01 * (isAfro ? 0.66 : 0.74) + (brushTone - 0.5) * brushWeight + (vShade - 0.90) * 0.50;
          paintedVal = clamp(paintedVal, 0.0, 1.0);

          // Softly stepped painterly bands (broader brushwork in Fortiche, crisper cel in Anime)
          float s1 = smoothstep(0.14, mix(0.34, 0.20, uAnimeMix), paintedVal);
          float s2 = smoothstep(0.38, mix(0.62, 0.46, uAnimeMix), paintedVal);
          float s3 = smoothstep(0.64, mix(0.86, 0.72, uAnimeMix), paintedVal);

          vec3 col = mix(uDeep, uShd, s1);
          col = mix(col, uMid, s2);
          col = mix(col, uLit, s3);

          // Hand-drawn inner coil / lock separation lines (richer depth so light Platinado curls pop crisply!)
          col = mix(col, uDeep * (isAfro ? 0.62 : 0.72), inkCrease * (isAfro ? 0.68 : 0.42));

          // Painted flat-brush Arcane / Anime highlight (curved crown ribbon for straight, sparkly coil crests for afro)
          vec3 H = normalize(L + V);
          float specAlign = pow(clamp(dot(N, H), 0.0, 1.0), mix(4.0, 8.0, uAnimeMix));
          float litHemisphere = smoothstep(-0.22, 0.26, ndl);
          float rawHalo = vHalo * specStreak * (0.50 + 0.50 * specAlign) * litHemisphere;
          float paintedHalo = smoothstep(isAfro ? 0.28 : 0.22, mix(0.54, 0.34, uAnimeMix), rawHalo);
          col = mix(col, uSpecColor, paintedHalo * mix(isAfro ? 0.38 : 0.55, isAfro ? 0.48 : 0.68, uAnimeMix));

          // Studio silhouette rim light (backlit opposing edge catches outer afro curls delicately!)
          if (uRimStrength > 0.01) {
            float fresnel = pow(1.0 - ndv, isAfro ? 3.4 : 2.8);
            float oppSide = smoothstep(0.30, -0.50, ndl);
            col += uRimColor * fresnel * (0.24 + 0.76 * oppSide) * uRimStrength * (isAfro ? 0.65 : 1.0);
          }

          // Delicate 2D-illustration ink contour ONLY on outer dome silhouette & curly/feathered tips
          if (uShowInk > 0.5) {
            float domeSilhouette = smoothstep(0.26, 0.09, ndv) * (isAfro ? 0.36 : 0.62);
            float inkAmt = clamp(max(domeSilhouette, tipInk * (isAfro ? 0.62 : 0.55)), 0.0, 0.78);
            col = mix(col, uInkColor, inkAmt);
          }

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.hairWireMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.56,
      depthTest: true,
    });

    // Conformal Glued Wig-Skin Scalp Cap ShaderMaterial (hugs skull at +0.08..0.28u with feathered hairline melt!)
    this.scalpMat = new THREE.ShaderMaterial({
      uniforms: this.hairUniforms,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: `
        attribute float aAlpha;
        attribute float aTone;
        varying float vAlpha;
        varying float vTone;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;
        void main() {
          vAlpha = aAlpha;
          vTone = aTone;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uKeyDir;
        uniform vec3 uDeep;
        uniform vec3 uShd;
        uniform vec3 uMid;
        uniform vec3 uLit;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        varying float vAlpha;
        varying float vTone;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;
        void main() {
          if (vAlpha < 0.05) discard;
          vec3 N = normalize(vWorldNorm);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uKeyDir);
          float ndl = dot(N, L);
          float wrapLit = clamp(ndl * 0.44 + 0.54, 0.0, 1.0);
          // Subtle radial strand grain flowing down from crown so the wig cap reads like painted hair
          float az = atan(N.x, N.z);
          float strandGrain = 0.5 + 0.5 * sin(az * 34.0 + N.y * 6.0) * cos(az * 17.0 - N.y * 4.0);
          vec3 rootCol = mix(uDeep * 0.85, uShd, 0.35 + 0.50 * vTone);
          vec3 crownCol = mix(uShd, mix(uMid, uLit, 0.18 + strandGrain * 0.14), wrapLit);
          vec3 col = mix(rootCol, crownCol, 0.25 + 0.72 * vTone);
          if (uRimStrength > 0.01) {
            float fresnel = pow(1.0 - abs(dot(N, V)), 3.2);
            float oppSide = smoothstep(0.32, -0.45, ndl);
            col += uRimColor * fresnel * (0.20 + 0.65 * oppSide) * uRimStrength * 0.42;
          }
          gl_FragColor = vec4(col, smoothstep(0.05, 0.92, vAlpha));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.scalpWireMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.46,
      depthTest: true,
    });

    // 3D Magnetic Anchor Pins (InstancedMesh)
    this.pinGeo = new THREE.SphereGeometry(2.3, 14, 10);
    this.pinRingGeo = new THREE.SphereGeometry(3.05, 14, 10);
    this.pinMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pinRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.BackSide,
    });
    const maxPins = 24;
    this.pinMesh = new THREE.InstancedMesh(this.pinGeo, this.pinMat, maxPins);
    this.pinRingMesh = new THREE.InstancedMesh(this.pinRingGeo, this.pinRingMat, maxPins);
    for (let i = 0; i < maxPins; i++) {
      this.pinMesh.setColorAt(i, _tmpColor.setHex(0x38bdf8));
    }
    if (this.pinMesh.instanceColor) this.pinMesh.instanceColor.needsUpdate = true;
    this.pinMesh.count = 0;
    this.pinRingMesh.count = 0;
    this.pinMesh.frustumCulled = false;
    this.pinRingMesh.frustumCulled = false;
    this.pinMesh.renderOrder = 20;
    this.pinRingMesh.renderOrder = 19;
    this.scene.add(this.pinRingMesh);
    this.scene.add(this.pinMesh);

    // 3D Symmetry Guides Group
    this.guidesGroup = new THREE.Group();
    this.guideCenterMat = new THREE.LineDashedMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.65,
      dashSize: 6,
      gapSize: 5,
    });
    this.guideHorizMat = new THREE.LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.34,
    });
    const centerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 185, 0),
      new THREE.Vector3(0, -415, 0),
    ]);
    const centerLine = new THREE.Line(centerGeo, this.guideCenterMat);
    centerLine.computeLineDistances();
    this.guidesGroup.add(centerLine);

    const landmarks = [138, 60, 26, -35, -95, -245];
    const hPts: number[] = [];
    for (let i = 0; i < landmarks.length; i++) {
      hPts.push(-72, landmarks[i], 0, 72, landmarks[i], 0);
    }
    const horizGeo = new THREE.BufferGeometry();
    horizGeo.setAttribute('position', new THREE.Float32BufferAttribute(hPts, 3));
    this.guidesGroup.add(new THREE.LineSegments(horizGeo, this.guideHorizMat));
    this.guidesGroup.visible = false;
    this.scene.add(this.guidesGroup);

    // 3D X-Ray Armature Skeleton ("Palito no meio" + Limbs + Floating Hat Bone)
    this.rigSkeletonGroup = new THREE.Group();
    this.rigSkeletonGroup.renderOrder = 35;
    this.rigBoneGeo = new THREE.CylinderGeometry(0.62, 1.05, 1, 8, 1, false);
    this.rigJointGeo = new THREE.SphereGeometry(1, 10, 8);
    const makeRigMat = (hex: number, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
      });

    this.rigSpineMat = makeRigMat(0x22d3ee, 0.92);
    this.rigBridgeMat = makeRigMat(0x5eead4, 0.78);
    this.rigLeftMat = makeRigMat(0x38bdf8, 0.86);
    this.rigRightMat = makeRigMat(0xfb923c, 0.86);
    this.rigJointGoldMat = makeRigMat(0xfacc15, 0.98);
    this.rigJointCyanMat = makeRigMat(0x22d3ee, 0.96);
    this.rigJointLeftMat = makeRigMat(0x38bdf8, 0.95);
    this.rigJointRightMat = makeRigMat(0xfb923c, 0.95);
    this.rigHatMat = makeRigMat(0xf472b6, 0.95);
    this.rigStaffMat = makeRigMat(0xc084fc, 0.90);
    this.rigJointStaffMat = makeRigMat(0xfbbf24, 0.98);

    const mkBone = (mat: THREE.Material) => {
      const m = new THREE.Mesh(this.rigBoneGeo, mat);
      m.renderOrder = 35;
      m.frustumCulled = false;
      this.rigSkeletonGroup.add(m);
      return m;
    };
    const mkJoint = (mat: THREE.Material) => {
      const m = new THREE.Mesh(this.rigJointGeo, mat);
      m.renderOrder = 36;
      m.frustumCulled = false;
      this.rigSkeletonGroup.add(m);
      return m;
    };

    this.boneSpinePW = mkBone(this.rigSpineMat);
    this.boneSpineWC = mkBone(this.rigSpineMat);
    this.boneSpineCN = mkBone(this.rigSpineMat);
    this.boneSpineNH = mkBone(this.rigSpineMat);
    this.boneSpineHT = mkBone(this.rigSpineMat);

    this.boneClavL = mkBone(this.rigBridgeMat);
    this.boneClavR = mkBone(this.rigBridgeMat);
    this.boneHipBridgeL = mkBone(this.rigBridgeMat);
    this.boneHipBridgeR = mkBone(this.rigBridgeMat);

    this.boneUpperArmL = mkBone(this.rigLeftMat);
    this.boneForearmL = mkBone(this.rigLeftMat);
    this.boneHandL = mkBone(this.rigLeftMat);
    this.boneUpperArmR = mkBone(this.rigRightMat);
    this.boneForearmR = mkBone(this.rigRightMat);
    this.boneHandR = mkBone(this.rigRightMat);

    this.boneThighL = mkBone(this.rigLeftMat);
    this.boneShinL = mkBone(this.rigLeftMat);
    this.boneFootL = mkBone(this.rigLeftMat);
    this.boneThighR = mkBone(this.rigRightMat);
    this.boneShinR = mkBone(this.rigRightMat);
    this.boneFootR = mkBone(this.rigRightMat);

    this.boneStaffLower = mkBone(this.rigStaffMat);
    this.boneStaffUpper = mkBone(this.rigStaffMat);

    this.fingerBonesL = Array.from({ length: 5 }, () => ({
      meta: mkBone(this.rigLeftMat),
      prox: mkBone(this.rigLeftMat),
      dist: mkBone(this.rigLeftMat),
    }));
    this.fingerBonesR = Array.from({ length: 5 }, () => ({
      meta: mkBone(this.rigRightMat),
      prox: mkBone(this.rigRightMat),
      dist: mkBone(this.rigRightMat),
    }));
    this.fingerJointsL = Array.from({ length: 5 }, () => ({
      mcp: mkJoint(this.rigJointLeftMat),
      pip: mkJoint(this.rigJointLeftMat),
      tip: mkJoint(this.rigJointCyanMat),
    }));
    this.fingerJointsR = Array.from({ length: 5 }, () => ({
      mcp: mkJoint(this.rigJointRightMat),
      pip: mkJoint(this.rigJointRightMat),
      tip: mkJoint(this.rigJointGoldMat),
    }));

    this.jointPelvis = mkJoint(this.rigJointGoldMat);
    this.jointWaist = mkJoint(this.rigJointCyanMat);
    this.jointChest = mkJoint(this.rigJointGoldMat);
    this.jointNeck = mkJoint(this.rigJointCyanMat);
    this.jointHead = mkJoint(this.rigJointGoldMat);
    this.jointHeadTop = mkJoint(this.rigJointCyanMat);

    this.jointShL = mkJoint(this.rigJointLeftMat);
    this.jointElL = mkJoint(this.rigJointLeftMat);
    this.jointWrL = mkJoint(this.rigJointLeftMat);
    this.jointHandL = mkJoint(this.rigJointLeftMat);
    this.jointShR = mkJoint(this.rigJointRightMat);
    this.jointElR = mkJoint(this.rigJointRightMat);
    this.jointWrR = mkJoint(this.rigJointRightMat);
    this.jointHandR = mkJoint(this.rigJointRightMat);

    this.jointHipL = mkJoint(this.rigJointLeftMat);
    this.jointKneeL = mkJoint(this.rigJointLeftMat);
    this.jointAnkleL = mkJoint(this.rigJointLeftMat);
    this.jointToeL = mkJoint(this.rigJointLeftMat);
    this.jointHipR = mkJoint(this.rigJointRightMat);
    this.jointKneeR = mkJoint(this.rigJointRightMat);
    this.jointAnkleR = mkJoint(this.rigJointRightMat);
    this.jointToeR = mkJoint(this.rigJointRightMat);

    this.jointHatPivot = mkJoint(this.rigHatMat);
    this.jointStaffBase = mkJoint(this.rigStaffMat);
    this.jointStaffGrip = mkJoint(this.rigJointStaffMat);
    this.jointStaffTop = mkJoint(this.rigStaffMat);

    this.rigHatTetherGeo = new THREE.BufferGeometry();
    this.rigHatTetherGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(6), 3)
    );
    this.rigHatTetherMat = new THREE.LineDashedMaterial({
      color: 0xf472b6,
      transparent: true,
      opacity: 0.85,
      dashSize: 5,
      gapSize: 4,
      depthTest: false,
      depthWrite: false,
    });
    this.rigHatTetherLine = new THREE.Line(this.rigHatTetherGeo, this.rigHatTetherMat);
    this.rigHatTetherLine.renderOrder = 34;
    this.rigHatTetherLine.frustumCulled = false;
    this.rigSkeletonGroup.add(this.rigHatTetherLine);

    this.rigSkeletonGroup.visible = false;
    this.scene.add(this.rigSkeletonGroup);
  }

  public setSize(w: number, h: number) {
    const cw = Math.max(1, Math.round(w));
    const ch = Math.max(1, Math.round(h));
    if (cw === this.width && ch === this.height) return;
    this.width = cw;
    this.height = ch;
    this.renderer.setSize(cw, ch, false);
  }

  /**
   * Software-WebGL GPU fence pacing (prevents main thread starvation on SwiftShader/llvmpipe).
   */
  public afterDraw(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(cb, 80);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        window.setTimeout(cb, 75);
      }
    };
    return window.setTimeout(poll, 5);
  }

  private parkOrDisposeActiveBodyMeshes() {
    if (this.bodyShellRef && this.bodyGpuCache.has(this.bodyShellRef)) {
      const cached = this.bodyGpuCache.get(this.bodyShellRef)!;
      cached.lastIsolationPart = this.lastIsolationPart;
      cached.lastColorSig = this.lastColorSig;
      cached.bodyMesh.visible = false;
      cached.bodyOutlineMesh.visible = false;
      cached.bodyWireLines.visible = false;
      cached.nailCavWireLines.visible = false;
      cached.nailPlateWireLines.visible = false;
      this.bodyMesh = null;
      this.bodyOutlineMesh = null;
      this.bodyWireLines = null;
      this.nailCavWireLines = null;
      this.nailPlateWireLines = null;
      this.bodyGeo = null;
      this.bodyPosAttr = null;
      this.bodyNormAttr = null;
      this.bodyColorAttr = null;
      this.bodySkinMixAttr = null;
      return;
    }

    if (this.bodyMesh) {
      this.scene.remove(this.bodyMesh);
      this.bodyMesh = null;
    }
    if (this.bodyOutlineMesh) {
      this.scene.remove(this.bodyOutlineMesh);
      this.bodyOutlineMesh = null;
    }
    if (this.bodyWireLines) {
      this.scene.remove(this.bodyWireLines);
      this.bodyWireLines.geometry.dispose();
      this.bodyWireLines = null;
    }
    if (this.nailCavWireLines) {
      this.scene.remove(this.nailCavWireLines);
      this.nailCavWireLines.geometry.dispose();
      this.nailCavWireLines = null;
    }
    if (this.nailPlateWireLines) {
      this.scene.remove(this.nailPlateWireLines);
      this.nailPlateWireLines.geometry.dispose();
      this.nailPlateWireLines = null;
    }
    if (this.wingMesh) {
      this.scene.remove(this.wingMesh);
      this.wingMesh = null;
    }
    if (this.wingGeo) {
      this.wingGeo.dispose();
      this.wingGeo = null;
    }
    if (this.bodyGeo) {
      this.bodyGeo.dispose();
      this.bodyGeo = null;
    }
    if (this.texturedMesh) {
      this.scene.remove(this.texturedMesh);
      this.texturedMesh = null;
    }
    if (this.texturedOutlineMesh) {
      this.scene.remove(this.texturedOutlineMesh);
      this.texturedOutlineMesh = null;
    }
    if (this.texturedOpaqueOutlineGeo) {
      this.texturedOpaqueOutlineGeo.dispose();
      this.texturedOpaqueOutlineGeo = null;
    }
    if (this.texturedGeo) {
      this.texturedGeo.dispose();
      this.texturedGeo = null;
    }
    this.texturedPosAttr = null;
    this.texturedNormAttr = null;
    for (let i = 0; i < this.texturedMaterials.length; i++) {
      this.texturedMaterials[i].dispose();
    }
    this.texturedMaterials = [];
    for (let i = 0; i < this.texturedTextures.length; i++) {
      this.texturedTextures[i].dispose();
    }
    this.texturedTextures = [];
  }

  private disposeBodyMeshes() {
    this.parkOrDisposeActiveBodyMeshes();
    this.bodyGpuCache.forEach((cached) => {
      this.scene.remove(cached.bodyMesh);
      this.scene.remove(cached.bodyOutlineMesh);
      this.scene.remove(cached.bodyWireLines);
      this.scene.remove(cached.nailCavWireLines);
      this.scene.remove(cached.nailPlateWireLines);
      cached.bodyWireLines.geometry.dispose();
      cached.nailCavWireLines.geometry.dispose();
      cached.nailPlateWireLines.geometry.dispose();
      cached.bodyGeo.dispose();
    });
    this.bodyGpuCache.clear();
  }

  private ensureBodyGeometry(shell: MeshShell) {
    if (this.bodyShellRef === shell && (this.bodyGeo || this.texturedGeo)) return;
    this.parkOrDisposeActiveBodyMeshes();
    this.bodyShellRef = shell;

    const cached = this.bodyGpuCache.get(shell);
    if (cached) {
      this.bodyGeo = cached.bodyGeo;
      this.bodyPosAttr = cached.bodyPosAttr;
      this.bodyNormAttr = cached.bodyNormAttr;
      this.bodyColorAttr = cached.bodyColorAttr;
      this.bodySkinMixAttr = cached.bodySkinMixAttr;
      this.bodyMesh = cached.bodyMesh;
      this.bodyOutlineMesh = cached.bodyOutlineMesh;
      this.bodyWireLines = cached.bodyWireLines;
      this.nailCavWireLines = cached.nailCavWireLines;
      this.nailPlateWireLines = cached.nailPlateWireLines;
      this.bodyPartIndices = cached.bodyPartIndices;
      this.bodyPartWireIndices = cached.bodyPartWireIndices;
      this.nailCavBySide = cached.nailCavBySide;
      this.nailPlateBySide = cached.nailPlateBySide;
      this.bodyVertNailTag = cached.bodyVertNailTag;
      this.bodyVertLipTag = cached.bodyVertLipTag;
      this.lastIsolationPart = cached.lastIsolationPart;
      this.lastColorSig = cached.lastColorSig;
      return;
    }

    this.lastColorSig = '';

    if (shell.texturedAsset) {
      const asset = shell.texturedAsset;
      const V = shell.verts.length;
      const posArr = new Float32Array(V * 3);
      const normArr = new Float32Array(V * 3);
      for (let i = 0; i < V; i++) {
        const i3 = i * 3;
        const v = shell.verts[i];
        posArr[i3] = v.x;
        posArr[i3 + 1] = v.y;
        posArr[i3 + 2] = v.z;
        normArr[i3] = shell.vNorms[i3];
        normArr[i3 + 1] = shell.vNorms[i3 + 1];
        normArr[i3 + 2] = shell.vNorms[i3 + 2];
      }

      const triIndices: number[] = [];
      const wireEdges: number[] = [];
      for (let fi = 0; fi < shell.faces.length; fi++) {
        const fv = shell.faces[fi].v;
        for (let k = 1; k < fv.length - 1; k++) {
          triIndices.push(fv[0], fv[k], fv[k + 1]);
        }
        for (let k = 0; k < fv.length; k++) {
          const a = fv[k];
          const b = fv[(k + 1) % fv.length];
          if (a < b) wireEdges.push(a, b);
        }
      }

      this.texturedPosAttr = new THREE.BufferAttribute(posArr, 3);
      this.texturedPosAttr.setUsage(THREE.DynamicDrawUsage);
      this.texturedNormAttr = new THREE.BufferAttribute(normArr, 3);
      this.texturedNormAttr.setUsage(THREE.DynamicDrawUsage);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', this.texturedPosAttr);
      geo.setAttribute('normal', this.texturedNormAttr);
      const uvBuf =
        asset.uvs && asset.uvs.length === V * 2 ? asset.uvs : new Float32Array(V * 2);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvBuf, 2));

      const hasVertexColors = Boolean(
        asset.vertexColors && asset.vertexColors.length >= V * 3
      );
      if (hasVertexColors && asset.vertexColors) {
        const colLinear = new Float32Array(V * 3);
        const tmp = _tmpColor2;
        for (let i = 0; i < V; i++) {
          const i3 = i * 3;
          tmp.setRGB(
            asset.vertexColors[i3],
            asset.vertexColors[i3 + 1],
            asset.vertexColors[i3 + 2],
            THREE.SRGBColorSpace
          );
          colLinear[i3] = tmp.r;
          colLinear[i3 + 1] = tmp.g;
          colLinear[i3 + 2] = tmp.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colLinear, 3));
      }

      geo.setIndex(triIndices);

      const maxAniso = Math.min(8, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
      const mapWrap = (w?: number): THREE.Wrapping => {
        if (w === 33071) return THREE.ClampToEdgeWrapping;
        if (w === 33648) return THREE.MirroredRepeatWrapping;
        return THREE.RepeatWrapping;
      };

      const isMagaAstral = asset.materials.some((m) => m.name === 'maga_face_tex');
      const decodedTextures: THREE.Texture[] = [];
      for (let ti = 0; ti < asset.textures.length; ti++) {
        if (isMagaAstral && ti === 1) {
          const entry = asset.textures[ti];
          const { canvas } = updateMagaAstralExpressionCanvas(DEFAULT_FACE_POSE, 0);
          const liveTex = new THREE.CanvasTexture(canvas);
          const isNearest = entry.magFilter === 9728;
          liveTex.flipY = false;
          liveTex.colorSpace = THREE.SRGBColorSpace;
          liveTex.magFilter = isNearest ? THREE.NearestFilter : THREE.LinearFilter;
          liveTex.minFilter = isNearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
          liveTex.generateMipmaps = !isNearest;
          liveTex.wrapS = mapWrap(entry.wrapS);
          liveTex.wrapT = mapWrap(entry.wrapT);
          liveTex.anisotropy = isNearest ? 1 : maxAniso;
          const baseImg = new Image();
          baseImg.onload = () => {
            if (this.disposed) return;
            setMagaAstralBaseImage(baseImg);
            liveTex.needsUpdate = true;
            this.onAssetLoaded?.();
          };
          baseImg.src = entry.dataUri;
          decodedTextures.push(liveTex);
          continue;
        }
        const entry = asset.textures[ti];
        const img = new Image();
        const tex = new THREE.Texture(img);
        const isNearest = entry.magFilter === 9728;
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = isNearest ? THREE.NearestFilter : THREE.LinearFilter;
        tex.minFilter = isNearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = !isNearest;
        tex.wrapS = mapWrap(entry.wrapS);
        tex.wrapT = mapWrap(entry.wrapT);
        tex.anisotropy = isNearest ? 1 : maxAniso;
        img.onload = () => {
          if (this.disposed) return;
          tex.needsUpdate = true;
          this.onAssetLoaded?.();
        };
        img.src = entry.dataUri;
        decodedTextures.push(tex);
      }
      this.texturedTextures = decodedTextures;

      const matDefs =
        asset.materials.length > 0
          ? asset.materials
          : [
              {
                name: 'Default',
                baseColorFactor: [0.92, 0.9, 0.88, 1] as [number, number, number, number],
                textureIndex: -1,
                alphaMode: 'OPAQUE' as const,
                alphaCutoff: 0.5,
                doubleSided: false,
                roughnessFactor: 0.72,
                metalnessFactor: 0.0,
              },
            ];

      const mats: THREE.Material[] = [];
      const matIsOpaqueForOutline: boolean[] = [];
      for (let mi = 0; mi < matDefs.length; mi++) {
        const m = matDefs[mi];
        const bcf = m.baseColorFactor;
        const ef = m.emissiveFactor ?? [0, 0, 0];
        const emTex =
          m.emissiveTextureIndex !== undefined &&
          m.emissiveTextureIndex >= 0 &&
          m.emissiveTextureIndex < decodedTextures.length
            ? decodedTextures[m.emissiveTextureIndex]
            : null;
        let mapTex =
          m.textureIndex >= 0 && m.textureIndex < decodedTextures.length
            ? decodedTextures[m.textureIndex]
            : null;

        // Many Blender / Blockbench exports store unlit alpha-masked textures in emissiveMap
        // with baseColorFactor = [0, 0, 0, 1] and textureIndex = -1. Promote emTex to mapTex
        // so its RGBA alpha channel properly clips transparent cutouts (e.g. staff wings)!
        const isEmissiveBackedUnlit =
          !mapTex &&
          Boolean(emTex) &&
          bcf[0] + bcf[1] + bcf[2] < 0.02 &&
          ef[0] + ef[1] + ef[2] > 0.1;
        if (isEmissiveBackedUnlit && emTex) {
          mapTex = emTex;
        }

        const baseCol = isEmissiveBackedUnlit
          ? new THREE.Color().setRGB(ef[0], ef[1], ef[2], THREE.SRGBColorSpace)
          : new THREE.Color().setRGB(bcf[0], bcf[1], bcf[2], THREE.SRGBColorSpace);
        const alpha = bcf[3] ?? 1;
        const side = m.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
        const isMask = m.alphaMode === 'MASK' || isEmissiveBackedUnlit;
        const isBlend = !isMask && (m.alphaMode === 'BLEND' || alpha < 0.995);
        const alphaTest = isMask ? Math.max(0.05, m.alphaCutoff ?? 0.5) : isBlend ? 0.01 : 0;
        matIsOpaqueForOutline.push(!isMask && !isBlend);

        const isFaceUnlit = /nonshadow|hilight|_eyes/i.test(m.name || '');
        if (m.unlit || isEmissiveBackedUnlit || isFaceUnlit) {
          mats.push(
            new THREE.MeshBasicMaterial({
              color: baseCol,
              map: mapTex,
              opacity: alpha,
              transparent: isBlend,
              alphaTest,
              depthWrite: !isBlend,
              side,
              vertexColors: hasVertexColors,
              toneMapped: false,
            })
          );
        } else {
          const emCol = new THREE.Color().setRGB(ef[0], ef[1], ef[2], THREE.SRGBColorSpace);
          const hasEmissive = Boolean(emTex) || ef[0] + ef[1] + ef[2] > 0.001;
          mats.push(
            new THREE.MeshStandardMaterial({
              color: baseCol,
              map: mapTex,
              emissive: emCol,
              emissiveMap: emTex,
              emissiveIntensity: hasEmissive ? 1.0 : 0.0,
              opacity: alpha,
              transparent: isBlend,
              alphaTest,
              depthWrite: !isBlend,
              roughness: Math.max(0.28, Math.min(1.0, m.roughnessFactor ?? 0.72)),
              metalness: Math.max(0.0, Math.min(1.0, m.metalnessFactor ?? 0.0)),
              envMapIntensity: 0.62,
              side,
              vertexColors: hasVertexColors,
              flatShading: !this.lastSmoothSkin,
            })
          );
        }
      }
      this.texturedMaterials = mats;

      const groups =
        asset.groups.length > 0
          ? asset.groups
          : [{ startTri: 0, triCount: Math.floor(triIndices.length / 3), materialIndex: 0 }];
      const opaqueOutlineIndices: number[] = [];
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const matIdx = Math.max(0, Math.min(mats.length - 1, g.materialIndex));
        const startIdx = g.startTri * 3;
        const countIdx = g.triCount * 3;
        if (countIdx <= 0 || startIdx >= triIndices.length) continue;
        const clampedCount = Math.min(countIdx, triIndices.length - startIdx);
        geo.addGroup(startIdx, clampedCount, matIdx);

        if (matIsOpaqueForOutline[matIdx]) {
          for (let k = startIdx; k < startIdx + clampedCount; k++) {
            opaqueOutlineIndices.push(triIndices[k]);
          }
        }
      }

      this.texturedGeo = geo;
      const mesh = new THREE.Mesh(geo, mats.length === 1 ? mats[0] : mats);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.frustumCulled = false;
      this.texturedMesh = mesh;
      this.scene.add(mesh);

      if (opaqueOutlineIndices.length > 0) {
        const outGeo = new THREE.BufferGeometry();
        outGeo.setAttribute('position', this.texturedPosAttr);
        outGeo.setAttribute('normal', this.texturedNormAttr);
        outGeo.setIndex(opaqueOutlineIndices);
        this.texturedOpaqueOutlineGeo = outGeo;
        this.texturedOutlineMesh = new THREE.Mesh(outGeo, this.outlineMat);
        this.texturedOutlineMesh.frustumCulled = false;
        this.scene.add(this.texturedOutlineMesh);
      }

      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', this.texturedPosAttr);
      wireGeo.setIndex(wireEdges);
      this.bodyWireLines = new THREE.LineSegments(wireGeo, this.bodyWireMat);
      this.bodyWireLines.frustumCulled = false;
      this.bodyWireLines.visible = false;
      this.bodyWireLines.renderOrder = 10;
      this.scene.add(this.bodyWireLines);
      return;
    }

    const V = shell.verts.length;
    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const colArr = new Float32Array(V * 3);
    colArr.fill(1);

    const partTris: Record<IsolationPart, number[]> = {
      full: [],
      head: [],
      hands: [],
      handR: [],
      handL: [],
      arms: [],
      legs: [],
      feet: [],
    };
    const partEdges: Record<IsolationPart, number[]> = {
      full: [],
      head: [],
      hands: [],
      handR: [],
      handL: [],
      arms: [],
      legs: [],
      feet: [],
    };
    const cavEdges: number[] = [];
    const cavEdgesR: number[] = [];
    const cavEdgesL: number[] = [];
    const cavEdgesFeet: number[] = [];
    const plateEdges: number[] = [];
    const plateEdgesR: number[] = [];
    const plateEdgesL: number[] = [];
    const plateEdgesFeet: number[] = [];

    const nailTags = shell.rig.nailFaceTag;
    this.bodyVertNailTag = new Uint8Array(V);
    this.bodyVertLipTag = new Uint8Array(V);

    const faceRig = shell.rig.face;
    if (faceRig.valid) {
      const upperLipSet = faceRig.mouthUpperArc || [];
      const lowerLipSet = faceRig.mouthLowerArc || [];
      for (let i = 0; i < upperLipSet.length; i++) this.bodyVertLipTag[upperLipSet[i]] = 1;
      for (let i = 0; i < lowerLipSet.length; i++) this.bodyVertLipTag[lowerLipSet[i]] = 2;
    }

    for (let fi = 0; fi < shell.faces.length; fi++) {
      const fv = shell.faces[fi].v;
      const nTag = nailTags ? nailTags[fi] : 0;

      const matchedParts: IsolationPart[] = [];
      for (let p = 0; p < ALL_ISOLATION_PARTS.length; p++) {
        const part = ALL_ISOLATION_PARTS[p];
        if (faceMatchesIsolation(shell, fi, part)) {
          matchedParts.push(part);
        }
      }

      for (let k = 1; k < fv.length - 1; k++) {
        const a = fv[0];
        const b = fv[k];
        const c = fv[k + 1];
        for (let p = 0; p < matchedParts.length; p++) {
          partTris[matchedParts[p]].push(a, b, c);
        }
      }

      if (nTag > 0) {
        for (let k = 0; k < fv.length; k++) {
          if (nTag > this.bodyVertNailTag[fv[k]]) {
            this.bodyVertNailTag[fv[k]] = nTag;
          }
        }
      }

      for (let k = 0; k < fv.length; k++) {
        const a = fv[k];
        const b = fv[(k + 1) % fv.length];
        if (a < b || nTag > 0) {
          const isFootEdge = shell.restY[a] < -200;
          if (nTag === 1) {
            cavEdges.push(a, b);
            if (isFootEdge) {
              cavEdgesFeet.push(a, b);
            } else {
              const sx = shell.restX[a] + shell.restX[b];
              if (sx <= 0) cavEdgesR.push(a, b);
              if (sx >= 0) cavEdgesL.push(a, b);
            }
          } else if (nTag === 2) {
            plateEdges.push(a, b);
            if (isFootEdge) {
              plateEdgesFeet.push(a, b);
            } else {
              const sx = shell.restX[a] + shell.restX[b];
              if (sx <= 0) plateEdgesR.push(a, b);
              if (sx >= 0) plateEdgesL.push(a, b);
            }
          } else {
            for (let p = 0; p < matchedParts.length; p++) {
              partEdges[matchedParts[p]].push(a, b);
            }
          }
        }
      }
    }

    for (let p = 0; p < ALL_ISOLATION_PARTS.length; p++) {
      const part = ALL_ISOLATION_PARTS[p];
      this.bodyPartIndices[part] = partTris[part].length > 0 ? partTris[part] : partTris.full;
      this.bodyPartWireIndices[part] = partEdges[part].length > 0 ? partEdges[part] : partEdges.full;
    }
    this.nailCavBySide = { all: cavEdges, handR: cavEdgesR, handL: cavEdgesL, feet: cavEdgesFeet };
    this.nailPlateBySide = {
      all: plateEdges,
      handR: plateEdgesR,
      handL: plateEdgesL,
      feet: plateEdgesFeet,
    };
    this.lastIsolationPart = 'full';

    const geo = new THREE.BufferGeometry();
    const skinMixArr = new Float32Array(V);
    skinMixArr.fill(shell.customVertexColors ? 0 : 1);
    const faceUvArr = new Float32Array(V * 2);
    const headMaskArr = new Float32Array(V);
    if (shell.customAtlasUv && shell.customAtlasMask) {
      faceUvArr.set(shell.customAtlasUv);
      headMaskArr.set(shell.customAtlasMask);
    } else {
      for (let i = 0; i < V; i++) {
        const rx = shell.restX[i];
        const ry = shell.restY[i];
        const rz = shell.restZ[i];
        const [fu, fv] = computeHeadFaceUV(rx, ry, rz);
        faceUvArr[i * 2] = fu;
        faceUvArr[i * 2 + 1] = fv;
        headMaskArr[i] = smoothstep(82.0, 95.0, ry);
      }
    }

    this.bodyPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.bodyPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.bodyNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyColorAttr = new THREE.BufferAttribute(colArr, 3);
    this.bodyColorAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodySkinMixAttr = new THREE.BufferAttribute(skinMixArr, 1);
    this.bodySkinMixAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', this.bodyPosAttr);
    geo.setAttribute('normal', this.bodyNormAttr);
    geo.setAttribute('color', this.bodyColorAttr);
    geo.setAttribute('aSkinMix', this.bodySkinMixAttr);
    geo.setAttribute('aFaceUv', new THREE.BufferAttribute(faceUvArr, 2));
    geo.setAttribute('aHeadMask', new THREE.BufferAttribute(headMaskArr, 1));
    geo.setIndex(this.bodyPartIndices.full);
    this.bodyGeo = geo;

    this.bodyMesh = new THREE.Mesh(geo, this.bodyMat);
    this.bodyMesh.castShadow = !this.isSoftwareGl;
    this.bodyMesh.receiveShadow = !this.isSoftwareGl;
    this.bodyMesh.frustumCulled = false;
    this.scene.add(this.bodyMesh);

    this.bodyOutlineMesh = new THREE.Mesh(geo, this.outlineMat);
    this.bodyOutlineMesh.frustumCulled = false;
    this.scene.add(this.bodyOutlineMesh);

    if (shell.customWingCards && shell.customWingCards.length > 0) {
      let totalVerts = 0;
      for (let w = 0; w < shell.customWingCards.length; w++) {
        totalVerts += shell.customWingCards[w].restPositions.length / 3;
      }
      const wPos = new Float32Array(totalVerts * 3);
      const wUv = new Float32Array(totalVerts * 2);
      const wNorm = new Float32Array(totalVerts * 3);
      let vOff = 0;
      for (let w = 0; w < shell.customWingCards.length; w++) {
        const card = shell.customWingCards[w];
        const count = card.restPositions.length / 3;
        wPos.set(card.restPositions, vOff * 3);
        wUv.set(card.uvs, vOff * 2);
        for (let k = 0; k < count; k++) {
          wNorm[(vOff + k) * 3] = 0;
          wNorm[(vOff + k) * 3 + 1] = 0;
          wNorm[(vOff + k) * 3 + 2] = 1;
        }
        vOff += count;
      }
      if (!this.wingTex) {
        const tex = new THREE.CanvasTexture(createMiniMagaWingsCanvas());
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
        tex.needsUpdate = true;
        this.wingTex = tex;
      }
      if (!this.wingMat) {
        this.wingMat = new THREE.MeshStandardMaterial({
          map: this.wingTex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.34,
          metalness: 0.25,
          envMapIntensity: 0.85,
        });
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
      wg.setAttribute('normal', new THREE.BufferAttribute(wNorm, 3));
      wg.setAttribute('uv', new THREE.BufferAttribute(wUv, 2));
      this.wingGeo = wg;
      const wm = new THREE.Mesh(wg, this.wingMat);
      wm.castShadow = !this.isSoftwareGl;
      wm.receiveShadow = !this.isSoftwareGl;
      wm.frustumCulled = false;
      this.wingMesh = wm;
      this.scene.add(wm);
    }

    const makeWire = (edges: number[], mat: THREE.LineBasicMaterial) => {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', this.bodyPosAttr!);
      wg.setIndex(edges);
      const lines = new THREE.LineSegments(wg, mat);
      lines.frustumCulled = false;
      lines.visible = false;
      lines.renderOrder = 10;
      this.scene.add(lines);
      return lines;
    };

    this.bodyWireLines = makeWire(this.bodyPartWireIndices.full, this.bodyWireMat);
    this.nailCavWireLines = makeWire(cavEdges, this.nailCavWireMat);
    this.nailPlateWireLines = makeWire(plateEdges, this.nailPlateWireMat);

    if (!shell.customWingCards || shell.customWingCards.length === 0) {
      const partIndicesCopy: Record<IsolationPart, number[]> = {
        full: this.bodyPartIndices.full,
        head: this.bodyPartIndices.head,
        hands: this.bodyPartIndices.hands,
        handR: this.bodyPartIndices.handR,
        handL: this.bodyPartIndices.handL,
        arms: this.bodyPartIndices.arms,
        legs: this.bodyPartIndices.legs,
        feet: this.bodyPartIndices.feet,
      };
      const partWireIndicesCopy: Record<IsolationPart, number[]> = {
        full: this.bodyPartWireIndices.full,
        head: this.bodyPartWireIndices.head,
        hands: this.bodyPartWireIndices.hands,
        handR: this.bodyPartWireIndices.handR,
        handL: this.bodyPartWireIndices.handL,
        arms: this.bodyPartWireIndices.arms,
        legs: this.bodyPartWireIndices.legs,
        feet: this.bodyPartWireIndices.feet,
      };
      this.bodyPartIndices = partIndicesCopy;
      this.bodyPartWireIndices = partWireIndicesCopy;
      this.bodyGpuCache.set(shell, {
        bodyGeo: this.bodyGeo,
        bodyPosAttr: this.bodyPosAttr,
        bodyNormAttr: this.bodyNormAttr,
        bodyColorAttr: this.bodyColorAttr,
        bodySkinMixAttr: this.bodySkinMixAttr,
        bodyMesh: this.bodyMesh,
        bodyOutlineMesh: this.bodyOutlineMesh,
        bodyWireLines: this.bodyWireLines,
        nailCavWireLines: this.nailCavWireLines,
        nailPlateWireLines: this.nailPlateWireLines,
        bodyPartIndices: partIndicesCopy,
        bodyPartWireIndices: partWireIndicesCopy,
        nailCavBySide: this.nailCavBySide,
        nailPlateBySide: this.nailPlateBySide,
        bodyVertNailTag: this.bodyVertNailTag,
        bodyVertLipTag: this.bodyVertLipTag,
        lastIsolationPart: this.lastIsolationPart,
        lastColorSig: this.lastColorSig,
      });
    }
  }

  private disposeClothMeshes() {
    const meshes = [
      this.clothUpperMesh,
      this.clothLowerOuterMesh,
      this.clothLowerInnerMesh,
      this.clothOutlineUpperMesh,
      this.clothOutlineLowerMesh,
      this.clothWireLines,
    ];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m) this.scene.remove(m);
    }
    this.clothUpperMesh = null;
    this.clothLowerOuterMesh = null;
    this.clothLowerInnerMesh = null;
    this.clothOutlineUpperMesh = null;
    this.clothOutlineLowerMesh = null;
    this.clothWireLines = null;

    this.clothUpperGeo?.dispose();
    this.clothLowerGeo?.dispose();
    this.clothWireGeo?.dispose();
    this.clothUpperGeo = null;
    this.clothLowerGeo = null;
    this.clothWireGeo = null;
  }

  private ensureClothGeometry(cloth: TankTopShell) {
    if (this.clothShellRef === cloth && this.clothUpperGeo && this.clothLowerGeo) return;
    this.disposeClothMeshes();
    this.clothShellRef = cloth;

    const V = cloth.verts.length;
    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const uvArr = new Float32Array(V * 2);

    // Assign clean cylindrical UVs for linen micro-weave texture
    for (let i = 0; i < V; i++) {
      const col = i % 48;
      const row = Math.floor(i / 48);
      uvArr[i * 2] = col / 48;
      uvArr[i * 2 + 1] = row / 14;
    }

    this.clothPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.clothPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.clothNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.clothNormAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uvArr, 2);

    const upperTris: number[] = [];
    const lowerTris: number[] = [];
    const wireEdges: number[] = [];

    for (let fi = 0; fi < cloth.faces.length; fi++) {
      const fv = cloth.faces[fi].v;
      const target = cloth.fSingleSided[fi] === 1 ? upperTris : lowerTris;
      for (let k = 1; k < fv.length - 1; k++) {
        target.push(fv[0], fv[k], fv[k + 1]);
      }
      for (let k = 0; k < fv.length; k++) {
        wireEdges.push(fv[k], fv[(k + 1) % fv.length]);
      }
    }

    this.clothUpperGeo = new THREE.BufferGeometry();
    this.clothUpperGeo.setAttribute('position', this.clothPosAttr);
    this.clothUpperGeo.setAttribute('normal', this.clothNormAttr);
    this.clothUpperGeo.setAttribute('uv', uvAttr);
    this.clothUpperGeo.setIndex(upperTris);

    this.clothLowerGeo = new THREE.BufferGeometry();
    this.clothLowerGeo.setAttribute('position', this.clothPosAttr);
    this.clothLowerGeo.setAttribute('normal', this.clothNormAttr);
    this.clothLowerGeo.setAttribute('uv', uvAttr);
    this.clothLowerGeo.setIndex(lowerTris);

    this.clothWireGeo = new THREE.BufferGeometry();
    this.clothWireGeo.setAttribute('position', this.clothPosAttr);
    this.clothWireGeo.setIndex(wireEdges);

    this.clothUpperMesh = new THREE.Mesh(this.clothUpperGeo, this.clothUpperMat);
    this.clothUpperMesh.castShadow = !this.isSoftwareGl;
    this.clothUpperMesh.receiveShadow = !this.isSoftwareGl;
    this.clothUpperMesh.frustumCulled = false;
    this.scene.add(this.clothUpperMesh);

    this.clothLowerOuterMesh = new THREE.Mesh(this.clothLowerGeo, this.clothLowerOuterMat);
    this.clothLowerOuterMesh.castShadow = !this.isSoftwareGl;
    this.clothLowerOuterMesh.receiveShadow = !this.isSoftwareGl;
    this.clothLowerOuterMesh.frustumCulled = false;
    this.scene.add(this.clothLowerOuterMesh);

    this.clothLowerInnerMesh = new THREE.Mesh(this.clothLowerGeo, this.clothLowerInnerMat);
    this.clothLowerInnerMesh.receiveShadow = !this.isSoftwareGl;
    this.clothLowerInnerMesh.frustumCulled = false;
    this.scene.add(this.clothLowerInnerMesh);

    this.clothOutlineUpperMesh = new THREE.Mesh(this.clothUpperGeo, this.outlineMat);
    this.clothOutlineUpperMesh.frustumCulled = false;
    this.scene.add(this.clothOutlineUpperMesh);

    this.clothOutlineLowerMesh = new THREE.Mesh(this.clothLowerGeo, this.outlineMat);
    this.clothOutlineLowerMesh.frustumCulled = false;
    this.scene.add(this.clothOutlineLowerMesh);

    this.clothWireLines = new THREE.LineSegments(this.clothWireGeo, this.clothWireMat);
    this.clothWireLines.frustumCulled = false;
    this.clothWireLines.visible = false;
    this.clothWireLines.renderOrder = 11;
    this.scene.add(this.clothWireLines);
  }

  private disposeShortsMeshes() {
    const meshes = [
      this.shortsOuterMesh,
      this.shortsInnerMesh,
      this.shortsOutlineMesh,
      this.shortsWireLines,
    ];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m) this.scene.remove(m);
    }
    this.shortsOuterMesh = null;
    this.shortsInnerMesh = null;
    this.shortsOutlineMesh = null;
    this.shortsWireLines = null;

    this.shortsGeo?.dispose();
    this.shortsWireGeo?.dispose();
    this.shortsGeo = null;
    this.shortsWireGeo = null;
    this.shortsPosAttr = null;
    this.shortsNormAttr = null;
    this.shortsColorAttr = null;
  }

  private ensureShortsGeometry(shorts: ShortsShell) {
    if (
      this.shortsShellRef === shorts &&
      this.shortsTopoVer === shorts.topologyVersion &&
      this.shortsGeo
    ) {
      return;
    }
    this.disposeShortsMeshes();
    this.shortsShellRef = shorts;
    this.shortsTopoVer = shorts.topologyVersion;
    this.shortsLastColorSig = '';

    const V = shorts.verts.length;
    if (V === 0 || shorts.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const colArr = new Float32Array(V * 3);
    colArr.fill(1);

    this.shortsPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.shortsPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.shortsNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.shortsNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.shortsColorAttr = new THREE.BufferAttribute(colArr, 3);
    this.shortsColorAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(new Float32Array(shorts.uvs), 2);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < shorts.faces.length; fi++) {
      const fv = shorts.faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
      if (shorts.fIsRimCap[fi] === 0) {
        wireEdges.push(fv[0], fv[1], fv[1], fv[2], fv[2], fv[0]);
      }
    }

    this.shortsGeo = new THREE.BufferGeometry();
    this.shortsGeo.setAttribute('position', this.shortsPosAttr);
    this.shortsGeo.setAttribute('normal', this.shortsNormAttr);
    this.shortsGeo.setAttribute('color', this.shortsColorAttr);
    this.shortsGeo.setAttribute('uv', uvAttr);
    this.shortsGeo.setIndex(triIndices);

    this.shortsWireGeo = new THREE.BufferGeometry();
    this.shortsWireGeo.setAttribute('position', this.shortsPosAttr);
    this.shortsWireGeo.setIndex(wireEdges);

    this.shortsOuterMesh = new THREE.Mesh(this.shortsGeo, this.shortsOuterMat);
    this.shortsOuterMesh.castShadow = !this.isSoftwareGl;
    this.shortsOuterMesh.receiveShadow = !this.isSoftwareGl;
    this.shortsOuterMesh.frustumCulled = false;
    this.scene.add(this.shortsOuterMesh);

    this.shortsInnerMesh = new THREE.Mesh(this.shortsGeo, this.shortsInnerMat);
    this.shortsInnerMesh.receiveShadow = !this.isSoftwareGl;
    this.shortsInnerMesh.frustumCulled = false;
    this.scene.add(this.shortsInnerMesh);

    this.shortsOutlineMesh = new THREE.Mesh(this.shortsGeo, this.outlineMat);
    this.shortsOutlineMesh.frustumCulled = false;
    this.scene.add(this.shortsOutlineMesh);

    this.shortsWireLines = new THREE.LineSegments(this.shortsWireGeo, this.shortsWireMat);
    this.shortsWireLines.frustumCulled = false;
    this.shortsWireLines.visible = false;
    this.shortsWireLines.renderOrder = 11;
    this.scene.add(this.shortsWireLines);
  }

  private disposeCapeMeshes() {
    if (this.capeOuterMesh) this.scene.remove(this.capeOuterMesh);
    if (this.capeInnerMesh) this.scene.remove(this.capeInnerMesh);
    if (this.capeOutlineMesh) this.scene.remove(this.capeOutlineMesh);
    if (this.capeWireLines) this.scene.remove(this.capeWireLines);
    this.capeOuterMesh = null;
    this.capeInnerMesh = null;
    this.capeOutlineMesh = null;
    this.capeWireLines = null;

    this.capeGeo?.dispose();
    this.capeWireGeo?.dispose();
    this.capeGeo = null;
    this.capeWireGeo = null;
    this.capePosAttr = null;
    this.capeNormAttr = null;
    this.capeColorAttr = null;
  }

  private ensureCapeGeometry(cape: AstralCapeShell) {
    if (this.capeShellRef === cape && this.capeGeo) return;
    this.disposeCapeMeshes();
    this.capeShellRef = cape;
    this.capeLastColorSig = '';

    const V = cape.verts.length;
    if (V === 0 || cape.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    const colArr = new Float32Array(V * 3);
    colArr.fill(1);

    this.capePosAttr = new THREE.BufferAttribute(posArr, 3);
    this.capePosAttr.setUsage(THREE.DynamicDrawUsage);
    this.capeNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.capeNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.capeColorAttr = new THREE.BufferAttribute(colArr, 3);
    this.capeColorAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(new Float32Array(cape.uvs), 2);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < cape.faces.length; fi++) {
      const fv = cape.faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
      wireEdges.push(fv[0], fv[1], fv[1], fv[2], fv[2], fv[0]);
    }

    this.capeGeo = new THREE.BufferGeometry();
    this.capeGeo.setAttribute('position', this.capePosAttr);
    this.capeGeo.setAttribute('normal', this.capeNormAttr);
    this.capeGeo.setAttribute('color', this.capeColorAttr);
    this.capeGeo.setAttribute('uv', uvAttr);
    this.capeGeo.setIndex(triIndices);

    this.capeWireGeo = new THREE.BufferGeometry();
    this.capeWireGeo.setAttribute('position', this.capePosAttr);
    this.capeWireGeo.setIndex(wireEdges);

    this.capeOuterMesh = new THREE.Mesh(this.capeGeo, this.capeOuterMat);
    this.capeOuterMesh.castShadow = !this.isSoftwareGl;
    this.capeOuterMesh.receiveShadow = !this.isSoftwareGl;
    this.capeOuterMesh.frustumCulled = false;
    this.scene.add(this.capeOuterMesh);

    this.capeInnerMesh = new THREE.Mesh(this.capeGeo, this.capeInnerMat);
    this.capeInnerMesh.receiveShadow = !this.isSoftwareGl;
    this.capeInnerMesh.frustumCulled = false;
    this.scene.add(this.capeInnerMesh);

    this.capeOutlineMesh = new THREE.Mesh(this.capeGeo, this.outlineMat);
    this.capeOutlineMesh.frustumCulled = false;
    this.scene.add(this.capeOutlineMesh);

    this.capeWireLines = new THREE.LineSegments(this.capeWireGeo, this.capeWireMat);
    this.capeWireLines.frustumCulled = false;
    this.capeWireLines.visible = false;
    this.capeWireLines.renderOrder = 11;
    this.scene.add(this.capeWireLines);
  }

  private disposeMageOutfitMeshes() {
    const keys = Object.keys(this.mageParts) as MagePartName[];
    for (let i = 0; i < keys.length; i++) {
      const g = this.mageParts[keys[i]];
      if (!g) continue;
      this.scene.remove(g.mesh);
      if (g.innerMesh) this.scene.remove(g.innerMesh);
      if (g.outlineMesh) this.scene.remove(g.outlineMesh);
      this.scene.remove(g.wireLines);
      g.geo.dispose();
      if (g.innerGeo && g.innerGeo !== g.geo) g.innerGeo.dispose();
      g.wireGeo.dispose();
    }
    this.mageParts = {};
    this.mageShellRef = null;
    this.mageLastColorSig = '';
  }

  private ensureMageOutfitGeometry(outfit: MageOutfitShell) {
    if (this.mageShellRef === outfit && Object.keys(this.mageParts).length === outfit.partOrder.length) {
      return;
    }
    this.disposeMageOutfitMeshes();
    this.mageShellRef = outfit;

    for (let i = 0; i < outfit.partOrder.length; i++) {
      const partName = outfit.partOrder[i];
      const part = outfit.parts[partName];
      const V = part.vertCount;

      const posAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const normAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      normAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      const uvAttr = new THREE.BufferAttribute(new Float32Array(part.uvs), 2);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', posAttr);
      geo.setAttribute('normal', normAttr);
      geo.setAttribute('color', colAttr);
      geo.setAttribute('uv', uvAttr);
      geo.setIndex(new THREE.BufferAttribute(part.indices, 1));

      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', posAttr);
      wireGeo.setIndex(new THREE.BufferAttribute(part.wireIndices, 1));

      const mat =
        partName === 'metal'
          ? this.mageMetalMat
          : partName === 'leatherWood'
          ? this.mageLeatherWoodMat
          : partName === 'crystal'
          ? this.mageCrystalMat
          : this.mageFabricMat;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      let innerGeo: THREE.BufferGeometry | null = null;
      let innerMesh: THREE.Mesh | null = null;
      if (part.doubleSided) {
        if (part.innerIndices && part.innerIndices.length > 0 && part.innerIndices.length !== part.indices.length) {
          innerGeo = new THREE.BufferGeometry();
          innerGeo.setAttribute('position', posAttr);
          innerGeo.setAttribute('normal', normAttr);
          innerGeo.setIndex(new THREE.BufferAttribute(part.innerIndices, 1));
        } else {
          innerGeo = geo;
        }
        const innerMat = partName === 'petticoat' ? this.magePettiInnerMat : this.mageInnerMat;
        innerMesh = new THREE.Mesh(innerGeo, innerMat);
        innerMesh.receiveShadow = !this.isSoftwareGl;
        innerMesh.frustumCulled = false;
        this.scene.add(innerMesh);
      }

      let outlineMesh: THREE.Mesh | null = null;
      if (partName !== 'crystal' && partName !== 'metal') {
        outlineMesh = new THREE.Mesh(geo, this.outlineMat);
        outlineMesh.frustumCulled = false;
        this.scene.add(outlineMesh);
      }

      const wireLines = new THREE.LineSegments(wireGeo, this.mageWireMat);
      wireLines.frustumCulled = false;
      wireLines.visible = false;
      wireLines.renderOrder = 11;
      this.scene.add(wireLines);

      this.mageParts[partName] = {
        posAttr,
        normAttr,
        colAttr,
        geo,
        innerGeo,
        wireGeo,
        mesh,
        innerMesh,
        outlineMesh,
        wireLines,
      };
    }
  }

  private disposeHairMeshes() {
    const meshes = [this.hairMesh, this.hairWireLines];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (m) this.scene.remove(m);
    }
    this.hairMesh = null;
    this.hairWireLines = null;

    this.hairGeo?.dispose();
    this.hairWireGeo?.dispose();
    this.hairGeo = null;
    this.hairWireGeo = null;
    this.hairPosAttr = null;
    this.hairNormAttr = null;
  }

  private ensureHairGeometry(hair: HairShell) {
    if (
      this.hairShellRef === hair &&
      this.hairTopoVer === hair.topologyVersion &&
      this.hairGeo
    ) {
      return;
    }
    this.disposeHairMeshes();
    this.hairShellRef = hair;
    this.hairTopoVer = hair.topologyVersion;

    const V = hair.verts.length;
    if (V === 0 || hair.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);

    this.hairPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.hairPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.hairNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.hairNormAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(new Float32Array(hair.uvs), 2);
    const shadeAttr = new THREE.BufferAttribute(new Float32Array(hair.vShade), 1);
    const haloAttr = new THREE.BufferAttribute(new Float32Array(hair.vHalo), 1);
    const cardTypeArr = new Float32Array(V);
    for (let i = 0; i < V; i++) cardTypeArr[i] = hair.vCardType[i];
    const cardTypeAttr = new THREE.BufferAttribute(cardTypeArr, 1);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < hair.faces.length; fi++) {
      const fv = hair.faces[fi].v;
      for (let k = 1; k < fv.length - 1; k++) {
        triIndices.push(fv[0], fv[k], fv[k + 1]);
      }
      for (let k = 0; k < fv.length; k++) {
        wireEdges.push(fv[k], fv[(k + 1) % fv.length]);
      }
    }

    this.hairGeo = new THREE.BufferGeometry();
    this.hairGeo.setAttribute('position', this.hairPosAttr);
    this.hairGeo.setAttribute('normal', this.hairNormAttr);
    this.hairGeo.setAttribute('uv', uvAttr);
    this.hairGeo.setAttribute('aShade', shadeAttr);
    this.hairGeo.setAttribute('aHalo', haloAttr);
    this.hairGeo.setAttribute('aCardType', cardTypeAttr);
    this.hairGeo.setIndex(triIndices);

    this.hairWireGeo = new THREE.BufferGeometry();
    this.hairWireGeo.setAttribute('position', this.hairPosAttr);
    this.hairWireGeo.setIndex(wireEdges);

    this.hairMesh = new THREE.Mesh(this.hairGeo, this.hairMat);
    this.hairMesh.castShadow = false;
    this.hairMesh.receiveShadow = false;
    this.hairMesh.frustumCulled = false;
    this.scene.add(this.hairMesh);

    this.hairWireLines = new THREE.LineSegments(this.hairWireGeo, this.hairWireMat);
    this.hairWireLines.frustumCulled = false;
    this.hairWireLines.visible = false;
    this.hairWireLines.renderOrder = 12;
    this.scene.add(this.hairWireLines);
  }

  private disposeScalpMeshes() {
    if (this.scalpMesh) this.scene.remove(this.scalpMesh);
    if (this.scalpWireLines) this.scene.remove(this.scalpWireLines);
    this.scalpMesh = null;
    this.scalpWireLines = null;

    this.scalpGeo?.dispose();
    this.scalpWireGeo?.dispose();
    this.scalpGeo = null;
    this.scalpWireGeo = null;
    this.scalpPosAttr = null;
    this.scalpNormAttr = null;
  }

  private ensureScalpGeometry(scalp: ScalpShell) {
    if (
      this.scalpShellRef === scalp &&
      this.scalpTopoVer === scalp.topologyVersion &&
      this.scalpGeo
    ) {
      return;
    }
    this.disposeScalpMeshes();
    this.scalpShellRef = scalp;
    this.scalpTopoVer = scalp.topologyVersion;

    const V = scalp.verts.length;
    if (V === 0 || scalp.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    this.scalpPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.scalpPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.scalpNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.scalpNormAttr.setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(new Float32Array(scalp.vAlpha), 1);
    const toneAttr = new THREE.BufferAttribute(new Float32Array(scalp.vTone), 1);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < scalp.faces.length; fi++) {
      const fv = scalp.faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
      wireEdges.push(fv[0], fv[1], fv[1], fv[2], fv[2], fv[0]);
    }

    this.scalpGeo = new THREE.BufferGeometry();
    this.scalpGeo.setAttribute('position', this.scalpPosAttr);
    this.scalpGeo.setAttribute('normal', this.scalpNormAttr);
    this.scalpGeo.setAttribute('aAlpha', alphaAttr);
    this.scalpGeo.setAttribute('aTone', toneAttr);
    this.scalpGeo.setIndex(triIndices);

    this.scalpWireGeo = new THREE.BufferGeometry();
    this.scalpWireGeo.setAttribute('position', this.scalpPosAttr);
    this.scalpWireGeo.setIndex(wireEdges);

    this.scalpMesh = new THREE.Mesh(this.scalpGeo, this.scalpMat);
    this.scalpMesh.castShadow = false;
    this.scalpMesh.receiveShadow = false;
    this.scalpMesh.frustumCulled = false;
    this.scalpMesh.renderOrder = 3;
    this.scene.add(this.scalpMesh);

    this.scalpWireLines = new THREE.LineSegments(this.scalpWireGeo, this.scalpWireMat);
    this.scalpWireLines.frustumCulled = false;
    this.scalpWireLines.visible = false;
    this.scalpWireLines.renderOrder = 12;
    this.scene.add(this.scalpWireLines);
  }

  private syncBodyBuffers(
    shell: MeshShell,
    pal: StudioPalette,
    skin: SkinLayerState,
    smileAmt: number,
    showRebuildOverlay: boolean
  ) {
    if (this.texturedPosAttr && this.texturedNormAttr) {
      const V = shell.verts.length;
      const pArr = this.texturedPosAttr.array as Float32Array;
      const nArr = this.texturedNormAttr.array as Float32Array;
      const verts = shell.verts;
      const vNorms = shell.vNorms;
      for (let i = 0; i < V; i++) {
        const i3 = i * 3;
        const v = verts[i];
        pArr[i3] = v.x;
        pArr[i3 + 1] = v.y;
        pArr[i3 + 2] = v.z;
        nArr[i3] = vNorms[i3];
        nArr[i3 + 1] = vNorms[i3 + 1];
        nArr[i3 + 2] = vNorms[i3 + 2];
      }
      this.texturedPosAttr.needsUpdate = true;
      this.texturedNormAttr.needsUpdate = true;
      return;
    }
    if (!this.bodyPosAttr || !this.bodyNormAttr || !this.bodyColorAttr) return;

    const V = shell.verts.length;
    const pArr = this.bodyPosAttr.array as Float32Array;
    const nArr = this.bodyNormAttr.array as Float32Array;
    const verts = shell.verts;
    const vNorms = shell.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.bodyPosAttr.needsUpdate = true;
    this.bodyNormAttr.needsUpdate = true;

    const artProfile: FaceArtProfile | null = (this.activeFaceArtProfile ?? null);
    const colorSig = `${pal.label}|${skin.skinTone}|${skin.style}|${artProfile?.id ?? ''}|${Math.round(smileAmt * 20)}|${
      showRebuildOverlay ? 'heat' : 'std'
    }|${shell.customPaintId ?? (shell.preserveRestGeometry ? 'custom' : 'base')}`;
    if (!showRebuildOverlay && colorSig === this.lastColorSig) return;
    this.lastColorSig = colorSig;

    const cArr = this.bodyColorAttr.array as Float32Array;
    const sArr = this.bodySkinMixAttr ? (this.bodySkinMixAttr.array as Float32Array) : null;
    const accentColor = _tmpColor2;

    if (shell.customVertexColors) {
      const customCols = shell.customVertexColors;
      for (let i = 0; i < V; i++) {
        const i3 = i * 3;
        accentColor.setRGB(
          customCols[i3],
          customCols[i3 + 1],
          customCols[i3 + 2],
          THREE.SRGBColorSpace
        );
        cArr[i3] = accentColor.r;
        cArr[i3 + 1] = accentColor.g;
        cArr[i3 + 2] = accentColor.b;
        if (sArr) sArr[i] = 0.0;
      }
      this.bodyColorAttr.needsUpdate = true;
      if (this.bodySkinMixAttr) this.bodySkinMixAttr.needsUpdate = true;
      return;
    }

    const cheekRgb: [number, number, number] =
      skin.style === 'anime' ? [246, 126, 138] : [212, 86, 88];
    const cuticleRgb: [number, number, number] = pal.pShd;
    const nailPlateRgb: [number, number, number] = [
      Math.round(pal.pLit[0] * 0.48 + 252 * 0.52),
      Math.round(pal.pLit[1] * 0.48 + 232 * 0.52),
      Math.round(pal.pLit[2] * 0.48 + 234 * 0.52),
    ];
    const earShadowRgb: [number, number, number] = pal.pShd;
    const heatRgb: [number, number, number] = [16, 185, 129];

    const restX = shell.restX;
    const restY = shell.restY;
    const restZ = shell.restZ;
    const heat = shell.vRebuildHeat;
    const skinStyle = skin.style;
    const suppressBlush = Boolean(artProfile?.suppressDefaultBlush);

    for (let i = 0; i < V; i++) {
      let skinMix = 1.0;
      accentColor.setRGB(1, 1, 1);

      const nTag = this.bodyVertNailTag[i];
      const lTag = this.bodyVertLipTag[i];

      if (nTag === 2) {
        setRgbSrgb(accentColor, nailPlateRgb);
        skinMix = 0.14;
      } else if (nTag === 1) {
        setRgbSrgb(accentColor, cuticleRgb);
        skinMix = 0.58;
      } else if (lTag === 1 && !artProfile?.singleSourceLips) {
        setRgbSrgb(accentColor, pal.lipUp);
        skinMix = artProfile?.naturalPortraitLips ? 0.52 : 0.30;
      } else if (lTag === 2 && !artProfile?.singleSourceLips) {
        setRgbSrgb(accentColor, pal.lipLo);
        skinMix = artProfile?.naturalPortraitLips ? 0.52 : 0.35;
      } else if (!shell.preserveRestGeometry && !shell.customFlatQuads) {
        // Subtle anatomical facial blush & ear concha depth matching 2D skin shader
        const ry = restY[i];
        if (ry > 104 && ry < 146) {
          const ax = Math.abs(restX[i]);
          const rz = restZ[i];
          if (!suppressBlush && skinStyle !== 'anime' && rz > 12 && ax < 25 && ry > 114 && ry < 133) {
            const cheek =
              gauss(ax, 15.5, 7.2) *
              gauss(ry, 123.0, 5.2) *
              smoothstep(12, 20, rz) *
              (0.06 + smileAmt * 0.08);
            if (cheek > 0.01) {
              setRgbSrgb(accentColor, cheekRgb);
              skinMix = 1.0 - clamp(cheek, 0, 0.12);
            }
          }
          if (ax > 23.5 && rz < 2 && rz > -16 && ry > 121 && ry < 141) {
            const ear = gauss(rz, -4.5, 4.8) * gauss(ry, 132.5, 5.6) * 0.24;
            if (ear > 0.01) {
              setRgbSrgb(accentColor, earShadowRgb);
              skinMix = 1.0 - clamp(ear, 0, 0.28);
            }
          }
        }
      }

      if (skinStyle === 'zonas') {
        const ry = restY[i];
        const isArm = shell.rig.armSide[i] !== 0;
        const fId = shell.rig.fingerId[i];
        const wristW = shell.rig.wristWeight[i];
        const ankleW = shell.rig.ankleWeight[i];
        if (!isArm && ry > 92) {
          // Head & Face (Teal/Cyan)
          setRgbSrgb(accentColor, [56, 189, 248]);
        } else if (isArm && (fId >= 0 || wristW > 0.35)) {
          // Hands & Fingers (Amber/Gold)
          setRgbSrgb(accentColor, [251, 191, 36]);
        } else if (isArm) {
          // Arms & Shoulders (Violet)
          setRgbSrgb(accentColor, [167, 139, 250]);
        } else if (ry > -75) {
          // Torso & Chest (Emerald)
          setRgbSrgb(accentColor, [52, 211, 153]);
        } else if (ankleW > 0.35 || ry < -368) {
          // Feet & Toes (Rose/Coral)
          setRgbSrgb(accentColor, [251, 113, 133]);
        } else if (ry < -228) {
          // Calves & Shins (Indigo/Blue)
          setRgbSrgb(accentColor, [96, 165, 250]);
        } else {
          // Pelvis & Thighs (Orange)
          setRgbSrgb(accentColor, [251, 146, 60]);
        }
        skinMix = 0.0;
      } else if (showRebuildOverlay && heat && heat[i] > 0.08) {
        const hAmt = clamp((heat[i] - 0.07) * 1.15, 0, 0.85);
        setRgbSrgb(accentColor, heatRgb);
        skinMix = 1.0 - hAmt * 0.72;
      }

      const i3 = i * 3;
      cArr[i3] = accentColor.r;
      cArr[i3 + 1] = accentColor.g;
      cArr[i3 + 2] = accentColor.b;
      if (sArr) sArr[i] = skinMix;
    }

    this.bodyColorAttr.needsUpdate = true;
    if (this.bodySkinMixAttr) this.bodySkinMixAttr.needsUpdate = true;
  }

  private syncClothBuffers(cloth: TankTopShell, opts: RenderOptions) {
    if (!this.clothPosAttr || !this.clothNormAttr) return;

    const V = cloth.verts.length;
    const pArr = this.clothPosAttr.array as Float32Array;
    const nArr = this.clothNormAttr.array as Float32Array;
    const verts = cloth.verts;
    const vNorms = cloth.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.clothPosAttr.needsUpdate = true;
    this.clothNormAttr.needsUpdate = true;

    const clothState = opts.clothState ?? DEFAULT_CLOTHING_LAYER;
    const cPal = CLOTH_PALETTES[clothState.color] || CLOTH_PALETTES.linho;
    const outerRgb: [number, number, number] = [
      Math.round(cPal.lit[0] * 0.68 + cPal.mid[0] * 0.32),
      Math.round(cPal.lit[1] * 0.68 + cPal.mid[1] * 0.32),
      Math.round(cPal.lit[2] * 0.68 + cPal.mid[2] * 0.32),
    ];

    setRgbSrgb(this.clothUpperMat.color, outerRgb);
    setRgbSrgb(this.clothLowerOuterMat.color, outerRgb);
    setRgbSrgb(this.clothLowerInnerMat.color, cPal.inner);

    const showCloth = Boolean(clothState.enabled);
    if (this.clothUpperMesh) this.clothUpperMesh.visible = showCloth;
    if (this.clothLowerOuterMesh) this.clothLowerOuterMesh.visible = showCloth;
    if (this.clothLowerInnerMesh) this.clothLowerInnerMesh.visible = showCloth;
    // Skip BackSide outline on thin single-sided upper straps/neckline to avoid interior ink artifacts;
    // keep crisp outline on the lower draped cloth silhouette.
    if (this.clothOutlineUpperMesh) this.clothOutlineUpperMesh.visible = false;
    if (this.clothOutlineLowerMesh) this.clothOutlineLowerMesh.visible = showCloth && opts.showInk;
    if (this.clothWireLines) this.clothWireLines.visible = showCloth && opts.showQuadsOverlay;

    // Update 3D Magnetic Anchor Pins
    const showPins = showCloth && Boolean(clothState.showMagneticPins) && cloth.magneticPins.length > 0;
    if (showPins) {
      const nPins = Math.min(24, cloth.magneticPins.length);
      this.pinMesh.count = nPins;
      this.pinRingMesh.count = nPins;
      for (let i = 0; i < nPins; i++) {
        const pin = cloth.magneticPins[i];
        _tmpPos.set(pin.x + pin.nx * 0.9, pin.y + pin.ny * 0.9, pin.z + pin.nz * 0.9);
        _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.pinMesh.setMatrixAt(i, _tmpMat4);
        this.pinRingMesh.setMatrixAt(i, _tmpMat4);
        _tmpColor.setHex(PIN_ZONE_COLORS[pin.zone] || 0x38bdf8);
        this.pinMesh.setColorAt(i, _tmpColor);
      }
      this.pinMesh.instanceMatrix.needsUpdate = true;
      this.pinRingMesh.instanceMatrix.needsUpdate = true;
      if (this.pinMesh.instanceColor) this.pinMesh.instanceColor.needsUpdate = true;
      this.pinMesh.visible = true;
      this.pinRingMesh.visible = true;
    } else {
      this.pinMesh.visible = false;
      this.pinRingMesh.visible = false;
    }
  }

  private syncShortsBuffers(shorts: ShortsShell, opts: RenderOptions) {
    if (!this.shortsPosAttr || !this.shortsNormAttr || !this.shortsColorAttr) return;

    const V = shorts.verts.length;
    const pArr = this.shortsPosAttr.array as Float32Array;
    const nArr = this.shortsNormAttr.array as Float32Array;
    const verts = shorts.verts;
    const vNorms = shorts.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.shortsPosAttr.needsUpdate = true;
    this.shortsNormAttr.needsUpdate = true;

    const sState = opts.shortsState ?? DEFAULT_SHORTS_LAYER;
    const sPal = SHORTS_PALETTES[sState.color] || SHORTS_PALETTES.jeans;
    this.shortsOuterMat.roughness = sPal.roughness;
    this.shortsOuterMat.sheen = sPal.sheen;
    setRgbSrgb(this.shortsInnerMat.color, sPal.inner);

    const colorSig = `${sState.color}|${shorts.topologyVersion}`;
    if (colorSig !== this.shortsLastColorSig) {
      this.shortsLastColorSig = colorSig;
      const cArr = this.shortsColorAttr.array as Float32Array;
      const baseRgb: [number, number, number] = [
        Math.round(sPal.lit[0] * 0.56 + sPal.mid[0] * 0.44),
        Math.round(sPal.lit[1] * 0.56 + sPal.mid[1] * 0.44),
        Math.round(sPal.lit[2] * 0.56 + sPal.mid[2] * 0.44),
      ];
      const vShade = shorts.vShade;
      const vStitch = shorts.vStitch;

      for (let i = 0; i < V; i++) {
        setRgbSrgb(_tmpColor, baseRgb);
        _tmpColor.multiplyScalar(vShade[i]);
        if (vStitch[i] > 0.02) {
          setRgbSrgb(_tmpColor2, sPal.stitch);
          _tmpColor.lerp(_tmpColor2, vStitch[i] * 0.55);
        }
        const i3 = i * 3;
        cArr[i3] = _tmpColor.r;
        cArr[i3 + 1] = _tmpColor.g;
        cArr[i3 + 2] = _tmpColor.b;
      }
      this.shortsColorAttr.needsUpdate = true;
    }

    const showShorts = Boolean(sState.enabled);
    if (this.shortsOuterMesh) this.shortsOuterMesh.visible = showShorts;
    if (this.shortsInnerMesh) this.shortsInnerMesh.visible = showShorts;
    if (this.shortsOutlineMesh) this.shortsOutlineMesh.visible = showShorts && opts.showInk;
    if (this.shortsWireLines) this.shortsWireLines.visible = showShorts && opts.showQuadsOverlay;
  }

  private syncCapeBuffers(cape: AstralCapeShell, opts: RenderOptions) {
    if (!this.capePosAttr || !this.capeNormAttr || !this.capeColorAttr) return;

    const V = cape.verts.length;
    const pArr = this.capePosAttr.array as Float32Array;
    const nArr = this.capeNormAttr.array as Float32Array;
    const verts = cape.verts;
    const vNorms = cape.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.capePosAttr.needsUpdate = true;
    this.capeNormAttr.needsUpdate = true;

    const cState = opts.capeState ?? DEFAULT_ASTRAL_CAPE_LAYER;
    const cPal = ASTRAL_CAPE_PALETTES[cState.color] || ASTRAL_CAPE_PALETTES.astral;
    this.capeOuterMat.roughness = cPal.roughness;
    this.capeOuterMat.sheen = cPal.sheen;
    setRgbSrgb(this.capeInnerMat.color, cPal.innerMid);

    if (cState.color !== this.capeLastColorSig) {
      this.capeLastColorSig = cState.color;
      const cArr = this.capeColorAttr.array as Float32Array;
      const baseRgb: [number, number, number] = [
        Math.round(cPal.outerLit[0] * 0.45 + cPal.outerMid[0] * 0.55),
        Math.round(cPal.outerLit[1] * 0.45 + cPal.outerMid[1] * 0.55),
        Math.round(cPal.outerLit[2] * 0.45 + cPal.outerMid[2] * 0.55),
      ];
      const vShade = cape.vShade;
      const vTrim = cape.vTrim;

      for (let i = 0; i < V; i++) {
        setRgbSrgb(_tmpColor, baseRgb);
        _tmpColor.multiplyScalar(vShade[i]);
        if (vTrim[i] > 0.02) {
          setRgbSrgb(_tmpColor2, cPal.trimGold);
          _tmpColor.lerp(_tmpColor2, vTrim[i] * 0.86);
        }
        const i3 = i * 3;
        cArr[i3] = _tmpColor.r;
        cArr[i3 + 1] = _tmpColor.g;
        cArr[i3 + 2] = _tmpColor.b;
      }
      this.capeColorAttr.needsUpdate = true;
    }

    const showCape = Boolean(cState.enabled);
    if (this.capeOuterMesh) this.capeOuterMesh.visible = showCape;
    if (this.capeInnerMesh) this.capeInnerMesh.visible = showCape;
    if (this.capeOutlineMesh) this.capeOutlineMesh.visible = showCape && opts.showInk;
    if (this.capeWireLines) this.capeWireLines.visible = showCape && opts.showQuadsOverlay;
  }

  private syncMageOutfitBuffers(outfit: MageOutfitShell, opts: RenderOptions) {
    const mState = opts.mageOutfitState ?? DEFAULT_MAGE_OUTFIT_LAYER;
    const mPal = MAGE_OUTFIT_PALETTES[mState.color] || MAGE_OUTFIT_PALETTES.ametista;
    setRgbSrgb(this.mageInnerMat.color, mPal.innerNavy);
    setRgbSrgb(this.mageCrystalMat.emissive, mPal.crystalEmissive);

    const syncColors = outfit.lastColorSig !== this.mageLastColorSig;
    if (syncColors) {
      this.mageLastColorSig = outfit.lastColorSig;
    }

    const showAll = Boolean(mState.enabled);
    for (let i = 0; i < outfit.partOrder.length; i++) {
      const partName = outfit.partOrder[i];
      const part = outfit.parts[partName];
      const gpu = this.mageParts[partName];
      if (!gpu) continue;

      const vis = showAll && part.visible;
      gpu.mesh.visible = vis;
      if (gpu.innerMesh) gpu.innerMesh.visible = vis;
      if (gpu.outlineMesh) gpu.outlineMesh.visible = vis && opts.showInk;
      gpu.wireLines.visible = vis && opts.showQuadsOverlay;

      if (!vis) continue;

      (gpu.posAttr.array as Float32Array).set(part.pos);
      (gpu.normAttr.array as Float32Array).set(part.norms);
      gpu.posAttr.needsUpdate = true;
      gpu.normAttr.needsUpdate = true;

      if (syncColors) {
        const srcCol = part.colors;
        const dstCol = gpu.colAttr.array as Float32Array;
        const V = part.vertCount;
        for (let v = 0; v < V; v++) {
          const i3 = v * 3;
          _tmpColor.setRGB(srcCol[i3], srcCol[i3 + 1], srcCol[i3 + 2], THREE.SRGBColorSpace);
          dstCol[i3] = _tmpColor.r;
          dstCol[i3 + 1] = _tmpColor.g;
          dstCol[i3 + 2] = _tmpColor.b;
        }
        gpu.colAttr.needsUpdate = true;
      }
    }
  }

  private syncHairBuffers(hair: HairShell, opts: RenderOptions, skin: SkinLayerState) {
    if (!this.hairPosAttr || !this.hairNormAttr) return;

    const V = hair.verts.length;
    const pArr = this.hairPosAttr.array as Float32Array;
    const nArr = this.hairNormAttr.array as Float32Array;
    const verts = hair.verts;
    const vNorms = hair.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.hairPosAttr.needsUpdate = true;
    this.hairNormAttr.needsUpdate = true;

    const hState = opts.hairState ?? DEFAULT_HAIR_LAYER;
    const hPal = HAIR_PALETTES[hState.color] || HAIR_PALETTES.castanho;
    setRgbSrgb(this.hairUniforms.uDeep.value, hPal.deep);
    setRgbSrgb(this.hairUniforms.uShd.value, hPal.shd);
    setRgbSrgb(this.hairUniforms.uMid.value, hPal.mid);
    setRgbSrgb(this.hairUniforms.uLit.value, hPal.lit);
    setRgbSrgb(this.hairUniforms.uSpecColor.value, hPal.spec);
    setRgbSrgb(this.hairUniforms.uTieColor.value, hPal.tie);
    this.hairUniforms.uShowInk.value = opts.showInk ? 1.0 : 0.0;
    this.hairUniforms.uAnimeMix.value = skin.style === 'anime' ? 1.0 : 0.0;

    const showHair = Boolean(hState.enabled);
    if (this.hairMesh) this.hairMesh.visible = showHair;
    if (this.hairWireLines) this.hairWireLines.visible = showHair && opts.showQuadsOverlay;
  }

  private syncScalpBuffers(scalp: ScalpShell, opts: RenderOptions) {
    if (!this.scalpPosAttr || !this.scalpNormAttr) return;

    const V = scalp.verts.length;
    const pArr = this.scalpPosAttr.array as Float32Array;
    const nArr = this.scalpNormAttr.array as Float32Array;
    const verts = scalp.verts;
    const vNorms = scalp.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.scalpPosAttr.needsUpdate = true;
    this.scalpNormAttr.needsUpdate = true;

    const hState = opts.hairState ?? DEFAULT_HAIR_LAYER;
    const hPal = HAIR_PALETTES[hState.color] || HAIR_PALETTES.castanho;
    setRgbSrgb(this.hairUniforms.uDeep.value, hPal.deep);
    setRgbSrgb(this.hairUniforms.uShd.value, hPal.shd);
    setRgbSrgb(this.hairUniforms.uMid.value, hPal.mid);
    setRgbSrgb(this.hairUniforms.uLit.value, hPal.lit);

    const showScalp = Boolean(hState.enabled);
    if (this.scalpMesh) this.scalpMesh.visible = showScalp;
    if (this.scalpWireLines) this.scalpWireLines.visible = showScalp && opts.showQuadsOverlay;
  }

  private updateSceneMood(opts: RenderOptions, pal: StudioPalette, skin: SkinLayerState) {
    // Key light orbits smoothly with lightAngleDeg
    const lAng = (opts.lightAngleDeg * Math.PI) / 180;
    const lx = Math.sin(lAng) * 0.72;
    const ly = 0.56;
    const lz = Math.cos(lAng) * 0.72;
    const len = Math.hypot(lx, ly, lz) || 1;
    const dx = lx / len;
    const dy = ly / len;
    const dz = lz / len;

    this.keyLight.position.set(dx * 640, dy * 640 - 40, dz * 640);
    this.rimLight.position.set(-dx * 540, 180, -dz * 540);
    this.bodyUniforms.uKeyDir.value.set(dx, dy, dz);
    this.hairUniforms.uKeyDir.value.set(dx, dy, dz);

    // Mood-aware light colors & intensities
    const paletteKey: PaletteKey = opts.paletteKey;
    if (paletteKey === 'paper') {
      this.keyLight.color.setHex(0xfff9f2);
      this.keyLight.intensity = 2.05;
      this.hemiLight.color.setHex(0xf4f8ff);
      this.hemiLight.groundColor.setHex(0x8e7c86);
      this.hemiLight.intensity = 1.25;
      this.rimLight.color.setHex(0xffffff);
      this.rimLight.intensity = 0.35;
      this.contactShadowMat.opacity = 0.28;
      this.shadowReceiverMat.opacity = 0.14;
      this.bodyWireMat.color.setHex(0x0f172a);
      this.bodyWireMat.opacity = 0.42;
      this.clothWireMat.color.setHex(0x0d9488);
      this.guideCenterMat.color.setHex(0x0d9488);
      this.guideHorizMat.color.setHex(0x0d9488);
    } else if (paletteKey === 'zaun') {
      this.keyLight.color.setHex(0xdffaf0);
      this.keyLight.intensity = 2.15;
      this.hemiLight.color.setHex(0x88b4c8);
      this.hemiLight.groundColor.setHex(0x3a1c54);
      this.hemiLight.intensity = 1.05;
      this.rimLight.color.setHex(0xf472b6);
      this.rimLight.intensity = opts.showRim ? 1.55 : 0.3;
      this.contactShadowMat.opacity = 0.68;
      this.shadowReceiverMat.opacity = 0.26;
      this.bodyWireMat.color.setHex(0x1e293b);
      this.bodyWireMat.opacity = 0.44;
      this.clothWireMat.color.setHex(0x34d399);
      this.guideCenterMat.color.setHex(0x5eead4);
      this.guideHorizMat.color.setHex(0x5eead4);
    } else {
      // Fortiche studio lighting
      this.keyLight.color.setHex(0xfff1e2);
      this.keyLight.intensity = 2.25;
      this.hemiLight.color.setHex(0xcbe2f6);
      this.hemiLight.groundColor.setHex(0x462844);
      this.hemiLight.intensity = 1.02;
      this.rimLight.color.setHex(0x54ecd8);
      this.rimLight.intensity = opts.showRim ? 1.4 : 0.3;
      this.contactShadowMat.opacity = 0.68;
      this.shadowReceiverMat.opacity = 0.24;
      this.bodyWireMat.color.setHex(0x1e293b);
      this.bodyWireMat.opacity = 0.44;
      this.clothWireMat.color.setHex(0x34d399);
      this.guideCenterMat.color.setHex(0x5eead4);
      this.guideHorizMat.color.setHex(0x5eead4);
    }

    // Stylized skin & hair rim uniforms + exact 2D SKIN_TONES ramp uniforms
    this.bodyUniforms.uRimColor.value.set(pal.rim);
    this.bodyUniforms.uRimStrength.value =
      opts.showRim && !pal.paper ? (skin.style === 'anime' ? 0.32 : 0.44) : 0.0;
    this.hairUniforms.uRimColor.value.set(pal.rim);
    this.hairUniforms.uRimStrength.value =
      opts.showRim && !pal.paper ? (skin.style === 'anime' ? 0.36 : 0.46) : 0.0;
    setRgbSrgb(this.bodyUniforms.uTermColor.value, pal.pTerm);
    this.bodyUniforms.uTermStrength.value =
      skin.style === 'anime' ? 0.08 : skin.style === 'humana' ? 0.16 : 0.28;
    this.bodyUniforms.uAnimeMix.value = skin.style === 'anime' ? 0.52 : 0.0;
    setRgbSrgb(this.bodyUniforms.uSkinLit.value, pal.pLit);
    setRgbSrgb(this.bodyUniforms.uSkinMid.value, pal.pMid);
    setRgbSrgb(this.bodyUniforms.uSkinTerm.value, pal.pTerm);
    setRgbSrgb(this.bodyUniforms.uSkinShd.value, pal.pShd);
    setRgbSrgb(this.bodyUniforms.uSkinDeep.value, pal.pDeep);
    setRgbSrgb(this.bodyUniforms.uSkinBounce.value, pal.pBounce);
    this.bodyUniforms.uBounceStrength.value = pal.paper
      ? 0.0
      : skin.style === 'anime'
      ? 0.16
      : skin.style === 'humana'
      ? 0.20
      : 0.30;
    const isPbrSkin = skin.style === 'pbr';
    this.bodyUniforms.uStyleMode.value =
      skin.style === 'normal'
        ? 6.0
        : skin.style === 'zonas'
        ? 5.0
        : skin.style === 'argila'
        ? 4.0
        : isPbrSkin
        ? 3.0
        : skin.style === 'anime'
        ? 2.0
        : skin.style === 'humana'
        ? 1.0
        : 0.0;
    this.bodyMat.roughness = isPbrSkin ? 0.44 : skin.style === 'argila' ? 0.86 : 0.72;
    this.bodyMat.envMapIntensity = isPbrSkin ? 0.64 : 0.25;
    this.bodyMat.clearcoat = isPbrSkin ? 0.08 : 0.0;
    this.bodyMat.sheen = isPbrSkin ? 0.24 : 0.0;

    // Smooth vs Faceted skin shading toggle
    if (this.lastSmoothSkin !== opts.smoothSkin) {
      this.lastSmoothSkin = opts.smoothSkin;
      this.bodyMat.flatShading = !opts.smoothSkin;
      this.bodyMat.needsUpdate = true;
      for (let i = 0; i < this.texturedMaterials.length; i++) {
        const m = this.texturedMaterials[i];
        if (m instanceof THREE.MeshStandardMaterial) {
          m.flatShading = !opts.smoothSkin;
          m.needsUpdate = true;
        }
      }
    }

    // Outline settings (suppressed on body in Realistic PBR mode for clean physical realism!)
    this.outlineUniforms.uColor.value.set(pal.ink);
    this.hairUniforms.uInkColor.value.set(pal.ink);
    this.outlineUniforms.uThickness.value = isPbrSkin
      ? 0.0
      : skin.style === 'anime'
      ? 0.85
      : skin.style === 'humana'
      ? 0.52
      : 0.72;

    // Wireframe, Floor Shadows & Guide toggles
    const isoPart: IsolationPart = opts.isolationPart ?? (opts.headOnly ? 'head' : 'full');
    const isFull = isoPart === 'full';
    const hasHead = isoPart === 'full' || isoPart === 'head';
    const hairOnlyView = Boolean(opts.hairOnlyView && hasHead);
    const hasDigits =
      isoPart === 'full' ||
      isoPart === 'hands' ||
      isoPart === 'handR' ||
      isoPart === 'handL' ||
      isoPart === 'arms' ||
      isoPart === 'feet' ||
      isoPart === 'legs';

    if (this.bodyMesh) this.bodyMesh.visible = !hairOnlyView;
    if (this.bodyOutlineMesh) this.bodyOutlineMesh.visible = opts.showInk && !hairOnlyView && !isPbrSkin;
    if (this.texturedMesh) this.texturedMesh.visible = !hairOnlyView;
    if (this.texturedOutlineMesh) {
      this.texturedOutlineMesh.visible = opts.showInk && !hairOnlyView && !isPbrSkin;
    }
    if (this.bodyWireLines) this.bodyWireLines.visible = opts.showQuadsOverlay && !hairOnlyView;
    if (this.nailCavWireLines) {
      this.nailCavWireLines.visible = hasDigits && opts.showQuadsOverlay && !hairOnlyView;
    }
    if (this.nailPlateWireLines) {
      this.nailPlateWireLines.visible = hasDigits && opts.showQuadsOverlay && !hairOnlyView;
    }
    const isSoloBust = Boolean(this.bodyShellRef?.customSoloBust);
    this.guidesGroup.visible = isFull && !isSoloBust && opts.showRedesenhoGLB && !hairOnlyView;
    this.contactShadowMesh.visible = !isSoloBust && (isFull || isoPart === 'feet') && !hairOnlyView;
    this.shadowReceiverMesh.visible = !isSoloBust && (isFull || isoPart === 'feet') && !hairOnlyView;
  }

  private configureCamera(
    yawDeg: number,
    pitchDeg: number,
    dist: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    vw: number,
    vh: number,
    ox = 0,
    oy = 0
  ) {
    const yr = (yawDeg * Math.PI) / 180;
    const pr = (pitchDeg * Math.PI) / 180;
    const cp = Math.cos(pr);
    const sp = Math.sin(pr);
    const cy = Math.cos(yr);
    const sy = Math.sin(yr);

    const fzX = sy * cp;
    const fzY = sp;
    const fzZ = cy * cp;
    const uyX = -sy * sp;
    const uyY = cp;
    const uyZ = -cy * sp;

    const aspect = vw / Math.max(1, vh);
    const effDist = dist * (aspect < 0.72 ? 0.72 / aspect : 1.0);

    this.camera.aspect = aspect;
    this.camera.fov = 31.0;
    if (Math.abs(ox) > 0.01 || Math.abs(oy) > 0.01) {
      this.camera.setViewOffset(vw, vh, -ox, -oy, vw, vh);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.position.set(
      targetX + fzX * effDist,
      targetY + fzY * effDist,
      targetZ + fzZ * effDist
    );
    this.camera.up.set(uyX, uyY, uyZ);
    this.camera.lookAt(targetX, targetY, targetZ);
    this.camera.updateProjectionMatrix();
  }

  public syncSceneData(shell: MeshShell, opts: RenderOptions) {
    const skin = opts.skinLayer ?? DEFAULT_SKIN_LAYER;
    this.activeFaceArtProfile = opts.faceArtProfile ?? null;
    const paintCanvas = opts.facePaintCanvas ?? null;
    const wantPixelArt = Boolean(shell.customPixelArtTex);
    if (paintCanvas) {
      if (this.facePaintSourceCanvas !== paintCanvas || this.facePaintPixelArt !== wantPixelArt) {
        this.facePaintTex?.dispose();
        const tex = new THREE.CanvasTexture(paintCanvas);
        tex.flipY = false;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        if (wantPixelArt) {
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
        } else {
          tex.anisotropy = Math.min(8, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
        }
        tex.needsUpdate = true;
        this.facePaintTex = tex;
        this.facePaintSourceCanvas = paintCanvas;
        this.facePaintVersion = opts.facePaintVersion ?? 0;
        this.facePaintPixelArt = wantPixelArt;
      } else if (
        this.facePaintTex &&
        opts.facePaintVersion !== undefined &&
        opts.facePaintVersion !== this.facePaintVersion
      ) {
        this.facePaintTex.needsUpdate = true;
        this.facePaintVersion = opts.facePaintVersion;
      }
      this.bodyUniforms.uFacePaintTex.value = this.facePaintTex ?? this.fallbackFacePaintTex;
      this.bodyUniforms.uFacePaintMix.value = 1.0;
    } else {
      this.bodyUniforms.uFacePaintTex.value = this.fallbackFacePaintTex;
      this.bodyUniforms.uFacePaintMix.value = 0.0;
    }
    this.bodyUniforms.uFlatQuadMix.value = shell.customFlatQuads ? 0.90 : 0.0;
    this.outlineUniforms.uCustomOutline.value = shell.customPaintId || shell.texturedAsset ? 1.0 : 0.0;
    const basePal = PALETTES[opts.paletteKey] || PALETTES.paper;
    const pal = applyFaceArtProfileToPalette(
      resolveLayeredPalette(basePal, skin),
      this.activeFaceArtProfile
    );
    const facePose = opts.facePose ?? DEFAULT_FACE_POSE;

    const isoPart: IsolationPart = opts.isolationPart ?? (opts.headOnly ? 'head' : 'full');
    const isFull = isoPart === 'full';
    const hasHead = isoPart === 'full' || isoPart === 'head';
    const hairOnlyView = Boolean(opts.hairOnlyView && hasHead);
    this.ensureBodyGeometry(shell);
    if (
      shell.texturedAsset &&
      this.texturedTextures.length > 1 &&
      shell.texturedAsset.materials.some((m) => m.name === 'maga_face_tex')
    ) {
      const { changed } = updateMagaAstralExpressionCanvas(facePose, opts.autoBlinkAmount ?? 0);
      if (changed && this.texturedTextures[1]) {
        this.texturedTextures[1].needsUpdate = true;
      }
    }
    if (this.bodyGeo && this.lastIsolationPart !== isoPart) {
      this.lastIsolationPart = isoPart;
      this.bodyGeo.setIndex(this.bodyPartIndices[isoPart] || this.bodyPartIndices.full);
      if (this.bodyWireLines) {
        this.bodyWireLines.geometry.setIndex(
          this.bodyPartWireIndices[isoPart] || this.bodyPartWireIndices.full
        );
      }
      const nailSide =
        isoPart === 'handR'
          ? 'handR'
          : isoPart === 'handL'
          ? 'handL'
          : isoPart === 'feet' || isoPart === 'legs'
          ? 'feet'
          : 'all';
      if (this.nailCavWireLines) {
        this.nailCavWireLines.geometry.setIndex(this.nailCavBySide[nailSide]);
      }
      if (this.nailPlateWireLines) {
        this.nailPlateWireLines.geometry.setIndex(this.nailPlateBySide[nailSide]);
      }
    }
    this.syncBodyBuffers(shell, pal, skin, facePose.smile, opts.showRebuildOverlay);

    if (isFull && !hairOnlyView && opts.cloth && opts.clothState?.enabled) {
      this.ensureClothGeometry(opts.cloth);
      this.syncClothBuffers(opts.cloth, opts);
    } else {
      if (this.clothUpperMesh) this.clothUpperMesh.visible = false;
      if (this.clothLowerOuterMesh) this.clothLowerOuterMesh.visible = false;
      if (this.clothLowerInnerMesh) this.clothLowerInnerMesh.visible = false;
      if (this.clothOutlineUpperMesh) this.clothOutlineUpperMesh.visible = false;
      if (this.clothOutlineLowerMesh) this.clothOutlineLowerMesh.visible = false;
      if (this.clothWireLines) this.clothWireLines.visible = false;
      this.pinMesh.visible = false;
      this.pinRingMesh.visible = false;
    }

    if (isFull && !hairOnlyView && opts.shorts && opts.shortsState?.enabled && opts.shorts.verts.length > 0) {
      this.ensureShortsGeometry(opts.shorts);
      this.syncShortsBuffers(opts.shorts, opts);
    } else {
      if (this.shortsOuterMesh) this.shortsOuterMesh.visible = false;
      if (this.shortsInnerMesh) this.shortsInnerMesh.visible = false;
      if (this.shortsOutlineMesh) this.shortsOutlineMesh.visible = false;
      if (this.shortsWireLines) this.shortsWireLines.visible = false;
    }

    if (isFull && !hairOnlyView && opts.cape && opts.capeState?.enabled && opts.cape.verts.length > 0) {
      this.ensureCapeGeometry(opts.cape);
      this.syncCapeBuffers(opts.cape, opts);
    } else {
      if (this.capeOuterMesh) this.capeOuterMesh.visible = false;
      if (this.capeInnerMesh) this.capeInnerMesh.visible = false;
      if (this.capeOutlineMesh) this.capeOutlineMesh.visible = false;
      if (this.capeWireLines) this.capeWireLines.visible = false;
    }

    if (isFull && !hairOnlyView && opts.mageOutfit && opts.mageOutfitState?.enabled) {
      this.ensureMageOutfitGeometry(opts.mageOutfit);
      this.syncMageOutfitBuffers(opts.mageOutfit, opts);
    } else {
      const mKeys = Object.keys(this.mageParts) as MagePartName[];
      for (let i = 0; i < mKeys.length; i++) {
        const gpu = this.mageParts[mKeys[i]];
        if (!gpu) continue;
        gpu.mesh.visible = false;
        if (gpu.innerMesh) gpu.innerMesh.visible = false;
        if (gpu.outlineMesh) gpu.outlineMesh.visible = false;
        gpu.wireLines.visible = false;
      }
    }

    const useChanel2KPbr3D =
      hasHead && Boolean(opts.hairState?.enabled) && opts.hairState?.style === 'chanel2k';

    if (hasHead && opts.scalp && opts.hairState?.enabled && opts.scalp.verts.length > 0 && !useChanel2KPbr3D) {
      this.ensureScalpGeometry(opts.scalp);
      this.syncScalpBuffers(opts.scalp, opts);
    } else {
      if (this.scalpMesh) this.scalpMesh.visible = false;
      if (this.scalpWireLines) this.scalpWireLines.visible = false;
    }

    if (opts.hair && opts.hairState?.enabled && opts.hair.verts.length > 0 && !useChanel2KPbr3D) {
      this.ensureHairGeometry(opts.hair);
      this.syncHairBuffers(opts.hair, opts, skin);
    } else {
      if (this.hairMesh) this.hairMesh.visible = false;
      if (this.hairWireLines) this.hairWireLines.visible = false;
    }

    this.updateSceneMood(opts, pal, skin);

    if (useChanel2KPbr3D && opts.hairState) {
      this.chanel2kHairPbr3d.update(
        shell,
        opts.hairState,
        opts.action ?? 'idle',
        opts.animTime ?? 0,
        facePose.headYaw,
        opts.paletteKey,
        opts.showRim,
        opts.showQuadsOverlay,
        this.bodyUniforms.uKeyDir.value,
        pal.rim,
        getGlobalScannedHairOverlayV2()
      );
    } else {
      this.chanel2kHairPbr3d.hide();
    }

    this.syncRigSkeletonGroup(shell, opts, isoPart, hairOnlyView);
  }

  private placeRigBone(
    mesh: THREE.Mesh,
    a: [number, number, number],
    b: [number, number, number],
    radius: number,
    visible: boolean
  ) {
    if (!visible) {
      mesh.visible = false;
      return;
    }
    _rigA.set(a[0], a[1], a[2]);
    _rigB.set(b[0], b[1], b[2]);
    _rigDir.subVectors(_rigB, _rigA);
    const len = _rigDir.length();
    if (len < 0.2) {
      mesh.visible = false;
      return;
    }
    _rigDir.multiplyScalar(1 / len);
    _tmpPos.addVectors(_rigA, _rigB).multiplyScalar(0.5);
    _tmpQuat.setFromUnitVectors(_rigUp, _rigDir);
    mesh.position.copy(_tmpPos);
    mesh.quaternion.copy(_tmpQuat);
    mesh.scale.set(radius, len, radius);
    mesh.visible = true;
  }

  private placeRigJoint(
    mesh: THREE.Mesh,
    p: [number, number, number],
    radius: number,
    visible: boolean
  ) {
    mesh.visible = visible;
    if (!visible) return;
    mesh.position.set(p[0], p[1], p[2]);
    mesh.scale.set(radius, radius, radius);
  }

  private syncRigSkeletonGroup(
    shell: MeshShell,
    opts: RenderOptions,
    isoPart: IsolationPart,
    hairOnlyView: boolean
  ) {
    const lr = shell.liveRigPose;
    const show = Boolean(opts.showRigSkeleton) && !hairOnlyView && Boolean(lr);
    this.rigSkeletonGroup.visible = show;
    if (!show || !lr) return;

    const isFull = isoPart === 'full';
    const showHead = isFull || isoPart === 'head';
    const showArms = isFull || isoPart === 'arms';
    const showHandL = showArms || isoPart === 'hands' || isoPart === 'handL';
    const showHandR = showArms || isoPart === 'hands' || isoPart === 'handR';
    const showLegs = isFull || isoPart === 'legs';
    const showFeet = showLegs || isoPart === 'feet';

    // Central Spine Stick ("Palito da Coluna")
    this.placeRigBone(this.boneSpinePW, lr.pelvis, lr.waist, 3.2, isFull);
    this.placeRigBone(this.boneSpineWC, lr.waist, lr.chest, 3.2, isFull);
    this.placeRigBone(this.boneSpineCN, lr.chest, lr.neck, 2.9, isFull);
    this.placeRigBone(this.boneSpineNH, lr.neck, lr.head, 2.7, showHead);
    this.placeRigBone(this.boneSpineHT, lr.head, lr.headTop, 2.4, showHead);

    // Shoulder / Pelvis Bridges
    this.placeRigBone(this.boneClavL, lr.chest, lr.shL, 1.9, isFull || isoPart === 'arms');
    this.placeRigBone(this.boneClavR, lr.chest, lr.shR, 1.9, isFull || isoPart === 'arms');
    this.placeRigBone(this.boneHipBridgeL, lr.pelvis, lr.hipL, 1.9, isFull);
    this.placeRigBone(this.boneHipBridgeR, lr.pelvis, lr.hipR, 1.9, isFull);

    // Arms & Hands
    this.placeRigBone(this.boneUpperArmL, lr.shL, lr.elL, 2.1, showArms);
    this.placeRigBone(this.boneForearmL, lr.elL, lr.wrL, 1.9, showArms);
    this.placeRigBone(this.boneHandL, lr.wrL, lr.handL, 1.15, showHandL);
    this.placeRigBone(this.boneUpperArmR, lr.shR, lr.elR, 2.1, showArms);
    this.placeRigBone(this.boneForearmR, lr.elR, lr.wrR, 1.9, showArms);
    this.placeRigBone(this.boneHandR, lr.wrR, lr.handR, 1.15, showHandR);

    for (let fi = 0; fi < 5; fi++) {
      const fL = lr.fingersL[fi];
      const bL = this.fingerBonesL[fi];
      const jL = this.fingerJointsL[fi];
      const hasFL = showHandL && Boolean(fL);
      if (fL) {
        this.placeRigBone(bL.meta, lr.wrL, fL.mcp, 0.65, hasFL);
        this.placeRigBone(bL.prox, fL.mcp, fL.pip, 0.60, hasFL);
        this.placeRigBone(bL.dist, fL.pip, fL.tip, 0.52, hasFL);
        this.placeRigJoint(jL.mcp, fL.mcp, 1.35, hasFL);
        this.placeRigJoint(jL.pip, fL.pip, 1.20, hasFL);
        this.placeRigJoint(jL.tip, fL.tip, 1.55, hasFL);
      } else {
        bL.meta.visible = bL.prox.visible = bL.dist.visible = false;
        jL.mcp.visible = jL.pip.visible = jL.tip.visible = false;
      }

      const fR = lr.fingersR[fi];
      const bR = this.fingerBonesR[fi];
      const jR = this.fingerJointsR[fi];
      const hasFR = showHandR && Boolean(fR);
      if (fR) {
        this.placeRigBone(bR.meta, lr.wrR, fR.mcp, 0.65, hasFR);
        this.placeRigBone(bR.prox, fR.mcp, fR.pip, 0.60, hasFR);
        this.placeRigBone(bR.dist, fR.pip, fR.tip, 0.52, hasFR);
        this.placeRigJoint(jR.mcp, fR.mcp, 1.35, hasFR);
        this.placeRigJoint(jR.pip, fR.pip, 1.20, hasFR);
        this.placeRigJoint(jR.tip, fR.tip, 1.55, hasFR);
      } else {
        bR.meta.visible = bR.prox.visible = bR.dist.visible = false;
        jR.mcp.visible = jR.pip.visible = jR.tip.visible = false;
      }
    }

    // Legs & Feet
    this.placeRigBone(this.boneThighL, lr.hipL, lr.kneeL, 2.2, showLegs);
    this.placeRigBone(this.boneShinL, lr.kneeL, lr.ankleL, 2.0, showLegs);
    this.placeRigBone(this.boneFootL, lr.ankleL, lr.toeL, 1.5, showFeet);
    this.placeRigBone(this.boneThighR, lr.hipR, lr.kneeR, 2.2, showLegs);
    this.placeRigBone(this.boneShinR, lr.kneeR, lr.ankleR, 2.0, showLegs);
    this.placeRigBone(this.boneFootR, lr.ankleR, lr.toeR, 1.5, showFeet);

    // Staff Bone (Base -> Grip -> Top)
    const showStaff = lr.hasStaff && (isFull || isoPart === 'arms');
    this.placeRigBone(this.boneStaffLower, lr.staffBase, lr.staffGrip, 1.8, showStaff);
    this.placeRigBone(this.boneStaffUpper, lr.staffGrip, lr.staffTop, 1.8, showStaff);
    this.placeRigJoint(this.jointStaffBase, lr.staffBase, 3.2, showStaff);
    this.placeRigJoint(this.jointStaffGrip, lr.staffGrip, 4.4, showStaff);
    this.placeRigJoint(this.jointStaffTop, lr.staffTop, 3.8, showStaff);

    // Joints
    this.placeRigJoint(this.jointPelvis, lr.pelvis, 4.9, isFull);
    this.placeRigJoint(this.jointWaist, lr.waist, 3.8, isFull);
    this.placeRigJoint(this.jointChest, lr.chest, 4.8, isFull);
    this.placeRigJoint(this.jointNeck, lr.neck, 3.6, showHead);
    this.placeRigJoint(this.jointHead, lr.head, 4.4, showHead);
    this.placeRigJoint(this.jointHeadTop, lr.headTop, 3.4, showHead);

    this.placeRigJoint(this.jointShL, lr.shL, 3.8, showArms);
    this.placeRigJoint(this.jointElL, lr.elL, 3.5, showArms);
    this.placeRigJoint(this.jointWrL, lr.wrL, 3.1, showHandL);
    this.placeRigJoint(this.jointHandL, lr.handL, 2.1, showHandL);
    this.placeRigJoint(this.jointShR, lr.shR, 3.8, showArms);
    this.placeRigJoint(this.jointElR, lr.elR, 3.5, showArms);
    this.placeRigJoint(this.jointWrR, lr.wrR, 3.1, showHandR);
    this.placeRigJoint(this.jointHandR, lr.handR, 2.1, showHandR);

    this.placeRigJoint(this.jointHipL, lr.hipL, 3.9, showLegs);
    this.placeRigJoint(this.jointKneeL, lr.kneeL, 3.6, showLegs);
    this.placeRigJoint(this.jointAnkleL, lr.ankleL, 3.2, showFeet);
    this.placeRigJoint(this.jointToeL, lr.toeL, 2.5, showFeet);
    this.placeRigJoint(this.jointHipR, lr.hipR, 3.9, showLegs);
    this.placeRigJoint(this.jointKneeR, lr.kneeR, 3.6, showLegs);
    this.placeRigJoint(this.jointAnkleR, lr.ankleR, 3.2, showFeet);
    this.placeRigJoint(this.jointToeR, lr.toeR, 2.5, showFeet);

    // Floating Hat Prop Bone + Dashed Levitation Link
    this.placeRigJoint(this.jointHatPivot, lr.hatPivot, 5.2, showHead && lr.hasHat);
    if (showHead && lr.hasHat && lr.hatDetached) {
      const tPos = this.rigHatTetherGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = tPos.array as Float32Array;
      arr[0] = lr.headTop[0];
      arr[1] = lr.headTop[1];
      arr[2] = lr.headTop[2];
      arr[3] = lr.hatPivot[0];
      arr[4] = lr.hatPivot[1];
      arr[5] = lr.hatPivot[2];
      tPos.needsUpdate = true;
      this.rigHatTetherLine.computeLineDistances();
      this.rigHatTetherLine.visible = true;
    } else {
      this.rigHatTetherLine.visible = false;
    }
  }

  public renderSingle(
    shell: MeshShell,
    w: number,
    h: number,
    yawDeg: number,
    pitchDeg: number,
    dist: number,
    targetY: number,
    ox: number,
    oy: number,
    opts: RenderOptions,
    targetX = 0,
    targetZ = 0
  ) {
    if (this.disposed || w < 8 || h < 8) return;
    this.setSize(w, h);
    this.syncSceneData(shell, opts);

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.clear();

    this.configureCamera(yawDeg, pitchDeg, dist, targetX, targetY, targetZ, w, h, ox, oy);
    this.renderer.render(this.scene, this.camera);
  }

  public renderSheet(
    shell: MeshShell,
    totalW: number,
    totalH: number,
    slots: Array<{
      vx: number;
      vy: number;
      vw: number;
      vh: number;
      yaw: number;
      pitch: number;
      dist: number;
      targetY: number;
    }>,
    opts: RenderOptions
  ) {
    if (this.disposed || totalW < 8 || totalH < 8) return;
    this.setSize(totalW, totalH);
    this.syncSceneData(shell, opts);

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, totalW, totalH);
    this.renderer.clear();

    this.renderer.setScissorTest(true);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.vw < 8 || s.vh < 8) continue;
      // WebGL viewport origin is bottom-left!
      const glY = totalH - (s.vy + s.vh);
      this.renderer.setViewport(s.vx, glY, s.vw, s.vh);
      this.renderer.setScissor(s.vx, glY, s.vw, s.vh);
      this.configureCamera(s.yaw, s.pitch, s.dist, 0, s.targetY, 0, s.vw, s.vh, 0, 0);
      this.renderer.render(this.scene, this.camera);
    }
    this.renderer.setScissorTest(false);
  }

  public renderShowcase3(
    totalW: number,
    totalH: number,
    slots: Array<{
      shell: MeshShell;
      vx: number;
      vy: number;
      vw: number;
      vh: number;
      yaw: number;
      pitch: number;
      dist: number;
      targetX: number;
      targetY: number;
      targetZ: number;
      ox: number;
      oy: number;
      opts: RenderOptions;
    }>
  ) {
    if (this.disposed || totalW < 8 || totalH < 8) return;
    this.setSize(totalW, totalH);

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, totalW, totalH);
    this.renderer.clear();

    this.renderer.setScissorTest(true);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.vw < 8 || s.vh < 8) continue;
      this.syncSceneData(s.shell, s.opts);
      const glY = totalH - (s.vy + s.vh);
      this.renderer.setViewport(s.vx, glY, s.vw, s.vh);
      this.renderer.setScissor(s.vx, glY, s.vw, s.vh);
      this.configureCamera(
        s.yaw,
        s.pitch,
        s.dist,
        s.targetX,
        s.targetY,
        s.targetZ,
        s.vw,
        s.vh,
        s.ox,
        s.oy
      );
      this.renderer.render(this.scene, this.camera);
    }
    this.renderer.setScissorTest(false);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    this.disposeBodyMeshes();
    this.disposeClothMeshes();
    this.disposeShortsMeshes();
    this.disposeHairMeshes();
    this.disposeScalpMeshes();

    this.contactShadowMesh.geometry.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowTex.dispose();
    this.shadowReceiverMesh.geometry.dispose();
    this.shadowReceiverMat.dispose();

    this.bodyMat.dispose();
    this.fallbackFacePaintTex.dispose();
    this.facePaintTex?.dispose();
    this.wingMat?.dispose();
    this.wingTex?.dispose();
    this.outlineMat.dispose();
    this.bodyWireMat.dispose();
    this.nailCavWireMat.dispose();
    this.nailPlateWireMat.dispose();

    this.clothWeaveTex.dispose();
    this.clothUpperMat.dispose();
    this.clothLowerOuterMat.dispose();
    this.clothLowerInnerMat.dispose();
    this.clothWireMat.dispose();

    this.shortsTwillTex.dispose();
    this.shortsOuterMat.dispose();
    this.shortsInnerMat.dispose();
    this.shortsWireMat.dispose();

    this.disposeCapeMeshes();
    this.capeOuterMat.dispose();
    this.capeInnerMat.dispose();
    this.capeWireMat.dispose();

    this.disposeMageOutfitMeshes();
    this.mageFabricMat.dispose();
    this.mageInnerMat.dispose();
    this.magePettiInnerMat.dispose();
    this.mageMetalMat.dispose();
    this.mageLeatherWoodMat.dispose();
    this.mageCrystalMat.dispose();
    this.mageWireMat.dispose();

    this.hairAtlasTex.dispose();
    this.hairAfroAtlasTex.dispose();
    this.hairMat.dispose();
    this.hairWireMat.dispose();
    this.scalpMat.dispose();
    this.scalpWireMat.dispose();
    this.chanel2kHairPbr3d.dispose();

    this.pinGeo.dispose();
    this.pinRingGeo.dispose();
    this.pinMat.dispose();
    this.pinRingMat.dispose();

    this.guidesGroup.traverse((obj) => {
      if (obj instanceof THREE.Line) obj.geometry.dispose();
    });
    this.guideCenterMat.dispose();
    this.guideHorizMat.dispose();

    this.rigBoneGeo.dispose();
    this.rigJointGeo.dispose();
    this.rigHatTetherGeo.dispose();
    this.rigSpineMat.dispose();
    this.rigBridgeMat.dispose();
    this.rigLeftMat.dispose();
    this.rigRightMat.dispose();
    this.rigJointGoldMat.dispose();
    this.rigJointCyanMat.dispose();
    this.rigJointLeftMat.dispose();
    this.rigJointRightMat.dispose();
    this.rigHatMat.dispose();
    this.rigHatTetherMat.dispose();
    this.rigStaffMat.dispose();
    this.rigJointStaffMat.dispose();

    this.envRT?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.domElement.parentNode) {
      this.domElement.parentNode.removeChild(this.domElement);
    }
  }
}
