import * as THREE from 'three';
import { clamp, computeJumpKinematics, lerp, smoothstep } from './deform';
import { HAIR_PALETTES } from './hairLayer';
import type { ScannedHairOverlayV2, ScannedHairPaletteV2 } from './hair2d';
import { evalHairlineMaxPolar } from './scalpLayer';
import type { ActionType, HairColorId, HairLayerState, MeshShell, PaletteKey } from './types';

interface Pt3 {
  x: number;
  y: number;
  z: number;
}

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

interface SkullFitMetrics {
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rzFront: number;
  rzBack: number;
  chinY: number;
  foreheadZ: number;
  isRemesh2K: boolean;
}

interface RibbonSpec {
  pts: Pt3[];
  wRoot: number;
  wMid: number;
  wTip: number;
  arch: number; // convex cross-section bulge for true 3D volume (never flat paper!)
  stripIdx: 0 | 1 | 2 | 3;
  layerAO: number; // 0.35 (deep inner shadow) .. 1.0 (outer lit hero lock)
  swayW: number; // tip motion weight (always 0 in idle!)
  seed: number;
  nCross?: number;
  nLen?: number;
  twistTip?: number; // subtle roll along length so lock hugs ear/jaw/crown organically
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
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
 * Generates a high-resolution 1024x1024 procedural Realistic PBR Silky Hair Strand Texture Set:
 * - albedoAlphaTex (SRGBColorSpace): 4 U-strips of dense individual silky fibers + tapered razor-cut tips
 * - normalTex (NoColorSpace): tangent-space cylindrical micro-fiber normals for genuine fiber-by-fiber sheen
 * - roughnessTex (NoColorSpace): realistic glossy silk center fibers & deeper root/crevice roughness
 */
function createRealisticHairPBRMaps(maxAnisotropy: number): {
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

    // Build 4 specialized lock strips across U:
    // 0: Dense inner curtain / scalp under-shell (full coverage + silky combed fibers + clean tapered hem)
    // 1: Plush mid-body bob lock (layered overlapping multi-taper silk ribbons)
    // 2: Hero sculpted bangs & crown lock (rich micro-strand separation + graceful razor-cut multi-tips)
    // 3: Delicate outer wispy flyaway strands (airy fine fibers breaking silhouette naturally)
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
        const uBase = 0.5 + (t - 0.5) * uSpread + (h1 - 0.5) * 0.045;
        const edgeDist = Math.abs(uBase - 0.5) * 2.0;
        // Natural curved taper: center strands reach further down than outer edge wisps
        const vEnd = clamp(
          lerp(vEndMax, vEndMin, edgeDist * edgeDist * 0.72 + h2 * 0.28),
          0.42,
          0.995
        );
        const uTip = clamp(
          uBase + (0.5 - uBase) * (sIdx === 3 ? 0.14 : 0.26) + (h3 - 0.5) * 0.05,
          0.05,
          0.95
        );
        list.push({
          uRoot: clamp(uBase, 0.04, 0.96),
          uTip,
          halfW: lerp(wMin, wMax, h4),
          vStart: sIdx === 3 ? h1 * 0.08 : 0.0,
          vEnd,
          waveAmp: (0.004 + h2 * 0.011) * waveScale,
          waveFreq: 3.0 + h3 * 4.5,
          wavePhase: h4 * Math.PI * 2,
          tone: 0.62 + h1 * 0.36,
          rough: lerp(0.24, 0.46, h3),
        });
      }
    };

    // Strip 0: Dense inner curtain & scalp fiber bed (solid root-to-mid, crisp razor-cut tips)
    addFibers(0, 74, 0.90, 0.016, 0.032, 0.84, 0.99, 0.7, 11.3);
    // Strip 1: Layered mid-body bob curtain lock
    addFibers(1, 68, 0.86, 0.013, 0.027, 0.74, 0.99, 0.95, 37.9);
    // Strip 2: Hero sculpted front bangs & crown locks (silky fine strands + graceful tapered tips)
    addFibers(2, 64, 0.82, 0.011, 0.024, 0.68, 0.99, 1.05, 73.1);
    // Strip 3: Airy fine wispy flyaway locks
    addFibers(3, 28, 0.76, 0.008, 0.017, 0.56, 0.98, 1.45, 119.7);

    // Pre-bin fibers by U buckets for ultra-fast texture generation (< 25ms once at startup!)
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
        // Smooth root-to-tip tonal body
        const rootDark = smoothstep(0.0, 0.14, v);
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

          // Subtle cohesive satin base inside Strip 0 & 1 so inner bob never looks see-through
          if (sIdx <= 1) {
            const edgeDist = Math.abs(u - 0.5) * 2.0;
            const bodyAlpha =
              (1.0 - smoothstep(sIdx === 0 ? 0.78 : 0.70, 0.98, edgeDist)) *
              (1.0 - smoothstep(sIdx === 0 ? 0.78 : 0.66, sIdx === 0 ? 0.93 : 0.86, v));
            if (bodyAlpha > 0.01) {
              const fineWave = 0.5 + 0.5 * Math.sin(u * 170.0 + Math.sin(v * 9.0) * 1.4);
              maxAlpha = bodyAlpha * (sIdx === 0 ? 0.96 : 0.84);
              toneAcc += (0.58 + fineWave * 0.16) * maxAlpha;
              toneW += maxAlpha;
              nxAcc += Math.cos(u * 170.0) * 0.25 * maxAlpha;
              roughAcc += 0.44 * maxAlpha;
            }
          }

          for (let k = 0; k < bin.length; k++) {
            const fb = bin[k];
            if (v < fb.vStart || v > fb.vEnd) continue;
            const tv = (v - fb.vStart) / Math.max(0.001, fb.vEnd - fb.vStart);
            const cU =
              lerp(fb.uRoot, fb.uTip, tv) +
              Math.sin(tv * fb.waveFreq + fb.wavePhase) * fb.waveAmp * smoothstep(0.0, 0.2, tv);

            const tipTaper = 1.0 - smoothstep(0.64, 1.0, tv);
            const hw = fb.halfW * (0.22 + 0.78 * Math.pow(tipTaper, 0.58));
            const du = u - cU;
            const absDu = Math.abs(du);
            if (absDu >= hw * 1.15) continue;

            const normD = absDu / hw;
            const cov = 1.0 - smoothstep(0.58, 1.05, normD);
            if (cov <= 0.002) continue;

            // Cylindrical fiber cross-section shading & tangent-space normal!
            const cyl = Math.sqrt(Math.max(0.0, 1.0 - clamp(normD * normD, 0, 1)));
            const microTone = fb.tone * (0.76 + 0.28 * cyl);
            const signedNx = clamp(du / hw, -1, 1) * 0.78;
            const waveSlopeY =
              Math.cos(tv * fb.waveFreq + fb.wavePhase) * fb.waveAmp * fb.waveFreq * 1.6;

            if (cov > maxAlpha) maxAlpha = cov;
            toneAcc += microTone * cov;
            toneW += cov;
            nxAcc += signedNx * cov;
            nyAcc += waveSlopeY * cov;
            roughAcc += fb.rough * cov;
            if (normD > 0.62) {
              fiberCrevice = Math.max(fiberCrevice, smoothstep(0.62, 0.94, normD) * cov);
            }
          }

          const idx = (py * W + (xOff + px)) * 4;
          const finalTone =
            toneW > 0.001
              ? clamp((toneAcc / toneW) * (0.86 + 0.14 * rootDark) * (1.0 - fiberCrevice * 0.16), 0.14, 1.0)
              : 0.55;
          const finalRough = toneW > 0.001 ? clamp(roughAcc / toneW + fiberCrevice * 0.14, 0.20, 0.82) : 0.48;
          const nx = toneW > 0.001 ? clamp(nxAcc / toneW, -0.85, 0.85) : 0;
          const ny = toneW > 0.001 ? clamp(nyAcc / toneW, -0.35, 0.35) : 0;
          const nz = Math.sqrt(Math.max(0.1, 1.0 - nx * nx - ny * ny));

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
 * True 3D PBR Sculpted & Mold-Traced Chanel 2K Hair Mesh for Three.js WebGL.
 *
 * Sculpted directly over the scanned portrait mold's exact front silhouette, off-center parting,
 * arched left cascade, diagonal right sweeping bangs, ±15° side-temple transitions, ear-clearing
 * rounded bob bells, and full 360° anatomical crown/occiput/nape continuation — with ZERO flat 2.5D
 * cutouts, ZERO spheres, and ZERO tubes!
 */
