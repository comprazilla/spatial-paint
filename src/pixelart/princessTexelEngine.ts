/**
 * ============================================================================
 * PRINCESS ELIANA — 100% PROCEDURAL ARTICULATED LOSANGO & TRIANGLE MESH ENGINE
 * ============================================================================
 *
 * ZERO baked images, ZERO image cropping, ZERO spherical/oval "bolas".
 *
 * How this engine works:
 * 1. Articulated 16-Joint 3D Skeleton & Cloth/Hair Rig (`PrincessPolygonRig`):
 *    Every part of Princess Eliana (V-Jaw Polygon Face, 5-Peak Crown + Ruby Losango,
 *    Parted Bangs, Wide Bell-Curved Hair Wings, Twin Octagonal Ruby Brooches,
 *    V-Shawl Cape Mantle, Hourglass Filigree Bodice, Leather Belt + Gold Buckle,
 *    Triple-Lobed V-Peplum Losango, Puff Sleeves + Flared Lace Bell Cuffs,
 *    Articulated 5-Finger Hands, 7-Pleat A-Line Skirt with Tall Gold Botanical
 *    Filigree Spire, Back Criss-Cross 'X' Corset Lacing, and Red Heeled Boots)
 *    is constructed from REAL 3D **Losangos (45° Diamond Polygons)** and
 *    **Triângulos (Triangles)** bound to live articulated joints.
 * 2. Real Barycentric Polygon & Texel Splat Rasterizer:
 *    Every pixel on the 104×164 grid is rasterized directly from the deforming
 *    3D Losangos and Triângulos with Z-buffer depth (`zDepth`), 3D surface
 *    normals (`nx, ny, nz`), barycentric UV filigree/embroidery shaders, and
 *    automatic 1px silhouette ink outlining.
 * 3. Interactive Mesh Rigging & Real Animation ("ela se mexe - a malha serve pra alguma coisa"):
 *    - During animations (`idle`, `walk`, `curtsy`, `breeze`), the 16 joints and
 *      hair/cape/skirt control vertices move organically in 3D space, deforming
 *      every Losango and Triangle in real time.
 *    - In Interactive Rigging Mode (or by dragging any joint pin directly on the
 *      canvas!), the user can grab and move her hands, elbows, shoulders, head,
 *      waist, hair wings, skirt hem, or boots and watch the Losango-Triangle
 *      mesh deform and re-rasterize live at 60 FPS!
 */

export type PrincessViewAngleId =
  | 'front'
  | 'threeQuarter'
  | 'side'
  | 'back'
  | 'threeQuarterBack'
  | 'turn360';

export type PrincessExpressionId =
  | 'neutral'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'worried'
  | 'determined'
  | 'shy';

export type PrincessAnimId = 'idle' | 'walk' | 'curtsy' | 'breeze';

export type PrincessSceneId = 'sheet' | 'urban25d' | 'quadriculado';

export type TexelVizModeId =
  | 'color'
  | 'losangoMesh'
  | 'splat3d'
  | 'depth'
  | 'normals'
  | 'vegetal';

export interface PrincessTexelSettings {
  viewAngle: PrincessViewAngleId;
  /** Continuous yaw angle in degrees (0 = Front, 45 = 3/4, 90 = Side, 180 = Back, 225 = 3/4 Back) */
  yawDeg: number;
  /** 3D Texel Splatting parallax tilt (-25..+25 deg) */
  tiltXDeg: number;
  /** 3D Texel Splatting relief depth multiplier (0..2) */
  depthStrength: number;
  /** Light azimuth angle in degrees */
  lightAngleDeg: number;
  expression: PrincessExpressionId;
  animation: PrincessAnimId;
  scene: PrincessSceneId;
  vizMode: TexelVizModeId;
  /** Show full 5-view turnaround + 8 expression sheet layout */
  showFullSheetLayout: boolean;
  /** Quadriculado / Losango grid overlay strength (0..1) */
  gridStrength: number;
  /** Overlay the live deformable Diamond-Losango & Triangle Polygon Mesh wireframe */
  showLosangoMesh: boolean;
  /** Subdivide each quad cell into 45° Losango & Triangle facets */
  losangoSubdivision: boolean;
  /** Show interactive draggable joint & landmark pins */
  showLandmarks: boolean;
  /** Costume layer toggles ("é só desenhar") */
  showCrown: boolean;
  showCape: boolean;
  showGoldEmbroidery: boolean;
  showBelt: boolean;
  showCorsetLacing: boolean;
  showLaceCuffs: boolean;
}

export const DEFAULT_PRINCESS_TEXEL_SETTINGS: PrincessTexelSettings = {
  viewAngle: 'front',
  yawDeg: 0,
  tiltXDeg: 12,
  depthStrength: 1.15,
  lightAngleDeg: -35,
  expression: 'neutral',
  animation: 'idle',
  scene: 'sheet',
  vizMode: 'color',
  showFullSheetLayout: true,
  gridStrength: 0.24,
  showLosangoMesh: false,
  losangoSubdivision: true,
  showLandmarks: false,
  showCrown: true,
  showCape: true,
  showGoldEmbroidery: true,
  showBelt: true,
  showCorsetLacing: true,
  showLaceCuffs: true,
};

export interface LandmarkPin {
  id: string;
  label: string;
  gx: number;
  gy: number;
  zDepth: number;
  color: string;
}

export interface LosangoPolygonFace {
  kind: 'losango' | 'triangulo';
  pts: { gx: number; gy: number; z: number }[];
  zone: 'face' | 'crown' | 'hair' | 'bodice' | 'sleeve' | 'skirt' | 'boot' | 'cape';
}

export const GRID_W = 104;
export const GRID_H = 164;

/**
 * Exact Royal Pixel Art Palette matched to Princess Eliana's character sheet.
 */
