import * as THREE from 'three';

export type PixelPaletteTheme = 'sunset' | 'studio' | 'night' | 'paper';

export interface PixelArtHDSettings {
  /** Target vertical pixel resolution: 180, 270, 360, 480 */
  pixelHeight: number;
  /** Palette quantization step count: 5..10 */
  paletteSteps: number;
  /** 1-pixel anime edge outline strength: 0..1 */
  outlineStrength: number;
  /** Bayer 4x4 ordered dithering strength: 0..1 */
  ditherStrength: number;
  /** Sunset lighting warmth boost: 0..1 */
  sunsetWarmth: number;
  /** Clean backdrop & palette theme */
  paletteTheme: PixelPaletteTheme;
  /** Visible square pixel grid lines ("quadriculado"): 0..1 */
  gridStrength: number;
}

export const DEFAULT_PIXEL_SETTINGS: PixelArtHDSettings = {
  pixelHeight: 180,
  paletteSteps: 7,
  outlineStrength: 0.85,
  ditherStrength: 0.35,
  sunsetWarmth: 0.72,
  paletteTheme: 'sunset',
  gridStrength: 0.25,
};

const PIXEL_ART_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`;

const PIXEL_ART_FS = `
uniform sampler2D tDiffuse;
uniform vec2 uVirtualResolution;
uniform float uPaletteSteps;
uniform float uOutlineStrength;
uniform float uDitherStrength;
uniform float uSunsetWarmth;
uniform int uPaletteTheme;
uniform float uTime;
uniform float uImpactFrame;
uniform float uGridStrength;
varying vec2 vUv;

// Bayer 4x4 ordered dithering matrix
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = x + y * 4;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

// Clean character-only pixel backdrop (zero wall/foreground props)
vec3 renderBackdrop(vec2 uv) {
  float y = clamp(uv.y, 0.0, 1.0);
  float radial = length((uv - vec2(0.5, 0.54)) * vec2(1.25, 1.0));

  if (uPaletteTheme == 1) {
    // Clean Dark Studio Slate with subtle warm-indigo spotlight behind character
    vec3 outerCol = vec3(0.09, 0.11, 0.17);
    vec3 innerCol = vec3(0.20, 0.24, 0.34);
    return mix(innerCol, outerCol, smoothstep(0.12, 0.92, radial));
  }

  if (uPaletteTheme == 2) {
    // Cool Moonlit Night gradient
    vec3 topCol = vec3(0.08, 0.10, 0.20);
    vec3 midCol = vec3(0.16, 0.22, 0.36);
    vec3 botCol = vec3(0.28, 0.35, 0.48);
    vec3 sky = y > 0.5 ? mix(midCol, topCol, (y - 0.5) * 2.0) : mix(botCol, midCol, y * 2.0);
    return sky;
  }

  if (uPaletteTheme == 3) {
    // Editorial Sketchbook Paper backdrop
    vec3 topCol = vec3(0.91, 0.89, 0.85);
    vec3 botCol = vec3(0.84, 0.81, 0.76);
    return mix(botCol, topCol, y);
  }

  // Default (0): Warm Anime Sunset Sky gradient (pure atmosphere, no props)
  vec3 topCol = vec3(0.22, 0.19, 0.33);
  vec3 midCol = vec3(0.68, 0.36, 0.36);
  vec3 botCol = vec3(0.95, 0.69, 0.44);
  vec3 sky = y > 0.52 ? mix(midCol, topCol, (y - 0.52) / 0.48) : mix(botCol, midCol, y / 0.52);

  // Subtle horizontal sunlit cloud haze bands on pixel grid
  float drift = uTime * 0.025;
  float band = sin((uv.x * 2.4 + drift) * 3.14159) * cos((uv.y * 5.0 - 0.6) * 3.14159);
  float haze = smoothstep(0.32, 0.78, band) * smoothstep(0.22, 0.58, y) * smoothstep(0.92, 0.55, y);
  sky = mix(sky, vec3(0.97, 0.78, 0.54), haze * 0.22);
  return sky;
}