export class Chanel2KHairPbr3D {
  public readonly mesh: THREE.Mesh;
  public readonly wireLines: THREE.LineSegments;
  public readonly material: THREE.MeshPhysicalMaterial;

  private readonly geometry: THREE.BufferGeometry;
  private readonly wireGeo: THREE.BufferGeometry;
  private readonly wireMat: THREE.LineBasicMaterial;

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

  // Head-frame rigging (follows morphs, neck yaw, breathing & actions with zero allocations!)
  private parentShell: MeshShell | null = null;
  private anchorIdx: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  private anchorCenterRest: [number, number, number] = [0, 158, -6];
  private restBasisR: [number, number, number] = [1, 0, 0];
  private restBasisU: [number, number, number] = [0, 1, 0];
  private restBasisF: [number, number, number] = [0, 0, 1];
  private anchorSpanRest = 50;
  private skullFit: SkullFitMetrics = {
    cy: 143.6,
    cz: -5.8,
    rx: 28.4,
    ry: 37.2,
    rzFront: 34.4,
    rzBack: 37.2,
    chinY: 102.5,
    foreheadZ: 25.0,
    isRemesh2K: false,
  };

  // Cached local rest geometry arrays for fast zero-GC per-frame deformation
  private builtKey = '';
  private vertCount = 0;
  private restLocalPos = new Float32Array(0);
  private restLocalNorm = new Float32Array(0);
  private restLocalTan = new Float32Array(0);
  private swayWeights = new Float32Array(0);

  private posAttr: THREE.BufferAttribute | null = null;
  private normAttr: THREE.BufferAttribute | null = null;
  private tanAttr: THREE.BufferAttribute | null = null;

  // Motion spring state (zero wind when idle!)
  private prevHeadYaw = 0;
  private lagYaw = 0;
  private lagVel = 0;