export const PAL = {
  ink: '#211114',
  skinLit: '#fde2cc',
  skinMid: '#f6c5a4',
  skinShade: '#dc9978',
  skinDeep: '#b56e54',
  blush: '#e87872',

  hairDark: '#6c1419',
  hairMid: '#b52224',
  hairBright: '#db3b33',
  hairSpec: '#f27663',

  velvetDeep: '#590d12',
  velvetShadow: '#82151a',
  velvetMid: '#b41f23',
  velvetLit: '#d6302f',
  velvetHighlight: '#ea524a',

  goldShadow: '#8c5618',
  goldMid: '#cc8f26',
  goldBright: '#f6cf5b',
  goldSpec: '#fff1a8',

  rubyDark: '#780f17',
  rubyBright: '#e3242f',
  rubyGlint: '#ffa3a3',

  beltDark: '#2c150e',
  beltMid: '#542c1c',

  laceShadow: '#cfb99c',
  laceMid: '#e8d6bc',
  laceLit: '#fcf4e6',

  eyeLash: '#251114',
  irisDark: '#4a1b14',
  irisMid: '#8e381d',
  irisGlow: '#de7239',
  tearBlue: '#84dcff',
};

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  const num = parseInt(clean, 16) || 0;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToCss(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `rgb(${cr},${cg},${cb})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Interactive 2D/3D Joint Offsets so the user can drag ANY joint pin in the canvas
 * and physically deform the Losango & Triangle Polygon Mesh in real time!
 */
export type RigJointId =
  | 'head'
  | 'chest'
  | 'waist'
  | 'elbowL'
  | 'elbowR'
  | 'handL'
  | 'handR'
  | 'hairTipL'
  | 'hairTipR'
  | 'skirtL'
  | 'skirtCenter'
  | 'skirtR'
  | 'bootL'
  | 'bootR';

export type RigJointOffsets = Partial<Record<RigJointId, { dx: number; dy: number }>>;

export interface EvaluatedRigJoints {
  head: { x: number; y: number; z: number };
  chest: { x: number; y: number; z: number };
  waist: { x: number; y: number; z: number };
  shoulderL: { x: number; y: number; z: number };
  shoulderR: { x: number; y: number; z: number };
  elbowL: { x: number; y: number; z: number };
  elbowR: { x: number; y: number; z: number };
  handL: { x: number; y: number; z: number };
  handR: { x: number; y: number; z: number };
  hairTipL: { x: number; y: number; z: number };
  hairTipR: { x: number; y: number; z: number };
  skirtL: { x: number; y: number; z: number };
  skirtCenter: { x: number; y: number; z: number };
  skirtR: { x: number; y: number; z: number };
  bootL: { x: number; y: number; z: number };
  bootR: { x: number; y: number; z: number };
}

/**
 * Volumetric 3D Texel + Polygon Raster Buffer (104 × 164).
 */
export class TexelSplatBuffer {
  public readonly width: number;
  public readonly height: number;
  public readonly color: string[];
  public readonly zDepth: Float32Array;
  public readonly nx: Float32Array;
  public readonly ny: Float32Array;
  public readonly nz: Float32Array;
  public readonly partId: Uint8Array;
  public readonly noOutline: Uint8Array;

  constructor(width = GRID_W, height = GRID_H) {
    this.width = width;
    this.height = height;
    const n = width * height;
    this.color = new Array<string>(n).fill('');
    this.zDepth = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.nz = new Float32Array(n);
    this.partId = new Uint8Array(n);
    this.noOutline = new Uint8Array(n);
  }

  public clear(): void {
    this.color.fill('');
    this.zDepth.fill(0);
    this.nx.fill(0);
    this.ny.fill(0);
    this.nz.fill(1);
    this.partId.fill(0);
    this.noOutline.fill(0);
  }

  public setTexel(
    x: number,
    y: number,
    hex: string,
    z: number,
    part = 1,
    skipOutline = false
  ): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const idx = iy * this.width + ix;
    if (z >= this.zDepth[idx]) {
      this.color[idx] = hex;
      this.zDepth[idx] = z;
      this.partId[idx] = part;
      this.noOutline[idx] = skipOutline ? 1 : 0;
    }
  }

  /**
   * True Barycentric 3D Triangle Rasterizer!
   * Rasterizes triangle `(v0, v1, v2)` onto the texel grid, interpolating 3D depth `z`
   * and local coordinates `(u, v)` per texel.
   */
  public rasterizeTriangle(
    v0: { x: number; y: number; z: number; u: number; v: number },
    v1: { x: number; y: number; z: number; u: number; v: number },
    v2: { x: number; y: number; z: number; u: number; v: number },
    part: number,
    shaderFn: (u: number, v: number, gx: number, gy: number, z: number) => string | null,
    skipOutline = false
  ): void {
    const minX = Math.max(0, Math.floor(Math.min(v0.x, v1.x, v2.x)));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(v0.x, v1.x, v2.x)));
    const minY = Math.max(0, Math.floor(Math.min(v0.y, v1.y, v2.y)));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(v0.y, v1.y, v2.y)));

    const denom = (v1.y - v2.y) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.y - v2.y);
    if (Math.abs(denom) < 1e-4) return;
    const invDenom = 1.0 / denom;

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        const w0 = ((v1.y - v2.y) * (cx - v2.x) + (v2.x - v1.x) * (cy - v2.y)) * invDenom;
        const w1 = ((v2.y - v0.y) * (cx - v2.x) + (v0.x - v2.x) * (cy - v2.y)) * invDenom;
        const w2 = 1.0 - w0 - w1;

        if (w0 >= -0.025 && w1 >= -0.025 && w2 >= -0.025) {
          const z = w0 * v0.z + w1 * v1.z + w2 * v2.z;
          const idx = py * this.width + px;
          if (z >= this.zDepth[idx]) {
            const u = w0 * v0.u + w1 * v1.u + w2 * v2.u;
            const v = w0 * v0.v + w1 * v1.v + w2 * v2.v;
            const col = shaderFn(u, v, px, py, z);
            if (col) {
              this.color[idx] = col;
              this.zDepth[idx] = z;
              this.partId[idx] = part;
              this.noOutline[idx] = skipOutline ? 1 : 0;
            }
          }
        }
      }
    }
  }

  /**
   * Subdivides a 4-vertex Quad `(TL, TR, BR, BL)` into a **Center Losango (45° Diamond)**
   * and **4 Corner Triângulos (Triangles)** with a raised 3D diamond ridge (`zRidgeBonus`),
   * rasterizing all 6 triangles and pushing the explicit Losango & Triangle faces to `meshOut`!
   *
   * This implements the user's core geometric rule:
   * "faça tipo uma malha de polígono triângulos e todos os quadrados viram losangos
   *  pra chegar no rosto dela e corpo corretamente"
   */
  public rasterizeLosangoQuad(
    tl: { x: number; y: number; z: number; u: number; v: number },
    tr: { x: number; y: number; z: number; u: number; v: number },
    br: { x: number; y: number; z: number; u: number; v: number },
    bl: { x: number; y: number; z: number; u: number; v: number },
    zRidgeBonus: number,
    part: number,
    zone: LosangoPolygonFace['zone'],
    meshOut: LosangoPolygonFace[],
    shaderFn: (u: number, v: number, gx: number, gy: number, z: number) => string | null,
    recordWireframe = true
  ): void {
    // 4 Edge Midpoints forming the rotated Losango (Diamond) inside the quad
    const mTop = {
      x: (tl.x + tr.x) * 0.5,
      y: (tl.y + tr.y) * 0.5,
      z: (tl.z + tr.z) * 0.5 + zRidgeBonus * 0.7,
      u: (tl.u + tr.u) * 0.5,
      v: (tl.v + tr.v) * 0.5,
    };
    const mRight = {
      x: (tr.x + br.x) * 0.5,
      y: (tr.y + br.y) * 0.5,
      z: (tr.z + br.z) * 0.5 + zRidgeBonus * 0.3,
      u: (tr.u + br.u) * 0.5,
      v: (tr.v + br.v) * 0.5,
    };
    const mBot = {
      x: (bl.x + br.x) * 0.5,
      y: (bl.y + br.y) * 0.5,
      z: (bl.z + br.z) * 0.5 + zRidgeBonus * 0.7,
      u: (bl.u + br.u) * 0.5,
      v: (bl.v + br.v) * 0.5,
    };
    const mLeft = {
      x: (tl.x + bl.x) * 0.5,
      y: (tl.y + bl.y) * 0.5,
      z: (tl.z + bl.z) * 0.5 + zRidgeBonus * 0.3,
      u: (tl.u + bl.u) * 0.5,
      v: (tl.v + bl.v) * 0.5,
    };
    const center = {
      x: (tl.x + tr.x + br.x + bl.x) * 0.25,
      y: (tl.y + tr.y + br.y + bl.y) * 0.25,
      z: (tl.z + tr.z + br.z + bl.z) * 0.25 + zRidgeBonus,
      u: (tl.u + tr.u + br.u + bl.u) * 0.25,
      v: (tl.v + tr.v + br.v + bl.v) * 0.25,
    };

    // Rasterize the 4 inner triangles of the Center Losango
    this.rasterizeTriangle(mTop, mRight, center, part, shaderFn);
    this.rasterizeTriangle(mRight, mBot, center, part, shaderFn);
    this.rasterizeTriangle(mBot, mLeft, center, part, shaderFn);
    this.rasterizeTriangle(mLeft, mTop, center, part, shaderFn);

    // Rasterize the 4 corner Triangles surrounding the Losango
    this.rasterizeTriangle(tl, mTop, mLeft, part, shaderFn);
    this.rasterizeTriangle(mTop, tr, mRight, part, shaderFn);
    this.rasterizeTriangle(mRight, br, mBot, part, shaderFn);
    this.rasterizeTriangle(mLeft, mBot, bl, part, shaderFn);

    if (recordWireframe) {
      meshOut.push({
        kind: 'losango',
        zone,
        pts: [
          { gx: mTop.x, gy: mTop.y, z: mTop.z },
          { gx: mRight.x, gy: mRight.y, z: mRight.z },
          { gx: mBot.x, gy: mBot.y, z: mBot.z },
          { gx: mLeft.x, gy: mLeft.y, z: mLeft.z },
        ],
      });
      meshOut.push(
        {
          kind: 'triangulo',
          zone,
          pts: [
            { gx: tl.x, gy: tl.y, z: tl.z },
            { gx: mTop.x, gy: mTop.y, z: mTop.z },
            { gx: mLeft.x, gy: mLeft.y, z: mLeft.z },
          ],
        },
        {
          kind: 'triangulo',
          zone,
          pts: [
            { gx: mTop.x, gy: mTop.y, z: mTop.z },
            { gx: tr.x, gy: tr.y, z: tr.z },
            { gx: mRight.x, gy: mRight.y, z: mRight.z },
          ],
        },
        {
          kind: 'triangulo',
          zone,
          pts: [
            { gx: mRight.x, gy: mRight.y, z: mRight.z },
            { gx: br.x, gy: br.y, z: br.z },
            { gx: mBot.x, gy: mBot.y, z: mBot.z },
          ],
        },
        {
          kind: 'triangulo',
          zone,
          pts: [
            { gx: mLeft.x, gy: mLeft.y, z: mLeft.z },
            { gx: mBot.x, gy: mBot.y, z: mBot.z },
            { gx: bl.x, gy: bl.y, z: bl.z },
          ],
        }
      );
    }
  }

  /**
   * Applies a clean 1px ink outline (`PAL.ink`) along silhouette boundaries and
   * major anatomical part depth discontinuities (`|\Delta z| > 2.8`), then computes
   * smooth 3D surface normals from the volumetric depth field.
   */
  public finalizeOutlineAndNormals(): void {
    const w = this.width;
    const h = this.height;
    const zd = this.zDepth;
    const pid = this.partId;
    const outlineMask = new Uint8Array(w * h);

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const z = zd[idx];
        if (z <= 0 || this.noOutline[idx]) continue;

        const zL = zd[idx - 1];
        const zR = zd[idx + 1];
        const zU = zd[idx - w];
        const zD = zd[idx + w];

        // Outer silhouette edge
        if (zL <= 0 || zR <= 0 || zU <= 0 || zD <= 0) {
          outlineMask[idx] = 1;
          continue;
        }

        // Foreground part overlapping a background part with significant depth jump
        const p = pid[idx];
        if (
          (pid[idx - 1] !== p && z - zL > 2.4) ||
          (pid[idx + 1] !== p && z - zR > 2.4) ||
          (pid[idx - w] !== p && z - zU > 2.4) ||
          (pid[idx + w] !== p && z - zD > 2.4)
        ) {
          outlineMask[idx] = 1;
        }
      }
    }

    for (let i = 0; i < w * h; i++) {
      if (outlineMask[i]) {
        this.color[i] = PAL.ink;
      }
    }

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const c = zd[idx];
        if (c <= 0) continue;
        const l = zd[idx - 1] > 0 ? zd[idx - 1] : c;
        const r = zd[idx + 1] > 0 ? zd[idx + 1] : c;
        const u = zd[idx - w] > 0 ? zd[idx - w] : c;
        const d = zd[idx + w] > 0 ? zd[idx + w] : c;
        const dx = (l - r) * 0.65;
        const dy = (u - d) * 0.65;
        const dz = 1.0;
        const len = Math.hypot(dx, dy, dz) || 1;
        this.nx[idx] = dx / len;
        this.ny[idx] = dy / len;
        this.nz[idx] = dz / len;
      }
    }
  }
}

/**
 * Evaluates the 16 live 3D joints of Princess Eliana's skeleton + cloth/hair rig
 * from the active animation (`idle`, `walk`, `curtsy`, `breeze`), 360° yaw angle,
 * and any user-dragged interactive joint offsets (`jointOffsets`).
 */
export function evaluatePrincessPolygonRig(
  yawDeg: number,
  time: number,
  settings: PrincessTexelSettings,
  jointOffsets?: RigJointOffsets
): EvaluatedRigJoints {
  const normYaw = ((yawDeg % 360) + 360) % 360;
  const rad = (normYaw * Math.PI) / 180;
  const sinY = Math.sin(rad);
  const cosY = Math.cos(rad);

  // Match canonical datasheet facing directions:
  // 45° (3/4 View) faces viewer-left; 90° (Side View) faces viewer-right; 225° (3/4 Back) faces viewer-left
  let turnShiftX = -sinY * 3.8;
  if (Math.abs(normYaw - 90) < 28) {
    turnShiftX = Math.abs(sinY) * 4.5;
  } else if (normYaw > 20 && normYaw < 75) {
    turnShiftX = -Math.abs(sinY) * 3.8;
  } else if (normYaw >= 195 && normYaw <= 265) {
    turnShiftX = -3.8;
  }

  let bobY = 0;
  let breathe = 0;
  let walkSwing = 0;
  let curtsyDip = 0;
  let skirtFlare = 0;
  let windX = 0;

  if (settings.animation === 'idle') {
    bobY = Math.sin(time * 2.5) * 1.1;
    breathe = Math.sin(time * 2.5) * 0.6;
    windX = Math.sin(time * 2.1) * 1.4;
  } else if (settings.animation === 'walk') {
    bobY = Math.abs(Math.sin(time * 6.2)) * -2.6;
    walkSwing = Math.sin(time * 6.2);
    windX = Math.sin(time * 6.2 - 0.7) * 2.4;
    skirtFlare = Math.abs(walkSwing) * 1.8;
  } else if (settings.animation === 'curtsy') {
    const p = Math.max(0, Math.sin(time * 2.4));
    curtsyDip = p * 5.5;
    bobY = curtsyDip;
    skirtFlare = p * 6.5;
    windX = Math.sin(time * 2.4) * 1.8;
  } else if (settings.animation === 'breeze') {
    bobY = Math.sin(time * 2.7) * 0.9;
    windX = Math.sin(time * 4.0) * 4.2 + 2.0;
    skirtFlare = 2.4;
  }

  const cx = 52;
  const widthScale = Math.max(0.52, Math.abs(cosY) * 0.48 + 0.52);
  const trailDir = turnShiftX >= 0 ? -1 : 1;
  const sideTrail = (1.0 - Math.abs(cosY)) * trailDir;

  const addOff = (id: RigJointId, x: number, y: number, z: number) => {
    const off = jointOffsets?.[id];
    return {
      x: x + (off?.dx ?? 0),
      y: y + (off?.dy ?? 0),
      z,
    };
  };

  const head = addOff('head', cx + turnShiftX * 0.45, 30 + bobY, 24);
  const chest = addOff('chest', cx + turnShiftX * 0.25, 57 + bobY - breathe * 0.4, 21);
  const waist = addOff('waist', cx, 74 + bobY * 0.85, 21);

  const shHalf = 11.0 * widthScale;
  const shoulderL = {
    x: chest.x - shHalf,
    y: chest.y - 6,
    z: 20 - sinY * 3.5,
  };
  const shoulderR = {
    x: chest.x + shHalf,
    y: chest.y - 6,
    z: 20 + sinY * 3.5,
  };

  const armOut = curtsyDip > 0.5 ? curtsyDip * 0.95 : 0;
  const elbowL = addOff(
    'elbowL',
    shoulderL.x - (3.5 + armOut * 0.5) * widthScale + walkSwing * 2.0,
    shoulderL.y + 15,
    shoulderL.z + 1.0
  );
  const elbowR = addOff(
    'elbowR',
    shoulderR.x + (3.5 + armOut * 0.5) * widthScale - walkSwing * 2.0,
    shoulderR.y + 15,
    shoulderR.z + 1.0
  );

  const handL = addOff(
    'handL',
    elbowL.x - (4.2 + armOut * 0.8) * widthScale + walkSwing * 3.4,
    elbowL.y + 22 - armOut * 0.4,
    elbowL.z + 2.5
  );
  const handR = addOff(
    'handR',
    elbowR.x + (4.2 + armOut * 0.8) * widthScale - walkSwing * 3.4,
    elbowR.y + 22 - armOut * 0.4,
    elbowR.z + 2.5
  );

  const hairTipL = addOff(
    'hairTipL',
    head.x - 24 * widthScale + sideTrail * 12 + windX * 1.15,
    head.y + 56,
    cosY < -0.15 ? 27 : 10
  );
  const hairTipR = addOff(
    'hairTipR',
    head.x + 24 * widthScale + sideTrail * 12 + windX * 1.15,
    head.y + 56,
    cosY < -0.15 ? 27 : 10
  );

  const skHalf = (23.5 + skirtFlare) * Math.max(0.65, widthScale);
  const skirtSway = windX * 0.55 + sideTrail * 3.0;
  const skirtL = addOff('skirtL', waist.x - skHalf + skirtSway, 136, 17);
  const skirtCenter = addOff('skirtCenter', waist.x + skirtSway * 0.7, 139, 23);
  const skirtR = addOff('skirtR', waist.x + skHalf + skirtSway, 136, 17);

  const bootL = addOff(
    'bootL',
     cx - 6.0 * widthScale + walkSwing * 1.6,
    155 + Math.min(0, walkSwing * 3.2),
    19 - sinY * 2.0
  );
  const bootR = addOff(
    'bootR',
    cx + 6.0 * widthScale - walkSwing * 1.6,
    155 + Math.min(0, -walkSwing * 3.2),
    19 + sinY * 2.0
  );

  return {
    head,
    chest,
    waist,
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    handL,
    handR,
    hairTipL,
    hairTipR,
    skirtL,
    skirtCenter,
    skirtR,
    bootL,
    bootR,
  };
}

/**
 * Synthesizes Princess Eliana 100% procedurally by constructing and rasterizing her
 * **Articulated 3D Losango (Diamond) & Triângulo (Triangle) Polygon Mesh**!
 */
export function synthesizePrincessElianaTexels(
  buf: TexelSplatBuffer,
  yawDeg: number,
  time: number,
  settings: PrincessTexelSettings,
  customTexels?: Map<number, { color: string; z: number }>,
  jointOffsets?: RigJointOffsets
): { landmarks: LandmarkPin[]; losangoMesh: LosangoPolygonFace[] } {
  buf.clear();
  const losangoMesh: LosangoPolygonFace[] = [];

  const normYaw = ((yawDeg % 360) + 360) % 360;
  const rad = (normYaw * Math.PI) / 180;
  const cosY = Math.cos(rad);
  const sinY = Math.sin(rad);
  const isBackFacing = cosY < -0.15;
  const isSideProfile = Math.abs(cosY) <= 0.32;
  const isThreeQuarterBack = cosY < -0.15 && Math.abs(sinY) > 0.35;

  const rig = evaluatePrincessPolygonRig(yawDeg, time, settings, jointOffsets);
  const faceDirX = rig.head.x - 52;

  // =========================================================================
  // 1. ROYAL RED VELVET CAPE MESH (4×3 Deformable Losango-Triangle Cloth Grid)
  // =========================================================================
  if (settings.showCape) {
    const zCapeBase = isBackFacing ? 23.0 : 6.0;
    const capeTopL = { x: rig.shoulderL.x - 3, y: rig.shoulderL.y - 1 };
    const capeTopR = { x: rig.shoulderR.x + 3, y: rig.shoulderR.y - 1 };
    const capeBotL = { x: rig.skirtL.x - 5.5, y: rig.skirtL.y + 1 };
    const capeBotR = { x: rig.skirtR.x + 5.5, y: rig.skirtR.y + 1 };

    const cols = 4;
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const v0 = r / rows;
      const v1 = (r + 1) / rows;
      const l0x = lerp(capeTopL.x, capeBotL.x, v0);
      const r0x = lerp(capeTopR.x, capeBotR.x, v0);
      const y0 = lerp(capeTopL.y, capeBotL.y, v0);

      const l1x = lerp(capeTopL.x, capeBotL.x, v1);
      const r1x = lerp(capeTopR.x, capeBotR.x, v1);
      const y1 = lerp(capeTopL.y, capeBotL.y, v1);

      for (let c = 0; c < cols; c++) {
        const u0 = c / cols;
        const u1 = (c + 1) / cols;
        const pleat0 = Math.sin(u0 * Math.PI * 4) * 1.2;
        const pleat1 = Math.sin(u1 * Math.PI * 4) * 1.2;

        const tl = { x: lerp(l0x, r0x, u0), y: y0, z: zCapeBase + pleat0, u: u0, v: v0 };
        const tr = { x: lerp(l0x, r0x, u1), y: y0, z: zCapeBase + pleat1, u: u1, v: v0 };
        const br = { x: lerp(l1x, r1x, u1), y: y1, z: zCapeBase + pleat1, u: u1, v: v1 };
        const bl = { x: lerp(l1x, r1x, u0), y: y1, z: zCapeBase + pleat0, u: u0, v: v1 };

        buf.rasterizeLosangoQuad(
          tl,
          tr,
          br,
          bl,
          0.8,
          2,
          'cape',
          losangoMesh,
          (u, v) => {
            const fold = Math.cos((u - 0.5) * Math.PI * 5.0);
            if (v > 0.96) return PAL.ink;
            if (fold < -0.4) return PAL.velvetDeep;
            if (fold < 0.15) return PAL.velvetShadow;
            return isBackFacing && fold > 0.55 ? PAL.velvetLit : PAL.velvetMid;
          },
          r === 1 // record mid-row cape losangos to keep wireframe crisp
        );
      }
    }
  }

  // =========================================================================
  // 2. WIDE BELL-SHAPED CRIMSON HAIR WINGS & CASCADE (Articulated Losango Strips)
  // =========================================================================
  const renderHairWingMesh = (zHairBase: number) => {
    const hCols = 5;
    const hRows = 4;
    for (let r = 0; r < hRows; r++) {
      const v0 = r / hRows;
      const v1 = (r + 1) / hRows;

      // Bell-wing S-curve flare matching `image_fb7fcf85.png`:
      // Narrow at temples (v=0), flaring wide past shoulders/elbows (v=0.65), curving inward at tips (v=1.0)!
      const flare0 = Math.sin(v0 * Math.PI * 0.82);
      const flare1 = Math.sin(v1 * Math.PI * 0.82);

      const y0 = lerp(rig.head.y - 12, rig.hairTipL.y, v0);
      const y1 = lerp(rig.head.y - 12, rig.hairTipL.y, v1);

      const l0x = lerp(rig.head.x - 10.5, rig.hairTipL.x - flare0 * 4.5, v0);
      const r0x = lerp(rig.head.x + 10.5, rig.hairTipR.x + flare0 * 4.5, v0);
      const l1x = lerp(rig.head.x - 10.5, rig.hairTipL.x - flare1 * 4.5, v1);
      const r1x = lerp(rig.head.x + 10.5, rig.hairTipR.x + flare1 * 4.5, v1);

      for (let c = 0; c < hCols; c++) {
        // In 3/4 Back view, leave left-center spine open so the back 'X' corset lacing is clearly visible!
        if (isThreeQuarterBack && r >= 2 && c <= 1) continue;

        const u0 = c / hCols;
        const u1 = (c + 1) / hCols;
        // Taper individual hair lock tips into pointed triangles at bottom row (`r === hRows - 1`)
        const tipOffset0 = r === hRows - 1 ? Math.abs(c - 2) * 2.5 : 0;
        const tipOffset1 = r === hRows - 1 ? Math.abs(c + 1 - 2) * 2.5 : 0;

        const tl = { x: lerp(l0x, r0x, u0), y: y0, z: zHairBase, u: u0, v: v0 };
        const tr = { x: lerp(l0x, r0x, u1), y: y0, z: zHairBase, u: u1, v: v0 };
        const br = { x: lerp(l1x, r1x, u1), y: y1 - tipOffset1, z: zHairBase, u: u1, v: v1 };
        const bl = { x: lerp(l1x, r1x, u0), y: y1 - tipOffset0, z: zHairBase, u: u0, v: v1 };

        buf.rasterizeLosangoQuad(
          tl,
          tr,
          br,
          bl,
          1.4,
          3,
          'hair',
          losangoMesh,
          (u, v) => {
            const lockWave = Math.cos(u * Math.PI * hCols * 2);
            const isSpecBand =
              (v > 0.16 && v < 0.25 && lockWave > -0.1) ||
              (v > 0.56 && v < 0.66 && lockWave > 0.0);
            if (isSpecBand) return PAL.hairSpec;
            if (lockWave < -0.4) return PAL.hairDark;
            if (lockWave > 0.35) return PAL.hairBright;
            return PAL.hairMid;
          },
          c === 0 || c === hCols - 1 || isBackFacing
        );
      }
    }
  };

  if (!isBackFacing) {
    renderHairWingMesh(9.5);
  }

  // =========================================================================
  // 3. ARTICULATED RED HEELED BOOTS MESH (Losango Shaft + Triangle Toe Box)
  // =========================================================================
  const renderBootMesh = (bootJoint: { x: number; y: number; z: number }, side: -1 | 1) => {
    const ankleX = bootJoint.x;
    const soleY = bootJoint.y;
    const topY = soleY - 17;
    const ankleY = soleY - 6;
    const zBoot = bootJoint.z;

    // Upper boot shaft Losango quad
    const sTL = { x: ankleX - 4.0, y: topY, z: zBoot, u: 0, v: 0 };
    const sTR = { x: ankleX + 4.0, y: topY, z: zBoot, u: 1, v: 0 };
    const sBR = { x: ankleX + 3.6, y: ankleY, z: zBoot + 1.0, u: 1, v: 0.6 };
    const sBL = { x: ankleX - 3.6, y: ankleY, z: zBoot + 1.0, u: 0, v: 0.6 };

    buf.rasterizeLosangoQuad(
      sTL,
      sTR,
      sBR,
      sBL,
      1.8,
      4,
      'boot',
      losangoMesh,
      (u, v) => {
        // Gold boot strap stud near top of shaft
        if (settings.showGoldEmbroidery && v > 0.14 && v < 0.28 && Math.abs(u - 0.5) < 0.22) {
          return PAL.goldBright;
        }
        if (u < 0.25) return PAL.velvetDeep;
        if (u > 0.62) return PAL.velvetLit;
        return PAL.velvetMid;
      }
    );

    // Lower Boot Foot & Angled Toe Cap Losango Quad (wider toe box + dark brown leather sole!)
    const toeShift = isSideProfile ? (faceDirX >= 0 ? 3.5 : -3.5) : side * 0.8;
    const fTL = sBL;
    const fTR = sBR;
    const fBR = { x: ankleX + 4.8 + Math.max(0, toeShift), y: soleY, z: zBoot + 2.5, u: 1, v: 1 };
    const fBL = { x: ankleX - 4.8 + Math.min(0, toeShift), y: soleY, z: zBoot + 2.5, u: 0, v: 1 };

    buf.rasterizeLosangoQuad(
      fTL,
      fTR,
      fBR,
      fBL,
      2.2,
      4,
      'boot',
      losangoMesh,
      (u, v) => {
        if (v > 0.84) return PAL.beltDark; // 2px dark brown sole & heel
        if (v > 0.65 && Math.abs(u - 0.55) < 0.24) return PAL.velvetHighlight; // toe instep highlight
        if (u < 0.25) return PAL.velvetDeep;
        return PAL.velvetMid;
      }
    );
  };

  if (isSideProfile) {
    renderBootMesh(rig.bootR, 1);
  } else {
    renderBootMesh(rig.bootL, -1);
    renderBootMesh(rig.bootR, 1);
  }

  // =========================================================================
  // 4. 7-PLEAT A-LINE VELVET SKIRT MESH + TALL GOLD BOTANICAL FILIGREE SPIRE
  // =========================================================================
  const skirtCols = 6;
  const skirtRows = 3;
  const waistHalfW = isSideProfile ? 10.5 : 14.5;

  for (let r = 0; r < skirtRows; r++) {
    const v0 = r / skirtRows;
    const v1 = (r + 1) / skirtRows;

    const y0L = lerp(rig.waist.y + 13, rig.skirtL.y, v0);
    const y0C = lerp(rig.waist.y + 15, rig.skirtCenter.y, v0);
    const y0R = lerp(rig.waist.y + 13, rig.skirtR.y, v0);

    const y1L = lerp(rig.waist.y + 13, rig.skirtL.y, v1);
    const y1C = lerp(rig.waist.y + 15, rig.skirtCenter.y, v1);
    const y1R = lerp(rig.waist.y + 13, rig.skirtR.y, v1);

    const x0L = lerp(rig.waist.x - waistHalfW, rig.skirtL.x, v0);
    const x0R = lerp(rig.waist.x + waistHalfW, rig.skirtR.x, v0);
    const x1L = lerp(rig.waist.x - waistHalfW, rig.skirtL.x, v1);
    const x1R = lerp(rig.waist.x + waistHalfW, rig.skirtR.x, v1);

    for (let c = 0; c < skirtCols; c++) {
      const u0 = c / skirtCols;
      const u1 = (c + 1) / skirtCols;

      // Parabolic hem curve dipping lower at center (`u = 0.5`) just like `image_fb7fcf85.png`
      const arch0 = 1.0 - Math.pow((u0 - 0.5) * 2, 2);
      const arch1 = 1.0 - Math.pow((u1 - 0.5) * 2, 2);

      const ty0 = lerp(lerp(y0L, y0R, u0), y0C, arch0 * 0.65);
      const ty1 = lerp(lerp(y0L, y0R, u1), y0C, arch1 * 0.65);
      const by1 = lerp(lerp(y1L, y1R, u1), y1C, arch1 * 0.85);
      const by0 = lerp(lerp(y1L, y1R, u0), y1C, arch0 * 0.85);

      // Alternating 3D pleat ridge & valley depth across the 6 Losango columns!
      const zRidge0 = 17.5 + arch0 * 5.0 + (c % 2 === 0 ? 1.8 : -1.2);
      const zRidge1 = 17.5 + arch1 * 5.0 + ((c + 1) % 2 === 0 ? 1.8 : -1.2);

      const tl = { x: lerp(x0L, x0R, u0), y: ty0, z: zRidge0, u: u0, v: v0 };
      const tr = { x: lerp(x0L, x0R, u1), y: ty1, z: zRidge1, u: u1, v: v0 };
      const br = { x: lerp(x1L, x1R, u1), y: by1, z: zRidge1, u: u1, v: v1 };
      const bl = { x: lerp(x1L, x1R, u0), y: by0, z: zRidge0, u: u0, v: v1 };

      buf.rasterizeLosangoQuad(
        tl,
        tr,
        br,
        bl,
        1.6,
        5,
        'skirt',
        losangoMesh,
        (u, v, gx, gy) => {
          // Double Gold & Amber Royal Hem Border at bottom of skirt (`v = 0.89..1.0`)
          if (settings.showGoldEmbroidery) {
            if (v >= 0.96) return PAL.goldShadow;
            if (v >= 0.925) return PAL.goldBright;
            if (v >= 0.895) return PAL.goldShadow;
            if (v >= 0.87) return PAL.goldBright;

            // Tall Central Gold Botanical Filigree Spire (`u = 0.34..0.66, v = 0.45..0.86`)
            // + Two Flanking Side Gold Filigree Spires (`u = 0.08..0.28` and `u = 0.72..0.92`)
            const distCenter = Math.abs(u - 0.5);
            const distSide = Math.min(Math.abs(u - 0.18), Math.abs(u - 0.82));
            const spireHeight =
              distCenter < 0.18
                ? 0.44 + (distCenter / 0.18) * 0.36
                : distSide < 0.13
                ? 0.58 + (distSide / 0.13) * 0.25
                : 0.99;

            if (v >= spireHeight && v < 0.86) {
              // Symmetric diamond/arabesque lattice inside the spire envelope!
              const symDx = Math.abs(Math.round(gx - rig.skirtCenter.x));
              const relDy = Math.round((0.86 - v) * 52);
              const isCenterStem = symDx === 0 || (symDx === 6 && relDy < 12);
              const isDiamondScroll =
                (symDx + relDy) % 4 === 0 ||
                Math.abs(symDx - relDy) % 5 === 0 ||
                (relDy % 6 === 2 && symDx % 3 === 1);
              if (isCenterStem || isDiamondScroll) {
                return (symDx + relDy) % 2 === 0 ? PAL.goldSpec : PAL.goldBright;
              }
            }
          }

          // Sculpted 3D Velvet Pleats
          const pleatWave = Math.cos((u - 0.5) * Math.PI * 10.0);
          if (pleatWave < -0.52) return PAL.velvetDeep;
          if (pleatWave < -0.05) return PAL.velvetShadow;
          if (pleatWave > 0.55) return PAL.velvetLit;
          return PAL.velvetMid;
        }
      );
    }
  }

  // =========================================================================
  // 5. HOURGLASS VELVET BODICE, LEATHER BELT & TRIPLE-LOBED V-PEPLUM LOSANGO
  // =========================================================================
  const bTopY = rig.chest.y - 14;
  const bBustY = rig.chest.y + 1;
  const bWaistY = rig.waist.y;
  const bPeplumTipY = rig.waist.y + 17;

  const bustHalfW = isSideProfile ? 6.8 : 9.6;
  const waistHalfW2 = isSideProfile ? 5.6 : 7.2;
  const hipHalfW = isSideProfile ? 9.5 : 15.0;

  // 5A. Upper Bodice & Hourglass Waist (2×2 Losango Quads: Collar/Chest -> Bust -> Waist)
  const bodiceLevels = [
    { y: bTopY, hw: waistHalfW2 * 0.85, v: 0.0 },
    { y: bBustY, hw: bustHalfW, v: 0.45 },
    { y: bWaistY, hw: waistHalfW2, v: 1.0 },
  ];

  for (let r = 0; r < 2; r++) {
    const L0 = bodiceLevels[r];
    const L1 = bodiceLevels[r + 1];
    const cx0 = lerp(rig.chest.x, rig.waist.x, r * 0.5);
    const cx1 = lerp(rig.chest.x, rig.waist.x, (r + 1) * 0.5);

    for (let side of [-1, 1] as const) {
      const u0 = side < 0 ? 0.0 : 0.5;
      const u1 = side < 0 ? 0.5 : 1.0;

      const tl = { x: cx0 + (side < 0 ? -L0.hw : 0), y: L0.y, z: 22.0, u: u0, v: L0.v };
      const tr = { x: cx0 + (side < 0 ? 0 : L0.hw), y: L0.y, z: 23.5, u: u1, v: L0.v };
      const br = { x: cx1 + (side < 0 ? 0 : L1.hw), y: L1.y, z: 23.5, u: u1, v: L1.v };
      const bl = { x: cx1 + (side < 0 ? -L1.hw : 0), y: L1.y, z: 22.0, u: u0, v: L1.v };

      buf.rasterizeLosangoQuad(
        tl,
        tr,
        br,
        bl,
        2.2,
        6,
        'bodice',
        losangoMesh,
        (u, v, gx, gy) => {
          const symDx = Math.abs(Math.round(gx - (cx0 + faceDirX * 0.25)));

          // Back Criss-Cross Gold Corset Lacing 'X-X-X-X' (in Back & 3/4 Back views!)
          if ((isBackFacing || isThreeQuarterBack) && settings.showCorsetLacing) {
            const backDx = Math.abs(Math.round(gx - (cx0 - faceDirX * 0.2)));
            if (backDx <= 4 && v >= 0.15) {
              const relY = Math.round(gy - bTopY);
              if (backDx === 4 || (relY + backDx) % 4 === 0 || Math.abs((relY % 4) - backDx) <= 0) {
                return PAL.goldBright;
              }
              return PAL.velvetDeep;
            }
          }

          // Front Gold Princess Seams, Center Gold Line & Filigree V-Scrolls
          if (!isBackFacing && settings.showGoldEmbroidery) {
            if (symDx === 0 || symDx === 5) return PAL.goldBright;
            if (symDx >= 1 && symDx <= 4 && (symDx + Math.round(gy)) % 4 === 0) {
              return PAL.goldMid;
            }
          }

          const distCenter = Math.abs(u - 0.5) * 2;
          if (distCenter > 0.72) return PAL.velvetShadow;
          if (distCenter < 0.35) return PAL.velvetLit;
          return PAL.velvetMid;
        }
      );
    }
  }

  // 5B. Triple-Lobed V-Peplum Losango below the Waist (`bWaistY .. bPeplumTipY`):
  // Center Downward-Pointing Losango + Left & Right Flaring Hip Peplum Wing Triangles!
  const pepCenterTop = { x: rig.waist.x, y: bWaistY, z: 25.5, u: 0.5, v: 0.0 };
  const pepMidL = { x: rig.waist.x - waistHalfW2 * 0.78, y: bWaistY + 6, z: 24.5, u: 0.22, v: 0.45 };
  const pepMidR = { x: rig.waist.x + waistHalfW2 * 0.78, y: bWaistY + 6, z: 24.5, u: 0.78, v: 0.45 };
  const pepCenterTip = { x: rig.waist.x, y: bPeplumTipY, z: 25.5, u: 0.5, v: 1.0 };

  buf.rasterizeLosangoQuad(
    pepCenterTop,
    pepMidR,
    pepCenterTip,
    pepMidL,
    1.8,
    6,
    'bodice',
    losangoMesh,
    (u, v, gx, gy) => {
      if (settings.showGoldEmbroidery) {
        // Thick Gold V-Border along the lower edges of the Center Peplum Losango
        const borderDist = Math.min(
          Math.abs(u - 0.5) + (1.0 - v) * 0.55,
          1.0 - Math.abs(u - 0.5) * 1.6 - v * 0.65
        );
        if (v > 0.52 && borderDist < 0.24) return PAL.goldBright;
        const symDx = Math.abs(Math.round(gx - rig.waist.x));
        if (symDx === 0 || (symDx <= 3 && (symDx + Math.round(gy)) % 3 === 0)) {
          return PAL.goldMid;
        }
      }
      return Math.abs(u - 0.5) > 0.25 ? PAL.velvetShadow : PAL.velvetMid;
    }
  );

  // Left & Right Hip Peplum Wing Losangos (flaring outward from waist to hips `±hipHalfW`)
  for (const side of [-1, 1] as const) {
    const wTopIn = { x: rig.waist.x + side * (waistHalfW2 * 0.4), y: bWaistY, z: 23.5, u: 0, v: 0 };
    const wTopOut = { x: rig.waist.x + side * waistHalfW2, y: bWaistY, z: 22.0, u: 1, v: 0 };
    const wBotOut = { x: rig.waist.x + side * hipHalfW, y: bPeplumTipY - 1, z: 22.0, u: 1, v: 1 };
    const wBotIn = side < 0 ? pepMidL : pepMidR;

    buf.rasterizeLosangoQuad(
      wTopIn,
      wTopOut,
      wBotOut,
      wBotIn,
      1.2,
      6,
      'bodice',
      losangoMesh,
      (u, v) => {
        if (settings.showGoldEmbroidery && v > 0.72) return PAL.goldBright;
        return u > 0.65 ? PAL.velvetShadow : PAL.velvetMid;
      }
    );
  }

  // 5C. Brown Leather Waist Belt & Crisp Rectangular Gold Buckle (`bWaistY - 2 .. bWaistY + 3`)
  if (settings.showBelt) {
    const beltTL = { x: rig.waist.x - waistHalfW2 - 0.8, y: bWaistY - 2.5, z: 26.2, u: 0, v: 0 };
    const beltTR = { x: rig.waist.x + waistHalfW2 + 0.8, y: bWaistY - 2.5, z: 26.2, u: 1, v: 0 };
    const beltBR = { x: rig.waist.x + waistHalfW2 + 1.2, y: bWaistY + 2.5, z: 26.2, u: 1, v: 1 };
    const beltBL = { x: rig.waist.x - waistHalfW2 - 1.2, y: bWaistY + 2.5, z: 26.2, u: 0, v: 1 };

    buf.rasterizeLosangoQuad(
      beltTL,
      beltTR,
      beltBR,
      beltBL,
      1.0,
      16,
      'bodice',
      losangoMesh,
      (u, v, gx) => {
        const bDx = Math.abs(Math.round(gx - (rig.waist.x + faceDirX * 0.25)));
        if (!isBackFacing && bDx <= 3) {
          // Rectangular Gold Buckle Frame + Center Gold Prong
          if (bDx >= 2 || v < 0.28 || v > 0.72) return PAL.goldBright;
          if (bDx === 0 && v > 0.4 && v < 0.6) return PAL.goldSpec;
          return PAL.beltDark;
        }
        return v < 0.45 ? PAL.beltMid : PAL.beltDark;
      },
      false
    );
  }

  // =========================================================================
  // 6. ARTICULATED 3-JOINT ARMS: PUFF SHOULDER + FLARED BELL CUFF + 5-FINGER HAND
  // =========================================================================
  const renderArticulatedArmMesh = (
    sh: { x: number; y: number; z: number },
    el: { x: number; y: number; z: number },
    hd: { x: number; y: number; z: number },
    side: -1 | 1
  ) => {
    const zArm = sh.z + 1.5;

    // 6A. Puff Upper Sleeve Losango (`Shoulder -> Elbow`) with Gold Bicep Band
    const pTL = { x: sh.x - 4.2, y: sh.y, z: zArm, u: 0, v: 0 };
    const pTR = { x: sh.x + 4.2, y: sh.y, z: zArm, u: 1, v: 0 };
    const pBR = { x: el.x + 3.8, y: el.y, z: zArm + 1.0, u: 1, v: 1 };
    const pBL = { x: el.x - 3.8, y: el.y, z: zArm + 1.0, u: 0, v: 1 };

    buf.rasterizeLosangoQuad(
      pTL,
      pTR,
      pBR,
      pBL,
      2.0,
      7,
      'sleeve',
      losangoMesh,
      (u, v) => {
        if (settings.showGoldEmbroidery && v > 0.76 && v < 0.92) {
          return v > 0.84 ? PAL.goldShadow : PAL.goldBright; // gold bicep band
        }
        if (u < 0.25 || u > 0.82) return PAL.velvetShadow;
        if (u > 0.38 && u < 0.68) return PAL.velvetLit;
        return PAL.velvetMid;
      }
    );

    // 6B. Flared Bell-Sleeve (`Boca de Sino`) Losango Fan (`Elbow -> Wrist`)
    // Flares wide from `±3.6` at elbow to `±8.2` at the diagonal lace cuff!
    const wristY = hd.y - 5;
    const cuffOutY = wristY + 2.5; // outer corner dips diagonally like `image_fb7fcf85.png`
    const cuffInY = wristY - 1.5;

    const bTL = { x: el.x - 3.6, y: el.y, z: zArm + 1.2, u: 0, v: 0 };
    const bTR = { x: el.x + 3.6, y: el.y, z: zArm + 1.2, u: 1, v: 0 };
    const bBR = {
      x: hd.x + (side > 0 ? 8.2 : 5.5),
      y: side > 0 ? cuffOutY : cuffInY,
      z: zArm + 2.8,
      u: 1,
      v: 1,
    };
    const bBL = {
      x: hd.x - (side < 0 ? 8.2 : 5.5),
      y: side < 0 ? cuffOutY : cuffInY,
      z: zArm + 2.8,
      u: 0,
      v: 1,
    };

    buf.rasterizeLosangoQuad(
      bTL,
      bTR,
      bBR,
      bBL,
      2.2,
      7,
      'sleeve',
      losangoMesh,
      (u, v, gx, gy) => {
        // Scalloped Cream Lace Ruffle at bottom of bell cuff (`v = 0.78..1.0`)
        if (settings.showLaceCuffs && v >= 0.78) {
          const scallop = (Math.round(gx) + Math.round(gy)) % 3;
          if (v >= 0.91) return scallop === 0 ? PAL.laceShadow : PAL.laceMid;
          return scallop === 0 ? PAL.laceLit : PAL.laceMid;
        }
        // Gold Filigree & Cuff Border (`v = 0.56..0.78`)
        if (settings.showGoldEmbroidery && v >= 0.56 && v < 0.78) {
          if (v >= 0.71) return PAL.goldBright;
          if ((Math.round(gx) + Math.round(gy)) % 3 === 0) return PAL.goldBright;
        }
        if (u < 0.25 || u > 0.82) return PAL.velvetShadow;
        return PAL.velvetMid;
      }
    );

    // 6C. Articulated 5-Finger Polygonal Hand (`Wrist -> Fingers`, ZERO round ball!)
    // Constructed with an inner Thumb Triangle + Outer Finger Block Losango framing a dark finger gap!
    const hTopY = hd.y - 3.5;
    const hBotY = hd.y + 5.5;
    const thumbSide = -side; // thumb points inward toward the skirt

    const hTL = { x: hd.x - 3.4, y: hTopY, z: zArm + 2.4, u: 0, v: 0 };
    const hTR = { x: hd.x + 3.4, y: hTopY, z: zArm + 2.4, u: 1, v: 0 };
    const hBR = { x: hd.x + 3.2, y: hBotY, z: zArm + 2.4, u: 1, v: 1 };
    const hBL = { x: hd.x - 3.2, y: hBotY, z: zArm + 2.4, u: 0, v: 1 };

    buf.rasterizeLosangoQuad(
      hTL,
      hTR,
      hBR,
      hBL,
      1.2,
      17,
      'sleeve',
      losangoMesh,
      (u, v) => {
        // Separated inner thumb & outer fingers with dark inter-finger cleft at `v > 0.45`
        const localSide = (u - 0.5) * 2 * thumbSide; // +1 = thumb side, -1 = outer fingers
        if (v > 0.45 && localSide > 0.05 && localSide < 0.45) {
          return PAL.ink; // crisp dark separation between thumb and fingers!
        }
        if (v > 0.78 && localSide > 0.45) {
          return null; // thumb is shorter than the outer fingers!
        }
        return localSide < -0.35 ? PAL.skinLit : PAL.skinMid;
      },
      false
    );
  };

  if (isSideProfile) {
    renderArticulatedArmMesh(rig.shoulderR, rig.elbowR, rig.handR, 1);
  } else {
    renderArticulatedArmMesh(rig.shoulderL, rig.elbowL, rig.handL, -1);
    renderArticulatedArmMesh(rig.shoulderR, rig.elbowR, rig.handR, 1);
  }

  // =========================================================================
  // 7. V-SHAWL CAPE MANTLE, HIGH COLLAR & TWIN OCTAGONAL RUBY-GOLD BROOCHES
  // =========================================================================
  // High Royal Collar Losango (`rig.head.y + 11 .. rig.chest.y - 10`)
  const colTopY = rig.head.y + 10;
  const colBotY = rig.chest.y - 9;
  buf.rasterizeLosangoQuad(
    { x: rig.head.x - 4.8, y: colTopY, z: 23.0, u: 0, v: 0 },
    { x: rig.head.x + 4.8, y: colTopY, z: 23.0, u: 1, v: 0 },
    { x: rig.chest.x + 5.6, y: colBotY, z: 24.0, u: 1, v: 1 },
    { x: rig.chest.x - 5.6, y: colBotY, z: 24.0, u: 0, v: 1 },
    1.5,
    6,
    'bodice',
    losangoMesh,
    (u, v) => {
      if (settings.showGoldEmbroidery && (Math.abs(u - 0.5) < 0.1 || v < 0.25)) {
        return PAL.goldBright;
      }
      return Math.abs(u - 0.5) > 0.3 ? PAL.velvetShadow : PAL.velvetMid;
    },
    false
  );

  if (settings.showCape && !isBackFacing) {
    // Draped Shoulder Cape Mantle (Left & Right Chevron Losangos + Center V-Collar Triangle)
    const mY0 = colBotY - 1;
    const mY1 = rig.chest.y + 3;

    for (const side of [-1, 1] as const) {
      const mInTop = { x: rig.chest.x + side * 2.0, y: mY0 + 1, z: 24.5, u: 0, v: 0 };
      const mOutTop = { x: rig.chest.x + side * 14.5, y: mY0 + 2, z: 23.5, u: 1, v: 0 };
      const mOutBot = { x: rig.chest.x + side * 16.5, y: mY1 + 4, z: 23.5, u: 1, v: 1 };
      const mInBot = { x: rig.chest.x + side * 5.5, y: mY1 - 1, z: 24.8, u: 0, v: 1 };

      buf.rasterizeLosangoQuad(
        mInTop,
        mOutTop,
        mOutBot,
        mInBot,
        1.5,
        2,
        'cape',
        losangoMesh,
        (u, v) => {
          if (settings.showGoldEmbroidery && v > 0.82 && u < 0.65) return PAL.goldBright;
          const fold = Math.sin((u + v) * Math.PI * 3.0);
          return fold < -0.25 ? PAL.velvetShadow : PAL.velvetMid;
        }
      );
    }

    // Center V-Shawl Chest Triangle with Gold Border between the Twin Brooches
    const broochY = mY0 + 3.5;
    const bL = rig.chest.x - 7.5 + faceDirX * 0.25;
    const bR = rig.chest.x + 7.5 + faceDirX * 0.25;

    buf.rasterizeTriangle(
      { x: bL, y: broochY, z: 25.2, u: 0, v: 0 },
      { x: bR, y: broochY, z: 25.2, u: 1, v: 0 },
      { x: rig.chest.x + faceDirX * 0.25, y: broochY + 7.5, z: 25.5, u: 0.5, v: 1 },
      2,
      (u, v) => {
        const edgeDist = Math.min(u - (1 - v) * 0.45, (1 - u) - (1 - v) * 0.45);
        if (settings.showGoldEmbroidery && (v < 0.22 || Math.abs(u - 0.5) < 0.08 || edgeDist < 0.14)) {
          return PAL.goldBright;
        }
        return PAL.velvetMid;
      }
    );

    // Twin Octagonal Gold & Red Ruby Losango Brooches (`bL` and `bR`)
    const broochXs = isSideProfile ? [rig.chest.x + faceDirX * 0.4] : [bL, bR];
    for (const bx of broochXs) {
      const r = 4.2;
      const bTop = { x: bx, y: broochY - r, z: 27.5, u: 0.5, v: 0 };
      const bRight = { x: bx + r, y: broochY, z: 27.5, u: 1, v: 0.5 };
      const bBot = { x: bx, y: broochY + r, z: 27.5, u: 0.5, v: 1 };
      const bLeft = { x: bx - r, y: broochY, z: 27.5, u: 0, v: 0.5 };

      buf.rasterizeLosangoQuad(
        bTop,
        bRight,
        bBot,
        bLeft,
        1.8,
        8,
        'bodice',
        losangoMesh,
        (u, v) => {
          const d = Math.abs(u - 0.5) + Math.abs(v - 0.5);
          if (d < 0.26) {
            return u <= 0.5 && v <= 0.5 ? PAL.rubyGlint : PAL.rubyBright; // inner ruby gem losango!
          }
          if (d < 0.34) return PAL.ink;
          return v < 0.5 ? PAL.goldSpec : PAL.goldBright; // gold bezel with pearl studs
        }
      );
    }
  }

  // =========================================================================
  // 8. POLYGONAL V-JAW FACE CAGE (Losangos & Triângulos — ZERO Circle/Ball!)
  // =========================================================================
  // Petite Neck Losango (`rig.head.y + 8 .. rig.head.y + 13`)
  buf.rasterizeLosangoQuad(
    { x: rig.head.x - 3.2, y: rig.head.y + 8, z: 22.0, u: 0, v: 0 },
    { x: rig.head.x + 3.2, y: rig.head.y + 8, z: 22.0, u: 1, v: 0 },
    { x: rig.head.x + 3.4, y: rig.head.y + 13, z: 22.0, u: 1, v: 1 },
    { x: rig.head.x - 3.4, y: rig.head.y + 13, z: 22.0, u: 0, v: 1 },
    0.8,
    9,
    'face',
    losangoMesh,
    (u, v) => (v < 0.35 || Math.abs(u - 0.5) > 0.32 ? PAL.skinShade : PAL.skinMid),
    false
  );

  // Explicit Diamond-Pentagon Facial Cage Vertices:
  // Straight vertical temples (`±9.5`), angled cheekbone bevel (`±8.6`),
  // tapered jaw corners (`±5.6`), and pointed V-Chin Losango apex (`±1.4`)!
  const hCx = rig.head.x;
  const hCy = rig.head.y;

  const faceLevels = [
    { y: hCy - 11.5, hw: 8.4, v: 0.0 },  // Forehead top
    { y: hCy - 2.0,  hw: 9.5, v: 0.38 }, // Temples / Eye line (straight vertical plane)
    { y: hCy + 4.5,  hw: 8.5, v: 0.65 }, // Cheekbones
    { y: hCy + 8.5,  hw: 5.4, v: 0.84 }, // Angled V-Jawline bevel!
    { y: hCy + 11.5, hw: 1.5, v: 1.0 },  // Delicate pointed V-Chin tip!
  ];

  for (let r = 0; r < faceLevels.length - 1; r++) {
    const L0 = faceLevels[r];
    const L1 = faceLevels[r + 1];

    for (const side of [-1, 1] as const) {
      const u0 = side < 0 ? 0.0 : 0.5;
      const u1 = side < 0 ? 0.5 : 1.0;

      const tl = { x: hCx + (side < 0 ? -L0.hw : 0), y: L0.y, z: 25.5, u: u0, v: L0.v };
      const tr = { x: hCx + (side < 0 ? 0 : L0.hw), y: L0.y, z: 28.0, u: u1, v: L0.v };
      const br = { x: hCx + (side < 0 ? 0 : L1.hw), y: L1.y, z: 28.0, u: u1, v: L1.v };
      const bl = { x: hCx + (side < 0 ? -L1.hw : 0), y: L1.y, z: 25.5, u: u0, v: L1.v };

      buf.rasterizeLosangoQuad(
        tl,
        tr,
        br,
        bl,
        1.6,
        10,
        'face',
        losangoMesh,
        (u, v) => {
          if (isBackFacing) return PAL.hairMid;
          const edgeDist = Math.abs(u - 0.5) * 2;
          if (edgeDist > 0.78 || v > 0.88) return PAL.skinShade;
          if (edgeDist > 0.55) return PAL.skinMid;
          return PAL.skinLit;
        }
      );
    }
  }

  // =========================================================================
  // 9. GEOMETRIC 8 FACIAL EXPRESSIONS (Polygonal Eyes, Brows, Blush & Mouth)
  // =========================================================================
  if (!isBackFacing && !isThreeQuarterBack) {
    const expr = settings.expression;
    const autoBlink = settings.animation === 'idle' && Math.sin(time * 1.9) > 0.965;
    const fCx = Math.round(hCx + faceDirX * 0.35);
    const eyeY = Math.round(hCy - 1);

    const renderPolygonalEye = (ex: number, side: -1 | 1) => {
      // Cheek blush triangles under eye
      if (expr === 'happy' || expr === 'shy') {
        for (let dx = -2; dx <= 2; dx++) {
          buf.setTexel(ex + dx, eyeY + 4, PAL.blush, 29.8, 11, true);
        }
      }

      if (autoBlink) {
        for (let dx = -2; dx <= 2; dx++) {
          buf.setTexel(ex + dx, eyeY + 1, PAL.eyeLash, 30.0, 11, true);
        }
        return;
      }

      // 5×4 Expressive Anime Eye Losango-Hexagon (match `image_fb7fcf85.png`!)
      // Top dark upper eyelash arch (`dy = -1..0`)
      for (let dx = -2; dx <= 2; dx++) {
        const lashY = Math.abs(dx) === 2 ? eyeY : eyeY - 1;
        buf.setTexel(ex + dx, lashY, PAL.eyeLash, 30.2, 11, true);
        if (Math.abs(dx) <= 1) {
          buf.setTexel(ex + dx, eyeY, PAL.eyeLash, 30.2, 11, true);
        }
      }

      // Sclera & Warm Amber-Brown Iris Losango (`dy = 0..2`)
      for (let dy = 0; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dy === 0 && Math.abs(dx) <= 1) continue; // under thick top lash
          if (dy === 2 && Math.abs(dx) === 2) continue; // tapered bottom eye corner
          let col = PAL.irisMid;
          if (Math.abs(dx) === 2) {
            col = '#ffffff'; // crisp white outer & inner sclera
          } else if (dx === -1 && dy === 1) {
            col = '#ffffff'; // primary top-left white catchlight!
          } else if (dy === 1) {
            col = PAL.irisDark;
          } else if (dy === 2) {
            col = dx === 1 ? '#ffffff' : PAL.irisGlow; // warm golden lower iris crescent
          }
          buf.setTexel(ex + dx, eyeY + dy, col, 30.1, 11, true);
        }
      }

      // Sad glistening tear droplets
      if (expr === 'sad') {
        buf.setTexel(ex + side * 2, eyeY + 2, PAL.tearBlue, 30.4, 11, true);
        buf.setTexel(ex + side * 2, eyeY + 3, '#ffffff', 30.4, 11, true);
      }

      // Articulated Eyebrow Triangle
      const browBaseY = eyeY - 3;
      for (let dx = -2; dx <= 2; dx++) {
        let by = browBaseY;
        if (expr === 'angry' || expr === 'determined') {
          by += side < 0 ? (dx >= 0 ? 1 : 0) : dx <= 0 ? 1 : 0;
        } else if (expr === 'sad' || expr === 'worried') {
          by += side < 0 ? (dx <= 0 ? 1 : 0) : dx >= 0 ? 1 : 0;
        } else if (expr === 'surprised') {
          by -= 1;
        }
        buf.setTexel(ex + dx, by, PAL.hairDark, 30.2, 11, true);
      }
    };

    if (isSideProfile) {
      renderPolygonalEye(fCx + (faceDirX >= 0 ? 3 : -3), 1);
    } else {
      renderPolygonalEye(fCx - 5, -1);
      renderPolygonalEye(fCx + 5, 1);
    }

    // Shy blush strokes across nose bridge
    if (expr === 'shy' && !isSideProfile) {
      buf.setTexel(fCx - 2, eyeY + 4, PAL.blush, 29.9, 11, true);
      buf.setTexel(fCx, eyeY + 4, PAL.blush, 29.9, 11, true);
      buf.setTexel(fCx + 2, eyeY + 4, PAL.blush, 29.9, 11, true);
    }

    // Worried temple sweat drop
    if (expr === 'worried') {
      buf.setTexel(fCx + 7, eyeY - 2, PAL.tearBlue, 30.5, 11, true);
      buf.setTexel(fCx + 7, eyeY - 1, '#ffffff', 30.5, 11, true);
    }

    // Delicate nose shadow pixel
    buf.setTexel(fCx, eyeY + 4, PAL.skinDeep, 30.2, 11, true);

    // Articulated Polygonal Mouth (`mouthY = eyeY + 7`)
    const mouthY = eyeY + 7;
    if (expr === 'happy') {
      for (let dx = -2; dx <= 2; dx++) {
        buf.setTexel(fCx + dx, mouthY, Math.abs(dx) === 2 ? PAL.ink : '#ffffff', 30.2, 11, true);
      }
      for (let dx = -1; dx <= 1; dx++) {
        buf.setTexel(fCx + dx, mouthY + 1, PAL.rubyBright, 30.2, 11, true);
      }
    } else if (expr === 'surprised') {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          buf.setTexel(fCx + dx, mouthY + dy, PAL.velvetDeep, 30.2, 11, true);
        }
      }
    } else if (expr === 'sad' || expr === 'angry' || expr === 'worried') {
      buf.setTexel(fCx - 2, mouthY + 1, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx - 1, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx + 1, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx + 2, mouthY + 1, PAL.ink, 30.2, 11, true);
    } else {
      // Serene Princess Smile (`neutral`, `determined`, `shy`)
      buf.setTexel(fCx - 2, mouthY - 1, PAL.skinDeep, 30.2, 11, true);
      buf.setTexel(fCx - 1, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx + 1, mouthY, PAL.ink, 30.2, 11, true);
      buf.setTexel(fCx + 2, mouthY - 1, PAL.skinDeep, 30.2, 11, true);
    }
  }

  // =========================================================================
  // 10. PARTED FOREHEAD BANGS, TEMPLE LOCKS, OR FULL BACK HAIR CASCADE
  // =========================================================================
  if (isBackFacing) {
    renderHairWingMesh(28.0);
  } else {
    // Center-Parted Forehead Bang Curtains (Left & Right Losango Arch Triangles leaving inverted-V forehead window!)
    const bangTopY = hCy - 15.5;
    const bangMidY = hCy - 10.5;
    const bangBotY = hCy - 3.0;

    for (const side of [-1, 1] as const) {
      const bInTop = { x: hCx + side * 0.5, y: bangTopY + 1.5, z: 30.5, u: 0, v: 0 };
      const bOutTop = { x: hCx + side * 10.5, y: bangTopY + 3.0, z: 29.8, u: 1, v: 0 };
      const bOutBot = { x: hCx + side * 11.5, y: bangBotY, z: 29.8, u: 1, v: 1 };
      // Inverted-V parting opens from `x = hCx` at top to `x = hCx ± 6.5` at brow line!
      const bInBot = { x: hCx + side * 6.2, y: bangMidY + 3.0, z: 30.5, u: 0, v: 1 };

      buf.rasterizeLosangoQuad(
        bInTop,
        bOutTop,
        bOutBot,
        bInBot,
        1.5,
        12,
        'hair',
        losangoMesh,
        (u, v) => {
          if (v > 0.25 && v < 0.55 && u < 0.75) return PAL.hairSpec;
          return u > 0.78 ? PAL.hairDark : PAL.hairBright;
        }
      );

      // Twin Front Shoulder-Framing Temple Locks (`bangBotY` down to the Twin Ruby Brooches `y = hCy + 20`)
      const lockTopIn = { x: hCx + side * 8.6, y: bangBotY - 1, z: 29.5, u: 0, v: 0 };
      const lockTopOut = { x: hCx + side * 12.0, y: bangBotY - 1, z: 28.5, u: 1, v: 0 };
      const lockBotOut = { x: hCx + side * 10.8, y: hCy + 19.5, z: 28.5, u: 1, v: 1 };
      const lockBotIn = { x: hCx + side * 7.2, y: hCy + 18.5, z: 29.5, u: 0, v: 1 };

      buf.rasterizeLosangoQuad(
        lockTopIn,
        lockTopOut,
        lockBotOut,
        lockBotIn,
        1.2,
        12,
        'hair',
        losangoMesh,
        (u, v) => {
          if (v > 0.35 && v < 0.52 && u < 0.7) return PAL.hairSpec;
          return u < 0.28 || v > 0.85 ? PAL.hairDark : PAL.hairMid;
        }
      );
    }
  }

  // =========================================================================
  // 11. 5-PEAK GOLDEN CROWN MESH WITH CENTER RED RUBY LOSANGO GEM (`y = 5..17`)
  // =========================================================================
  if (settings.showCrown) {
    const cBaseY = hCy - 13.5;
    const cCx = hCx + faceDirX * 0.25;

    // Crown Golden Circlet Band (2 Losango Quads meeting at a subtle V-dip at center `cCx`)
    for (const side of [-1, 1] as const) {
      const cInTop = { x: cCx, y: cBaseY - 4.5, z: 32.0, u: 0, v: 0 };
      const cOutTop = { x: cCx + side * 9.8, y: cBaseY - 5.5, z: 31.0, u: 1, v: 0 };
      const cOutBot = { x: cCx + side * 9.2, y: cBaseY - 0.5, z: 31.0, u: 1, v: 1 };
      const cInBot = { x: cCx, y: cBaseY + 1.0, z: 32.0, u: 0, v: 1 };

      buf.rasterizeLosangoQuad(
        cInTop,
        cOutTop,
        cOutBot,
        cInBot,
        1.4,
        13,
        'crown',
        losangoMesh,
        (u, v) => {
          // Side Ruby Losango Gem at `u ≈ 0.55`
          if (!isBackFacing && Math.abs(u - 0.55) < 0.16 && Math.abs(v - 0.5) < 0.25) {
            return PAL.rubyBright;
          }
          if (v > 0.78 || v < 0.2) return PAL.goldShadow;
          return v < 0.48 ? PAL.goldSpec : PAL.goldBright;
        }
      );
    }

    // Center Tall Fleur Peak + Center Red Ruby Losango Gem (`cCx, cBaseY - 9.5 .. cBaseY + 0.5`)
    const gemTop = { x: cCx, y: cBaseY - 9.5, z: 33.2, u: 0.5, v: 0 };
    const gemRight = { x: cCx + 3.8, y: cBaseY - 4.0, z: 33.0, u: 1, v: 0.5 };
    const gemBot = { x: cCx, y: cBaseY + 0.8, z: 33.2, u: 0.5, v: 1 };
    const gemLeft = { x: cCx - 3.8, y: cBaseY - 4.0, z: 33.0, u: 0, v: 0.5 };

    buf.rasterizeLosangoQuad(
      gemTop,
      gemRight,
      gemBot,
      gemLeft,
      1.8,
      13,
      'crown',
      losangoMesh,
      (u, v) => {
        const d = Math.abs(u - 0.5) + Math.abs(v - 0.55);
        if (!isBackFacing && d < 0.28) {
          return u <= 0.5 && v <= 0.52 ? PAL.rubyGlint : PAL.rubyBright;
        }
        return v < 0.35 ? PAL.goldSpec : PAL.goldBright;
      }
    );

    // Side & Outer Crown Peak Triangles (`±5.2` and `±9.0`)
    for (const pxOff of [-9.0, -5.2, 5.2, 9.0]) {
      const pH = Math.abs(pxOff) < 6 ? 7.8 : 6.8;
      buf.rasterizeTriangle(
        { x: cCx + pxOff - 1.8, y: cBaseY - 3.5, z: 31.8, u: 0, v: 1 },
        { x: cCx + pxOff + 1.8, y: cBaseY - 3.5, z: 31.8, u: 1, v: 1 },
        { x: cCx + pxOff, y: cBaseY - pH, z: 32.2, u: 0.5, v: 0 },
        13,
        (_u, v) => (v < 0.35 ? PAL.goldSpec : PAL.goldBright)
      );
    }
  }

  // =========================================================================
  // 12. USER-DRAWN CUSTOM 2D->3D TEXELS ("É SÓ DESENHAR")
  // =========================================================================
  if (customTexels && customTexels.size > 0) {
    customTexels.forEach((val, key) => {
      const gx = key % buf.width;
      const gy = Math.floor(key / buf.width);
      buf.setTexel(gx, gy, val.color, val.z, 20);
    });
  }

  buf.finalizeOutlineAndNormals();

  // Interactive Draggable Joint & Landmark Pins
  const landmarks: LandmarkPin[] = [
    { id: 'head', label: 'Cabeça & Mandíbula V (Arraste)', gx: Math.round(rig.head.x), gy: Math.round(rig.head.y), zDepth: 30, color: '#ff9a6c' },
    { id: 'chest', label: 'Busto & Broches (Arraste)', gx: Math.round(rig.chest.x), gy: Math.round(rig.chest.y), zDepth: 28, color: '#ff5252' },
    { id: 'waist', label: 'Cintura & Peplum Losango (Arraste)', gx: Math.round(rig.waist.x), gy: Math.round(rig.waist.y), zDepth: 28, color: '#5eead4' },
    { id: 'handL', label: 'Mão Esq & Manga Sino (Arraste)', gx: Math.round(rig.handL.x), gy: Math.round(rig.handL.y), zDepth: 27, color: '#fbf2e3' },
    { id: 'handR', label: 'Mão Dir & Manga Sino (Arraste)', gx: Math.round(rig.handR.x), gy: Math.round(rig.handR.y), zDepth: 27, color: '#fbf2e3' },
    { id: 'hairTipL', label: 'Asa Cabelo Esq (Arraste)', gx: Math.round(rig.hairTipL.x), gy: Math.round(rig.hairTipL.y), zDepth: 15, color: '#f27663' },
    { id: 'hairTipR', label: 'Asa Cabelo Dir (Arraste)', gx: Math.round(rig.hairTipR.x), gy: Math.round(rig.hairTipR.y), zDepth: 15, color: '#f27663' },
    { id: 'skirtCenter', label: 'Bainha Filigrana Ouro (Arraste)', gx: Math.round(rig.skirtCenter.x), gy: Math.round(rig.skirtCenter.y), zDepth: 24, color: '#f6cf5b' },
    { id: 'bootL', label: 'Bota Esq (Arraste)', gx: Math.round(rig.bootL.x), gy: Math.round(rig.bootL.y - 6), zDepth: 22, color: '#f87171' },
    { id: 'bootR', label: 'Bota Dir (Arraste)', gx: Math.round(rig.bootR.x), gy: Math.round(rig.bootR.y - 6), zDepth: 22, color: '#f87171' },
  ];

  return { landmarks, losangoMesh };
}

/**
 * Draws a 100% Procedural Polygonal V-Jaw Portrait Card for the 8 Facial Expressions
 * panel at the bottom of the Character Sheet!
 */
export function drawExpressionPortraitCard(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  cardW: number,
  cardH: number,
  expr: PrincessExpressionId,
  label: string,
  isSelected: boolean,
  showLosangoGrid = false
): void {
  ctx.fillStyle = isSelected ? '#fff9ee' : '#f4ece0';
  ctx.fillRect(px, py, cardW, cardH);

  const gw = 44;
  const gh = 30;
  const scale = Math.max(1, Math.min(Math.floor((cardW - 8) / gw), Math.floor((cardH - 18) / gh)));
  const ox = px + Math.floor((cardW - gw * scale) * 0.5);
  const oy = py + 3;

  const setP = (gx: number, gy: number, col: string) => {
    if (gx < 0 || gx >= gw || gy < 0 || gy >= gh) return;
    ctx.fillStyle = col;
    ctx.fillRect(ox + gx * scale, oy + gy * scale, scale, scale);
  };

  // 1. Flaring Crimson Hair Wings behind head
  for (let y = 1; y < gh; y++) {
    const hw = 14 + Math.floor(y * 0.22);
    for (let x = 22 - hw; x <= 22 + hw; x++) {
      const dx = Math.abs(x - 22);
      setP(x, y, dx === hw ? PAL.ink : dx > hw - 3 ? PAL.hairDark : PAL.hairMid);
    }
  }

  // 2. Polygonal V-Jaw Face Mask (straight vertical temples y=6..15, angled V-jaw y=16..24, pointed V-chin y=25)
  for (let y = 5; y <= 25; y++) {
    let hw = 10;
    if (y >= 16 && y <= 21) {
      hw = Math.round(10 - (y - 15) * 0.85);
    } else if (y > 21) {
      hw = Math.max(2, Math.round(5 - (y - 21) * 1.1));
    }
    for (let x = 22 - hw; x <= 22 + hw; x++) {
      const dx = Math.abs(x - 22);
      const col =
        dx === hw || y === 25
          ? PAL.ink
          : dx === hw - 1 || y === 24
          ? PAL.skinShade
          : PAL.skinLit;
      setP(x, y, col);
    }
  }

  // 3. Parted Forehead Bangs & Tiara Red Ruby Losango at top (`y = 0..10`)
  for (let y = 2; y <= 11; y++) {
    for (let x = 9; x <= 35; x++) {
      const dx = Math.abs(x - 22);
      if (y >= 6 && dx <= (y - 5) * 1.35) continue; // inverted-V forehead parting!
      setP(x, y, y <= 5 && dx < 9 ? PAL.hairSpec : dx > 11 ? PAL.hairDark : PAL.hairBright);
    }
  }
  for (let dx = -5; dx <= 5; dx++) {
    setP(22 + dx, 1, PAL.goldBright);
    setP(22 + dx, 2, Math.abs(dx) <= 1 ? PAL.rubyBright : PAL.goldMid);
  }
  setP(22, 3, PAL.goldBright);

  // 4. Expressive Polygonal Eyes (`ex = 16` and `28`, `ey = 14`)
  for (const side of [-1, 1] as const) {
    const ex = 22 + side * 6;
    const ey = 14;

    if (expr === 'happy' || expr === 'shy') {
      for (let dx = -2; dx <= 2; dx++) setP(ex + dx, ey + 3, PAL.blush);
    }

    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dy === 2 && Math.abs(dx) === 2) continue;
        let col = PAL.irisMid;
        if (dy === -1) col = PAL.eyeLash;
        else if (Math.abs(dx) === 2) col = '#ffffff';
        else if (dx === -1 && dy === 0) col = '#ffffff';
        else if (dy === 0) col = PAL.irisDark;
        else if (dy === 2) col = PAL.irisGlow;
        setP(ex + dx, ey + dy, col);
      }
    }

    if (expr === 'sad') {
      setP(ex + side * 2, ey + 2, PAL.tearBlue);
      setP(ex + side * 2, ey + 3, '#ffffff');
    }

    for (let dx = -2; dx <= 2; dx++) {
      let by = ey - 3;
      if (expr === 'angry' || expr === 'determined') {
        by += side < 0 ? (dx >= 0 ? 1 : 0) : dx <= 0 ? 1 : 0;
      } else if (expr === 'sad' || expr === 'worried') {
        by += side < 0 ? (dx <= 0 ? 1 : 0) : dx >= 0 ? 1 : 0;
      } else if (expr === 'surprised') {
        by -= 1;
      }
      setP(ex + dx, by, PAL.hairDark);
    }
  }

  if (expr === 'shy') {
    setP(20, 17, PAL.blush);
    setP(22, 17, PAL.blush);
    setP(24, 17, PAL.blush);
  }
  if (expr === 'worried') {
    setP(31, 11, PAL.tearBlue);
    setP(31, 12, '#ffffff');
  }

  setP(22, 18, PAL.skinDeep); // nose

  const my = 21;
  if (expr === 'happy') {
    for (let dx = -2; dx <= 2; dx++) setP(22 + dx, my, Math.abs(dx) === 2 ? PAL.ink : '#ffffff');
    for (let dx = -1; dx <= 1; dx++) setP(22 + dx, my + 1, PAL.rubyBright);
  } else if (expr === 'surprised') {
    for (let dx = -1; dx <= 1; dx++) {
      setP(22 + dx, my, PAL.velvetDeep);
      setP(22 + dx, my + 1, PAL.velvetDeep);
    }
  } else if (expr === 'sad' || expr === 'angry' || expr === 'worried') {
    setP(20, my + 1, PAL.ink);
    setP(21, my, PAL.ink);
    setP(22, my, PAL.ink);
    setP(23, my, PAL.ink);
    setP(24, my + 1, PAL.ink);
  } else {
    setP(20, my - 1, PAL.skinDeep);
    setP(21, my, PAL.ink);
    setP(22, my, PAL.ink);
    setP(23, my, PAL.ink);
    setP(24, my - 1, PAL.skinDeep);
  }

  // Optional Losango wireframe overlay on portrait face
  if (showLosangoGrid) {
    ctx.strokeStyle = 'rgba(246, 207, 91, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const cx = ox + 22 * scale;
    ctx.moveTo(cx, oy + 5 * scale);
    ctx.lineTo(ox + 32 * scale, oy + 14 * scale);
    ctx.lineTo(ox + 28 * scale, oy + 21 * scale);
    ctx.lineTo(cx, oy + 25 * scale);
    ctx.lineTo(ox + 16 * scale, oy + 21 * scale);
    ctx.lineTo(ox + 12 * scale, oy + 14 * scale);
    ctx.closePath();
    ctx.stroke();
  }

  ctx.strokeStyle = isSelected ? '#c9232b' : '#5e3429';
  ctx.lineWidth = isSelected ? 2.5 : 1.5;
  ctx.strokeRect(px, py, cardW, cardH);

  ctx.fillStyle = isSelected ? '#a81c22' : '#3a1f1b';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, px + cardW * 0.5, py + cardH - 4);
}

/**
 * Renders the 104×164 `TexelSplatBuffer` with 3D Texel Splatting, 45° Losango facets,
 * and the live deformable Malha de Losangos e Triângulos!
 */
export function renderTexelSplatBufferToCanvas(
  ctx: CanvasRenderingContext2D,
  buf: TexelSplatBuffer,
  destX: number,
  destY: number,
  scale: number,
  settings: PrincessTexelSettings,
  landmarks?: LandmarkPin[],
  losangoMesh?: LosangoPolygonFace[],
  hoverCell?: { gx: number; gy: number } | null
): void {
  const w = buf.width;
  const h = buf.height;

  const lRad = (settings.lightAngleDeg * Math.PI) / 180;
  const lx = Math.sin(lRad) * 0.65;
  const ly = -0.35;
  const lz = Math.cos(lRad) * 0.67;

  const parallaxX = Math.sin((settings.tiltXDeg * Math.PI) / 180) * settings.depthStrength * 0.14;
  const parallaxY = -0.04 * settings.depthStrength;

  // 1. Soft pixel ground contact shadow
  ctx.fillStyle = 'rgba(58, 32, 28, 0.22)';
  ctx.beginPath();
  ctx.ellipse(
    destX + 52 * scale,
    destY + 156 * scale,
    24 * scale,
    3.5 * scale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  const useDiagonalFacets = settings.losangoSubdivision && scale >= 2;

  // 2. Render Volumetric 3D Texel Splats + 45° Losango/Triangle Diagonal Facets
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const z = buf.zDepth[idx];
      if (z <= 0) continue;

      const baseHex = buf.color[idx];
      const nx = buf.nx[idx];
      const ny = buf.ny[idx];
      const nz = buf.nz[idx];

      let drawCol = baseHex;
      if (settings.vizMode === 'depth') {
        const zn = Math.max(0, Math.min(1, (z - 6) / 28));
        const v = Math.round(35 + zn * 218);
        drawCol = rgbToCss(v * 0.96, v * 0.78, v);
      } else if (settings.vizMode === 'normals') {
        drawCol = rgbToCss((nx * 0.5 + 0.5) * 255, (-ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255);
      } else if (baseHex !== PAL.ink) {
        const ndl = nx * lx + ny * ly + nz * lz;
        const [r, g, b] = parseHexRgb(baseHex);
        let mult = 1.0;
        if (ndl > 0.36) mult = 1.06;
        else if (ndl < -0.18) mult = 0.89;
        drawCol = mult === 1.0 ? baseHex : rgbToCss(r * mult, g * mult, b * mult);
      }

      const splatDx =
        settings.vizMode === 'splat3d'
          ? Math.round((z - 18) * parallaxX * scale)
          : Math.round((z - 18) * parallaxX * 0.25 * scale);
      const splatDy =
        settings.vizMode === 'splat3d'
          ? Math.round((z - 18) * parallaxY * scale)
          : 0;

      const px = destX + x * scale + splatDx;
      const py = destY + y * scale + splatDy;

      if (settings.vizMode === 'splat3d' && z > 10 && Math.abs(splatDx) >= 1) {
        ctx.fillStyle = 'rgba(38, 16, 20, 0.55)';
        ctx.fillRect(px - Math.sign(splatDx) * Math.max(1, Math.floor(scale * 0.4)), py + 1, scale, scale);
      }

      ctx.fillStyle = drawCol;
      ctx.fillRect(px, py, scale, scale);

      if (useDiagonalFacets && x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        const half = scale * 0.5;
        if (buf.zDepth[idx - w] <= 0 && buf.zDepth[idx - 1] <= 0) {
          if (buf.zDepth[idx - w + 1] > 0 && buf.zDepth[idx + w - 1] > 0) {
            ctx.beginPath();
            ctx.moveTo(px, py - half);
            ctx.lineTo(px + half, py);
            ctx.lineTo(px, py);
            ctx.closePath();
            ctx.fill();
          }
        }
        if (buf.zDepth[idx - w] <= 0 && buf.zDepth[idx + 1] <= 0) {
          if (buf.zDepth[idx - w - 1] > 0 && buf.zDepth[idx + w + 1] > 0) {
            ctx.beginPath();
            ctx.moveTo(px + scale, py - half);
            ctx.lineTo(px + scale, py);
            ctx.lineTo(px + half, py);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }
  }

  // 3. Quadriculado Convertido em Losangos (Every 2×2 square cell turned into a 45° Losango + 4 Triangles!)
  if (settings.gridStrength > 0.02 && scale >= 2) {
    const alpha = (settings.gridStrength * 0.36).toFixed(3);
    ctx.strokeStyle = `rgba(246, 207, 91, ${alpha})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    const cellStep = 2;
    const sPx = cellStep * scale;
    const halfPx = sPx * 0.5;
    for (let y = 4; y < h - 4; y += cellStep) {
      for (let x = 8; x < w - 8; x += cellStep) {
        if (buf.zDepth[y * w + x] <= 0 && buf.zDepth[(y + 1) * w + (x + 1)] <= 0) continue;
        const cx0 = destX + x * scale;
        const cy0 = destY + y * scale;
        ctx.moveTo(cx0 + halfPx, cy0);
        ctx.lineTo(cx0 + sPx, cy0 + halfPx);
        ctx.lineTo(cx0 + halfPx, cy0 + sPx);
        ctx.lineTo(cx0, cy0 + halfPx);
        ctx.closePath();
      }
    }
    ctx.stroke();
  }

  // 4. Live Deformable Malha de Polígonos Triângulos e Losangos (`showLosangoMesh` or `vizMode === 'losangoMesh'`)
  if ((settings.showLosangoMesh || settings.vizMode === 'losangoMesh') && losangoMesh) {
    for (const face of losangoMesh) {
      if (face.pts.length < 3) continue;
      ctx.beginPath();
      for (let i = 0; i < face.pts.length; i++) {
        const pt = face.pts[i];
        const px = destX + pt.gx * scale;
        const py = destY + pt.gy * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      if (face.kind === 'losango') {
        ctx.strokeStyle =
          face.zone === 'face' || face.zone === 'crown'
            ? 'rgba(255, 228, 120, 0.92)'
            : 'rgba(246, 207, 91, 0.78)';
        ctx.lineWidth = scale >= 2.5 ? 1.35 : 1.0;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(94, 234, 212, 0.62)';
        ctx.lineWidth = scale >= 2.5 ? 0.95 : 0.7;
        ctx.stroke();
      }
    }
  }

  // 5. Interactive Draggable Rig Joint & Landmark Pins
  if ((settings.showLandmarks || settings.vizMode === 'vegetal' || settings.showLosangoMesh) && landmarks) {
    for (const lm of landmarks) {
      const lx = destX + lm.gx * scale;
      const ly = destY + lm.gy * scale;
      ctx.fillStyle = lm.color;
      ctx.strokeStyle = '#1f1013';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 5);
      ctx.lineTo(lx + 5, ly);
      ctx.lineTo(lx, ly + 5);
      ctx.lineTo(lx - 5, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (settings.showLandmarks || settings.vizMode === 'vegetal') {
        ctx.font = 'bold 9px monospace';
        const tw = ctx.measureText(lm.label).width + 8;
        ctx.fillStyle = 'rgba(24, 16, 22, 0.86)';
        ctx.fillRect(lx + 7, ly - 8, tw, 14);
        ctx.fillStyle = lm.color;
        ctx.textAlign = 'left';
        ctx.fillText(lm.label, lx + 11, ly + 2);
      }
    }
  }

  // 6. Interactive Hover Cell
  if (hoverCell) {
    const hx = destX + (hoverCell.gx + 0.5) * scale;
    const hy = destY + (hoverCell.gy + 0.5) * scale;
    const r = Math.max(3, scale * 0.8);
    ctx.strokeStyle = '#f6cf5b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hx, hy - r);
    ctx.lineTo(hx + r, hy);
    ctx.lineTo(hx, hy + r);
    ctx.lineTo(hx - r, hy);
    ctx.closePath();
    ctx.stroke();
  }
}

