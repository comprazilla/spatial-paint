import * as THREE from 'three';
import { clamp, computeJumpKinematics, lerp, smoothstep } from './deform';
import { HAIR_PALETTES } from './hairLayer';
import type { ScannedHairOverlayV2, ScannedHairPaletteV2 } from './hair2d';
import { extractHeadHairFitMap, type HeadHairFitMap, type Pt3 } from './headHairFitMap';
import type { ActionType, HairColorId, HairLayerState, MeshShell, PaletteKey } from './types';

interface HeadFrame3D {
  cx: number;
  cy: number;
  cz: number;
  rX: number;
  rY: number;
  rZ: number;
  uX: number;
  uY: number;
  uZ: number;
  fX: number;
  fY: number;
  fZ: number;
  scale: number;
}

interface RibbonSpec {
  pts: Pt3[];
  wRoot: number;
  wMid: number;
  wTip: number;
  arch: number;
  stripIdx: 0 | 1 | 2 | 3;
  layerAO: number;
  swayW: number;
  seed: number;
  phase?: number;
  nCross?: number;
  nLen?: number;
  twistTip?: number;
  layer: 'hero' | 'motion';
  rootFade?: number;
  alphaScale?: number;
}

interface MeshPassBuffers {
  pos: number[];
  norm: number[];
  tan: number[];
  uv: number[];
  ao: number[];
  seed: number[];
  sway: number[];
  phase: number[];
  rootFade: number[];
  alphaScale: number[];
  idx: number[];
  wire: number[];
}

interface LivePassData {
  vertCount: number;
  restLocalPos: Float32Array;
  restLocalNorm: Float32Array;
  restLocalTan: Float32Array;
  swayWeights: Float32Array;
  strandPhases: Float32Array;
  posAttr: THREE.BufferAttribute | null;
  normAttr: THREE.BufferAttribute | null;
  tanAttr: THREE.BufferAttribute | null;
}

function createEmptyBuffers(): MeshPassBuffers {
  return {
    pos: [],
    norm: [],
    tan: [],
    uv: [],
    ao: [],
    seed: [],
    sway: [],
    phase: [],
    rootFade: [],
    alphaScale: [],
    idx: [],
    wire: [],
  };
}