  constructor(maxAnisotropy: number) {
    const maps = createRealisticHairPBRMaps(maxAnisotropy);
    this.albedoAlphaTex = maps.albedoAlphaTex;
    this.normalTex = maps.normalTex;
    this.roughnessTex = maps.roughnessTex;

    this.uniforms = {
      uKeyDir: { value: new THREE.Vector3(-0.5, 0.56, 0.66).normalize() },
      uDeep: { value: new THREE.Color(0x525762) },
      uShd: { value: new THREE.Color(0x888f9b) },
      uMid: { value: new THREE.Color(0xc4cad4) },
      uLit: { value: new THREE.Color(0xe8ecf2) },
      uSpec: { value: new THREE.Color(0xf8fbff) },
      uRimColor: { value: new THREE.Color(0xdbeafe) },
      uRimStrength: { value: 0.35 },
    };

    // Realistic Physical PBR Hair Material with Dual-Lobe Anisotropic Kajiya-Kay / Marschner Silk Sheen!
    this.material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.albedoAlphaTex,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.85, 0.55),
      roughnessMap: this.roughnessTex,
      roughness: 0.38,
      metalness: 0.04,
      sheen: 0.42,
      sheenRoughness: 0.36,
      sheenColor: new THREE.Color(0xf4f7fb),
      envMapIntensity: 0.88,
      side: THREE.DoubleSide,
      alphaTest: 0.34,
      transparent: false,
      depthWrite: true,
    });

    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uKeyDir = this.uniforms.uKeyDir;
      shader.uniforms.uDeep = this.uniforms.uDeep;
      shader.uniforms.uShd = this.uniforms.uShd;
      shader.uniforms.uMid = this.uniforms.uMid;
      shader.uniforms.uLit = this.uniforms.uLit;
      shader.uniforms.uSpec = this.uniforms.uSpec;
      shader.uniforms.uRimColor = this.uniforms.uRimColor;
      shader.uniforms.uRimStrength = this.uniforms.uRimStrength;

      shader.vertexShader =
        `attribute vec3 aHairTangent;\nattribute float aLayerAO;\nattribute float aStrandSeed;\nuniform vec3 uKeyDir;\nvarying vec3 vHairTanV;\nvarying vec3 vKeyDirV;\nvarying float vLayerAO;\nvarying float vStrandSeed;\nvarying vec2 vHairUv;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vHairTanV = normalize((viewMatrix * vec4(mat3(modelMatrix) * aHairTangent, 0.0)).xyz);
           vKeyDirV = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
           vLayerAO = aLayerAO;
           vStrandSeed = aStrandSeed;
           vHairUv = uv;`
        );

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
         varying vec2 vHairUv;\n` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
             // Map fiber grayscale value through exact realistic 4-stop hair pigment palette + subtle per-strand variation
             float fiberVal = clamp(diffuseColor.r + (vStrandSeed - 0.5) * 0.12, 0.0, 1.0);
             float rootShadow = mix(0.68, 1.0, smoothstep(0.0, 0.22, vHairUv.y));
             float tipSoft = mix(1.0, 0.92, smoothstep(0.76, 1.0, vHairUv.y));
             float aoFactor = clamp(vLayerAO * rootShadow * tipSoft, 0.28, 1.0);
             vec3 hairPigment;
             if (fiberVal < 0.36) {
               hairPigment = mix(uDeep, uShd, fiberVal / 0.36);
             } else if (fiberVal < 0.72) {
               hairPigment = mix(uShd, uMid, (fiberVal - 0.36) / 0.36);
             } else {
               hairPigment = mix(uMid, uLit, (fiberVal - 0.72) / 0.28);
             }
             diffuseColor.rgb = hairPigment * aoFactor;`
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
             // Kajiya-Kay / Marschner Dual-Lobe Anisotropic Silky Hair Specular (pure view-space!)
             vec3 hT = normalize(vHairTanV);
             vec3 hN = normalize(normal);
             vec3 hV = normalize(vViewPosition);
             vec3 hL = normalize(vKeyDirV);
             vec3 hH = normalize(hL + hV);

             // Shift tangent along surface normal to simulate real tilted hair cuticles
             float microShift = (diffuseColor.r - 0.5) * 0.22 + (vStrandSeed - 0.5) * 0.14;
             vec3 T1 = normalize(hT + hN * (-0.10 + microShift));
             vec3 T2 = normalize(hT + hN * (0.14 + microShift * 1.2));

             float dotTH1 = dot(T1, hH);
             float sinTH1 = sqrt(max(0.0, 1.0 - dotTH1 * dotTH1));
             float dirAtten1 = smoothstep(-1.0, 0.0, dotTH1);
             float primarySpec = dirAtten1 * pow(sinTH1, 52.0);

             float dotTH2 = dot(T2, hH);
             float sinTH2 = sqrt(max(0.0, 1.0 - dotTH2 * dotTH2));
             float secondarySpec = pow(sinTH2, 16.0);

             float wrapLit = smoothstep(-0.35, 0.55, dot(hN, hL));
             float anisoMask = smoothstep(0.04, 0.22, vHairUv.y) * (1.0 - smoothstep(0.84, 1.0, vHairUv.y)) * vLayerAO;

             reflectedLight.directSpecular +=
               uSpec * primarySpec * 0.62 * wrapLit * anisoMask +
               mix(uLit, uSpec, 0.45) * secondarySpec * 0.30 * wrapLit * anisoMask;

             // Soft realistic studio edge sheen / rim catchlight on outer silky fibers
             float fresnel = pow(1.0 - clamp(abs(dot(hN, hV)), 0.0, 1.0), 3.2);
             reflectedLight.indirectSpecular +=
               mix(uLit, uRimColor, 0.35) * fresnel * (0.24 + 0.48 * uRimStrength) * vLayerAO;`
          );
    };

    this.geometry = new THREE.BufferGeometry();
    this.wireGeo = new THREE.BufferGeometry();
    this.wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      depthTest: true,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.wireLines = new THREE.LineSegments(this.wireGeo, this.wireMat);
    this.wireLines.frustumCulled = false;
    this.wireLines.visible = false;
    this.wireLines.renderOrder = 12;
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
    const cy = (lx * 0 + ly + ry + fy + by) * 0.25;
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

    let chinY = 102.5;
    let foreheadZ = 25.0;
    let minChinY = 1e9;
    let maxForeZ = -1e9;
    for (let i = 0; i < V; i++) {
      const rx = shell.restX[i];
      const ry = shell.restY[i];
      const rz = shell.restZ[i];
      if (ry < 94) continue;
      if (Math.abs(rx) < 8 && rz > 10 && ry < 120 && ry < minChinY) minChinY = ry;
      if (Math.abs(rx) < 10 && ry > 150 && ry < 166 && rz > maxForeZ) maxForeZ = rz;
    }
    if (minChinY < 1e8) chinY = minChinY;
    if (maxForeZ > -1e8) foreheadZ = maxForeZ;

    const fitRx = clamp((maxX - minX) * 0.5, 22.0, 32.0);
    const fitCy = clamp(maxY - 37.0, 134.0, 147.0);
    const fitRy = clamp(maxY - fitCy, 32.0, 41.0);
    const fitCz = clamp((maxZ + minZ) * 0.5, -12.0, -2.0);
    const fitRzFront = clamp(maxZ - fitCz, 27.0, 38.0);
    const fitRzBack = clamp(fitCz - minZ, 29.0, 41.0);
    this.skullFit = {
      cy: fitCy,
      cz: fitCz,
      rx: fitRx,
      ry: fitRy,
      rzFront: fitRzFront,
      rzBack: fitRzBack,
      chinY,
      foreheadZ,
      isRemesh2K: maxY < 177.5 || fitRx < 26.8,
    };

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

  /**
   * Builds the full sculpted 3D Chanel 2K hair geometry directly traced over the scanned mold landmarks:
   * - Tier 0: Fibrous anatomical root-to-crown under-shell (zero bald scalp gaps, clears both ears)
   * - Tier 1: Exact mold-traced front-left arched cascade + broad diagonal right sweeping bangs
   * - Tier 2: ±15° / ±30° side-temple bridge ribbons sweeping continuously behind both ears
   * - Tier 3: Chin-length rounded bob bell curtains (left & right behind ears, curling softly inward)
   * - Tier 4: Full procedural 360° back-of-head crown, occiput, nape tuck & outer glossy hero locks
   */
  private rebuildGeometry(volume: number, scannedOverlay?: ScannedHairOverlayV2 | null): void {
    const fit = this.skullFit;
    const vol = clamp(volume, 0, 1);

    // Extract landmark targets from scanned hair mold (or exact portrait defaults)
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
    const lmPart = lmMap.get('hairPartRoot');
    const lmVolMidR = lmMap.get('hairVolumeMidRight');
    const lmVolMidL = lmMap.get('hairVolumeMidLeft');
    const lmVolLowR = lmMap.get('hairVolumeLowRight');
    const lmVolLowL = lmMap.get('hairVolumeLowLeft');
    const lmBobTipR = lmMap.get('hairBobTipRight');
    const lmBobTipL = lmMap.get('hairBobTipLeft');
    const lmNeckInR = lmMap.get('hairNeckInnerRight');
    const lmNeckInL = lmMap.get('hairNeckInnerLeft');

    const crownTopTarget = lmApex ? clamp(lmApex.y, fit.cy + fit.ry + 3.5, fit.cy + fit.ry + 10.5) : fit.cy + fit.ry + 6.8;
    const baseLoft = clamp(crownTopTarget - (fit.cy + fit.ry) + (vol - 0.58) * 3.8, 3.8, 10.2);

    // Off-center part on viewer's left (-X), matching mold exact part u ≈ 0.422
    const partX = lmPart ? clamp(lmPart.x, -10.5, -3.5) : -6.4;
    const partTheta = clamp(Math.atan2(partX, fit.rzFront * 0.65), -0.44, -0.14);

    // Exact bell width & bob chin-tip drop from mold landmarks
    const sideTipY =
      lmBobTipR && lmBobTipL
        ? clamp((lmBobTipR.y + lmBobTipL.y) * 0.5, fit.chinY - 4.0, fit.chinY + 8.0)
        : fit.chinY + 2.5;
    const napeCenterY =
      lmNeckInR && lmNeckInL
        ? clamp(Math.max(sideTipY + 2.5, (lmNeckInR.y + lmNeckInL.y) * 0.5 + 3.0), fit.chinY + 3.5, fit.chinY + 12.0)
        : fit.chinY + 6.5;
    const moldMaxSideX =
      lmVolLowR && lmVolLowL && lmVolMidR && lmVolMidL
        ? clamp(
            (Math.abs(lmVolLowR.x) +
              Math.abs(lmVolLowL.x) +
              Math.abs(lmVolMidR.x) +
              Math.abs(lmVolMidL.x)) *
              0.25,
            fit.rx + 4.5,
            fit.rx + 12.5
          )
        : fit.rx + 8.4;
    const moldTipX =
      lmBobTipR && lmBobTipL
        ? clamp((Math.abs(lmBobTipR.x) + Math.abs(lmBobTipL.x)) * 0.5, fit.rx - 2.5, fit.rx + 6.5)
        : fit.rx + 1.2;

    // Anatomical skull helper matching the active head shell
    const skullPt = (theta: number, phi: number, loft: number): Pt3 => {
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);
      const backMask = smoothstep(1.65, 2.75, absT);
      const maxPolar = evalHairlineMaxPolar(absT);
      const polar = phi * maxPolar;
      const sinP = Math.sin(polar);
      const cosP = Math.cos(polar);
      const lowerTaper = smoothstep(0.68, 1.0, phi);
      const sidePinch = 1.0 - lowerTaper * (0.05 + 0.14 * backMask);
      const rzBase =
        cosT >= 0 ? fit.rzFront : fit.rzBack * (1.0 - lowerTaper * 0.12 * backMask);
      const rx = fit.rx + Math.sin(phi * Math.PI) * 0.8 + loft * 0.92;
      const ry = fit.ry + loft * (0.88 - 0.18 * phi);
      const rz = rzBase + loft * (cosT >= 0 ? 0.78 : 0.95);
      return {
        x: sinT * sinP * rx * sidePinch,
        y: fit.cy + cosP * ry,
        z: fit.cz + cosT * sinP * rz,
      };
    };

    // Ear clearance helper: guarantees side curtains tuck cleanly BEHIND protruding ears
    // while keeping front bangs/temples smoothly arched over & around the ear helix!
    const enforceBehindEarClearance = (p: Pt3, behindEar: boolean): Pt3 => {
      const ax = Math.abs(p.x);
      if (!behindEar) return p;
      if (ax > fit.rx - 5.0 && p.y < fit.cy + 4.5 && p.y > fit.cy - 22.0 && p.z > -9.0 && p.z < 6.5) {
        const earW =
          smoothstep(fit.rx - 5.0, fit.rx - 0.5, ax) *
          smoothstep(fit.cy + 4.5, fit.cy - 2.0, p.y) *
          smoothstep(fit.cy - 22.0, fit.cy - 14.0, p.y);
        return {
          x: p.x + Math.sign(p.x) * earW * 2.2,
          y: p.y,
          z: Math.min(p.z, lerp(p.z, -7.8, earW)),
        };
      }
      return p;
    };

    const posList: number[] = [];
    const normList: number[] = [];
    const tanList: number[] = [];
    const uvList: number[] = [];
    const aoList: number[] = [];
    const seedList: number[] = [];
    const swayList: number[] = [];
    const idxList: number[] = [];
    const wireList: number[] = [];

    // =========================================================================
    // 0. FIBROUS ANATOMICAL ROOT-TO-CROWN UNDER-SHELL (ZERO BALD SCALP GAPS!)
    //    Hugs the skull tightly beneath the sculpted ribbons, arches OVER & BEHIND
    //    both ears cleanly, and uses Strip 0 combed micro-fiber PBR texture.
    // =========================================================================
    {
      const nTheta = 36;
      const nPhi = 12;
      const baseV = posList.length / 3;
      const uStart = 0.02;
      const uEnd = 0.23;

      for (let ip = 0; ip <= nPhi; ip++) {
        const phi = lerp(0.04, 0.94, ip / nPhi);
        for (let it = 0; it <= nTheta; it++) {
          const tFrac = it / nTheta;
          const theta = tFrac * Math.PI * 2 - Math.PI;
          const absT = Math.abs(theta);
          // Slight natural crown lift, tapering tight to scalp at hairline so roots melt naturally
          const edgeTuck = 1.0 - smoothstep(0.65, 0.96, phi);
          const localLoft = 1.2 + (baseLoft * 0.52) * edgeTuck;
          let p = skullPt(theta, phi, localLoft);

          // Keep ear helix cleanly uncovered by lifting hairline slightly over ear pocket
          if (absT > 1.15 && absT < 1.75 && phi > 0.72) {
            const earArch = Math.exp(-Math.pow((absT - 1.46) / 0.22, 2)) * smoothstep(0.72, 0.94, phi);
            p.y += earArch * 4.5;
            p.z -= earArch * 2.5;
          }

          const nxRaw = p.x;
          const nyRaw = p.y - fit.cy;
          const nzRaw = p.z - fit.cz;
          const nl = Math.hypot(nxRaw, nyRaw, nzRaw) || 1;
          const nx = nxRaw / nl;
          const ny = nyRaw / nl;
          const nz = nzRaw / nl;

          // Tangent flowing downward from crown toward hairline along meridian
          const pNext = skullPt(theta, Math.min(0.98, phi + 0.05), localLoft);
          let tx = pNext.x - p.x;
          let ty = pNext.y - p.y;
          let tz = pNext.z - p.z;
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl;
          ty /= tl;
          tz /= tl;

          posList.push(p.x, p.y, p.z);
          normList.push(nx, ny, nz);
          tanList.push(tx, ty, tz);

          // Tile silky fiber Strip 0 seamlessly around crown (v stays in dense 0.04..0.68 range)
          const tileU = lerp(uStart, uEnd, (tFrac * 8.0) % 1.0);
          uvList.push(tileU, lerp(0.04, 0.66, ip / nPhi));
          aoList.push(lerp(0.62, 0.42, smoothstep(0.4, 1.0, phi)));
          seedList.push(0.45);
          swayList.push(0.0);
        }
      }

      const rowStride = nTheta + 1;
      for (let ip = 0; ip < nPhi; ip++) {
        for (let it = 0; it < nTheta; it++) {
          const a = baseV + ip * rowStride + it;
          const b = a + 1;
          const c = a + rowStride;
          const d = c + 1;
          idxList.push(a, c, b, b, c, d);
        }
      }
    }

    // Helper: tessellate a sculpted 3D convex-arched hair ribbon into the BufferGeometry
    const addSculptedRibbon = (spec: RibbonSpec) => {
      const nLen = spec.nLen ?? 16;
      const nCross = spec.nCross ?? 5;
      const curve = sampleSmoothCurve(spec.pts, nLen);
      const baseV = posList.length / 3;

      const uMin = spec.stripIdx * 0.25 + 0.008;
      const uMax = (spec.stripIdx + 1) * 0.25 - 0.008;

      for (let i = 0; i < nLen; i++) {
        const tv = i / (nLen - 1);
        const p = curve[i];
        const pPrev = curve[Math.max(0, i - 1)];
        const pNext = curve[Math.min(nLen - 1, i + 1)];

        // Hair flow tangent T (root -> tip)
        let tx = pNext.x - pPrev.x;
        let ty = pNext.y - pPrev.y;
        let tz = pNext.z - pPrev.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl;
        ty /= tl;
        tz /= tl;

        // Outward radial normal from skull center orthogonalized against tangent T
        let ox = p.x;
        let oy = (p.y - (fit.cy - 4.0)) * 0.85;
        let oz = p.z - fit.cz;
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;

        // Side width axis B = normalize(cross(T, Out))
        let bx = ty * oz - tz * oy;
        let by = tz * ox - tx * oz;
        let bz = tx * oy - ty * ox;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl;
        by /= bl;
        bz /= bl;

        // True orthogonal surface normal N = normalize(cross(B, T))
        let nx = by * tz - bz * ty;
        let ny = bz * tx - bx * tz;
        let nz = bx * ty - by * tx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        // Optional gentle organic twist along ribbon length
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

        // Variable anatomical width: narrow at root, full body through mid, graceful taper to tip
        const halfW =
          tv < 0.45
            ? lerp(spec.wRoot, spec.wMid, smoothstep(0.0, 0.45, tv))
            : lerp(spec.wMid, spec.wTip, smoothstep(0.45, 1.0, tv));
        const archAmp = spec.arch * Math.sin(clamp(tv, 0.06, 0.96) * Math.PI);

        for (let j = 0; j < nCross; j++) {
          const uFrac = j / (nCross - 1);
          const s = uFrac * 2.0 - 1.0; // -1 .. +1 across ribbon width
          // Convex parabolic arch across cross-section gives genuine 3D sculpted volume!
          const archOffset = (1.0 - s * s) * archAmp;

          const vx = p.x + bx * (s * halfW) + nx * archOffset;
          const vy = p.y + by * (s * halfW) + ny * archOffset;
          const vz = p.z + bz * (s * halfW) + nz * archOffset;

          // Curved smooth normal fanning gently across ribbon cross-section
          const fan = s * 0.42;
          let vnx = nx + bx * fan;
          let vny = ny + by * fan;
          let vnz = nz + bz * fan;
          const vnl = Math.hypot(vnx, vny, vnz) || 1;
          vnx /= vnl;
          vny /= vnl;
          vnz /= vnl;

          posList.push(vx, vy, vz);
          normList.push(vnx, vny, vnz);
          tanList.push(tx, ty, tz);
          uvList.push(lerp(uMin, uMax, uFrac), tv);
          // Subtle darker crevices on outer ribbon edges & inner depth tiers
          aoList.push(spec.layerAO * (1.0 - s * s * 0.10));
          seedList.push(spec.seed);
          swayList.push(spec.swayW * Math.pow(tv, 1.45));
        }
      }

      for (let i = 0; i < nLen - 1; i++) {
        for (let j = 0; j < nCross - 1; j++) {
          const a = baseV + i * nCross + j;
          const b = a + 1;
          const c = a + nCross;
          const d = c + 1;
          idxList.push(a, c, b, b, c, d);
        }
        // Clean wireframe along ribbon center spine & borders
        const leftA = baseV + i * nCross;
        const leftC = leftA + nCross;
        const rightA = baseV + i * nCross + (nCross - 1);
        const rightC = rightA + nCross;
        wireList.push(leftA, leftC, rightA, rightC);
      }
    };

    const ribbons: RibbonSpec[] = [];
    const volScale = 1.0 + (vol - 0.58) * 0.22;
    const frontLoft = clamp(baseLoft * 0.62, 2.2, 4.8);

    // Helper for smooth skull-hugging forehead/temple points (guarantees ZERO floating loops or horns!)
    const foreheadPt = (theta: number, phi: number, loftAdd: number): Pt3 =>
      skullPt(theta, phi, frontLoft + loftAdd);

    // =========================================================================
    // 1. MOLD-TRACED HERO FRONT-RIGHT SWEEPING DIAGONAL BANGS (+X side)
    //    Hugs the exact curved crown dome from the off-center part, glides smoothly
    //    diagonally across the forehead above the right brow, and tucks behind the ear!
    // =========================================================================
    const rightBangLayers = [
      // Main lush outer sweeping bang ribbon (glossy diagonal sweep across right forehead)
      {
        phiStart: 0.42,
        loftAdd: 1.0,
        thMid: 0.34,
        phiMid: 0.86,
        thTurn: 0.86,
        endX: fit.rx + 2.2,
        endY: fit.cy - 6.0,
        endZ: -4.5,
        wRoot: 4.8,
        wMid: 8.6,
        wTip: 3.8,
        arch: 1.05,
        strip: 2 as const,
        ao: 1.0,
      },
      // Inner lower diagonal forehead edge sweep (clean diagonal hairline arch above right brow)
      {
        phiStart: 0.60,
        loftAdd: 0.55,
        thMid: 0.28,
        phiMid: 0.96,
        thTurn: 0.80,
        endX: fit.rx + 1.0,
        endY: fit.cy - 2.5,
        endZ: 0.5,
        wRoot: 4.2,
        wMid: 6.8,
        wTip: 2.5,
        arch: 0.80,
        strip: 2 as const,
        ao: 0.96,
      },
      // Upper-mid crown sweeping layer bridging smoothly from high part over right temple behind ear
      {
        phiStart: 0.22,
        loftAdd: 1.35,
        thMid: 0.46,
        phiMid: 0.72,
        thTurn: 1.02,
        endX: fit.rx + 4.4,
        endY: fit.cy - 11.5,
        endZ: -8.8,
        wRoot: 5.4,
        wMid: 9.8,
        wTip: 5.0,
        arch: 1.15,
        strip: 1 as const,
        ao: 0.98,
      },
      // Mid-forehead layered sheen lock (adds glossy layered depth along diagonal right sweep)
      {
        phiStart: 0.32,
        loftAdd: 1.20,
        thMid: 0.40,
        phiMid: 0.79,
        thTurn: 0.94,
        endX: fit.rx + 3.4,
        endY: fit.cy - 8.5,
        endZ: -6.5,
        wRoot: 4.6,
        wMid: 7.8,
        wTip: 3.4,
        arch: 0.95,
        strip: 2 as const,
        ao: 0.98,
      },
      // Fine delicate tapered inner forehead wisp along the diagonal edge
      {
        phiStart: 0.68,
        loftAdd: 1.25,
        thMid: 0.24,
        phiMid: 0.98,
        thTurn: 0.72,
        endX: fit.rx - 2.5,
        endY: fit.cy + 1.0,
        endZ: 9.5,
        wRoot: 2.6,
        wMid: 3.8,
        wTip: 1.2,
        arch: 0.65,
        strip: 3 as const,
        ao: 0.95,
      },
    ];

    for (let i = 0; i < rightBangLayers.length; i++) {
      const b = rightBangLayers[i];
      const p0 = foreheadPt(partTheta - 0.04, b.phiStart, b.loftAdd * 0.45);
      const p1 = foreheadPt(lerp(partTheta, b.thMid, 0.55), lerp(b.phiStart, b.phiMid, 0.46), b.loftAdd * 0.90);
      const p2 = foreheadPt(b.thMid, b.phiMid, b.loftAdd * 1.05);
      // Slight gentle downward sweep past brow tail hugging curved temple
      const p3 = foreheadPt(b.thTurn, Math.min(1.04, b.phiMid + 0.14), b.loftAdd * 0.85);
      p3.y -= 4.2;
      const p4 = enforceBehindEarClearance(
        {
          x: lerp(p3.x, b.endX * volScale, 0.62),
          y: lerp(p3.y, b.endY, 0.58),
          z: lerp(p3.z, b.endZ, 0.58),
        },
        b.endZ < 0
      );
      const p5 = enforceBehindEarClearance(
        {
          x: b.endX * volScale,
          y: b.endY,
          z: b.endZ,
        },
        b.endZ < 0
      );

      ribbons.push({
        pts: [p0, p1, p2, p3, p4, p5],
        wRoot: b.wRoot,
        wMid: b.wMid * volScale,
        wTip: b.wTip,
        arch: b.arch,
        stripIdx: b.strip,
        layerAO: b.ao,
        swayW: 0.24 + i * 0.04,
        seed: 0.22 + i * 0.14,
        nLen: 18,
        nCross: 5,
        twistTip: -0.14,
      });
    }

    // =========================================================================
    // 2. MOLD-TRACED HERO FRONT-LEFT SLEEK TEMPLE SWEEP (-X side)
    //    Hugs the curved crown dome from the part smoothly down along the left
    //    forehead & temple hairline (covering any temple hairline seam cleanly!)
    //    and flows seamlessly behind the left ear into the rounded bob!
    // =========================================================================
    const leftCascadeLayers = [
      // Inner hairline-hugging left temple sweep (seals left temple hairline above ear cleanly!)
      {
        phiStart: 0.58,
        loftAdd: 0.55,
        thMid: -0.62,
        phiMid: 0.94,
        thTurn: -0.96,
        endX: -(fit.rx + 1.0),
        endY: fit.cy - 9.0,
        endZ: -2.0,
        wRoot: 4.4,
        wMid: 7.4,
        wTip: 3.2,
        arch: 0.80,
        strip: 2 as const,
        ao: 0.96,
      },
      // Hero front-left sweeping lock framing outer left brow & cheekbone sleekly
      {
        phiStart: 0.42,
        loftAdd: 1.00,
        thMid: -0.68,
        phiMid: 0.86,
        thTurn: -1.04,
        endX: -(fit.rx + 2.2),
        endY: fit.cy - 13.5,
        endZ: 1.5,
        wRoot: 4.8,
        wMid: 8.2,
        wTip: 3.0,
        arch: 1.05,
        strip: 2 as const,
        ao: 1.0,
      },
      // Upper-crown volumetric left sweep bridging part -> high left temple -> behind left ear
      {
        phiStart: 0.22,
        loftAdd: 1.35,
        thMid: -0.78,
        phiMid: 0.72,
        thTurn: -1.16,
        endX: -(fit.rx + 4.4),
        endY: fit.cy - 15.0,
        endZ: -8.5,
        wRoot: 5.4,
        wMid: 9.6,
        wTip: 4.8,
        arch: 1.15,
        strip: 1 as const,
        ao: 0.98,
      },
      // Fine delicate front-left wisp framing outer left brow/cheek
      {
        phiStart: 0.64,
        loftAdd: 1.25,
        thMid: -0.66,
        phiMid: 0.95,
        thTurn: -0.98,
        endX: -(fit.rx + 0.8),
        endY: fit.cy - 14.5,
        endZ: 4.8,
        wRoot: 2.4,
        wMid: 3.6,
        wTip: 1.2,
        arch: 0.65,
        strip: 3 as const,
        ao: 0.95,
      },
    ];

    for (let i = 0; i < leftCascadeLayers.length; i++) {
      const l = leftCascadeLayers[i];
      const p0 = foreheadPt(partTheta + 0.05, l.phiStart, l.loftAdd * 0.45);
      const p1 = foreheadPt(lerp(partTheta, l.thMid, 0.56), lerp(l.phiStart, l.phiMid, 0.48), l.loftAdd * 0.90);
      const p2 = foreheadPt(l.thMid, l.phiMid, l.loftAdd * 1.05);
      const p3 = foreheadPt(l.thTurn, Math.min(1.04, l.phiMid + 0.14), l.loftAdd * 0.85);
      p3.y -= 4.8;
      const p4 = enforceBehindEarClearance(
        {
          x: lerp(p3.x, l.endX * volScale, 0.62),
          y: lerp(p3.y, l.endY, 0.58),
          z: lerp(p3.z, l.endZ, 0.58),
        },
        l.endZ < 0
      );
      const p5 = enforceBehindEarClearance(
        {
          x: l.endX * volScale,
          y: l.endY,
          z: l.endZ,
        },
        l.endZ < 0
      );

      ribbons.push({
        pts: [p0, p1, p2, p3, p4, p5],
        wRoot: l.wRoot,
        wMid: l.wMid * volScale,
        wTip: l.wTip,
        arch: l.arch,
        stripIdx: l.strip,
        layerAO: l.ao,
        swayW: 0.30 + i * 0.05,
        seed: 0.35 + i * 0.16,
        nLen: 18,
        nCross: 5,
        twistTip: 0.14,
      });
    }

    // =========================================================================
    // 3. ±15° & ±30° SIDE-TEMPLE BRIDGE RIBBONS (BOTH LEFT & RIGHT!)
    //    Directly solves the gap seen in image_2ca844f8.png when turning ±15°..45°:
    //    flows continuously from the upper crown over both temples and tucks
    //    smoothly BEHIND both ears into the rounded bob curtains!
    // =========================================================================
    for (const sgn of [-1, 1] as const) {
      const bridgeAngles = [0.68, 0.92, 1.15, 1.38];
      for (let k = 0; k < bridgeAngles.length; k++) {
        const th = sgn * bridgeAngles[k];
        const pRoot = skullPt(lerp(partTheta, th, 0.32), 0.14 + k * 0.03, baseLoft * 0.96);
        const pCrown = skullPt(lerp(partTheta, th, 0.72), 0.42, baseLoft * 1.02);
        const pTemple = skullPt(th, 0.74, baseLoft * 0.92);
        // Curve cleanly over & behind the ear!
        const pBehindEar = enforceBehindEarClearance(
          {
            x: sgn * (fit.rx + 4.8 + k * 0.9) * volScale,
            y: fit.cy - 4.0 - k * 2.5,
            z: lerp(-4.5, -12.0, k / 3),
          },
          true
        );
        const pMidBob: Pt3 = {
          x: sgn * (moldMaxSideX - 0.8 + k * 0.5) * volScale,
          y: lerp(fit.cy - 12.0, sideTipY, 0.54),
          z: lerp(-4.2, -13.5, k / 3),
        };
        const pTipBob: Pt3 = {
          x: sgn * (moldTipX + 1.5 - k * 0.4) * volScale,
          y: sideTipY + (3 - k) * 1.2,
          z: lerp(-3.0, -13.0, k / 3),
        };

        ribbons.push({
          pts: [pRoot, pCrown, pTemple, pBehindEar, pMidBob, pTipBob],
          wRoot: 5.6,
          wMid: 9.8 * volScale,
          wTip: 4.8,
          arch: 2.2,
          stripIdx: k % 2 === 0 ? 1 : 2,
          layerAO: 0.94 + (k % 2) * 0.04,
          swayW: 0.62,
          seed: hash01((sgn + 2) * 19.3 + k * 7.1),
          nLen: 18,
          nCross: 5,
        });
      }
    }

    // =========================================================================
    // 4. FULL 360° PROCEDURAL ANATOMICAL CHANEL BOB CURTAINS (3 DEPTH TIERS)
    //    Sweeps behind both ears (left & right rounded bells) and continues
    //    seamlessly all the way across the back crown, occiput & nape!
    // =========================================================================
    const tiers = [
      // Tier A: Deep inner shadow volume curtain (fills behind-jaw & nape with rich depth)
      {
        count: 24,
        loftMul: 0.70,
        flareAdd: -1.8,
        tipDropOff: 2.8,
        wRoot: 5.8,
        wMid: 9.2,
        wTip: 5.4,
        arch: 1.5,
        strip: 0 as const,
        ao: 0.64,
        sway: 0.55,
      },
      // Tier B: Plush mid-body rounded Chanel bell curtains (iconic curved-in bob silhouette!)
      {
        count: 30,
        loftMul: 0.98,
        flareAdd: 1.2,
        tipDropOff: 0.0,
        wRoot: 5.4,
        wMid: 9.4,
        wTip: 4.4,
        arch: 2.3,
        strip: 1 as const,
        ao: 0.92,
        sway: 0.78,
      },
      // Tier C: Outer silky sculpted hero locks & feathered razor-cut tips catching studio sheen
      {
        count: 22,
        loftMul: 1.12,
        flareAdd: 2.4,
        tipDropOff: -1.4,
        wRoot: 4.2,
        wMid: 6.8,
        wTip: 2.4,
        arch: 2.0,
        strip: 2 as const,
        ao: 1.0,
        sway: 0.92,
      },
      // Tier D: Delicate outer wispy flyaway strands breaking silhouette organically
      {
        count: 14,
        loftMul: 1.18,
        flareAdd: 3.2,
        tipDropOff: -2.2,
        wRoot: 2.4,
        wMid: 3.8,
        wTip: 1.4,
        arch: 1.2,
        strip: 3 as const,
        ao: 0.98,
        sway: 1.0,
      },
    ];

    const thetaMin = 1.28; // starts cleanly right behind right ear
    const thetaMax = Math.PI * 2 - 1.28; // wraps completely around 180° back to right behind left ear

    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      for (let i = 0; i < tier.count; i++) {
        const u = tier.count > 1 ? i / (tier.count - 1) : 0.5;
        const jitter = (hash01(ti * 97.1 + i * 17.3) - 0.5) * (0.45 / tier.count);
        const rawTheta = lerp(thetaMin, thetaMax, clamp(u + jitter, 0, 1));
        const theta = rawTheta > Math.PI ? rawTheta - Math.PI * 2 : rawTheta;
        const absT = Math.abs(theta);
        const backMask = smoothstep(1.65, Math.PI, absT);
        const sideBellMask = 1.0 - smoothstep(1.75, 2.55, absT);

        const seed = hash01(ti * 41.7 + i * 13.9);
        const loftLocal = baseLoft * tier.loftMul * (0.94 + seed * 0.14);

        // Start cleanly from the off-center crown parting so top view looks 100% rooted & natural!
        const rootTheta = lerp(partTheta, theta, 0.36 + backMask * 0.25);
        const pRoot = skullPt(rootTheta, 0.08 + ti * 0.04, loftLocal * 0.92);
        const pCrown = skullPt(lerp(rootTheta, theta, 0.65), 0.38, loftLocal * 1.02);
        const pShoulder = enforceBehindEarClearance(
          skullPt(theta, 0.68, loftLocal * (1.02 + sideBellMask * 0.12)),
          absT < 1.85
        );

        const rXZ = Math.hypot(pShoulder.x, pShoulder.z - fit.cz) || 1;
        const ux = pShoulder.x / rXZ;
        const uz = (pShoulder.z - fit.cz) / rXZ;

        // Rounded bell swell outward at mid-jaw, then classic Chanel inward curl at the tips!
        const baseSideFlare = clamp(moldMaxSideX - rXZ, 2.5, 11.5);
        const midFlare =
          (lerp(baseSideFlare, 5.2, backMask) + tier.flareAdd + (vol - 0.58) * 4.5) *
          (0.92 + seed * 0.16);
        const tipInward =
          (lerp(moldTipX - rXZ, -1.8, backMask) + tier.flareAdd * 0.45 + (vol - 0.58) * 2.2) *
          (0.92 + seed * 0.16);

        const lockDrop =
          lerp(sideTipY, napeCenterY, smoothstep(1.80, Math.PI, absT)) +
          tier.tipDropOff +
          (seed - 0.5) * 3.4;

        const pUpperDrape = enforceBehindEarClearance(
          {
            x: pShoulder.x + ux * (midFlare * 0.68),
            y: lerp(pShoulder.y, lockDrop, 0.28),
            z: pShoulder.z + uz * (midFlare * 0.68) - backMask * 0.6,
          },
          absT < 1.85
        );
        const pMidDrape: Pt3 = {
          x: pShoulder.x + ux * midFlare,
          y: lerp(pShoulder.y, lockDrop, 0.60),
          z: pShoulder.z + uz * midFlare - backMask * 1.0,
        };
        const pTip: Pt3 = {
          x: pShoulder.x + ux * tipInward,
          y: lockDrop,
          z: pShoulder.z + uz * (tipInward * 0.90) - backMask * 1.4,
        };

        ribbons.push({
          pts: [pRoot, pCrown, pShoulder, pUpperDrape, pMidDrape, pTip],
          wRoot: tier.wRoot,
          wMid: tier.wMid * volScale,
          wTip: tier.wTip,
          arch: tier.arch,
          stripIdx: tier.strip,
          layerAO: tier.ao * (0.94 + seed * 0.08),
          swayW: tier.sway,
          seed,
          nLen: 16,
          nCross: 5,
        });
      }
    }

    // Tessellate all sculpted ribbons into the shared GPU geometry
    for (let r = 0; r < ribbons.length; r++) {
      addSculptedRibbon(ribbons[r]);
    }

    this.vertCount = posList.length / 3;
    this.restLocalPos = new Float32Array(posList);
    this.restLocalNorm = new Float32Array(normList);
    this.restLocalTan = new Float32Array(tanList);
    this.swayWeights = new Float32Array(swayList);

    const dynPos = new Float32Array(posList);
    const dynNorm = new Float32Array(normList);
    const dynTan = new Float32Array(tanList);

    this.posAttr = new THREE.BufferAttribute(dynPos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.normAttr = new THREE.BufferAttribute(dynNorm, 3);
    this.normAttr.setUsage(THREE.DynamicDrawUsage);
    this.tanAttr = new THREE.BufferAttribute(dynTan, 3);
    this.tanAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('normal', this.normAttr);
    this.geometry.setAttribute('aHairTangent', this.tanAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvList), 2));
    this.geometry.setAttribute('aLayerAO', new THREE.BufferAttribute(new Float32Array(aoList), 1));
    this.geometry.setAttribute('aStrandSeed', new THREE.BufferAttribute(new Float32Array(seedList), 1));
    this.geometry.setIndex(idxList);
    this.geometry.computeBoundingSphere();

    this.wireGeo.setAttribute('position', this.posAttr);
    this.wireGeo.setIndex(wireList);
  }

  private updateMotionSpring(headYawDeg: number): void {
    const dyaw = headYawDeg - this.prevHeadYaw;
    this.prevHeadYaw = headYawDeg;
    this.lagVel += (-dyaw * 0.24 - this.lagYaw * 0.16 - this.lagVel * 0.34);
    this.lagYaw = clamp(this.lagYaw + this.lagVel, -10, 10);
    if (Math.abs(this.lagYaw) < 0.01 && Math.abs(this.lagVel) < 0.01) {
      this.lagYaw = 0;
      this.lagVel = 0;
    }
  }

  /**
   * Synchronizes the 3D PBR Chanel 2K hair mesh with the live sculpted head pose,
   * color palette, lighting direction, and motion sliders (zero allocations per frame!).
   */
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

    const lmSig = scannedOverlay?.hairLandmarks
      ? scannedOverlay.hairLandmarks.map((l) => `${Math.round(l.u * 200)}_${Math.round(l.v * 200)}`).join(',')
      : 'default';
    const volBucket = Math.round(hairState.volume * 20);
    const key = `${this.skullFit.isRemesh2K ? '2k' : 'std'}|${Math.round(this.skullFit.rx * 10)}|${volBucket}|${lmSig}`;
    if (key !== this.builtKey || this.vertCount === 0) {
      this.builtKey = key;
      this.rebuildGeometry(hairState.volume, scannedOverlay);
    }

    // Sync realistic pigment palette (uses exact portrait-sampled silver-platinum tones when platinado!)
    const colorId: HairColorId = hairState.color;
    const basePal = HAIR_PALETTES[colorId] || HAIR_PALETTES.platinado;
    const sampled: ScannedHairPaletteV2 | undefined =
      colorId === 'platinado' ? scannedOverlay?.sampledPalette : undefined;

    setRgbSrgb(this.uniforms.uDeep.value, sampled ? sampled.deep : basePal.deep);
    setRgbSrgb(this.uniforms.uShd.value, sampled ? sampled.shd : basePal.shd);
    setRgbSrgb(this.uniforms.uMid.value, sampled ? sampled.mid : basePal.mid);
    setRgbSrgb(this.uniforms.uLit.value, sampled ? sampled.lit : basePal.lit);
    setRgbSrgb(this.uniforms.uSpec.value, sampled ? sampled.spec : basePal.spec);
    this.uniforms.uKeyDir.value.copy(keyDir).normalize();
    this.uniforms.uRimColor.value.set(rimColorHex);
    this.uniforms.uRimStrength.value = showRim && paletteKey !== 'paper' ? 0.42 : 0.14;
    this.material.sheenColor.copy(this.uniforms.uSpec.value);

    // Transform local sculpted hair vertices into live world space via 5-vertex head basis
    const frame = this.computeHeadFrame(shell);
    const motion = clamp(hairState.motion, 0, 1);
    const isCalm =
      action === 'idle' || action === 'sit' || action === 'lie' || action === 'lie2';
    const isArm =
      action === 'armT' ||
      action === 'clapFront' ||
      action === 'armsUp' ||
      action === 'heartHead' ||
      action === 'armSeq';

    // Strict AGENTS.md rule: ZERO artificial wind when idle!
    const swayX = isCalm
      ? this.lagYaw * 0.42 * motion
      : (this.lagYaw * 0.55 + Math.sin(animTime * 4.4) * (isArm ? 0.9 : 2.8)) * motion;
    const bounceY =
      action === 'walk' ? Math.abs(Math.sin(animTime * 5.2)) * 1.9 * motion : 0;
    const jumpY =
      action === 'jump' || action === 'jump2'
        ? computeJumpKinematics(animTime, action).clothSlideY * 0.35 * motion
        : 0;

    if (!this.posAttr || !this.normAttr || !this.tanAttr) return;
    const pArr = this.posAttr.array as Float32Array;
    const nArr = this.normAttr.array as Float32Array;
    const tArr = this.tanAttr.array as Float32Array;

    const restP = this.restLocalPos;
    const restN = this.restLocalNorm;
    const restT = this.restLocalTan;
    const sw = this.swayWeights;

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

    const V = this.vertCount;
    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const w = sw[i];
      const lx = restP[i3] + swayX * w;
      const ly = restP[i3 + 1] + (bounceY + jumpY) * w;
      const lz = restP[i3 + 2];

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

    this.posAttr.needsUpdate = true;
    this.normAttr.needsUpdate = true;
    this.tanAttr.needsUpdate = true;

    this.mesh.visible = true;
    this.wireLines.visible = showWire;
  }

  public hide(): void {
    this.mesh.visible = false;
    this.wireLines.visible = false;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.wireGeo.dispose();
    this.material.dispose();
    this.wireMat.dispose();
    this.albedoAlphaTex.dispose();
    this.normalTex.dispose();
    this.roughnessTex.dispose();
  }
}