/**
 * Draws the vibrant 2.5D Pixel Art Town Street ("Quarteirão Vivo com Mercearia e Padaria").
 */
export function drawVibrant25DPixelStreetScene(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  time: number
): void {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.65);
  skyGrad.addColorStop(0, '#3a2c52');
  skyGrad.addColorStop(0.5, '#7c4860');
  skyGrad.addColorStop(1, '#d98a6c');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  const groundY = Math.floor(H * 0.66);
  const sidewalkY = Math.floor(H * 0.76);

  const b1X = Math.floor(W * 0.04);
  const b1W = Math.floor(W * 0.42);
  const b1Y = Math.floor(H * 0.14);
  ctx.fillStyle = '#8c4238';
  ctx.fillRect(b1X, b1Y, b1W, groundY - b1Y);
  ctx.strokeStyle = '#3d1b18';
  ctx.lineWidth = 3;
  ctx.strokeRect(b1X, b1Y, b1W, groundY - b1Y);

  const win1X = b1X + 22;
  const win1Y = Math.floor(H * 0.36);
  const win1W = b1W - 44;
  const win1H = groundY - win1Y - 18;
  ctx.fillStyle = '#ffebb3';
  ctx.fillRect(win1X, win1Y, win1W, win1H);

  ctx.fillStyle = '#c47d4e';
  ctx.fillRect(win1X + 8, win1Y + 18, win1W - 16, 6);
  ctx.fillRect(win1X + 8, win1Y + 38, win1W - 16, 6);

  const keeperX = win1X + Math.floor(win1W * 0.32 + Math.sin(time * 1.8) * 14);
  const keeperY = win1Y + win1H - 42;
  ctx.fillStyle = '#3b231e';
  ctx.fillRect(keeperX, keeperY, 14, 6);
  ctx.fillStyle = '#fbdcc4';
  ctx.fillRect(keeperX + 1, keeperY + 6, 12, 10);
  ctx.fillStyle = '#3b7a4a';
  ctx.fillRect(keeperX - 2, keeperY + 16, 18, 22);
  const armUp = Math.round(Math.sin(time * 4.5) * 4);
  ctx.fillStyle = '#fbdcc4';
  ctx.fillRect(keeperX + 14, keeperY + 18 + armUp, 8, 5);

  const custX = win1X + Math.floor(win1W * 0.68 + Math.cos(time * 1.3) * 10);
  ctx.fillStyle = '#6b2c23';
  ctx.fillRect(custX, keeperY + 2, 13, 7);
  ctx.fillStyle = '#fbdcc4';
  ctx.fillRect(custX + 1, keeperY + 8, 11, 9);
  ctx.fillStyle = '#48689a';
  ctx.fillRect(custX - 1, keeperY + 17, 15, 21);

  ctx.fillStyle = '#7a4428';
  ctx.fillRect(win1X, win1Y + win1H - 18, win1W, 18);
  ctx.fillStyle = '#e03c32';
  ctx.fillRect(win1X + 18, win1Y + win1H - 25, 22, 7);
  ctx.fillStyle = '#f2b63d';
  ctx.fillRect(win1X + 48, win1Y + win1H - 25, 22, 7);

  ctx.strokeStyle = '#4a241e';
  ctx.lineWidth = 3;
  ctx.strokeRect(win1X, win1Y, win1W, win1H);
  const stripeW = Math.max(12, Math.floor((b1W - 16) / 10));
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#c92a2a' : '#f7eee1';
    ctx.fillRect(b1X + 8 + i * stripeW, win1Y - 16, stripeW, 18);
  }

  const b2X = Math.floor(W * 0.54);
  const b2W = Math.floor(W * 0.42);
  const b2Y = Math.floor(H * 0.17);
  ctx.fillStyle = '#6d536b';
  ctx.fillRect(b2X, b2Y, b2W, groundY - b2Y);
  ctx.strokeStyle = '#2d1f30';
  ctx.lineWidth = 3;
  ctx.strokeRect(b2X, b2Y, b2W, groundY - b2Y);

  const win2X = b2X + 22;
  const win2Y = Math.floor(H * 0.38);
  const win2W = b2W - 44;
  const win2H = groundY - win2Y - 18;
  ctx.fillStyle = '#ffe5a3';
  ctx.fillRect(win2X, win2Y, win2W, win2H);

  const bakerX = win2X + Math.floor(win2W * 0.45 + Math.sin(time * 2.1 + 1) * 16);
  const bakerY = win2Y + win2H - 42;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bakerX + 1, bakerY - 7, 12, 8);
  ctx.fillStyle = '#fbdcc4';
  ctx.fillRect(bakerX + 1, bakerY + 1, 12, 10);
  ctx.fillStyle = '#f4ede2';
  ctx.fillRect(bakerX - 2, bakerY + 11, 16, 25);
  ctx.fillStyle = '#824b2c';
  ctx.fillRect(win2X, win2Y + win2H - 16, win2W, 16);
  ctx.strokeStyle = '#332236';
  ctx.strokeRect(win2X, win2Y, win2W, win2H);

  ctx.fillStyle = '#393442';
  ctx.fillRect(0, groundY, W, sidewalkY - groundY);
  ctx.fillStyle = '#d9b26f';
  for (let sx = 10; sx < W; sx += 56) {
    ctx.fillRect(sx, Math.floor((groundY + sidewalkY) * 0.5) - 2, 28, 4);
  }

  const carSpan = W + 220;
  const carX = ((time * 95) % carSpan) - 140;
  const carY = groundY - 18;
  ctx.fillStyle = '#2d5b7a';
  ctx.fillRect(carX, carY + 14, 96, 20);
  ctx.fillStyle = '#3c769c';
  ctx.fillRect(carX + 18, carY, 54, 16);
  ctx.fillStyle = '#fce8a6';
  ctx.fillRect(carX + 24, carY + 3, 18, 11);
  ctx.fillRect(carX + 48, carY + 3, 18, 11);
  ctx.fillStyle = '#fff3b0';
  ctx.fillRect(carX + 92, carY + 18, 6, 8);
  ctx.fillStyle = '#1b1620';
  ctx.fillRect(carX + 14, carY + 28, 18, 12);
  ctx.fillRect(carX + 64, carY + 28, 18, 12);

  ctx.fillStyle = '#c9b69c';
  ctx.fillRect(0, sidewalkY, W, H - sidewalkY);
  ctx.fillStyle = '#9e8970';
  ctx.fillRect(0, sidewalkY, W, 5);
}

