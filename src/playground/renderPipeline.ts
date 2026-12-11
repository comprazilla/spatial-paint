import * as THREE from 'three';
import type { RenderPipelineSettings } from './types';

const POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform vec2 uTexelSize;
  uniform float uNear;
  uniform float uFar;
  uniform float uDlssEnabled;
  uniform float uSharpness;
  uniform float uRtEnabled;
  uniform float uAoStrength;
  uniform float uGiStrength;
  uniform float uExposure;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - z * (uFar - uNear)));
  }

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 centerCol = texture2D(tDiffuse, vUv).rgb;
    float rawDepth = texture2D(tDepth, vUv).r;
    float linDepth = linearizeDepth(rawDepth);
    bool isForeground = rawDepth < 0.9992;

    // 1. Mini-DLSS: Edge-Aware Contrast-Adaptive Sharpening (CAS-inspired)
    vec3 col = centerCol;
    if (uDlssEnabled > 0.5) {
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;

      vec3 minCol = min(centerCol, min(min(n, s), min(e, w)));
      vec3 maxCol = max(centerCol, max(max(n, s), max(e, w)));
      vec3 avgNbr = (n + s + e + w) * 0.25;
      float contrast = length(maxCol - minCol);
      float wSharp = clamp(uSharpness * (0.42 + contrast * 0.45), 0.0, 0.72);
      col = clamp(centerCol + (centerCol - avgNbr) * wSharp, minCol * 0.92, maxCol * 1.06);
    }

    // 2. Mini-Raytracing: Screen-Space Contact AO + Soft Indirect GI Bounce
    if (uRtEnabled > 0.5 && isForeground) {
      float occ = 0.0;
      vec3 giAccum = vec3(0.0);
      float giWeight = 0.0;
      const float radiusPx = 4.2;

      for (int i = 0; i < 8; i++) {
        float ang = float(i) * 0.78539816 + (vUv.x * 37.0 + vUv.y * 53.0);
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 sUv = clamp(vUv + dir * uTexelSize * radiusPx, 0.002, 0.998);
        float sRaw = texture2D(tDepth, sUv).r;
        float sLin = linearizeDepth(sRaw);
        float dz = linDepth - sLin;
        // Contact occlusion in real crevices (neck, chin, cuffs, knees, floor contact)
        if (dz > 0.004 && dz < 0.16) {
          occ += smoothstep(0.004, 0.055, dz) * (1.0 - smoothstep(0.055, 0.16, dz));
        }
        // Subtle warm bounce GI from nearby lit surfaces
        if (abs(dz) < 0.22 && sRaw < 0.9992) {
          giAccum += texture2D(tDiffuse, sUv).rgb;
          giWeight += 1.0;
        }
      }

      float ao = clamp(1.0 - (occ / 8.0) * uAoStrength * 0.85, 0.62, 1.0);
      col *= ao;

      if (giWeight > 0.5) {
        vec3 bounce = (giAccum / giWeight) * vec3(1.04, 0.99, 0.94);
        col += bounce * (1.0 - ao) * uGiStrength * 0.48;
      }
    }

    // 3. Single Calibrated ACES Filmic Tone Mapping + Linear->sRGB Encoding
    col *= uExposure;
    col = acesFilm(col);
    col = pow(col, vec3(1.0 / 2.2));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class PlaygroundRenderPipeline {
  private renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private postScene: THREE.Scene;
  private postCamera: THREE.OrthographicCamera;
  private postMat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private curW = 0;
  private curH = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.renderer.toneMapping = THREE.NoToneMapping;

    const depthTex = new THREE.DepthTexture(2, 2);
    depthTex.type = THREE.UnsignedIntType;
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthTexture: depthTex,
      depthBuffer: true,
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      uniforms: {
        tDiffuse: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
        uNear: { value: 0.08 },
        uFar: { value: 40.0 },
        uDlssEnabled: { value: 1.0 },
        uSharpness: { value: 0.48 },
        uRtEnabled: { value: 1.0 },
        uAoStrength: { value: 0.52 },
        uGiStrength: { value: 0.22 },
        uExposure: { value: 1.04 },
      },
      depthTest: false,
      depthWrite: false,
    });
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(quadGeo, this.postMat);
    this.postScene.add(this.quad);
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    settings: RenderPipelineSettings
  ): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = settings.miniDlssEnabled ? settings.dlssScale : 1.0;
    const rtW = Math.max(64, Math.round(width * dpr * scale));
    const rtH = Math.max(64, Math.round(height * dpr * scale));

    if (rtW !== this.curW || rtH !== this.curH) {
      this.curW = rtW;
      this.curH = rtH;
      this.target.setSize(rtW, rtH);
      this.postMat.uniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
    }

    this.postMat.uniforms.uNear.value = camera.near;
    this.postMat.uniforms.uFar.value = camera.far;
    this.postMat.uniforms.uDlssEnabled.value = settings.miniDlssEnabled ? 1.0 : 0.0;
    this.postMat.uniforms.uSharpness.value = settings.dlssSharpness;
    this.postMat.uniforms.uRtEnabled.value = settings.miniRtEnabled ? 1.0 : 0.0;
    this.postMat.uniforms.uAoStrength.value = settings.aoStrength;
    this.postMat.uniforms.uGiStrength.value = settings.giStrength;
    this.postMat.uniforms.uExposure.value = settings.exposure;

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  public dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.quad.geometry.dispose();
    this.postMat.dispose();
  }
}