void main() {
  // 1. Snap screen coordinates to exact virtual pixel center
  vec2 pixelPos = floor(vUv * uVirtualResolution);
  vec2 pixelUv = (pixelPos + 0.5) / uVirtualResolution;
  vec2 texel = 1.0 / uVirtualResolution;

  vec4 c = texture2D(tDiffuse, pixelUv);
  vec4 cL = texture2D(tDiffuse, pixelUv - vec2(texel.x, 0.0));
  vec4 cR = texture2D(tDiffuse, pixelUv + vec2(texel.x, 0.0));
  vec4 cU = texture2D(tDiffuse, pixelUv + vec2(0.0, texel.y));
  vec4 cD = texture2D(tDiffuse, pixelUv - vec2(0.0, texel.y));

  bool isChar = c.a > 0.5;
  bool nearChar = (cL.a > 0.5) || (cR.a > 0.5) || (cU.a > 0.5) || (cD.a > 0.5);
  bool allChar = isChar && (cL.a > 0.5) && (cR.a > 0.5) && (cU.a > 0.5) && (cD.a > 0.5);

  vec3 bg = renderBackdrop(pixelUv);
  vec3 color = isChar ? c.rgb : bg;

  // 2. Selective 1px inner garment/fold edge detection (preserves clean facial detail)
  float innerEdge = 0.0;
  if (allChar && uOutlineStrength > 0.01) {
    float lC = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    float dL = abs(lC - dot(cL.rgb, vec3(0.299, 0.587, 0.114)));
    float dR = abs(lC - dot(cR.rgb, vec3(0.299, 0.587, 0.114)));
    float dU = abs(lC - dot(cU.rgb, vec3(0.299, 0.587, 0.114)));
    float dD = abs(lC - dot(cD.rgb, vec3(0.299, 0.587, 0.114)));
    float maxDiff = max(max(dL, dR), max(dU, dD));
    innerEdge = smoothstep(0.28, 0.52, maxDiff) * 0.42 * uOutlineStrength;
  }

  // 3. Atmosphere color grade on character
  if (isChar) {
    if (uPaletteTheme == 0 && uSunsetWarmth > 0.01) {
      vec3 sunsetGrade = vec3(1.06, 0.98, 0.90);
      color *= mix(vec3(1.0), sunsetGrade, uSunsetWarmth * 0.45);
    } else if (uPaletteTheme == 2) {
      float g = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(vec3(g), color, 0.58) * vec3(0.76, 0.86, 1.08);
    }
  }

  // 4. Bayer 4x4 ordered dithering before palette quantization
  if (uDitherStrength > 0.01 && uPaletteSteps > 1.0) {
    float bayer = (bayer4(pixelPos) - 0.5) * (1.0 / uPaletteSteps) * uDitherStrength;
    // Lighter dither on character so skin & eyes stay crisp, stronger on sky bands
    color += bayer * (isChar ? 0.65 : 1.0);
  }

  // 5. Palette Quantization
  if (uPaletteSteps > 1.0) {
    color = floor(clamp(color, 0.0, 1.0) * uPaletteSteps + 0.5) / uPaletteSteps;
  }

  // 6. Crisp 1px Exterior Silhouette Outline + Subtle Inner Garment Crease Ink
  vec3 inkColor = uPaletteTheme == 3
    ? vec3(0.16, 0.13, 0.16)
    : vec3(0.10, 0.08, 0.14);

  if (!isChar && nearChar && uOutlineStrength > 0.01) {
    // Crisp 1-pixel exterior ink contour that never erodes thin fingers, hair, or face
    color = mix(color, inkColor, clamp(uOutlineStrength * 0.95, 0.0, 1.0));
  } else if (innerEdge > 0.05) {
    color = mix(color, inkColor, innerEdge);
  }

  // 7. Authentic Sakuga Anime Impact Frame (stark high-contrast monochrome + radial flash!)
  if (uImpactFrame > 0.05) {
    vec2 centered = pixelUv - vec2(0.5, 0.5);
    float ang = atan(centered.y, centered.x);
    float dist = length(centered);
    float rays = step(0.55, fract(sin(floor(ang * 14.0) * 43.17) * 19.3)) * smoothstep(0.14, 0.62, dist);
    float lum = dot(color, vec3(0.299, 0.587, 0.114));

    vec3 impactCol;
    if (isChar) {
      // Stark 2-tone ink vs blazing white-gold slash luminance
      impactCol = lum > 0.44 ? vec3(1.0, 0.96, 0.86) : vec3(0.05, 0.04, 0.09);
    } else if (nearChar) {
      // Blazing white silhouette halo outline during impact frame
      impactCol = vec3(1.0, 0.94, 0.78);
    } else {
      // Stark indigo-black void sliced by crisp radial anime impact streaks
      impactCol = mix(vec3(0.05, 0.04, 0.10), vec3(0.98, 0.84, 0.54), rays * 0.85);
    }
    color = mix(color, impactCol, clamp(uImpactFrame, 0.0, 1.0));
  }

  // 8. Visible square pixel grid ("quadriculado")
  if (uGridStrength > 0.01) {
    vec2 cellFrac = fract(vUv * uVirtualResolution);
    float edgeMask = step(cellFrac.x, 0.08) + step(cellFrac.y, 0.08);
    if (edgeMask > 0.5) {
      vec3 gridCol = uPaletteTheme == 3 ? vec3(0.14, 0.16, 0.22) : vec3(0.95, 0.97, 1.0);
      float gMix = uPaletteTheme == 3 ? uGridStrength * 0.28 : uGridStrength * 0.22;
      color = mix(color, gridCol, clamp(gMix, 0.0, 0.45));
    }
  }

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

/**
 * High-Performance HD Pixel Art Post-Processing Compositor for Three.js.
 * Renders the articulated 3D character into an exact virtual pixel-grid buffer
 * and applies 1px crisp silhouette outlines, Bayer 4x4 dithering, and cel palette stepping.
 */
export class PixelArtHDCompositor {
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly postGeo: THREE.PlaneGeometry;
  private readonly postQuad: THREE.Mesh;
  private readonly postMat: THREE.ShaderMaterial;

  private currentWidth = 0;
  private currentHeight = 0;
  private currentPixelHeight = 0;

  constructor() {
    this.renderTarget = new THREE.WebGLRenderTarget(640, 360, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.postMat = new THREE.ShaderMaterial({
      vertexShader: PIXEL_ART_VS,
      fragmentShader: PIXEL_ART_FS,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uVirtualResolution: { value: new THREE.Vector2(640, 360) },
        uPaletteSteps: { value: DEFAULT_PIXEL_SETTINGS.paletteSteps },
        uOutlineStrength: { value: DEFAULT_PIXEL_SETTINGS.outlineStrength },
        uDitherStrength: { value: DEFAULT_PIXEL_SETTINGS.ditherStrength },
        uSunsetWarmth: { value: DEFAULT_PIXEL_SETTINGS.sunsetWarmth },
        uPaletteTheme: { value: 0 },
        uTime: { value: 0.0 },
        uImpactFrame: { value: 0.0 },
        uGridStrength: { value: DEFAULT_PIXEL_SETTINGS.gridStrength },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.postGeo = new THREE.PlaneGeometry(2, 2);
    this.postQuad = new THREE.Mesh(this.postGeo, this.postMat);
    this.postScene.add(this.postQuad);
  }

  public resize(width: number, height: number, pixelHeight: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    const safePxH = Math.max(120, Math.round(pixelHeight));

    if (
      safeW === this.currentWidth &&
      safeH === this.currentHeight &&
      safePxH === this.currentPixelHeight
    ) {
      return;
    }

    this.currentWidth = safeW;
    this.currentHeight = safeH;
    this.currentPixelHeight = safePxH;

    const aspect = safeW / safeH;
    const vW = Math.max(120, Math.round(safePxH * aspect));

    this.renderTarget.setSize(vW, safePxH);
    this.postMat.uniforms.uVirtualResolution.value.set(vW, safePxH);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    time: number,
    settings: PixelArtHDSettings,
    impactFrame = 0
  ): void {
    const width = renderer.domElement.width;
    const height = renderer.domElement.height;
    this.resize(width, height, settings.pixelHeight);

    const u = this.postMat.uniforms;
    u.uPaletteSteps.value = settings.paletteSteps;
    u.uOutlineStrength.value = settings.outlineStrength;
    u.uDitherStrength.value = settings.ditherStrength;
    u.uSunsetWarmth.value = settings.sunsetWarmth;
    u.uTime.value = time;
    u.uImpactFrame.value = impactFrame;
    u.uGridStrength.value = settings.gridStrength ?? 0.0;

    const themeMap: Record<PixelPaletteTheme, number> = {
      sunset: 0,
      studio: 1,
      night: 2,
      paper: 3,
    };
    u.uPaletteTheme.value = themeMap[settings.paletteTheme] ?? 0;

    // 1. Render 3D character into exact virtual pixel buffer with transparent background
    renderer.setRenderTarget(this.renderTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    // 2. Blit crisp quantized pixel art + 1px ink outline + backdrop to screen
    renderer.setRenderTarget(null);
    renderer.render(this.postScene, this.postCamera);
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.postGeo.dispose();
    this.postMat.dispose();
  }
}