const TURNAROUND_VIEWS: { id: PrincessViewAngleId; label: string; yaw: number }[] = [
  { id: 'front', label: 'FRONT VIEW', yaw: 0 },
  { id: 'threeQuarter', label: '3/4 VIEW', yaw: 45 },
  { id: 'side', label: 'SIDE VIEW', yaw: 90 },
  { id: 'back', label: 'BACK VIEW', yaw: 180 },
  { id: 'threeQuarterBack', label: '3/4 BACK VIEW', yaw: 225 },
];

const EXPRESSION_CARDS: { id: PrincessExpressionId; label: string }[] = [
  { id: 'neutral', label: 'NEUTRAL' },
  { id: 'happy', label: 'HAPPY / SMILING' },
  { id: 'sad', label: 'SAD' },
  { id: 'angry', label: 'ANGRY' },
  { id: 'surprised', label: 'SURPRISED' },
  { id: 'worried', label: 'WORRIED' },
  { id: 'determined', label: 'DETERMINED' },
  { id: 'shy', label: 'SHY / BLUSHING' },
];

export class PrincessTexelStudioRenderer {
  private readonly buffers: TexelSplatBuffer[] = [
    new TexelSplatBuffer(GRID_W, GRID_H),
    new TexelSplatBuffer(GRID_W, GRID_H),
    new TexelSplatBuffer(GRID_W, GRID_H),
    new TexelSplatBuffer(GRID_W, GRID_H),
    new TexelSplatBuffer(GRID_W, GRID_H),
  ];