function createEmptyLivePass(): LivePassData {
  return {
    vertCount: 0,
    restLocalPos: new Float32Array(0),
    restLocalNorm: new Float32Array(0),
    restLocalTan: new Float32Array(0),
    swayWeights: new Float32Array(0),
    strandPhases: new Float32Array(0),
    posAttr: null,
    normAttr: null,
    tanAttr: null,
  };
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function catmullRomPt(p0: Pt3, p1: Pt3, p2: Pt3, p3: Pt3, t: number): Pt3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

function sampleSmoothCurve(ctrl: Pt3[], samples: number): Pt3[] {
  if (ctrl.length < 2) return ctrl.slice();
  const out: Pt3[] = [];
  const segs = ctrl.length - 1;
  for (let i = 0; i < samples; i++) {
    const g = (i / (samples - 1)) * segs;
    const idx = Math.min(segs - 1, Math.floor(g));
    const lt = g - idx;
    const p0 = ctrl[Math.max(0, idx - 1)];
    const p1 = ctrl[idx];
    const p2 = ctrl[Math.min(segs, idx + 1)];
    const p3 = ctrl[Math.min(segs, idx + 2)];
    out.push(catmullRomPt(p0, p1, p2, p3, lt));
  }
  return out;
}

function setRgbSrgb(target: THREE.Color, rgb: [number, number, number]): void {
  target.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

/**
 * Layer 0 Painted Scalp Hair-Root Texture (512x512).
 * Soft matte painted follicle base with fine combed root strokes so the scalp
 * glued directly onto the head mesh blends imperceptibly into forehead skin.
 */
function createPaintedScalpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(S, S);
    const data = img.data;
    for (let py = 0; py < S; py++) {
      const v = py / (S - 1);
      for (let px = 0; px < S; px++) {
        const u = px / (S - 1);
        const stroke1 = 0.5 + 0.5 * Math.sin(u * Math.PI * 160.0 + Math.sin(v * 9.0) * 0.8);
        const stroke2 = 0.5 + 0.5 * Math.sin(u * Math.PI * 340.0 + 1.5 + v * 5.0);
        const grain = hash01(px * 19.3 + py * 47.1);
        const rootDensity = lerp(0.56, 0.86, smoothstep(0.0, 0.35, v));
        const tone = clamp(
          rootDensity * (0.86 + stroke1 * 0.10 + stroke2 * 0.04 + (grain - 0.5) * 0.04),
          0.26,
          0.96
        );
        const edgeJitter = 0.84 + stroke1 * 0.12 + stroke2 * 0.04;
        const idx = (py * S + px) * 4;
        const tb = Math.round(tone * 255);
        data[idx] = tb;
        data[idx + 1] = tb;
        data[idx + 2] = tb;
        data[idx + 3] = Math.round(clamp(edgeJitter, 0, 1) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Industry-Standard 1024x1024 Multi-Density Hair Card PBR Texture Atlas (4 U-strips):
 * - Strip 0: Dense Base Clump Card (solid matte-silk body + soft feathered sides + clean tapered Chanel tip)
 * - Strip 1: Medium Sculpting Clump Card (lush combed strands + smooth tapered tips)
 * - Strip 2: Fine Breakup / Sheen Card (silky multi-strand separation + graceful razor-cut ends)
 * - Strip 3: Airy Motion / Flyaway Card (delicate wispy filaments for Layer 3 motion points)
 */
function createIndustryHairCardAtlas(maxAnisotropy: number): {
  albedoAlphaTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture;
  roughnessTex: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const stripW = 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = W;
  albedoCanvas.height = H;
  const aCtx = albedoCanvas.getContext('2d');

  const normCanvas = document.createElement('canvas');
  normCanvas.width = W;
  normCanvas.height = H;
  const nCtx = normCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rCtx = roughCanvas.getContext('2d');

  if (aCtx && nCtx && rCtx) {
    const aImg = aCtx.createImageData(W, H);
    const nImg = nCtx.createImageData(W, H);
    const rImg = rCtx.createImageData(W, H);
    const aData = aImg.data;
    const nData = nImg.data;
    const rData = rImg.data;

    interface MicroFiber {
      uRoot: number;
      uTip: number;
      halfW: number;
      vStart: number;
      vEnd: number;
      waveAmp: number;
      waveFreq: number;
      wavePhase: number;
      tone: number;
      rough: number;
    }

    const stripFibers: MicroFiber[][] = [[], [], [], []];

    const addFibers = (
      sIdx: number,
      count: number,
      uSpread: number,
      wMin: number,
      wMax: number,
      vEndMin: number,
      vEndMax: number,
      waveScale: number,
      seedOff: number
    ) => {
      const list = stripFibers[sIdx];
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const h1 = hash01(i * 13.7 + seedOff);
        const h2 = hash01(i * 29.3 + seedOff * 2.1);
        const h3 = hash01(i * 47.1 + seedOff * 3.7);
        const h4 = hash01(i * 61.9 + seedOff * 5.3);
        const uBase = 0.5 + (t - 0.5) * uSpread + (h1 - 0.5) * 0.024;
        const edgeDist = Math.abs(uBase - 0.5) * 2.0;
        const vEnd = clamp(
          lerp(vEndMax, vEndMin, edgeDist * edgeDist * 0.72 + h2 * 0.28),
          0.44,
          0.996
        );
        const uTip = clamp(
          uBase + (0.5 - uBase) * (sIdx <= 1 ? 0.32 : 0.24) + (h3 - 0.5) * 0.032,
          0.04,
          0.96
        );
        list.push({
          uRoot: clamp(uBase, 0.02, 0.98),
          uTip,
          halfW: lerp(wMin, wMax, h4),
          vStart: sIdx === 3 ? h1 * 0.05 : 0.0,
          vEnd,
          waveAmp: (0.002 + h2 * 0.0045) * waveScale,
          waveFreq: 2.2 + h3 * 2.6,
          wavePhase: h4 * Math.PI * 2,
          tone: 0.68 + h1 * 0.28,
          rough: lerp(0.28, 0.44, h3),
        });
      }
    };

    // Strip 0: Dense base clump (full silky coverage + smooth feathered taper at ends!)
    addFibers(0, 96, 0.90, 0.009, 0.019, 0.82, 0.996, 0.42, 11.3);
    // Strip 1: Medium sculpted hero clump (graceful tapered Chanel ends!)
    addFibers(1, 78, 0.86, 0.0085, 0.017, 0.74, 0.995, 0.54, 37.9);
    // Strip 2: Fine silk breakup / glossy top strand
    addFibers(2, 60, 0.82, 0.0075, 0.0145, 0.66, 0.99, 0.68, 73.1);
    // Strip 3: Delicate airy motion-tip & flyaway wisps
    addFibers(3, 34, 0.76, 0.006, 0.0115, 0.52, 0.98, 0.90, 119.7);

    const nBins = 32;
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const fibers = stripFibers[sIdx];
      const bins: MicroFiber[][] = Array.from({ length: nBins }, () => []);
      for (let f = 0; f < fibers.length; f++) {
        const fb = fibers[f];
        const minU = clamp(Math.min(fb.uRoot, fb.uTip) - fb.halfW - fb.waveAmp - 0.02, 0, 1);
        const maxU = clamp(Math.max(fb.uRoot, fb.uTip) + fb.halfW + fb.waveAmp + 0.02, 0, 1);
        const b0 = Math.max(0, Math.floor(minU * nBins));
        const b1 = Math.min(nBins - 1, Math.floor(maxU * nBins));
        for (let b = b0; b <= b1; b++) bins[b].push(fb);
      }

      const xOff = sIdx * stripW;
      for (let py = 0; py < H; py++) {
        const v = py / (H - 1);
        const rootDark = smoothstep(0.0, 0.16, v);
        for (let px = 0; px < stripW; px++) {
          const u = px / (stripW - 1);
          const bin = bins[Math.min(nBins - 1, Math.floor(u * nBins))];

          let maxAlpha = 0;
          let toneAcc = 0;
          let toneW = 0;
          let nxAcc = 0;
          let nyAcc = 0;
          let roughAcc = 0;
          let fiberCrevice = 0;

          // Cohesive satin backing on Strip 0 & 1 so inner hair cards never leave thin see-through gaps!
          if (sIdx <= 1) {
            const edgeDist = Math.abs(u - 0.5) * 2.0;
            const widthAtV = 1.0 - smoothstep(sIdx === 0 ? 0.62 : 0.52, 0.99, v) * (sIdx === 0 ? 0.78 : 0.88);
            const bodyAlpha =
              (1.0 - smoothstep(widthAtV * (sIdx === 0 ? 0.74 : 0.62), widthAtV * 1.02, edgeDist)) *
              (1.0 - smoothstep(sIdx === 0 ? 0.90 : 0.86, 0.995, v));
            if (bodyAlpha > 0.01) {
              const fine1 = 0.5 + 0.5 * Math.sin(u * 270.0 + Math.sin(v * 5.0) * 0.55);
              const fine2 = 0.5 + 0.5 * Math.sin(u * 560.0 + 1.1);
              maxAlpha = bodyAlpha * (sIdx === 0 ? 0.98 : 0.92);
              toneAcc += (0.71 + fine1 * 0.10 + fine2 * 0.05) * maxAlpha;
              toneW += maxAlpha;
              nxAcc += Math.cos(u * 270.0) * 0.14 * maxAlpha;
              roughAcc += 0.37 * maxAlpha;
            }
          }

          for (let k = 0; k < bin.length; k++) {
            const fb = bin[k];
            if (v < fb.vStart || v > fb.vEnd) continue;
            const tv = (v - fb.vStart) / Math.max(0.001, fb.vEnd - fb.vStart);
            const cU =
              lerp(fb.uRoot, fb.uTip, tv) +
              Math.sin(tv * fb.waveFreq + fb.wavePhase) * fb.waveAmp * smoothstep(0.0, 0.2, tv);

            const tipTaper = 1.0 - smoothstep(0.55, 1.0, tv);
            const hw = fb.halfW * (0.20 + 0.80 * Math.pow(tipTaper, 0.62));
            const du = u - cU;
            const absDu = Math.abs(du);
            if (absDu >= hw * 1.2) continue;

            const normD = absDu / hw;
            const softStart = sIdx >= 2 ? 0.28 : 0.44;
            const cov =
              (1.0 - smoothstep(softStart, 1.08, normD)) *
              (1.0 - smoothstep(0.78, 1.0, tv) * (sIdx >= 2 ? 0.48 : 0.22));
            if (cov <= 0.002) continue;

            const cyl = Math.sqrt(Math.max(0.0, 1.0 - clamp(normD * normD, 0, 1)));
            const microTone = fb.tone * (0.85 + 0.16 * cyl);
            const signedNx = clamp(du / hw, -1, 1) * 0.44;
            const waveSlopeY =
              Math.cos(tv * fb.waveFreq + fb.wavePhase) * fb.waveAmp * fb.waveFreq * 1.1;

            if (cov > maxAlpha) maxAlpha = cov;
            toneAcc += microTone * cov;
            toneW += cov;
            nxAcc += signedNx * cov;
            nyAcc += waveSlopeY * cov;
            roughAcc += fb.rough * cov;
            if (normD > 0.64) {
              fiberCrevice = Math.max(fiberCrevice, smoothstep(0.64, 0.96, normD) * cov);
            }
          }

          const idx = (py * W + (xOff + px)) * 4;
          const finalTone =
            toneW > 0.001
              ? clamp(
                  (toneAcc / toneW) * (0.86 + 0.14 * rootDark) * (1.0 - fiberCrevice * 0.10),
                  0.22,
                  0.98
                )
              : 0.70;
          const finalRough =
            toneW > 0.001 ? clamp(roughAcc / toneW + fiberCrevice * 0.08, 0.26, 0.76) : 0.42;
          const nx = toneW > 0.001 ? clamp(nxAcc / toneW, -0.48, 0.48) : 0;
          const ny = toneW > 0.001 ? clamp(nyAcc / toneW, -0.18, 0.18) : 0;
          const nz = Math.sqrt(Math.max(0.32, 1.0 - nx * nx - ny * ny));

          const toneByte = Math.round(finalTone * 255);
          aData[idx] = toneByte;
          aData[idx + 1] = toneByte;
          aData[idx + 2] = toneByte;
          aData[idx + 3] = Math.round(clamp(maxAlpha, 0, 1) * 255);

          nData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
          nData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          nData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          nData[idx + 3] = 255;

          const rByte = Math.round(finalRough * 255);
          rData[idx] = rByte;
          rData[idx + 1] = rByte;
          rData[idx + 2] = rByte;
          rData[idx + 3] = 255;
        }
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  const albedoAlphaTex = new THREE.CanvasTexture(albedoCanvas);
  albedoAlphaTex.flipY = false;
  albedoAlphaTex.colorSpace = THREE.SRGBColorSpace;
  albedoAlphaTex.anisotropy = aniso;
  albedoAlphaTex.needsUpdate = true;

  const normalTex = new THREE.CanvasTexture(normCanvas);
  normalTex.flipY = false;
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.anisotropy = aniso;
  normalTex.needsUpdate = true;

  const roughnessTex = new THREE.CanvasTexture(roughCanvas);
  roughnessTex.flipY = false;
  roughnessTex.colorSpace = THREE.NoColorSpace;
  roughnessTex.anisotropy = aniso;
  roughnessTex.needsUpdate = true;

  return { albedoAlphaTex, normalTex, roughnessTex };
}

/**
 * Industry-Standard 4-Layer AAA 3D Hair Card Grooming System for Chanel 2K:
 *
 * - Layer 0 (`scalpMesh`): Matte Painted Scalp Root Cap cloned directly from live `shell` triangles
 *   (0.14u glued onto skin, feathered hairline margin — mathematically impossible to have bald spots!).
 * - Layer 1 (`volumeMesh`): Recessed, watertight 360° Matte-Velvet Inner Volume Shell sitting strictly
 *   INSIDE Layer 2 (`-1.4u` inset) so cards NEVER clip through it, with seam-free parted-crown UVs
 *   (ZERO top-view pinwheel!) and full behind-ear/back coverage.
 * - Layer 2 (`mesh`): 3 Concentric Tiers of Industry Layered Hair Cards (100+ curved skull-hugging
 *   clump cards with **78% Unified Head-Dome Normal Blending** so all cards shade seamlessly as ONE
 *   silky sculpted volume with zero card-seam stripes, zero back-center angle-wrap gap, clean off-center
 *   parting, right diagonal brow-clearing sweep, left sleek temple tuck, and 360° behind-ear Chanel bell!).
 * - Layer 3 (`wispyMesh`): Dedicated Lightweight Translucent Motion Layer at curved Chanel tips & outer
 *   flyaways (`1.45x` fluid walking/turn responsiveness, strict ZERO artificial wind in `idle`!).
 */
export class Chanel2KHairPbr3D {
  public readonly scalpMesh: THREE.Mesh;
  public readonly volumeMesh: THREE.Mesh;
  public readonly mesh: THREE.Mesh;
  public readonly wispyMesh: THREE.Mesh;
  public readonly wireLines: THREE.LineSegments;

  public readonly scalpMaterial: THREE.MeshStandardMaterial;
  public readonly volumeMaterial: THREE.MeshPhysicalMaterial;
  public readonly material: THREE.MeshPhysicalMaterial;
  public readonly wispyMaterial: THREE.MeshPhysicalMaterial;

  private readonly scalpGeo: THREE.BufferGeometry;
  private readonly volumeGeo: THREE.BufferGeometry;
  private readonly geometry: THREE.BufferGeometry;
  private readonly wispyGeo: THREE.BufferGeometry;
  private readonly wireGeo: THREE.BufferGeometry;
  private readonly wireMat: THREE.LineBasicMaterial;

  private readonly scalpTex: THREE.CanvasTexture;
  private readonly albedoAlphaTex: THREE.CanvasTexture;
  private readonly normalTex: THREE.CanvasTexture;
  private readonly roughnessTex: THREE.CanvasTexture;

  private readonly uniforms: {
    uKeyDir: { value: THREE.Vector3 };
    uDeep: { value: THREE.Color };
    uShd: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uLit: { value: THREE.Color };
    uSpec: { value: THREE.Color };
    uRimColor: { value: THREE.Color };
    uRimStrength: { value: number };
  };

  private scalpBuiltShell: MeshShell | null = null;
  private scalpOrigVerts: Int32Array = new Int32Array(0);
  private scalpPosAttr: THREE.BufferAttribute | null = null;
  private scalpNormAttr: THREE.BufferAttribute | null = null;

  private parentShell: MeshShell | null = null;
  private anchorIdx: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  private anchorCenterRest: [number, number, number] = [0, 158, -6];
  private restBasisR: [number, number, number] = [1, 0, 0];
  private restBasisU: [number, number, number] = [0, 1, 0];
  private restBasisF: [number, number, number] = [0, 0, 1];
  private anchorSpanRest = 50;

  private builtKey = '';
  private volumePass: LivePassData = createEmptyLivePass();
  private heroPass: LivePassData = createEmptyLivePass();
  private motionPass: LivePassData = createEmptyLivePass();

  private prevHeadYaw = 0;
  private lagYaw = 0;
  private lagVel = 0;

  private attachScalpShader(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uDeep = this.uniforms.uDeep;
      shader.uniforms.uShd = this.uniforms.uShd;
      shader.uniforms.uMid = this.uniforms.uMid;

      shader.vertexShader =
        `attribute float aScalpAlpha;
         attribute float aPartShadow;
         varying float vScalpAlpha;
         varying float vPartShadow;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vScalpAlpha = aScalpAlpha;
           vPartShadow = aPartShadow;`
        );

      shader.fragmentShader =
        `uniform vec3 uDeep;
         uniform vec3 uShd;
         uniform vec3 uMid;
         varying float vScalpAlpha;
         varying float vPartShadow;\n` +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float strokeVal = clamp(diffuseColor.r, 0.0, 1.0);
           vec3 rootCol = mix(uDeep, mix(uShd, uMid, 0.58), strokeVal);
           diffuseColor.rgb = rootCol * vPartShadow;
           float feathered = smoothstep(0.04, 0.90, vScalpAlpha * (0.74 + 0.34 * diffuseColor.a));
           diffuseColor.a = feathered;`
        );
    };
  }

  private attachHairShader(
    mat: THREE.MeshPhysicalMaterial,
    tier: 'volume' | 'hero' | 'motion'
  ): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uKeyDir = this.uniforms.uKeyDir;
      shader.uniforms.uDeep = this.uniforms.uDeep;
      shader.uniforms.uShd = this.uniforms.uShd;
      shader.uniforms.uMid = this.uniforms.uMid;
      shader.uniforms.uLit = this.uniforms.uLit;
      shader.uniforms.uSpec = this.uniforms.uSpec;
      shader.uniforms.uRimColor = this.uniforms.uRimColor;
      shader.uniforms.uRimStrength = this.uniforms.uRimStrength;

      shader.vertexShader =
        `attribute vec3 aHairTangent;
         attribute float aLayerAO;
         attribute float aStrandSeed;
         attribute float aRootFade;
         attribute float aAlphaScale;
         uniform vec3 uKeyDir;
         varying vec3 vHairTanV;
         varying vec3 vKeyDirV;
         varying float vLayerAO;
         varying float vStrandSeed;
         varying float vRootFade;
         varying float vAlphaScale;
         varying vec2 vHairUv;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vHairTanV = normalize((viewMatrix * vec4(mat3(modelMatrix) * aHairTangent, 0.0)).xyz);
           vKeyDirV = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
           vLayerAO = aLayerAO;
           vStrandSeed = aStrandSeed;
           vRootFade = aRootFade;
           vAlphaScale = aAlphaScale;
           vHairUv = uv;`
        );

      const alphaExtra =
        tier === 'motion'
          ? `float rootSoft = mix(1.0, smoothstep(0.0, 0.28, vHairUv.y), vRootFade);
             float tipAiry = 1.0 - smoothstep(0.74, 1.0, vHairUv.y) * 0.36;
             diffuseColor.a *= rootSoft * tipAiry * vAlphaScale;`
          : tier === 'hero'
          ? `float rootSoft = mix(1.0, smoothstep(0.0, 0.14, vHairUv.y), vRootFade);
             diffuseColor.a *= rootSoft * vAlphaScale;`
          : `diffuseColor.a = 1.0;`;

      const pigmentToneMul = tier === 'volume' ? '0.84' : '1.0';
      const specPrimMul = tier === 'volume' ? '0.08' : tier === 'hero' ? '0.36' : '0.40';
      const specSecMul = tier === 'volume' ? '0.06' : '0.20';
      const rimMul = tier === 'volume' ? '0.10' : '0.24';

      shader.fragmentShader =
        `uniform vec3 uDeep;
         uniform vec3 uShd;
         uniform vec3 uMid;
         uniform vec3 uLit;
         uniform vec3 uSpec;
         uniform vec3 uRimColor;
         uniform float uRimStrength;
         varying vec3 vHairTanV;
         varying vec3 vKeyDirV;
         varying float vLayerAO;
         varying float vStrandSeed;
         varying float vRootFade;
         varying float vAlphaScale;
         varying vec2 vHairUv;\n` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
             float fiberVal = clamp(diffuseColor.r + (vStrandSeed - 0.5) * 0.07, 0.0, 1.0);
             float rootShadow = mix(0.78, 1.0, smoothstep(0.0, 0.18, vHairUv.y));
             float aoFactor = clamp(vLayerAO * rootShadow * ${pigmentToneMul}, 0.28, 1.0);
             vec3 hairPigment;
             if (fiberVal < 0.35) {
               hairPigment = mix(uDeep, uShd, fiberVal / 0.35);
             } else if (fiberVal < 0.72) {
               hairPigment = mix(uShd, uMid, (fiberVal - 0.35) / 0.37);
             } else {
               hairPigment = mix(uMid, uLit, (fiberVal - 0.72) / 0.28);
             }
             diffuseColor.rgb = hairPigment * aoFactor;
             ${alphaExtra}`
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
             vec3 hT = normalize(vHairTanV);
             vec3 hN = normalize(normal);
             vec3 hV = normalize(vViewPosition);
             vec3 hL = normalize(vKeyDirV);
             vec3 hH = normalize(hL + hV);

             float microShift = (diffuseColor.r - 0.5) * 0.14 + (vStrandSeed - 0.5) * 0.08;
             vec3 T1 = normalize(hT + hN * (-0.08 + microShift));
             vec3 T2 = normalize(hT + hN * (0.14 + microShift));

             float dotTH1 = dot(T1, hH);
             float sinTH1 = sqrt(max(0.0, 1.0 - dotTH1 * dotTH1));
             float primarySpec = smoothstep(-0.85, 0.08, dotTH1) * pow(sinTH1, 38.0);

             float dotTH2 = dot(T2, hH);
             float sinTH2 = sqrt(max(0.0, 1.0 - dotTH2 * dotTH2));
             float secondarySpec = pow(sinTH2, 14.0);

             float wrapLit = smoothstep(-0.40, 0.58, dot(hN, hL));
             float anisoMask = smoothstep(0.03, 0.16, vHairUv.y) * (1.0 - smoothstep(0.90, 1.0, vHairUv.y)) * vLayerAO;

             reflectedLight.directSpecular +=
               uSpec * primarySpec * ${specPrimMul} * wrapLit * anisoMask +
               mix(uLit, uSpec, 0.45) * secondarySpec * ${specSecMul} * wrapLit * anisoMask;

             float fresnel = pow(1.0 - clamp(abs(dot(hN, hV)), 0.0, 1.0), 3.4);
             reflectedLight.indirectSpecular +=
               mix(uLit, uRimColor, 0.20) * fresnel * (${rimMul} * (0.55 + uRimStrength)) * vLayerAO;`
          );
    };
  }

  constructor(maxAnisotropy: number) {
    this.scalpTex = createPaintedScalpTexture(maxAnisotropy);
    const maps = createIndustryHairCardAtlas(maxAnisotropy);
    this.albedoAlphaTex = maps.albedoAlphaTex;
    this.normalTex = maps.normalTex;
    this.roughnessTex = maps.roughnessTex;

    this.uniforms = {
      uKeyDir: { value: new THREE.Vector3(-0.42, 0.62, 0.66).normalize() },
      uDeep: { value: new THREE.Color(0x4e5561) },
      uShd: { value: new THREE.Color(0x848b98) },
      uMid: { value: new THREE.Color(0xc2c8d1) },
      uLit: { value: new THREE.Color(0xe0e4eb) },
      uSpec: { value: new THREE.Color(0xf6f8fb) },
      uRimColor: { value: new THREE.Color(0xedf0f5) },
      uRimStrength: { value: 0.24 },
    };

    // LAYER 0: Soft Matte Painted Scalp Root Material (glued directly onto head mesh!)
    this.scalpMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.scalpTex,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.30,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.FrontSide,
    });
    this.attachScalpShader(this.scalpMaterial);

    // LAYER 1: Recessed Matte-Velvet Inner Volume Blockout Material (strictly INSIDE Layer 2!)
    this.volumeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.scalpTex,
      roughness: 0.78,
      metalness: 0.0,
      sheen: 0.14,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xd8dde6),
      envMapIntensity: 0.34,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
    });
    this.attachHairShader(this.volumeMaterial, 'volume');

    // LAYER 2: Industry-Standard Layered Hair Cards Material (Unified Dome Normals + Silky PBR Sheen!)
    this.material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.albedoAlphaTex,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.28, 0.16),
      roughnessMap: this.roughnessTex,
      roughness: 0.38,
      metalness: 0.02,
      sheen: 0.44,
      sheenRoughness: 0.34,
      sheenColor: new THREE.Color(0xf4f6f9),
      envMapIntensity: 0.56,
      side: THREE.DoubleSide,
      alphaTest: 0.32,
      transparent: false,
      depthWrite: true,
    });
    this.attachHairShader(this.material, 'hero');

    // LAYER 3: Lightweight Translucent Motion Layer (feathered tips & airy outer flyaways!)
    this.wispyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.albedoAlphaTex,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.24, 0.14),
      roughnessMap: this.roughnessTex,
      roughness: 0.36,
      metalness: 0.02,
      sheen: 0.48,
      sheenRoughness: 0.32,
      sheenColor: new THREE.Color(0xf8f9fb),
      envMapIntensity: 0.60,
      side: THREE.DoubleSide,
      alphaTest: 0.015,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.attachHairShader(this.wispyMaterial, 'motion');

    this.scalpGeo = new THREE.BufferGeometry();
    this.volumeGeo = new THREE.BufferGeometry();
    this.geometry = new THREE.BufferGeometry();
    this.wispyGeo = new THREE.BufferGeometry();
    this.wireGeo = new THREE.BufferGeometry();
    this.wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthTest: true,
    });

    this.scalpMesh = new THREE.Mesh(this.scalpGeo, this.scalpMaterial);
    this.scalpMesh.castShadow = false;
    this.scalpMesh.receiveShadow = true;
    this.scalpMesh.frustumCulled = false;
    this.scalpMesh.renderOrder = 2;
    this.scalpMesh.visible = false;

    this.volumeMesh = new THREE.Mesh(this.volumeGeo, this.volumeMaterial);
    this.volumeMesh.castShadow = true;
    this.volumeMesh.receiveShadow = true;
    this.volumeMesh.frustumCulled = false;
    this.volumeMesh.renderOrder = 3;
    this.volumeMesh.visible = false;

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;

    this.wispyMesh = new THREE.Mesh(this.wispyGeo, this.wispyMaterial);
    this.wispyMesh.castShadow = false;
    this.wispyMesh.receiveShadow = true;
    this.wispyMesh.frustumCulled = false;
    this.wispyMesh.renderOrder = 6;
    this.wispyMesh.visible = false;

    this.wireLines = new THREE.LineSegments(this.wireGeo, this.wireMat);
    this.wireLines.frustumCulled = false;
    this.wireLines.visible = false;
    this.wireLines.renderOrder = 12;
  }

  /**
   * LAYER 0: Extracts actual scalp triangles directly from `shell`!
   * Glued 0.14u directly onto real skin with feathered painted hairline margin.
   */
  private ensurePaintedScalpMesh(shell: MeshShell, fit: HeadHairFitMap, partTheta: number): void {
    if (this.scalpBuiltShell === shell && this.scalpOrigVerts.length > 0) return;
    this.scalpBuiltShell = shell;

    const V = shell.verts.length;
    const rxArr = shell.restX;
    const ryArr = shell.restY;
    const rzArr = shell.restZ;

    const vAlpha = new Float32Array(V);
    const vPartShd = new Float32Array(V);
    const vU = new Float32Array(V);
    const vV = new Float32Array(V);

    const frontHairlinePolar = Math.acos(
      clamp((fit.hairlineFrontY - fit.cy) / Math.max(18, fit.crownTopY - fit.cy), -0.95, 0.98)
    );

    for (let i = 0; i < V; i++) {
      const x = rxArr[i];
      const y = ryArr[i];
      const z = rzArr[i];
      if (y < fit.napeY - 12) continue;

      const dx = x - fit.cx;
      const dy = y - fit.cy;
      const dz = z - fit.cz;
      const r = Math.hypot(dx, dy, dz);
      if (r < 10) continue;

      const polar = Math.acos(clamp(dy / r, -1, 1));
      const theta = Math.atan2(dx, dz);
      const absT = Math.abs(theta);

      const templeDip = smoothstep(0.38, 1.08, absT) * 0.22;
      const earLift = Math.exp(-Math.pow((absT - 1.46) / 0.22, 2)) * 0.22;
      const backDrop = smoothstep(1.65, 2.35, absT) * 0.72;
      // Pull center-front hairline slightly tighter so painted roots tuck invisibly beneath hair cards
      const maxPolar = frontHairlinePolar - 0.01 + templeDip - earLift + backDrop;

      let alpha = smoothstep(maxPolar + 0.12, maxPolar - 0.08, polar);

      if (z > 4 && y < fit.browY + 5.0 && absT < 1.0) {
        alpha *= smoothstep(fit.browY + 3.0, fit.browY + 7.2, y);
      }

      const ax = Math.abs(x);
      if (
        ax > fit.earX - 5.2 &&
        y < fit.earTopY + 1.5 &&
        y > fit.earLobeY - 3.0 &&
        z > fit.earBackZ - 1.5 &&
        z < fit.earFrontZ + 3.5
      ) {
        const earExclude =
          smoothstep(fit.earX - 5.2, fit.earX - 2.0, ax) *
          smoothstep(fit.earTopY + 1.5, fit.earTopY - 1.5, y);
        alpha *= 1.0 - earExclude;
      }

      if (alpha > 0.004) {
        vAlpha[i] = alpha;
        const dPart = Math.abs(wrapAngle(theta - partTheta));
        const partRootDark = Math.exp(-Math.pow(dPart / 0.15, 2)) * smoothstep(0.02, 0.22, polar) * 0.20;
        vPartShd[i] = clamp(0.86 - partRootDark - smoothstep(1.8, Math.PI, absT) * 0.10, 0.50, 0.94);
        vU[i] = ((theta + Math.PI) / (Math.PI * 2)) * 4.0;
        vV[i] = clamp(polar / Math.max(0.4, maxPolar), 0, 1);
      }
    }

    const remap = new Int32Array(V).fill(-1);
    const origVerts: number[] = [];
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const alphaAttr: number[] = [];
    const partShdAttr: number[] = [];
    const idx: number[] = [];

    const ensureVert = (vi: number): number => {
      let ni = remap[vi];
      if (ni !== -1) return ni;
      ni = origVerts.length;
      remap[vi] = ni;
      origVerts.push(vi);
      pos.push(rxArr[vi], ryArr[vi], rzArr[vi]);
      norm.push(shell.restNorms[vi * 3], shell.restNorms[vi * 3 + 1], shell.restNorms[vi * 3 + 2]);
      uv.push(vU[vi], vV[vi]);
      alphaAttr.push(vAlpha[vi]);
      partShdAttr.push(vPartShd[vi]);
      return ni;
    };

    const faces = shell.faces;
    for (let f = 0; f < faces.length; f++) {
      const fv = faces[f].v;
      let anyHit = false;
      for (let k = 0; k < fv.length; k++) {
        if (vAlpha[fv[k]] > 0.01) {
          anyHit = true;
          break;
        }
      }
      if (!anyHit) continue;
      const i0 = ensureVert(fv[0]);
      for (let k = 1; k < fv.length - 1; k++) {
        const i1 = ensureVert(fv[k]);
        const i2 = ensureVert(fv[k + 1]);
        idx.push(i0, i1, i2);
      }
    }

    this.scalpOrigVerts = new Int32Array(origVerts);
    this.scalpPosAttr = new THREE.BufferAttribute(new Float32Array(pos), 3);
    this.scalpPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.scalpNormAttr = new THREE.BufferAttribute(new Float32Array(norm), 3);
    this.scalpNormAttr.setUsage(THREE.DynamicDrawUsage);

    this.scalpGeo.setAttribute('position', this.scalpPosAttr);
    this.scalpGeo.setAttribute('normal', this.scalpNormAttr);
    this.scalpGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    this.scalpGeo.setAttribute('aScalpAlpha', new THREE.BufferAttribute(new Float32Array(alphaAttr), 1));
    this.scalpGeo.setAttribute('aPartShadow', new THREE.BufferAttribute(new Float32Array(partShdAttr), 1));
    this.scalpGeo.setIndex(idx);
    this.scalpGeo.computeBoundingSphere();
  }

  private syncPaintedScalpToLiveShell(shell: MeshShell): void {
    if (!this.scalpPosAttr || !this.scalpNormAttr) return;
    const orig = this.scalpOrigVerts;
    const count = orig.length;
    if (count === 0) return;

    const pArr = this.scalpPosAttr.array as Float32Array;
    const nArr = this.scalpNormAttr.array as Float32Array;
    const verts = shell.verts;
    const vNorms = shell.vNorms;

    for (let k = 0; k < count; k++) {
      const oi = orig[k];
      const oi3 = oi * 3;
      const k3 = k * 3;
      const nx = vNorms[oi3];
      const ny = vNorms[oi3 + 1];
      const nz = vNorms[oi3 + 2];
      const v = verts[oi];
      pArr[k3] = v.x + nx * 0.14;
      pArr[k3 + 1] = v.y + ny * 0.14;
      pArr[k3 + 2] = v.z + nz * 0.14;
      nArr[k3] = nx;
      nArr[k3 + 1] = ny;
      nArr[k3 + 2] = nz;
    }

    this.scalpPosAttr.needsUpdate = true;
    this.scalpNormAttr.needsUpdate = true;
  }

  private buildCraniumBasis(
    tx: number,
    ty: number,
    tz: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    fx: number,
    fy: number,
    fz: number,
    bx: number,
    by: number,
    bz: number
  ): HeadFrame3D {
    const cx = (lx + rx + fx + bx) * 0.25;
    const cy = (ly + ry + fy + by) * 0.25;
    const cz = (lz + rz + fz + bz) * 0.25;

    let rX = rx - lx;
    let rY = ry - ly;
    let rZ = rz - lz;
    const span = Math.hypot(rX, rY, rZ) || 50;
    rX /= span;
    rY /= span;
    rZ /= span;

    let fX = fx - bx;
    let fY = fy - by;
    let fZ = fz - bz;
    const fDotR = fX * rX + fY * rY + fZ * rZ;
    fX -= rX * fDotR;
    fY -= rY * fDotR;
    fZ -= rZ * fDotR;
    const fl = Math.hypot(fX, fY, fZ) || 1;
    fX /= fl;
    fY /= fl;
    fZ /= fl;

    let uX = fY * rZ - fZ * rY;
    let uY = fZ * rX - fX * rZ;
    let uZ = fX * rY - fY * rX;
    const ul = Math.hypot(uX, uY, uZ) || 1;
    uX /= ul;
    uY /= ul;
    uZ /= ul;

    const topDotU = (tx - cx) * uX + (ty - cy) * uY + (tz - cz) * uZ;
    if (topDotU < 0) {
      uX = -uX;
      uY = -uY;
      uZ = -uZ;
      fX = -fX;
      fY = -fY;
      fZ = -fZ;
    }

    rX = uY * fZ - uZ * fY;
    rY = uZ * fX - uX * fZ;
    rZ = uX * fY - uY * fX;
    const rl2 = Math.hypot(rX, rY, rZ) || 1;
    rX /= rl2;
    rY /= rl2;
    rZ /= rl2;

    return { cx, cy, cz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ, scale: span };
  }

  private ensureHeadAnchors(shell: MeshShell): void {
    if (this.parentShell === shell) return;
    this.parentShell = shell;

    const V = shell.verts.length;
    let iTop = 0;
    let iLeft = 0;
    let iRight = 0;
    let iFront = 0;
    let iBack = 0;
    let maxY = -1e9;
    let minX = 1e9;
    let maxX = -1e9;
    let maxZ = -1e9;
    let minZ = 1e9;

    for (let i = 0; i < V; i++) {
      const rx = shell.restX[i];
      const ry = shell.restY[i];
      const rz = shell.restZ[i];
      if (ry < 118) continue;
      if (ry > maxY) {
        maxY = ry;
        iTop = i;
      }
      if (ry > 144 && ry < 170) {
        if (rx < minX) {
          minX = rx;
          iLeft = i;
        }
        if (rx > maxX) {
          maxX = rx;
          iRight = i;
        }
        if (Math.abs(rx) < 10 && rz > maxZ) {
          maxZ = rz;
          iFront = i;
        }
        if (Math.abs(rx) < 12 && rz < minZ) {
          minZ = rz;
          iBack = i;
        }
      }
    }

    this.anchorIdx = [iTop, iLeft, iRight, iFront, iBack];
    const restBasis = this.buildCraniumBasis(
      shell.restX[iTop],
      shell.restY[iTop],
      shell.restZ[iTop],
      shell.restX[iLeft],
      shell.restY[iLeft],
      shell.restZ[iLeft],
      shell.restX[iRight],
      shell.restY[iRight],
      shell.restZ[iRight],
      shell.restX[iFront],
      shell.restY[iFront],
      shell.restZ[iFront],
      shell.restX[iBack],
      shell.restY[iBack],
      shell.restZ[iBack]
    );
    this.anchorCenterRest = [restBasis.cx, restBasis.cy, restBasis.cz];
    this.restBasisR = [restBasis.rX, restBasis.rY, restBasis.rZ];
    this.restBasisU = [restBasis.uX, restBasis.uY, restBasis.uZ];
    this.restBasisF = [restBasis.fX, restBasis.fY, restBasis.fZ];
    this.anchorSpanRest = restBasis.scale || 50;
  }

  private computeHeadFrame(shell: MeshShell): HeadFrame3D {
    this.ensureHeadAnchors(shell);
    const [iTop, iLeft, iRight, iFront, iBack] = this.anchorIdx;
    const vt = shell.verts[iTop];
    const vl = shell.verts[iLeft];
    const vr = shell.verts[iRight];
    const vf = shell.verts[iFront];
    const vb = shell.verts[iBack];

    const cur = this.buildCraniumBasis(
      vt.x,
      vt.y,
      vt.z,
      vl.x,
      vl.y,
      vl.z,
      vr.x,
      vr.y,
      vr.z,
      vf.x,
      vf.y,
      vf.z,
      vb.x,
      vb.y,
      vb.z
    );
    return {
      ...cur,
      scale: clamp(cur.scale / this.anchorSpanRest, 0.72, 1.38),
    };
  }

  private uploadPassToGeometry(
    buf: MeshPassBuffers,
    geo: THREE.BufferGeometry,
    wireGeo?: THREE.BufferGeometry
  ): LivePassData {
    const vertCount = buf.pos.length / 3;
    const restLocalPos = new Float32Array(buf.pos);
    const restLocalNorm = new Float32Array(buf.norm);
    const restLocalTan = new Float32Array(buf.tan);
    const swayWeights = new Float32Array(buf.sway);
    const strandPhases = new Float32Array(buf.phase);

    const posAttr = new THREE.BufferAttribute(new Float32Array(buf.pos), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(new Float32Array(buf.norm), 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    const tanAttr = new THREE.BufferAttribute(new Float32Array(buf.tan), 3);
    tanAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('aHairTangent', tanAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
    geo.setAttribute('aLayerAO', new THREE.BufferAttribute(new Float32Array(buf.ao), 1));
    geo.setAttribute('aStrandSeed', new THREE.BufferAttribute(new Float32Array(buf.seed), 1));
    geo.setAttribute('aRootFade', new THREE.BufferAttribute(new Float32Array(buf.rootFade), 1));
    geo.setAttribute('aAlphaScale', new THREE.BufferAttribute(new Float32Array(buf.alphaScale), 1));
    geo.setIndex(buf.idx);
    geo.computeBoundingSphere();

    if (wireGeo) {
      wireGeo.setAttribute('position', posAttr);
      wireGeo.setIndex(buf.wire);
    }

    return {
      vertCount,
      restLocalPos,
      restLocalNorm,
      restLocalTan,
      swayWeights,
      strandPhases,
      posAttr,
      normAttr,
      tanAttr,
    };
  }

  /**
   * Builds the Industry-Standard 3-Tier Hair Groom over Layer 0 Painted Scalp:
   * - Layer 1 (`volBuf`): Recessed watertight inner blockout shell (`-1.4u` strictly INSIDE Layer 2,
   *   so Layer 2 cards NEVER clip into it! Uses parted planar UVs at top to eliminate pinwheel star!)
   * - Layer 2 (`heroBuf`): 3 concentric tiers of curved, skull-hugging Hair Cards (Base Clumps ->
   *   Mid Hero Sculpting -> Outer Glossy Sheen) with **78% Unified Head-Dome Normal Blending** and
   *   3D Euclidean crown-whorl rooting (100% continuous back coverage at `theta = +-PI` — ZERO gap!)
   * - Layer 3 (`motionBuf`): Lightweight translucent motion-point tips & outer flyaways!
   */
  private rebuildLayers123(
    fit: HeadHairFitMap,
    volume: number,
    partTheta: number,
    scannedOverlay?: ScannedHairOverlayV2 | null
  ): void {
    const vol = clamp(volume, 0, 1);
    const volScale = 1.0 + (vol - 0.58) * 0.18;

    const lmMap = new Map<string, { x: number; y: number }>();
    if (scannedOverlay?.hairLandmarks && scannedOverlay.hairLandmarks.length > 0) {
      const ws = scannedOverlay.worldScale;
      const wcy = scannedOverlay.worldCenterY;
      for (let i = 0; i < scannedOverlay.hairLandmarks.length; i++) {
        const lm = scannedOverlay.hairLandmarks[i];
        lmMap.set(lm.id, {
          x: (lm.u - 0.5) * ws,
          y: wcy + (0.5 - lm.v) * ws,
        });
      }
    }

    const lmApex = lmMap.get('hairCrownApex');
    const lmVolLowR = lmMap.get('hairVolumeLowRight');
    const lmVolLowL = lmMap.get('hairVolumeLowLeft');
    const lmBobTipR = lmMap.get('hairBobTipRight');
    const lmBobTipL = lmMap.get('hairBobTipLeft');

    const baseLoft = clamp(
      (lmApex ? clamp(lmApex.y - fit.crownTopY, 3.6, 7.6) : 5.4) + (vol - 0.58) * 2.6,
      3.2,
      7.8
    );

    const sideTipY =
      lmBobTipR && lmBobTipL
        ? clamp((lmBobTipR.y + lmBobTipL.y) * 0.5, fit.chinY - 1.5, fit.chinY + 6.5)
        : fit.chinY + 2.4;
    const napeCenterY = clamp(sideTipY + 4.4, fit.chinY + 5.0, fit.napeY + 4.0);
    const maxBellX =
      lmVolLowR && lmVolLowL
        ? clamp(
            (Math.abs(lmVolLowR.x) + Math.abs(lmVolLowL.x)) * 0.5,
            fit.skullRx + 5.8,
            fit.skullRx + 10.4
          ) * volScale
        : (fit.skullRx + 8.0) * volScale;
    const tipBellX =
      lmBobTipR && lmBobTipL
        ? clamp((Math.abs(lmBobTipR.x) + Math.abs(lmBobTipL.x)) * 0.5, fit.skullRx - 0.8, fit.skullRx + 4.4) *
          volScale
        : (fit.skullRx + 1.8) * volScale;

    const volBuf = createEmptyBuffers();
    const heroBuf = createEmptyBuffers();
    const motionBuf = createEmptyBuffers();

    // Smooth asymmetric Chanel crown profile (periodic wrapAngle -> ZERO discontinuity at back!)
    const evalCrownLoft = (theta: number, phi: number): number => {
      const t = wrapAngle(theta);
      const dPart = wrapAngle(t - partTheta);
      const partDip = Math.exp(-Math.pow(dPart / 0.16, 2)) * 1.35 * smoothstep(0.06, 0.28, phi);
      const rightSwell =
        Math.exp(-Math.pow(wrapAngle(t - 0.36) / 0.68, 2)) *
        2.25 *
        smoothstep(0.04, 0.36, phi) *
        smoothstep(1.15, 0.55, phi);
      const leftSlope =
        Math.exp(-Math.pow(wrapAngle(t + 0.72) / 0.58, 2)) * 0.55 * smoothstep(0.08, 0.38, phi);
      return Math.max(1.1, baseLoft * (0.94 - 0.12 * phi) + rightSwell + leftSlope - partDip);
    };

    // Helper: Industry-standard curved hair card builder with **78% Unified Head-Dome Normal Blending**
    // so overlapping hair cards shade seamlessly as ONE silky sculpted volume (ZERO harsh card edges!)
    const addHairCard = (spec: RibbonSpec) => {
      const target = spec.layer === 'motion' ? motionBuf : heroBuf;
      const nLen = spec.nLen ?? 16;
      const nCross = spec.nCross ?? 5;
      const curve = sampleSmoothCurve(spec.pts, nLen);
      const baseV = target.pos.length / 3;

      const uMin = spec.stripIdx * 0.25 + 0.008;
      const uMax = (spec.stripIdx + 1) * 0.25 - 0.008;
      const strandPhase = spec.phase ?? spec.seed * Math.PI * 2;
      const rootFade = spec.rootFade ?? 0.0;
      const alphaScale = spec.alphaScale ?? 1.0;

      for (let i = 0; i < nLen; i++) {
        const tv = i / (nLen - 1);
        const p = curve[i];
        const pPrev = curve[Math.max(0, i - 1)];
        const pNext = curve[Math.min(nLen - 1, i + 1)];

        let tx = pNext.x - pPrev.x;
        let ty = pNext.y - pPrev.y;
        let tz = pNext.z - pPrev.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;

        let ox = p.x;
        let oy = (p.y - (fit.cy - 4.0)) * 0.88;
        let oz = p.z - fit.cz;
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;

        let bx = ty * oz - tz * oy;
        let by = tz * ox - tx * oz;
        let bz = tx * oy - ty * ox;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl;
        by /= bl;
        bz /= bl;

        let nx = by * tz - bz * ty;
        let ny = bz * tx - bx * tz;
        let nz = bx * ty - by * tx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        if (spec.twistTip) {
          const ang = spec.twistTip * smoothstep(0.15, 1.0, tv);
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const nbx = bx * ca + nx * sa;
          const nby = by * ca + ny * sa;
          const nbz = bz * ca + nz * sa;
          const nnx = -bx * sa + nx * ca;
          const nny = -by * sa + ny * ca;
          const nnz = -bz * sa + nz * ca;
          bx = nbx;
          by = nby;
          bz = nbz;
          nx = nnx;
          ny = nny;
          nz = nnz;
        }

        const halfW =
          tv < 0.40
            ? lerp(spec.wRoot, spec.wMid, smoothstep(0.0, 0.40, tv))
            : lerp(spec.wMid, spec.wTip, smoothstep(0.40, 1.0, tv));
        // Conform card curvature tightly around skull/bell radius so edges NEVER dip inward through Layer 1!
        const skullR = Math.max(24, Math.hypot(p.x, p.y - fit.cy, p.z - fit.cz));
        const chordSag = (halfW * halfW) / (2.0 * skullR);
        const archAmp = spec.arch * Math.sin(clamp(tv, 0.04, 0.96) * Math.PI) + chordSag * 0.72;

        for (let j = 0; j < nCross; j++) {
          const uFrac = j / (nCross - 1);
          const s = uFrac * 2.0 - 1.0;
          // Parabolic outward arch lifts center AND keeps outer edges above inner volume!
          const archOffset = (1.0 - s * s) * archAmp - s * s * chordSag * 0.25;

          const vx = p.x + bx * (s * halfW) + nx * archOffset;
          const vy = p.y + by * (s * halfW) + ny * archOffset;
          const vz = p.z + bz * (s * halfW) + nz * archOffset;

          // INDUSTRY SECRET: Unified Head-Dome Normal Transfer (78% smooth dome normal + 22% local card normal!)
          // Makes all 100+ hair cards shade seamlessly as ONE cohesive sculpted silky hairstyle!
          const dnx = vx;
          const dny = (vy - (fit.cy - 4.0)) * 0.90;
          const dnz = vz - fit.cz;
          const dnl = Math.hypot(dnx, dny, dnz) || 1;
          const domeNx = dnx / dnl;
          const domeNy = dny / dnl;
          const domeNz = dnz / dnl;

          const localNx = nx + bx * (s * 0.30);
          const localNy = ny + by * (s * 0.30);
          const localNz = nz + bz * (s * 0.30);
          const lnl = Math.hypot(localNx, localNy, localNz) || 1;

          let vnx = lerp(localNx / lnl, domeNx, 0.78);
          let vny = lerp(localNy / lnl, domeNy, 0.78);
          let vnz = lerp(localNz / lnl, domeNz, 0.78);
          const vnl = Math.hypot(vnx, vny, vnz) || 1;
          vnx /= vnl;
          vny /= vnl;
          vnz /= vnl;

          target.pos.push(vx, vy, vz);
          target.norm.push(vnx, vny, vnz);
          target.tan.push(tx, ty, tz);
          target.uv.push(lerp(uMin, uMax, uFrac), tv);
          target.ao.push(spec.layerAO * (1.0 - s * s * 0.06));
          target.seed.push(spec.seed);
          target.sway.push(spec.swayW * Math.pow(tv, 1.45));
          target.phase.push(strandPhase);
          target.rootFade.push(rootFade);
          target.alphaScale.push(alphaScale);
        }
      }

      for (let i = 0; i < nLen - 1; i++) {
        for (let j = 0; j < nCross - 1; j++) {
          const a = baseV + i * nCross + j;
          const b = a + 1;
          const c = a + nCross;
          const d = c + 1;
          target.idx.push(a, c, b, b, c, d);
        }
        if (spec.layer === 'hero') {
          const leftA = baseV + i * nCross;
          const leftC = leftA + nCross;
          const rightA = baseV + i * nCross + (nCross - 1);
          const rightC = rightA + nCross;
          target.wire.push(leftA, leftC, rightA, rightC);
        }
      }
    };

    // =========================================================================
    // LAYER 1: RECESSED WATERTIGHT 360° INNER VOLUME BLOCKOUT SHELL (`volBuf`)
    //   - Strictly INSET (`-1.4u`) inside Layer 2's hair cards so cards NEVER clip through!
    //   - Sealed closed at crown apex (`phi = 0`, ZERO bald hole!)
    //   - Parted planar crown UVs (ZERO umbrella pinwheel star on top!)
    //   - Pulls slightly behind forehead hairline so NO hard dark crease line appears on forehead!
    // =========================================================================
    {
      const nU = 64;
      const nV = 20;
      const inset = 1.45; // sits strictly beneath Layer 2 hair cards!
      const apexPt = fit.sampleRawPolar(partTheta, 0.002, Math.max(0.7, baseLoft * 0.72));

      const outerPts: Pt3[][] = [];
      const outerAO: number[][] = [];
      const outerSW: number[][] = [];
      const outerPH: number[][] = [];

      const innerPts: Pt3[][] = [];
      const innerAO: number[][] = [];
      const innerSW: number[][] = [];
      const innerPH: number[][] = [];

      const meridianOuter: Pt3[][] = [];
      const meridianInner: Pt3[][] = [];
      const colBobF = new Float32Array(nU + 1);
      const colTheta = new Float32Array(nU + 1);

      for (let iu = 0; iu <= nU; iu++) {
        const uFrac = iu / nU;
        const theta = uFrac * Math.PI * 2 - Math.PI;
        const absT = Math.abs(theta);
        colTheta[iu] = theta;

        const bobFactor = smoothstep(1.12, 1.56, absT);
        colBobF[iu] = bobFactor;
        const backMask = smoothstep(1.75, Math.PI, absT);

        // Recessed forehead edge stays comfortably behind Layer 2's bangs sweep!
        const foreEdge = fit.clampEyeClearance(
          fit.sampleSkull(theta, 0.84, 0.45),
          3.4
        );

        const pShoulder = fit.guideBehindEar(
          fit.sampleSkull(theta, 0.66, Math.max(0.7, evalCrownLoft(theta, 0.66) - inset)),
          absT < 1.92
        );
        const rXZ = Math.hypot(pShoulder.x, pShoulder.z - fit.cz) || 1;
        const ux = pShoulder.x / rXZ;
        const uz = (pShoulder.z - fit.cz) / rXZ;

        const targetMidR = lerp(maxBellX - inset * 1.15, rXZ + 4.4 * volScale, backMask);
        const targetTipR = lerp(tipBellX - inset * 0.85, rXZ - 2.2, backMask);
        // Slightly shorter than Layer 2's feathered hem tips so bottom edge is 100% soft cards!
        const lockDropY = lerp(sideTipY + 2.6, napeCenterY + 2.2, smoothstep(1.80, Math.PI, absT));

        const bobUpper = fit.guideBehindEar(
          {
            x: pShoulder.x + ux * (targetMidR - rXZ) * 0.62,
            y: lerp(pShoulder.y, lockDropY, 0.30),
            z: Math.min(absT < 1.68 ? fit.earBackZ + 0.8 : 1e9, pShoulder.z + uz * (targetMidR - rXZ) * 0.62),
          },
          absT < 1.88
        );
        const bobMid: Pt3 = {
          x: pShoulder.x + ux * (targetMidR - rXZ),
          y: lerp(pShoulder.y, lockDropY, 0.64),
          z: pShoulder.z + uz * (targetMidR - rXZ) - backMask * 0.8,
        };
        const bobTip: Pt3 = {
          x: pShoulder.x + ux * (targetTipR - rXZ),
          y: lockDropY,
          z: pShoulder.z + uz * ((targetTipR - rXZ) * 0.92) - backMask * 1.4,
        };

        const pCrown1 = fit.sampleSkull(theta, 0.26, Math.max(0.7, evalCrownLoft(theta, 0.26) - inset));
        const pCrown2 = fit.sampleSkull(theta, 0.50, Math.max(0.7, evalCrownLoft(theta, 0.50) - inset));

        const p3: Pt3 = {
          x: lerp(foreEdge.x, pShoulder.x, bobFactor),
          y: lerp(foreEdge.y, pShoulder.y, bobFactor),
          z: lerp(foreEdge.z, pShoulder.z, bobFactor),
        };
        const p4: Pt3 = {
          x: lerp(foreEdge.x, bobUpper.x, bobFactor),
          y: lerp(foreEdge.y, bobUpper.y, bobFactor),
          z: lerp(foreEdge.z, bobUpper.z, bobFactor),
        };
        const p5: Pt3 = {
          x: lerp(foreEdge.x, bobMid.x, bobFactor),
          y: lerp(foreEdge.y, bobMid.y, bobFactor),
          z: lerp(foreEdge.z, bobMid.z, bobFactor),
        };
        const p6: Pt3 = {
          x: lerp(foreEdge.x, bobTip.x, bobFactor),
          y: lerp(foreEdge.y, bobTip.y, bobFactor),
          z: lerp(foreEdge.z, bobTip.z, bobFactor),
        };

        const colOuter = sampleSmoothCurve([apexPt, pCrown1, pCrown2, p3, p4, p5, p6], nV + 1);
        colOuter[0] = apexPt;
        meridianOuter.push(colOuter);

        const colInner: Pt3[] = [];
        for (let iv = 0; iv <= nV; iv++) {
          const vf = iv / nV;
          const op = colOuter[iv];
          const thick = 2.8 * bobFactor * Math.sin(clamp((vf - 0.30) / 0.70, 0, 1) * Math.PI);
          const rxI = op.x;
          const rzI = op.z - fit.cz;
          const rlI = Math.hypot(rxI, rzI) || 1;
          colInner.push({
            x: op.x - (rxI / rlI) * thick,
            y: op.y,
            z: op.z - (rzI / rlI) * thick,
          });
        }
        meridianInner.push(colInner);
      }

      const addVolGrid = (grid: Pt3[][], flip: boolean, aoBase: number) => {
        const baseV = volBuf.pos.length / 3;
        for (let iv = 0; iv <= nV; iv++) {
          const vf = iv / nV;
          for (let iu = 0; iu <= nU; iu++) {
            const theta = colTheta[iu];
            const bobF = colBobF[iu];
            const p = grid[iu][iv];
            const pV0 = grid[iu][Math.max(0, iv - 1)];
            const pV1 = grid[iu][Math.min(nV, iv + 1)];

            let tx = pV1.x - pV0.x;
            let ty = pV1.y - pV0.y;
            let tz = pV1.z - pV0.z;
            const tl = Math.hypot(tx, ty, tz) || 1;
            tx /= tl;
            ty /= tl;
            tz /= tl;

            let nx = p.x;
            let ny = (p.y - fit.cy) * 0.9;
            let nz = p.z - fit.cz;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx = (nx / nl) * (flip ? -1 : 1);
            ny = (ny / nl) * (flip ? -1 : 1);
            nz = (nz / nl) * (flip ? -1 : 1);

            // Smooth parted planar UV on top crown (ZERO umbrella star pinwheel!)
            const uPlanar = (p.z - fit.cz) * 0.045 + 0.5;
            const uRadial = (iu / nU) * 6.0;
            const uFinal = lerp(uPlanar, uRadial, smoothstep(0.18, 0.45, vf));

            const sway = bobF * (vf > 0.42 ? Math.pow((vf - 0.42) / 0.58, 1.55) * 0.68 : 0.0);

            volBuf.pos.push(p.x, p.y, p.z);
            volBuf.norm.push(nx, ny, nz);
            volBuf.tan.push(tx, ty, tz);
            volBuf.uv.push(uFinal, vf);
            volBuf.ao.push(flip ? lerp(0.36, 0.50, vf) : aoBase * lerp(0.76, 0.92, vf));
            volBuf.seed.push(0.45);
            volBuf.sway.push(sway);
            volBuf.phase.push(theta * 1.45);
            volBuf.rootFade.push(0.0);
            volBuf.alphaScale.push(1.0);
          }
        }
        const rowStride = nU + 1;
        for (let iv = 0; iv < nV; iv++) {
          for (let iu = 0; iu < nU; iu++) {
            const a = baseV + iv * rowStride + iu;
            const b = a + 1;
            const c = a + rowStride;
            const d = c + 1;
            if (flip) {
              volBuf.idx.push(a, b, c, b, d, c);
            } else {
              volBuf.idx.push(a, c, b, b, c, d);
            }
          }
        }
      };

      // Note: meridianOuter is indexed [iu][iv], pass directly to addVolGrid!
      addVolGrid(meridianOuter, false, 0.88);
      addVolGrid(meridianInner, true, 0.46);
      void outerPts;
      void outerAO;
      void outerSW;
      void outerPH;
      void innerPts;
      void innerAO;
      void innerSW;
      void innerPH;
    }

    // =========================================================================
    // LAYER 2: INDUSTRY-STANDARD CONCENTRIC LAYERED HAIR CARDS (`heroBuf`)
    //   ZERO back-center wrap bug! Every single back/side card roots smoothly to
    //   the 3D Euclidean crown whorl point (`whorlPt`) and drapes along its OWN
    //   continuous azimuth across the ENTIRE 360° including dead-center back `theta = PI`!
    // =========================================================================
    const ribbons: RibbonSpec[] = [];

    // 3D Euclidean crown parting line & back whorl points (NEVER affected by +-PI angle wrap!)
    const partFrontPt = fit.sampleSkull(partTheta, 0.86, 0.85);
    const partMidPt = fit.sampleSkull(partTheta, 0.44, evalCrownLoft(partTheta, 0.44) - 0.15);
    const partApexPt = fit.sampleRawPolar(partTheta, 0.04, baseLoft * 0.96);
    const whorlPt = fit.sampleRawPolar(Math.PI, 0.24, baseLoft * 0.94);

    // Helper: builds a full continuous behind-ear & 360° back Chanel bob card at ANY rawTheta in [1.18 .. 2*PI-1.18]
    const buildBackAndSideCard = (
      rawTheta: number,
      loftAdd: number,
      flareAdd: number,
      dropOffset: number,
      wRoot: number,
      wMid: number,
      wTip: number,
      arch: number,
      stripIdx: 0 | 1 | 2 | 3,
      layerAO: number,
      swayW: number,
      seed: number,
      layer: 'hero' | 'motion',
      alphaScale: number
    ) => {
      const theta = wrapAngle(rawTheta);
      const absT = Math.abs(theta);
      const backMask = smoothstep(1.65, Math.PI, absT);

      // Root smoothly in 3D EUCLIDEAN SPACE between crown apex & back whorl (ZERO +-PI split!)
      const pCrownTarget = fit.sampleSkull(theta, 0.36, evalCrownLoft(theta, 0.36) + loftAdd);
      const rootAnchor = backMask > 0.35 ? whorlPt : partApexPt;
      const p0: Pt3 = {
        x: lerp(rootAnchor.x, pCrownTarget.x, 0.14),
        y: lerp(rootAnchor.y, pCrownTarget.y, 0.10) + loftAdd * 0.45,
        z: lerp(rootAnchor.z, pCrownTarget.z, 0.14),
      };
      const p1: Pt3 = {
        x: lerp(rootAnchor.x, pCrownTarget.x, 0.56),
        y: lerp(rootAnchor.y, pCrownTarget.y, 0.52) + loftAdd * 0.72,
        z: lerp(rootAnchor.z, pCrownTarget.z, 0.56),
      };

      const p2 = fit.guideBehindEar(
        fit.sampleSkull(theta, 0.64, evalCrownLoft(theta, 0.64) + loftAdd),
        absT < 1.88
      );

      const rXZ = Math.hypot(p2.x, p2.z - fit.cz) || 1;
      const ux = p2.x / rXZ;
      const uz = (p2.z - fit.cz) / rXZ;

      const midR = lerp(maxBellX, rXZ + 5.8 * volScale, backMask) + flareAdd + (seed - 0.5) * 0.7;
      const tipR = lerp(tipBellX, rXZ - 1.6, backMask) + flareAdd * 0.45 + (seed - 0.5) * 0.5;
      const dropY =
        lerp(sideTipY, napeCenterY, smoothstep(1.78, Math.PI, absT)) +
        dropOffset +
        (seed - 0.5) * 1.8;

      const p3 = fit.guideBehindEar(
        {
          x: p2.x + ux * (midR - rXZ) * 0.64,
          y: lerp(p2.y, dropY, 0.28),
          z: Math.min(absT < 1.68 ? fit.earBackZ + 1.2 : 1e9, p2.z + uz * (midR - rXZ) * 0.64),
        },
        absT < 1.86
      );
      const p4: Pt3 = {
        x: p2.x + ux * (midR - rXZ),
        y: lerp(p2.y, dropY, 0.62),
        z: p2.z + uz * (midR - rXZ) - backMask * 0.85,
      };
      const p5: Pt3 = {
        x: p2.x + ux * (tipR - rXZ),
        y: dropY,
        z: p2.z + uz * ((tipR - rXZ) * 0.92) - backMask * 1.55,
      };

      ribbons.push({
        pts: [p0, p1, pCrownTarget, p2, p3, p4, p5],
        wRoot,
        wMid: wMid * volScale,
        wTip,
        arch,
        stripIdx,
        layerAO,
        swayW,
        seed,
        phase: rawTheta * 1.55,
        nLen: 18,
        nCross: 5,
        layer,
        rootFade: layer === 'motion' ? 1.0 : 0.75,
        alphaScale,
      });
    };

    // --- 2A. BASE CLUMP TIER (38 dense overlapping curved cards spanning FULL 360° behind ears + back!) ---
    //     Covers every degree from +1.18 rad -> +PI (180° DEAD CENTER BACK!) -> 2*PI - 1.18 rad!
    const nBaseBack = 38;
    for (let i = 0; i < nBaseBack; i++) {
      const u = i / (nBaseBack - 1);
      const rawTheta = lerp(1.18, Math.PI * 2 - 1.18, u);
      const seed = hash01(i * 19.7 + 3.1);
      buildBackAndSideCard(
        rawTheta,
        0.15,
        0.0,
        0.4,
        4.6,
        7.0,
        3.2,
        0.85,
        0,
        0.92 + seed * 0.05,
        0.74,
        seed,
        'hero',
        1.0
      );
    }

    // --- 2B. MID SCULPTING TIER (28 overlapping glossy silky cards over 2A, +0.75u radial lift!) ---
    const nMidBack = 28;
    for (let i = 0; i < nMidBack; i++) {
      const u = (i + 0.5) / nMidBack;
      const rawTheta = lerp(1.22, Math.PI * 2 - 1.22, u);
      const seed = hash01(i * 31.3 + 7.9);
      buildBackAndSideCard(
        rawTheta,
        0.85,
        0.75,
        -0.4,
        4.0,
        5.8,
        2.0,
        0.90,
        1,
        0.97 + seed * 0.03,
        0.86,
        seed,
        'hero',
        0.98
      );
    }

    // --- 2C. OUTER SILK BREAKUP / SHEEN TIER (20 sleek cards catching studio sheen halo, +1.35u lift!) ---
    const nOuterBack = 20;
    for (let i = 0; i < nOuterBack; i++) {
      const u = (i + 0.5) / nOuterBack;
      const rawTheta = lerp(1.26, Math.PI * 2 - 1.26, u);
      const seed = hash01(i * 47.9 + 13.3);
      buildBackAndSideCard(
        rawTheta,
        1.40,
        1.35,
        -1.0,
        3.0,
        4.6,
        1.4,
        0.75,
        2,
        1.0,
        0.96,
        seed,
        'hero',
        0.96
      );
    }

    // --- 2D. HERO FRONT-RIGHT DIAGONAL SWEEPING WAVE (+X, 8 tightly layered cards!) ---
    //     Grows smoothly along the ENTIRE front-to-back parting line (`partFrontPt -> partMidPt -> partApexPt`),
    //     rises with the signature asymmetric Parisian right dome lift, sweeps cleanly ABOVE the right eyebrow,
    //     and tucks seamlessly OVER & BEHIND the right ear into the right Chanel bell!
    const nRightFront = 8;
    for (let i = 0; i < nRightFront; i++) {
      const t = i / (nRightFront - 1); // 0 = upper crown near apex, 1 = lower forehead diagonal sweep!
      const seed = hash01(i * 23.1 + 41.7);
      const phiStart = lerp(0.10, 0.88, t);
      const thMid = lerp(0.46, 0.14, t);
      const phiMid = lerp(0.34, 0.93, t);
      const thTurn = lerp(1.06, 0.80, t);
      const phiTurn = lerp(0.62, 1.00, t);

      const p0 =
        t < 0.5
          ? {
              x: lerp(partApexPt.x, partMidPt.x, t * 2.0) + 0.4,
              y: lerp(partApexPt.y, partMidPt.y, t * 2.0),
              z: lerp(partApexPt.z, partMidPt.z, t * 2.0),
            }
          : {
              x: lerp(partMidPt.x, partFrontPt.x, (t - 0.5) * 2.0) + 0.4,
              y: lerp(partMidPt.y, partFrontPt.y, (t - 0.5) * 2.0),
              z: lerp(partMidPt.z, partFrontPt.z, (t - 0.5) * 2.0),
            };

      const loftBoost = lerp(1.25, 0.55, t);
      const p1 = fit.clampEyeClearance(
        fit.sampleSkull(thMid, phiMid, evalCrownLoft(thMid, phiMid) + loftBoost),
        lerp(3.0, 2.2, t)
      );
      const p2 = fit.clampEyeClearance(
        fit.sampleSkull(thTurn, phiTurn, evalCrownLoft(thTurn, phiTurn) + loftBoost * 0.9),
        lerp(2.2, 1.4, t)
      );

      // Seamlessly tuck OVER & BEHIND the right ear into the Chanel bell (ZERO rectangular corner!)
      const endY = lerp(lerp(fit.earLobeY, sideTipY, 0.45), fit.earTopY + 0.8, t);
      const endX = lerp(maxBellX - 0.4, fit.earX + 2.8, t);
      const endZ = lerp(fit.earBackZ - 3.2, fit.earBackZ - 0.4, t);

      const p3 = fit.guideBehindEar(
        {
          x: lerp(p2.x, endX * volScale, 0.54),
          y: lerp(p2.y, endY, 0.48),
          z: lerp(p2.z, endZ, 0.54),
        },
        true
      );
      const p4 = fit.guideBehindEar(
        {
          x: endX * volScale,
          y: endY,
          z: endZ,
        },
        true
      );

      ribbons.push({
        pts: [p0, p1, p2, p3, p4],
        wRoot: lerp(4.2, 2.6, t),
        wMid: lerp(6.4, 3.8, t) * volScale,
        wTip: lerp(2.8, 1.2, t),
        arch: lerp(0.92, 0.52, t),
        stripIdx: i < 3 ? 0 : i < 6 ? 1 : 2,
        layerAO: lerp(0.95, 1.0, t),
        swayW: lerp(0.45, 0.20, t),
        seed,
        phase: 0.4 + t * 1.1,
        nLen: 16,
        nCross: 5,
        twistTip: -0.10,
        layer: 'hero',
        rootFade: 0.65,
        alphaScale: 1.0,
      });
      void phiStart;
    }

    // --- 2E. HERO FRONT-LEFT SLEEK TEMPLE SWEEP (-X, 7 tightly layered cards!) ---
    //     Grows smoothly from the left edge of the SAME parting line, hugs the left forehead & temple
    //     cleanly (100% open left brow & cheek), and tucks seamlessly OVER & BEHIND the left ear!
    const nLeftFront = 7;
    for (let i = 0; i < nLeftFront; i++) {
      const t = i / (nLeftFront - 1);
      const seed = hash01(i * 29.7 + 61.3);
      const thMid = lerp(-0.66, -0.56, t);
      const phiMid = lerp(0.36, 0.90, t);
      const thTurn = lerp(-1.12, -0.94, t);
      const phiTurn = lerp(0.62, 0.98, t);

      const p0 =
        t < 0.5
          ? {
              x: lerp(partApexPt.x, partMidPt.x, t * 2.0) - 0.4,
              y: lerp(partApexPt.y, partMidPt.y, t * 2.0) - 0.2,
              z: lerp(partApexPt.z, partMidPt.z, t * 2.0),
            }
          : {
              x: lerp(partMidPt.x, partFrontPt.x, (t - 0.5) * 2.0) - 0.4,
              y: lerp(partMidPt.y, partFrontPt.y, (t - 0.5) * 2.0) - 0.2,
              z: lerp(partMidPt.z, partFrontPt.z, (t - 0.5) * 2.0),
            };

      const loftBoost = lerp(1.0, 0.45, t);
      const p1 = fit.clampEyeClearance(
        fit.sampleSkull(thMid, phiMid, evalCrownLoft(thMid, phiMid) + loftBoost),
        lerp(3.0, 2.4, t)
      );
      const p2 = fit.clampEyeClearance(
        fit.sampleSkull(thTurn, phiTurn, evalCrownLoft(thTurn, phiTurn) + loftBoost * 0.85),
        lerp(2.2, 1.8, t)
      );

      const endY = lerp(lerp(fit.earLobeY, sideTipY, 0.45), fit.earTopY + 0.8, t);
      const endX = -lerp(maxBellX - 0.4, fit.earX + 2.8, t);
      const endZ = lerp(fit.earBackZ - 3.2, fit.earBackZ - 0.4, t);

      const p3 = fit.guideBehindEar(
        {
          x: lerp(p2.x, endX * volScale, 0.54),
          y: lerp(p2.y, endY, 0.48),
          z: lerp(p2.z, endZ, 0.54),
        },
        true
      );
      const p4 = fit.guideBehindEar(
        {
          x: endX * volScale,
          y: endY,
          z: endZ,
        },
        true
      );

      ribbons.push({
        pts: [p0, p1, p2, p3, p4],
        wRoot: lerp(4.0, 2.6, t),
        wMid: lerp(6.0, 3.8, t) * volScale,
        wTip: lerp(2.8, 1.2, t),
        arch: lerp(0.86, 0.48, t),
        stripIdx: i < 2 ? 0 : i < 5 ? 1 : 2,
        layerAO: lerp(0.94, 0.99, t),
        swayW: lerp(0.45, 0.20, t),
        seed,
        phase: -0.5 - t * 1.1,
        nLen: 16,
        nCross: 5,
        twistTip: 0.10,
        layer: 'hero',
        rootFade: 0.65,
        alphaScale: 1.0,
      });
    }

    // =========================================================================
    // LAYER 3: DEDICATED LIGHTWEIGHT MOTION LAYER (`motionBuf` -> `wispyMesh`)
    //   22 airy translucent motion strands at curved Chanel bob tips & outer silhouette!
    // =========================================================================
    const nMotion = 22;
    for (let i = 0; i < nMotion; i++) {
      const u = i / (nMotion - 1);
      const rawTheta = lerp(1.28, Math.PI * 2 - 1.28, u);
      const seed = hash01(i * 53.7 + 19.1);
      buildBackAndSideCard(
        rawTheta,
        1.85,
        1.85,
        -1.6,
        2.2,
        3.4,
        0.9,
        0.55,
        3,
        0.99,
        1.12,
        seed,
        'motion',
        0.78
      );
    }

    for (let r = 0; r < ribbons.length; r++) {
      addHairCard(ribbons[r]);
    }

    this.volumePass = this.uploadPassToGeometry(volBuf, this.volumeGeo);
    this.heroPass = this.uploadPassToGeometry(heroBuf, this.geometry, this.wireGeo);
    this.motionPass = this.uploadPassToGeometry(motionBuf, this.wispyGeo);
  }

  private updateMotionSpring(headYawDeg: number): void {
    const dyaw = headYawDeg - this.prevHeadYaw;
    this.prevHeadYaw = headYawDeg;
    this.lagVel += -dyaw * 0.24 - this.lagYaw * 0.15 - this.lagVel * 0.30;
    this.lagYaw = clamp(this.lagYaw + this.lagVel, -11, 11);
    if (Math.abs(this.lagYaw) < 0.01 && Math.abs(this.lagVel) < 0.01) {
      this.lagYaw = 0;
      this.lagVel = 0;
    }
  }

  private deformPass(
    pass: LivePassData,
    frame: HeadFrame3D,
    baseLagSwayX: number,
    walkAmp: number,
    armAmp: number,
    walkPhase: number,
    jumpY: number,
    layerMotionMul: number
  ): void {
    if (!pass.posAttr || !pass.normAttr || !pass.tanAttr || pass.vertCount === 0) return;

    const pArr = pass.posAttr.array as Float32Array;
    const nArr = pass.normAttr.array as Float32Array;
    const tArr = pass.tanAttr.array as Float32Array;

    const restP = pass.restLocalPos;
    const restN = pass.restLocalNorm;
    const restT = pass.restLocalTan;
    const sw = pass.swayWeights;
    const phases = pass.strandPhases;

    const acx = this.anchorCenterRest[0];
    const acy = this.anchorCenterRest[1];
    const acz = this.anchorCenterRest[2];
    const rr0 = this.restBasisR[0];
    const rr1 = this.restBasisR[1];
    const rr2 = this.restBasisR[2];
    const ru0 = this.restBasisU[0];
    const ru1 = this.restBasisU[1];
    const ru2 = this.restBasisU[2];
    const rf0 = this.restBasisF[0];
    const rf1 = this.restBasisF[1];
    const rf2 = this.restBasisF[2];

    const sc = frame.scale;
    const fcx = frame.cx;
    const fcy = frame.cy;
    const fcz = frame.cz;
    const frX = frame.rX;
    const frY = frame.rY;
    const frZ = frame.rZ;
    const fuX = frame.uX;
    const fuY = frame.uY;
    const fuZ = frame.uZ;
    const ffX = frame.fX;
    const ffY = frame.fY;
    const ffZ = frame.fZ;

    const hasDynamicWave = walkAmp > 0.0001 || armAmp > 0.0001;
    const V = pass.vertCount;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const w = sw[i] * layerMotionMul;

      let lx = restP[i3];
      let ly = restP[i3 + 1];
      let lz = restP[i3 + 2];

      if (w > 0.0005) {
        const ph = phases[i];
        let offX = baseLagSwayX;
        let offY = jumpY;
        let offZ = 0;

        if (hasDynamicWave) {
          const wave1 = Math.sin(walkPhase - ph * 0.78);
          const wave2 = Math.sin(walkPhase * 2.0 - ph * 1.08);
          const sideSign = lx >= 0 ? 1 : -1;

          offX += (wave1 * 2.1 + sideSign * (0.45 + 0.45 * wave2) * 0.85) * walkAmp + wave1 * 0.8 * armAmp;
          offY += Math.abs(Math.sin(walkPhase - ph * 0.35)) * 1.45 * walkAmp;
          offZ += -(0.85 + 0.52 * wave2) * 1.95 * walkAmp;
        }

        lx += offX * w;
        ly += offY * w;
        lz += offZ * w;
      }

      const dx = lx - acx;
      const dy = ly - acy;
      const dz = lz - acz;
      const cR = (dx * rr0 + dy * rr1 + dz * rr2) * sc;
      const cU = (dx * ru0 + dy * ru1 + dz * ru2) * sc;
      const cF = (dx * rf0 + dy * rf1 + dz * rf2) * sc;

      pArr[i3] = fcx + frX * cR + fuX * cU + ffX * cF;
      pArr[i3 + 1] = fcy + frY * cR + fuY * cU + ffY * cF;
      pArr[i3 + 2] = fcz + frZ * cR + fuZ * cU + ffZ * cF;

      const nx = restN[i3];
      const ny = restN[i3 + 1];
      const nz = restN[i3 + 2];
      const nR = nx * rr0 + ny * rr1 + nz * rr2;
      const nU = nx * ru0 + ny * ru1 + nz * ru2;
      const nF = nx * rf0 + ny * rf1 + nz * rf2;
      nArr[i3] = frX * nR + fuX * nU + ffX * nF;
      nArr[i3 + 1] = frY * nR + fuY * nU + ffY * nF;
      nArr[i3 + 2] = frZ * nR + fuZ * nU + ffZ * nF;

      const tx = restT[i3];
      const ty = restT[i3 + 1];
      const tz = restT[i3 + 2];
      const tR = tx * rr0 + ty * rr1 + tz * rr2;
      const tU = tx * ru0 + ty * ru1 + tz * ru2;
      const tF = tx * rf0 + ty * rf1 + tz * rf2;
      tArr[i3] = frX * tR + fuX * tU + ffX * tF;
      tArr[i3 + 1] = frY * tR + fuY * tU + ffY * tF;
      tArr[i3 + 2] = frZ * tR + fuZ * tU + ffZ * tF;
    }

    pass.posAttr.needsUpdate = true;
    pass.normAttr.needsUpdate = true;
    pass.tanAttr.needsUpdate = true;
  }

  public update(
    shell: MeshShell,
    hairState: HairLayerState,
    action: ActionType,
    animTime: number,
    headYawDeg: number,
    paletteKey: PaletteKey,
    showRim: boolean,
    showWire: boolean,
    keyDir: THREE.Vector3,
    rimColorHex: string,
    scannedOverlay?: ScannedHairOverlayV2 | null
  ): void {
    this.ensureHeadAnchors(shell);
    this.updateMotionSpring(headYawDeg);

    const fitMap = extractHeadHairFitMap(shell);

    const lmPart = scannedOverlay?.hairLandmarks?.find((l) => l.id === 'hairPartRoot');
    const partX = lmPart
      ? clamp((lmPart.u - 0.5) * scannedOverlay!.worldScale, -fitMap.skullRx * 0.34, -fitMap.skullRx * 0.16)
      : -fitMap.skullRx * 0.24;
    const partTheta = clamp(
      Math.atan2(partX, Math.max(18, fitMap.foreheadZ - fitMap.cz) * 0.72),
      -0.34,
      -0.18
    );

    this.ensurePaintedScalpMesh(shell, fitMap, partTheta);
    this.syncPaintedScalpToLiveShell(shell);

    const lmSig = scannedOverlay?.hairLandmarks
      ? scannedOverlay.hairLandmarks.map((l) => `${Math.round(l.u * 200)}_${Math.round(l.v * 200)}`).join(',')
      : 'default';
    const volBucket = Math.round(hairState.volume * 20);
    const key = [
      'v5_industry_cards',
      Math.round(fitMap.crownTopY * 10),
      Math.round(fitMap.browY * 10),
      Math.round(fitMap.hairlineFrontY * 10),
      Math.round(fitMap.skullRx * 10),
      Math.round(fitMap.earX * 10),
      volBucket,
      lmSig,
    ].join('|');

    if (key !== this.builtKey || this.volumePass.vertCount === 0) {
      this.builtKey = key;
      this.rebuildLayers123(fitMap, hairState.volume, partTheta, scannedOverlay);
    }

    const colorId: HairColorId = hairState.color;
    const basePal = HAIR_PALETTES[colorId] || HAIR_PALETTES.platinado;
    const sampled: ScannedHairPaletteV2 | undefined =
      colorId === 'platinado' ? scannedOverlay?.sampledPalette : undefined;

    if (colorId === 'platinado') {
      setRgbSrgb(this.uniforms.uDeep.value, [78, 85, 97]);
      setRgbSrgb(this.uniforms.uShd.value, [132, 139, 152]);
      setRgbSrgb(
        this.uniforms.uMid.value,
        sampled
          ? [
              clamp(Math.round(lerp(sampled.mid[0], 194, 0.72)), 172, 212),
              clamp(Math.round(lerp(sampled.mid[1], 200, 0.72)), 178, 218),
              clamp(Math.round(lerp(sampled.mid[2], 209, 0.72)), 185, 226),
            ]
          : [194, 200, 209]
      );
      setRgbSrgb(this.uniforms.uLit.value, [224, 228, 235]);
      setRgbSrgb(this.uniforms.uSpec.value, [248, 250, 253]);
    } else {
      setRgbSrgb(this.uniforms.uDeep.value, basePal.deep);
      setRgbSrgb(this.uniforms.uShd.value, basePal.shd);
      setRgbSrgb(this.uniforms.uMid.value, basePal.mid);
      setRgbSrgb(this.uniforms.uLit.value, basePal.lit);
      setRgbSrgb(this.uniforms.uSpec.value, basePal.spec);
    }

    this.uniforms.uKeyDir.value.copy(keyDir).normalize();
    this.uniforms.uRimColor.value.set(rimColorHex);
    if (colorId === 'platinado') {
      this.uniforms.uRimColor.value.lerp(_tmpPearlColor, 0.86);
    }
    this.uniforms.uRimStrength.value = showRim && paletteKey !== 'paper' ? 0.26 : 0.10;
    this.volumeMaterial.sheenColor.copy(this.uniforms.uLit.value);
    this.material.sheenColor.copy(this.uniforms.uSpec.value);
    this.wispyMaterial.sheenColor.copy(this.uniforms.uSpec.value);

    const frame = this.computeHeadFrame(shell);
    const motion = clamp(hairState.motion, 0, 1);
    const isCalm =
      action === 'idle' || action === 'sit' || action === 'lie' || action === 'lie2';
    const isArm =
      action === 'armT' ||
      action === 'clapFront' ||
      action === 'armsUp' ||
      action === 'heartHead' ||
      action === 'armSeq' ||
      action === 'staffSpin';
    const isWalking = action === 'walk';
    const isDynamicBody =
      action === 'jump' || action === 'jump2' || action === 'jumpingJack';

    // Strict AGENTS.md rule: ZERO artificial wind when idle!
    const baseLagSwayX = this.lagYaw * (isCalm ? 0.42 : 0.56) * motion;
    const walkAmp = isWalking ? motion : isDynamicBody ? motion * 0.72 : 0;
    const armAmp = isArm ? motion * 0.55 : 0;
    const walkPhase = animTime * 5.2;
    const jumpY =
      action === 'jump' || action === 'jump2'
        ? computeJumpKinematics(animTime, action).clothSlideY * 0.35 * motion
        : 0;

    this.deformPass(this.volumePass, frame, baseLagSwayX, walkAmp, armAmp, walkPhase, jumpY, 0.62);
    this.deformPass(this.heroPass, frame, baseLagSwayX, walkAmp, armAmp, walkPhase, jumpY, 1.0);
    this.deformPass(this.motionPass, frame, baseLagSwayX, walkAmp, armAmp, walkPhase, jumpY, 1.45);

    this.scalpMesh.visible = true;
    this.volumeMesh.visible = true;
    this.mesh.visible = true;
    this.wispyMesh.visible = true;
    this.wireLines.visible = showWire;
  }

  public hide(): void {
    this.scalpMesh.visible = false;
    this.volumeMesh.visible = false;
    this.mesh.visible = false;
    this.wispyMesh.visible = false;
    this.wireLines.visible = false;
  }

  public dispose(): void {
    this.scalpGeo.dispose();
    this.volumeGeo.dispose();
    this.geometry.dispose();
    this.wispyGeo.dispose();
    this.wireGeo.dispose();
    this.scalpMaterial.dispose();
    this.volumeMaterial.dispose();
    this.material.dispose();
    this.wispyMaterial.dispose();
    this.wireMat.dispose();
    this.scalpTex.dispose();
    this.albedoAlphaTex.dispose();
    this.normalTex.dispose();
    this.roughnessTex.dispose();
  }
}

const _tmpPearlColor = new THREE.Color(0xedf0f5);