  private lastHeroDestX = 0;
  private lastHeroDestY = 0;
  private lastHeroScale = 3;
  private lastLandmarks: LandmarkPin[] = [];

  public clientToTexelCell(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ): { gx: number; gy: number; zDefault: number } | null {
    const rect = canvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const cy = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const gx = Math.floor((cx - this.lastHeroDestX) / Math.max(1, this.lastHeroScale));
    const gy = Math.floor((cy - this.lastHeroDestY) / Math.max(1, this.lastHeroScale));
    if (gx < 4 || gx >= GRID_W - 4 || gy < 2 || gy >= GRID_H - 2) return null;
    const existingZ = this.buffers[0].zDepth[gy * GRID_W + gx];
    return {
      gx,
      gy,
      zDefault: existingZ > 0 ? existingZ + 0.5 : 26.0,
    };
  }

  /**
   * Hit-tests if the user clicked near one of the 10 interactive Rig Joint Pins
   * (`head`, `chest`, `waist`, `handL`, `handR`, `hairTipL`, `hairTipR`, `skirtCenter`, `bootL`, `bootR`)
   * so they can drag the joint and deform the Losango-Triangle mesh in real time!
   */
  public hitTestRigJointPin(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ): RigJointId | null {
    const rect = canvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const cy = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const gx = (cx - this.lastHeroDestX) / Math.max(1, this.lastHeroScale);
    const gy = (cy - this.lastHeroDestY) / Math.max(1, this.lastHeroScale);

    let bestId: RigJointId | null = null;
    let bestDist = 7.5; // hit radius in texels
    for (const lm of this.lastLandmarks) {
      const d = Math.hypot(gx - lm.gx, gy - lm.gy);
      if (d < bestDist) {
        bestDist = d;
        bestId = lm.id as RigJointId;
      }
    }
    return bestId;
  }

  public render(
    canvas: HTMLCanvasElement,
    time: number,
    settings: PrincessTexelSettings,
    customTexels?: Map<number, { color: string; z: number }>,
    hoverCell?: { gx: number; gy: number } | null,
    jointOffsets?: RigJointOffsets
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const W = canvas.width;
    const H = canvas.height;

    if (settings.scene === 'urban25d') {
      drawVibrant25DPixelStreetScene(ctx, W, H, time);
    } else if (settings.scene === 'quadriculado') {
      ctx.fillStyle = '#17121f';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(246, 207, 91, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const gStep = 24;
      for (let y = 0; y < H; y += gStep) {
        for (let x = 0; x < W; x += gStep) {
          ctx.moveTo(x + gStep * 0.5, y);
          ctx.lineTo(x + gStep, y + gStep * 0.5);
          ctx.lineTo(x + gStep * 0.5, y + gStep);
          ctx.lineTo(x, y + gStep * 0.5);
          ctx.closePath();
        }
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#f3ebe0';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = '#7a1c1e';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, W - 20, H - 20);
      ctx.strokeStyle = '#c88c2a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(15, 15, W - 30, H - 30);

      ctx.fillStyle = '#e7dac6';
      ctx.fillRect(22, 42, W - 44, 22);
      ctx.strokeStyle = '#6e2224';
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 42, W - 44, 22);
      ctx.fillStyle = '#5e191b';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        'PRINCESS ELIANA · 100% PROCEDURAL ARTICULATED LOSANGO & TRIANGLE MESH + 3D TEXEL SPLATTING',
        W * 0.5,
        57
      );
    }

    if (settings.scene === 'sheet' && settings.showFullSheetLayout && W >= 620) {
      const topBoxY = 68;
      const topBoxH = Math.floor(H * 0.54);
      const colW = (W - 48) / 5;
      const scale = Math.max(1.5, Math.min(3.0, (topBoxH - 22) / GRID_H));

      for (let i = 0; i < TURNAROUND_VIEWS.length; i++) {
        const v = TURNAROUND_VIEWS[i];
        const buf = this.buffers[i];
        const yaw = settings.viewAngle === 'turn360' ? v.yaw + time * 38 : v.yaw;
        const { landmarks, losangoMesh } = synthesizePrincessElianaTexels(
          buf,
          yaw,
          time,
          settings,
          i === 0 ? customTexels : undefined,
          jointOffsets
        );
        const destX = Math.floor(24 + i * colW + (colW - GRID_W * scale) * 0.5);
        const destY = Math.floor(topBoxY + (topBoxH - GRID_H * scale) * 0.45);
        if (i === 0) {
          this.lastHeroDestX = destX;
          this.lastHeroDestY = destY;
          this.lastHeroScale = scale;
          this.lastLandmarks = landmarks;
        }

        const isSelectedView = settings.viewAngle === v.id;
        if (isSelectedView) {
          ctx.fillStyle = 'rgba(217, 159, 43, 0.12)';
          ctx.fillRect(24 + i * colW + 4, topBoxY, colW - 8, topBoxH);
          ctx.strokeStyle = 'rgba(180, 31, 36, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(24 + i * colW + 4, topBoxY, colW - 8, topBoxH);
        }

        renderTexelSplatBufferToCanvas(
          ctx,
          buf,
          destX,
          destY,
          scale,
          settings,
          i === 0 || isSelectedView ? landmarks : undefined,
          losangoMesh,
          i === 0 ? hoverCell : null
        );

        ctx.fillStyle = isSelectedView ? '#a81c22' : '#3a1f1b';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(v.label, 24 + i * colW + colW * 0.5, topBoxY + topBoxH - 3);
      }

      const exprStartY = topBoxY + topBoxH + 8;
      const exprAvailH = H - exprStartY - 56;
      const cardCols = 4;
      const cardRows = 2;
      const gap = 8;
      const cardW = Math.floor((W - 56 - gap * (cardCols - 1)) / cardCols);
      const cardH = Math.max(58, Math.floor((exprAvailH - gap) / cardRows));

      for (let i = 0; i < EXPRESSION_CARDS.length; i++) {
        const ec = EXPRESSION_CARDS[i];
        const c = i % cardCols;
        const r = Math.floor(i / cardCols);
        const cx = 28 + c * (cardW + gap);
        const cy = exprStartY + r * (cardH + gap);
        drawExpressionPortraitCard(
          ctx,
          cx,
          cy,
          cardW,
          cardH,
          ec.id,
          ec.label,
          settings.expression === ec.id,
          settings.showLosangoMesh || settings.vizMode === 'losangoMesh'
        );
      }
    } else {
      const scale = Math.max(2, Math.min(4.2, (H - 108) / GRID_H));
      const destX = Math.floor((W - GRID_W * scale) * 0.5);
      const destY =
        settings.scene === 'urban25d'
          ? Math.floor(H * 0.88 - GRID_H * scale)
          : Math.floor((H - GRID_H * scale) * 0.44);

      this.lastHeroDestX = destX;
      this.lastHeroDestY = destY;
      this.lastHeroScale = scale;

      const activeYaw =
        settings.viewAngle === 'turn360'
          ? (time * 42) % 360
          : settings.yawDeg;
      const { landmarks, losangoMesh } = synthesizePrincessElianaTexels(
        this.buffers[0],
        activeYaw,
        time,
        settings,
        customTexels,
        jointOffsets
      );
      this.lastLandmarks = landmarks;

      renderTexelSplatBufferToCanvas(
        ctx,
        this.buffers[0],
        destX,
        destY,
        scale,
        settings,
        landmarks,
        losangoMesh,
        hoverCell
      );
    }
  }
}
