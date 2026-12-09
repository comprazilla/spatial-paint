import { type AstralCapeShell } from './astralCapeLayer';
import { CLOTH_PALETTES, DEFAULT_CLOTHING_LAYER, type ClothPalette, type TankTopShell } from './clothLayer';
import { clamp, DEFAULT_SKIN_LAYER, gauss, lerp, smoothstep } from './deform';
import type { StudioHair2D } from './hair2d';
import { DEFAULT_HAIR_LAYER, HAIR_PALETTES, type HairShell } from './hairLayer';
import { DEFAULT_FACE_POSE } from './handRig';
import { faceMatchesIsolation } from './meshEngine';
import {
  DEFAULT_MAGE_OUTFIT_LAYER,
  MAGE_OUTFIT_PALETTES,
  type MageOutfitShell,
  type MagePartBuffer,
} from './mageOutfitLayer';
import type { ScalpShell } from './scalpLayer';
import { DEFAULT_SHORTS_LAYER, SHORTS_PALETTES, type ShortsShell } from './shortsLayer';
import type {
  ActionType,
  AstralCapeLayerState,
  CameraBasis,
  ClothingLayerState,
  EyeColorId,
  FacePoseState,
  FaceSideEyeRig,
  HairLayerState,
  IsolationPart,
  MageOutfitLayerState,
  MeshShell,
  PaletteKey,
  SheetSpec,
  ShortsLayerState,
  SkinLayerState,
  SkinStyleId,
  SkinToneId,
  StudioPalette,
} from './types';

export const SHEET_SPECS: SheetSpec[] = [
  { id: 'front', label: '0° Frente', yaw: 0, pitch: 0, dist: 1620, targetY: -116 },
  { id: 'threeq', label: '45° Três-Quartos', yaw: -38, pitch: 0, dist: 1620, targetY: -116 },
  { id: 'profile', label: '90° Perfil', yaw: 90, pitch: 0, dist: 1620, targetY: -116 },
  { id: 'back', label: '180° Costas', yaw: 180, pitch: 0, dist: 1620, targetY: -116 },
  { id: 'top', label: 'Vista de Cima +45°', yaw: -14, pitch: 45, dist: 1580, targetY: -116 },
  { id: 'bottom', label: 'Vista de Baixo -35°', yaw: -26, pitch: -35, dist: 1600, targetY: -116 },
];

export const PALETTES: Record<PaletteKey, StudioPalette> = {
  paper: {
    label: 'Claro',
    pLit: [253, 232, 214],
    pMid: [232, 188, 166],
    pTerm: [204, 130, 118],
    pShd: [142, 94, 110],
    pDeep: [82, 52, 70],
    pBounce: [152, 150, 162],
    lipUp: [152, 66, 78],
    lipLo: [208, 116, 114],
    brow: '#2d1a20',
    lidInk: '#1b0f16',
    sclera: '#fbf8f6',
    iris: ['#0b285c', '#1e74d4', '#72c8ff'],
    ink: '#331f28',
    rim: '#ffffff',
    paper: true,
  },
  fortiche: {
    label: 'Fortiche',
    pLit: [252, 224, 200],
    pMid: [228, 174, 150],
    pTerm: [194, 112, 104],
    pShd: [122, 64, 92],
    pDeep: [54, 24, 48],
    pBounce: [68, 152, 160],
    lipUp: [144, 58, 70],
    lipLo: [204, 104, 104],
    brow: '#281316',
    lidInk: '#14080e',
    sclera: '#f3ece8',
    iris: ['#09224d', '#1c76dc', '#72d2ff'],
    ink: '#220e18',
    rim: '#54ecd8',
    paper: false,
  },
  zaun: {
    label: 'Zaun',
    pLit: [220, 244, 232],
    pMid: [158, 192, 178],
    pTerm: [174, 92, 128],
    pShd: [82, 48, 104],
    pDeep: [38, 18, 58],
    pBounce: [92, 56, 132],
    lipUp: [118, 42, 82],
    lipLo: [184, 82, 122],
    brow: '#180b24',
    lidInk: '#0c0514',
    sclera: '#e2eeec',
    iris: ['#4c1d95', '#c026d3', '#f5d0fe'],
    ink: '#1e0e2e',
    rim: '#f472b6',
    paper: false,
  },
};

export function wrap360(d: number): number {
  return ((d % 360) + 360) % 360;
}

export function shortestDelta(fromD: number, toD: number): number {
  let d = (toD - fromD) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgbStr(c: [number, number, number]): string {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export const SKIN_TONES: Record<
  SkinToneId,
  {
    label: string;
    swatch: string;
    pLit: [number, number, number];
    pMid: [number, number, number];
    pTerm: [number, number, number];
    pShd: [number, number, number];
    pDeep: [number, number, number];
    lipUp: [number, number, number];
    lipLo: [number, number, number];
  }
> = {
  clara: {
    label: 'Clara',
    swatch: '#f8d8c2',
    pLit: [252, 224, 200],
    pMid: [228, 174, 150],
    pTerm: [194, 112, 104],
    pShd: [122, 64, 92],
    pDeep: [54, 24, 48],
    lipUp: [146, 58, 70],
    lipLo: [208, 108, 108],
  },
  dourada: {
    label: 'Dourada',
    swatch: '#e8b98e',
    pLit: [244, 204, 166],
    pMid: [212, 154, 114],
    pTerm: [176, 98, 78],
    pShd: [112, 54, 68],
    pDeep: [52, 22, 36],
    lipUp: [138, 56, 62],
    lipLo: [196, 98, 92],
  },
  oliva: {
    label: 'Oliva',
    swatch: '#cfa17a',
    pLit: [224, 186, 148],
    pMid: [188, 140, 104],
    pTerm: [148, 92, 74],
    pShd: [96, 54, 62],
    pDeep: [44, 22, 34],
    lipUp: [124, 52, 58],
    lipLo: [176, 90, 86],
  },
  bronze: {
    label: 'Bronze',
    swatch: '#a96e4c',
    pLit: [196, 138, 102],
    pMid: [154, 96, 68],
    pTerm: [118, 60, 52],
    pShd: [74, 36, 48],
    pDeep: [34, 14, 26],
    lipUp: [104, 42, 48],
    lipLo: [148, 72, 70],
  },
  ebano: {
    label: 'Ébano',
    swatch: '#6b4230',
    pLit: [144, 94, 72],
    pMid: [104, 62, 48],
    pTerm: [76, 38, 38],
    pShd: [48, 22, 34],
    pDeep: [22, 10, 20],
    lipUp: [82, 32, 40],
    lipLo: [120, 56, 58],
  },
};

export const EYE_IRIS_COLORS: Record<
  EyeColorId,
  { label: string; swatch: string; iris: [string, string, string] }
> = {
  safira: { label: 'Safira', swatch: '#1c76dc', iris: ['#09224d', '#1c76dc', '#72d2ff'] },
  esmeralda: { label: 'Esmeralda', swatch: '#10996d', iris: ['#063128', '#10996d', '#6ee7b7'] },
  ambar: { label: 'Âmbar', swatch: '#d97706', iris: ['#451a03', '#c96f10', '#fcd34d'] },
  violeta: { label: 'Violeta', swatch: '#8b5cf6', iris: ['#2e1065', '#7c3aed', '#d8b4fe'] },
  castanho: { label: 'Castanho', swatch: '#783f1d', iris: ['#261208', '#6b3618', '#c68b59'] },
};

export function resolveLayeredPalette(basePal: StudioPalette, skin: SkinLayerState): StudioPalette {
  const tone = SKIN_TONES[skin.skinTone] || SKIN_TONES.clara;
  const eye = EYE_IRIS_COLORS[skin.eyeColor] || EYE_IRIS_COLORS.safira;
  // Blend custom skin tone with scene lighting mood (Zaun keeps subtle neon tint, Claro lifts shadows softly)
  if (basePal.label === 'Zaun') {
    return {
      ...basePal,
      pLit: mixRgb(tone.pLit, basePal.pLit, 0.34),
      pMid: mixRgb(tone.pMid, basePal.pMid, 0.36),
      pTerm: mixRgb(tone.pTerm, basePal.pTerm, 0.38),
      pShd: mixRgb(tone.pShd, basePal.pShd, 0.45),
      pDeep: mixRgb(tone.pDeep, basePal.pDeep, 0.45),
      lipUp: mixRgb(tone.lipUp, basePal.lipUp, 0.35),
      lipLo: mixRgb(tone.lipLo, basePal.lipLo, 0.35),
      iris: eye.iris,
    };
  }
  if (basePal.paper) {
    return {
      ...basePal,
      pLit: mixRgb(tone.pLit, [255, 245, 236], 0.14),
      pMid: mixRgb(tone.pMid, [242, 212, 196], 0.12),
      pTerm: tone.pTerm,
      pShd: mixRgb(tone.pShd, [156, 118, 128], 0.18),
      pDeep: mixRgb(tone.pDeep, [96, 66, 80], 0.2),
      lipUp: tone.lipUp,
      lipLo: tone.lipLo,
      iris: eye.iris,
    };
  }
  return {
    ...basePal,
    pLit: tone.pLit,
    pMid: tone.pMid,
    pTerm: tone.pTerm,
    pShd: tone.pShd,
    pDeep: tone.pDeep,
    lipUp: tone.lipUp,
    lipLo: tone.lipLo,
    iris: eye.iris,
  };
}

export interface FaceArtProfile {
  id: string;
  skinLit?: [number, number, number];
  skinMid?: [number, number, number];
  skinShd?: [number, number, number];
  lipUp?: [number, number, number];
  lipLo?: [number, number, number];
  browColor?: string;
  browStyle?: 'default' | 'straightAngled';
  browThicknessMult?: number;
  browDropY?: number;
  iris?: [string, string, string];
  crispPortraitNose?: boolean;
  suppressDefaultBlush?: boolean;
  naturalPortraitLips?: boolean;
  wingedAlmondLiner?: boolean;
  exactSurfaceBrow?: boolean;
  singleSourceLips?: boolean;
}

export function applyFaceArtProfileToPalette(
  pal: StudioPalette,
  profile?: FaceArtProfile | null
): StudioPalette {
  if (!profile) return pal;
  return {
    ...pal,
    pLit: profile.skinLit ?? pal.pLit,
    pMid: profile.skinMid ?? pal.pMid,
    pShd: profile.skinShd ?? pal.pShd,
    lipUp: profile.lipUp ?? pal.lipUp,
    lipLo: profile.lipLo ?? pal.lipLo,
    brow: profile.browColor ?? pal.brow,
    iris: profile.iris ?? pal.iris,
  };
}

export interface RenderOptions {
  paletteKey: PaletteKey;
  lightAngleDeg: number;
  showInk: boolean;
  showRim: boolean;
  smoothSkin: boolean;
  skinLayer?: SkinLayerState;
  faceArtProfile?: FaceArtProfile | null;
  facePaintCanvas?: HTMLCanvasElement | null;
  facePaintVersion?: number;
  cloth?: TankTopShell | null;
  clothState?: ClothingLayerState;
  shorts?: ShortsShell | null;
  shortsState?: ShortsLayerState;
  cape?: AstralCapeShell | null;
  capeState?: AstralCapeLayerState;
  mageOutfit?: MageOutfitShell | null;
  mageOutfitState?: MageOutfitLayerState;
  hair?: HairShell | null;
  hair2d?: StudioHair2D | null;
  hairState?: HairLayerState;
  scalp?: ScalpShell | null;
  hairOnlyView?: boolean;
  action?: ActionType;
  animTime?: number;
  showQuadsOverlay: boolean;
  showRebuildOverlay: boolean;
  showRedesenhoGLB: boolean;
  showRigSkeleton?: boolean;
  facePose?: FacePoseState;
  autoBlinkAmount?: number;
  headOnly?: boolean;
  isolationPart?: IsolationPart;
  dpr: number;
}

export class StudioRenderer2D {
  private offMask: HTMLCanvasElement;
  private offShade: HTMLCanvasElement;
  private offComp: HTMLCanvasElement;
  private offRim: HTMLCanvasElement;
  private offInk: HTMLCanvasElement;
  private vNdotL: Float32Array = new Float32Array(0);
  private vNcz: Float32Array = new Float32Array(0);
  private clothNdotL: Float32Array = new Float32Array(0);
  private clothNcz: Float32Array = new Float32Array(0);
  private shortsNdotL: Float32Array = new Float32Array(0);
  private shortsNcz: Float32Array = new Float32Array(0);
  private hairNdotL: Float32Array = new Float32Array(0);
  private hairNcz: Float32Array = new Float32Array(0);
  private scalpNdotL: Float32Array = new Float32Array(0);
  private scalpNcz: Float32Array = new Float32Array(0);
  private magePartCache: Record<
    string,
    { px: Float32Array; py: Float32Array; pz: Float32Array; ndotl: Float32Array }
  > = {};

  constructor() {
    this.offMask = document.createElement('canvas');
    this.offShade = document.createElement('canvas');
    this.offComp = document.createElement('canvas');
    this.offRim = document.createElement('canvas');
    this.offInk = document.createElement('canvas');
  }

  private ensureOffscreenSize(w: number, h: number, dpr: number) {
    const pw = Math.max(1, Math.ceil(w * dpr));
    const ph = Math.max(1, Math.ceil(h * dpr));
    const list = [this.offMask, this.offShade, this.offComp, this.offRim, this.offInk];
    for (let i = 0; i < list.length; i++) {
      if (list[i].width !== pw || list[i].height !== ph) {
        list[i].width = pw;
        list[i].height = ph;
      }
    }
    return { pw, ph };
  }

  private resetOffCtx(g: CanvasRenderingContext2D, pw: number, ph: number, dpr: number) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.filter = 'none';
    g.clearRect(0, 0, pw, ph);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private makeCameraBasis(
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
  ): CameraBasis {
    const yr = (yawDeg * Math.PI) / 180;
    const pr = (pitchDeg * Math.PI) / 180;
    const cp = Math.cos(pr);
    const sp = Math.sin(pr);
    const cy = Math.cos(yr);
    const sy = Math.sin(yr);

    const fz: [number, number, number] = [sy * cp, sp, cy * cp];
    const rx: [number, number, number] = [cy, 0, -sy];
    const uy: [number, number, number] = [-sy * sp, cp, -cy * sp];
    const eye: [number, number, number] = [
      targetX + fz[0] * dist,
      targetY + fz[1] * dist,
      targetZ + fz[2] * dist,
    ];

    const aspect = vw / Math.max(1, vh);
    const effDist = dist * (aspect < 0.72 ? 0.72 / aspect : 1.0);
    const focal = (vh * 0.5) / Math.tan((15.5 * Math.PI) / 180);

    return {
      rx,
      uy,
      fz,
      eye,
      dist: effDist,
      focal,
      targetX,
      targetY,
      targetZ,
      cx: vw * 0.5 + ox,
      cy: vh * 0.5 + oy,
    };
  }

  private projectPt(
    cam: CameraBasis,
    x: number,
    y: number,
    z: number
  ): [number, number, number, number] {
    const dx = x - cam.targetX;
    const dy = y - cam.targetY;
    const dz = z - cam.targetZ;
    const xc = dx * cam.rx[0] + dy * cam.rx[1] + dz * cam.rx[2];
    const yc = dx * cam.uy[0] + dy * cam.uy[1] + dz * cam.uy[2];
    const zc = dx * cam.fz[0] + dy * cam.fz[1] + dz * cam.fz[2];
    const sc = cam.focal / Math.max(24, cam.dist - zc);
    return [cam.cx + xc * sc, cam.cy - yc * sc, zc, sc];
  }

  private projectShell(shell: MeshShell, cam: CameraBasis) {
    const V = shell.verts.length;
    const px = shell.px;
    const py = shell.py;
    const pz = shell.pz;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const tx = cam.targetX;
    const ty = cam.targetY;
    const tz = cam.targetZ;
    const dist = cam.dist;
    const focal = cam.focal;
    const cx = cam.cx;
    const cy = cam.cy;

    for (let i = 0; i < V; i++) {
      const v = shell.verts[i];
      const dx = v.x - tx;
      const dy = v.y - ty;
      const dz = v.z - tz;
      const xc = dx * rx0 + dy * rx1 + dz * rx2;
      const yc = dx * uy0 + dy * uy1 + dz * uy2;
      const zc = dx * fz0 + dy * fz1 + dz * fz2;
      const sc = focal / Math.max(24, dist - zc);
      px[i] = cx + xc * sc;
      py[i] = cy - yc * sc;
      pz[i] = zc;
    }
  }

  private projectCloth(
    cloth: { verts: Array<{ x: number; y: number; z: number }>; px: Float32Array; py: Float32Array; pz: Float32Array },
    cam: CameraBasis
  ) {
    const V = cloth.verts.length;
    const px = cloth.px;
    const py = cloth.py;
    const pz = cloth.pz;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const tx = cam.targetX;
    const ty = cam.targetY;
    const tz = cam.targetZ;
    const dist = cam.dist;
    const focal = cam.focal;
    const cx = cam.cx;
    const cy = cam.cy;

    for (let i = 0; i < V; i++) {
      const v = cloth.verts[i];
      const dx = v.x - tx;
      const dy = v.y - ty;
      const dz = v.z - tz;
      const xc = dx * rx0 + dy * rx1 + dz * rx2;
      const yc = dx * uy0 + dy * uy1 + dz * uy2;
      const zc = dx * fz0 + dy * fz1 + dz * fz2;
      const sc = focal / Math.max(24, dist - zc);
      px[i] = cx + xc * sc;
      py[i] = cy - yc * sc;
      pz[i] = zc;
    }
  }

  private projectAndLightMagePart(
    part: MagePartBuffer,
    cam: CameraBasis,
    lightVec: [number, number, number]
  ) {
    const V = part.vertCount;
    let c = this.magePartCache[part.name];
    if (!c || c.px.length < V) {
      c = {
        px: new Float32Array(V),
        py: new Float32Array(V),
        pz: new Float32Array(V),
        ndotl: new Float32Array(V),
      };
      this.magePartCache[part.name] = c;
    }
    const pos = part.pos;
    const norms = part.norms;
    const px = c.px;
    const py = c.py;
    const pz = c.pz;
    const ndotl = c.ndotl;
    const rx0 = cam.rx[0], rx1 = cam.rx[1], rx2 = cam.rx[2];
    const uy0 = cam.uy[0], uy1 = cam.uy[1], uy2 = cam.uy[2];
    const fz0 = cam.fz[0], fz1 = cam.fz[1], fz2 = cam.fz[2];
    const tx = cam.targetX, ty = cam.targetY, tz = cam.targetZ;
    const dist = cam.dist, focal = cam.focal, cx = cam.cx, cy = cam.cy;
    const lx = lightVec[0], ly = lightVec[1], lz = lightVec[2];

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const dx = pos[i3] - tx;
      const dy = pos[i3 + 1] - ty;
      const dz = pos[i3 + 2] - tz;
      const xc = dx * rx0 + dy * rx1 + dz * rx2;
      const yc = dx * uy0 + dy * uy1 + dz * uy2;
      const zc = dx * fz0 + dy * fz1 + dz * fz2;
      const sc = focal / Math.max(24, dist - zc);
      px[i] = cx + xc * sc;
      py[i] = cy - yc * sc;
      pz[i] = zc;
      ndotl[i] = norms[i3] * lx + norms[i3 + 1] * ly + norms[i3 + 2] * lz;
    }
    return c;
  }

  private computeShortsLighting(
    shorts: ShortsShell,
    cam: CameraBasis,
    lightVec: [number, number, number]
  ) {
    const V = shorts.verts.length;
    if (this.shortsNdotL.length < V) {
      this.shortsNdotL = new Float32Array(V);
      this.shortsNcz = new Float32Array(V);
    }
    const vn = shorts.vNorms;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const lx = lightVec[0];
    const ly = lightVec[1];
    const lz = lightVec[2];

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const nx = vn[i3];
      const ny = vn[i3 + 1];
      const nz = vn[i3 + 2];
      const ncx = nx * rx0 + ny * rx1 + nz * rx2;
      const ncy = nx * uy0 + ny * uy1 + nz * uy2;
      const ncz = nx * fz0 + ny * fz1 + nz * fz2;
      this.shortsNdotL[i] = ncx * lx + ncy * ly + ncz * lz;
      this.shortsNcz[i] = ncz;
    }
  }

  private computeHairLighting(
    hair: HairShell,
    cam: CameraBasis,
    lightVec: [number, number, number]
  ) {
    const V = hair.verts.length;
    if (this.hairNdotL.length < V) {
      this.hairNdotL = new Float32Array(V);
      this.hairNcz = new Float32Array(V);
    }
    const vn = hair.vNorms;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const lx = lightVec[0];
    const ly = lightVec[1];
    const lz = lightVec[2];

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const nx = vn[i3];
      const ny = vn[i3 + 1];
      const nz = vn[i3 + 2];
      const ncx = nx * rx0 + ny * rx1 + nz * rx2;
      const ncy = nx * uy0 + ny * uy1 + nz * uy2;
      const ncz = nx * fz0 + ny * fz1 + nz * fz2;
      this.hairNdotL[i] = ncx * lx + ncy * ly + ncz * lz;
      this.hairNcz[i] = ncz;
    }
  }

  private computeScalpLighting(
    scalp: ScalpShell,
    cam: CameraBasis,
    lightVec: [number, number, number]
  ) {
    const V = scalp.verts.length;
    if (this.scalpNdotL.length < V) {
      this.scalpNdotL = new Float32Array(V);
      this.scalpNcz = new Float32Array(V);
    }
    const vn = scalp.vNorms;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const lx = lightVec[0];
    const ly = lightVec[1];
    const lz = lightVec[2];

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const nx = vn[i3];
      const ny = vn[i3 + 1];
      const nz = vn[i3 + 2];
      const ncx = nx * rx0 + ny * rx1 + nz * rx2;
      const ncy = nx * uy0 + ny * uy1 + nz * uy2;
      const ncz = nx * fz0 + ny * fz1 + nz * fz2;
      this.scalpNdotL[i] = ncx * lx + ncy * ly + ncz * lz;
      this.scalpNcz[i] = ncz;
    }
  }

  private computeClothLighting(
    cloth: TankTopShell,
    cam: CameraBasis,
    lightVec: [number, number, number]
  ) {
    const V = cloth.verts.length;
    if (this.clothNdotL.length < V) {
      this.clothNdotL = new Float32Array(V);
      this.clothNcz = new Float32Array(V);
    }
    const vn = cloth.vNorms;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const lx = lightVec[0];
    const ly = lightVec[1];
    const lz = lightVec[2];

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const nx = vn[i3];
      const ny = vn[i3 + 1];
      const nz = vn[i3 + 2];
      const ncx = nx * rx0 + ny * rx1 + nz * rx2;
      const ncy = nx * uy0 + ny * uy1 + nz * uy2;
      const ncz = nx * fz0 + ny * fz1 + nz * fz2;
      this.clothNdotL[i] = ncx * lx + ncy * ly + ncz * lz;
      this.clothNcz[i] = ncz;
    }
  }

  private getKeyLightVec(lightAngleDeg: number): [number, number, number] {
    const rad = (lightAngleDeg * Math.PI) / 180;
    const lx = Math.sin(rad) * 0.85;
    const ly = 0.42;
    const lz = Math.cos(rad) * 0.72;
    const l = Math.hypot(lx, ly, lz) || 1;
    return [lx / l, ly / l, lz / l];
  }

  private computeVertexLighting(
    shell: MeshShell,
    cam: CameraBasis,
    lightVec: [number, number, number],
    skinStyle: SkinStyleId,
    headYawRad: number
  ) {
    const V = shell.verts.length;
    if (this.vNdotL.length < V) {
      this.vNdotL = new Float32Array(V);
      this.vNcz = new Float32Array(V);
    }
    const vn = shell.vNorms;
    const verts = shell.verts;
    const armSide = shell.rig.armSide;
    const rx0 = cam.rx[0];
    const rx1 = cam.rx[1];
    const rx2 = cam.rx[2];
    const uy0 = cam.uy[0];
    const uy1 = cam.uy[1];
    const uy2 = cam.uy[2];
    const fz0 = cam.fz[0];
    const fz1 = cam.fz[1];
    const fz2 = cam.fz[2];
    const lx = lightVec[0];
    const ly = lightVec[1];
    const lz = lightVec[2];

    // Studio Normal Transfer strength (blends raw head normals toward a smooth anatomical head ellipsoid
    // so anime & smooth skin shadows glide seamlessly across forehead, cheeks, and jawline without polygon bumps!)
    const headTransfer = skinStyle === 'anime' ? 0.76 : skinStyle === 'humana' ? 0.28 : 0.16;
    const cosY = Math.cos(-headYawRad);
    const sinY = Math.sin(-headYawRad);
    const cosYf = Math.cos(headYawRad);
    const sinYf = Math.sin(headYawRad);

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      let nx = vn[i3];
      let ny = vn[i3 + 1];
      let nz = vn[i3 + 2];

      const v = verts[i];
      if (armSide[i] === 0 && v.y >= 98) {
        const mask = smoothstep(98, 108, v.y);
        // Local un-yawed head coordinates relative to anatomical head center (0, 128, -2)
        const dx = v.x;
        const dy = v.y - 128.0;
        const dz = v.z + 2.0;
        const lxH = dx * cosY + dz * sinY;
        const lzH = -dx * sinY + dz * cosY;

        // Smooth anatomical head ellipsoid normal (radii 24, 34, 28)
        const ex = lxH / (24.0 * 24.0);
        const ey = dy / (34.0 * 34.0);
        const ez = lzH / (28.0 * 28.0);
        const el = Math.hypot(ex, ey, ez) || 1;
        const snxL = ex / el;
        const sny = ey / el;
        const snzL = ez / el;

        // Rotate smoothed normal back into world head yaw
        const snx = snxL * cosYf + snzL * sinYf;
        const snz = -snxL * sinYf + snzL * cosYf;

        // Keep slightly more real sculpted relief on ears and nose tip in Humana/Fortiche
        const ax = Math.abs(lxH);
        const isEar = ax > 23.5 && v.y > 119 && v.y < 146 && lzH < 4;
        const blend = headTransfer * mask * (isEar ? 0.35 : 1.0);
        nx = nx * (1 - blend) + snx * blend;
        ny = ny * (1 - blend) + sny * blend;
        nz = nz * (1 - blend) + snz * blend;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
      }

      const ncx = nx * rx0 + ny * rx1 + nz * rx2;
      const ncy = nx * uy0 + ny * uy1 + nz * uy2;
      const ncz = nx * fz0 + ny * fz1 + nz * fz2;
      this.vNdotL[i] = ncx * lx + ncy * ly + ncz * lz;
      this.vNcz[i] = ncz;
    }
  }

  private evalSkinRgbAtL(
    ndotl: number,
    ncz: number,
    cav: number,
    lipTag: number,
    nailTag: number,
    blush: number,
    orbAmt: number,
    bucAmt: number,
    earAmt: number,
    pal: StudioPalette,
    skinStyle: SkinStyleId
  ): [number, number, number] {
    // Note: Lips are painted cleanly as smooth Bezier curves in drawMouth (avoiding jagged per-triangle lip edges!)

    // Anatomical fingernail & toenail plate (2) & cuticle/nail-bed cavity rim (1)
    if (nailTag === 2) {
      const nailLit = mixRgb(pal.pLit, [252, 232, 232], 0.52);
      const nailMid = mixRgb(pal.pMid, [236, 186, 188], 0.48);
      const nailShd = mixRgb(pal.pTerm, [176, 122, 134], 0.42);
      const t = clamp((ndotl + 0.35) / 1.35, 0, 1);
      let nCol = t > 0.45 ? mixRgb(nailMid, nailLit, (t - 0.45) / 0.55) : mixRgb(nailShd, nailMid, t / 0.45);
      // Subtle glossy nail-plate specular highlight
      if (ndotl > 0.56) {
        nCol = mixRgb(nCol, [255, 252, 250], clamp((ndotl - 0.56) * 0.95, 0, 0.42));
      }
      return nCol;
    }

    let col: [number, number, number];
    if (skinStyle === 'anime') {
      const celLit = mixRgb(pal.pMid, pal.pLit, 0.84);
      const celShd = mixRgb(pal.pTerm, pal.pMid, 0.46);
      const celDeep = mixRgb(pal.pShd, pal.pTerm, 0.45);
      if (ndotl >= 0.04) {
        col = mixRgb(celShd, celLit, smoothstep(0.04, 0.16, ndotl));
      } else if (ndotl >= -0.45) {
        col = celShd;
      } else {
        col = mixRgb(celDeep, celShd, smoothstep(-0.62, -0.42, ndotl));
      }
    } else if (skinStyle === 'humana') {
      const wrap = clamp((ndotl + 0.55) / 1.55, 0, 1);
      if (wrap >= 0.55) {
        col = mixRgb(pal.pMid, pal.pLit, (wrap - 0.55) / 0.45);
      } else if (wrap >= 0.25) {
        col = mixRgb(mixRgb(pal.pTerm, pal.pMid, 0.35), pal.pMid, (wrap - 0.25) / 0.3);
      } else {
        col = mixRgb(
          mixRgb(pal.pShd, pal.pTerm, 0.3),
          mixRgb(pal.pTerm, pal.pMid, 0.35),
          wrap / 0.25
        );
      }
    } else {
      if (ndotl >= 0.24) col = mixRgb(pal.pMid, pal.pLit, (ndotl - 0.24) / 0.76);
      else if (ndotl >= -0.06) col = mixRgb(pal.pTerm, pal.pMid, (ndotl + 0.06) / 0.3);
      else if (ndotl >= -0.42) col = mixRgb(pal.pShd, pal.pTerm, (ndotl + 0.42) / 0.36);
      else col = mixRgb(pal.pDeep, pal.pShd, (ndotl + 1.0) / 0.58);
    }

    if (nailTag === 1) {
      col = mixRgb(col, pal.pShd, skinStyle === 'anime' ? 0.24 : 0.42);
    }

    if (cav > 0.04) {
      const cavMult = skinStyle === 'anime' ? 0.1 : skinStyle === 'humana' ? 0.17 : pal.paper ? 0.24 : 0.3;
      col = mixRgb(col, pal.pShd, cav * cavMult);
    }

    if (lipTag === 3) {
      const lidAmt = skinStyle === 'anime' ? 0.14 : skinStyle === 'humana' ? 0.22 : pal.paper ? 0.32 : 0.42;
      col = mixRgb(col, pal.pShd, lidAmt);
    } else {
      if (blush > 0.015) {
        const blushRgb: [number, number, number] =
          skinStyle === 'anime' ? [246, 126, 138] : [212, 86, 88];
        col = mixRgb(col, blushRgb, clamp(blush, 0, 0.34));
      }
      if (orbAmt > 0.01) {
        col = mixRgb(col, pal.pShd, orbAmt);
      }
      if (bucAmt > 0.01) {
        col = mixRgb(col, pal.pTerm, bucAmt);
      }
      if (earAmt > 0.01) {
        col = mixRgb(col, pal.pShd, earAmt);
      }
    }

    if (!pal.paper && pal.pBounce && ncz < 0.48 && ndotl < 0.08) {
      const bScale = skinStyle === 'anime' ? 0.16 : skinStyle === 'humana' ? 0.2 : 0.3;
      const bw = smoothstep(0.48, 0.04, ncz) * smoothstep(0.08, -0.42, ndotl) * bScale;
      col = mixRgb(col, pal.pBounce, bw);
    }
    return col;
  }

  /**
   * Renders a single triangle with EXACT analytical per-pixel 2D linear-gradient shading
   * computed from its 3 smooth vertex N·L values, eliminating polygonal shadow staircasing.
   */
  private drawSmoothShadedTriangle(
    sCtx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    L0: number,
    L1: number,
    L2: number,
    nczAvg: number,
    cav: number,
    lipTag: number,
    nailTag: number,
    blush: number,
    orbAmt: number,
    bucAmt: number,
    earAmt: number,
    pal: StudioPalette,
    skinStyle: SkinStyleId
  ) {
    // Expand triangle screen vertices outward by 0.55px from centroid so adjacent faces seal seamlessly
    // with their exact continuous gradient (ZERO spiderweb wireframe cracks & no stroke halo!)
    const tcx = (x0 + x1 + x2) / 3;
    const tcy = (y0 + y1 + y2) / 3;
    const pad = 0.55;
    const v0x = x0 - tcx;
    const v0y = y0 - tcy;
    const l0 = Math.hypot(v0x, v0y) || 1;
    const v1x = x1 - tcx;
    const v1y = y1 - tcy;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const v2x = x2 - tcx;
    const v2y = y2 - tcy;
    const l2 = Math.hypot(v2x, v2y) || 1;

    sCtx.beginPath();
    sCtx.moveTo(x0 + (v0x / l0) * pad, y0 + (v0y / l0) * pad);
    sCtx.lineTo(x1 + (v1x / l1) * pad, y1 + (v1y / l1) * pad);
    sCtx.lineTo(x2 + (v2x / l2) * pad, y2 + (v2y / l2) * pad);
    sCtx.closePath();

    const Lmin = Math.min(L0, L1, L2);
    const Lmax = Math.max(L0, L1, L2);
    const dL = Lmax - Lmin;

    const dx1 = x1 - x0;
    const dy1 = y1 - y0;
    const dx2 = x2 - x0;
    const dy2 = y2 - y0;
    const det = dx1 * dy2 - dx2 * dy1;

    if (dL > 0.02 && Math.abs(det) > 0.9) {
      const a = ((L1 - L0) * dy2 - (L2 - L0) * dy1) / det;
      const b = (dx1 * (L2 - L0) - dx2 * (L1 - L0)) / det;
      const g2 = a * a + b * b;

      if (g2 > 1e-10) {
        let sx = x0;
        let sy = y0;
        if (L1 <= L0 && L1 <= L2) {
          sx = x1;
          sy = y1;
        } else if (L2 <= L0 && L2 <= L1) {
          sx = x2;
          sy = y2;
        }
        const scale = dL / g2;
        const ex = sx + a * scale;
        const ey = sy + b * scale;

        if (Number.isFinite(ex) && Number.isFinite(ey) && Math.hypot(ex - sx, ey - sy) > 0.35) {
          const grad = sCtx.createLinearGradient(sx, sy, ex, ey);
          const col0 = rgbStr(
            this.evalSkinRgbAtL(Lmin, nczAvg, cav, lipTag, nailTag, blush, orbAmt, bucAmt, earAmt, pal, skinStyle)
          );
          const col1 = rgbStr(
            this.evalSkinRgbAtL(Lmax, nczAvg, cav, lipTag, nailTag, blush, orbAmt, bucAmt, earAmt, pal, skinStyle)
          );
          grad.addColorStop(0, col0);

          // Place exact intermediate color stops on style terminator breakpoints strictly inside (Lmin, Lmax)
          const stops =
            skinStyle === 'anime'
              ? [-0.45, 0.04, 0.16]
              : skinStyle === 'humana'
              ? [-0.16, 0.3]
              : [-0.42, -0.06, 0.24];
          for (let s = 0; s < stops.length; s++) {
            const Ls = stops[s];
            if (Ls > Lmin + 0.004 && Ls < Lmax - 0.004) {
              const t = clamp((Ls - Lmin) / dL, 0.01, 0.99);
              grad.addColorStop(
                t,
                rgbStr(
                  this.evalSkinRgbAtL(Ls, nczAvg, cav, lipTag, nailTag, blush, orbAmt, bucAmt, earAmt, pal, skinStyle)
                )
              );
            }
          }
          grad.addColorStop(1, col1);

          sCtx.fillStyle = grad;
          sCtx.fill();
          return;
        }
      }
    }

    const Lavg = (L0 + L1 + L2) / 3;
    const flatCol = rgbStr(
      this.evalSkinRgbAtL(Lavg, nczAvg, cav, lipTag, nailTag, blush, orbAmt, bucAmt, earAmt, pal, skinStyle)
    );
    sCtx.fillStyle = flatCol;
    sCtx.fill();
  }

  private evalClothRgbAtL(
    ndotl: number,
    ncz: number,
    isTrim: boolean,
    isBackface: boolean,
    clothPal: ClothPalette,
    scenePal: StudioPalette,
    skinStyle: SkinStyleId
  ): [number, number, number] {
    if (isBackface) {
      // Shadowed interior side of the floating hem, neckline & armholes
      const backWrap = clamp((-ndotl + 0.5) / 1.5, 0, 1);
      return mixRgb(clothPal.inner, clothPal.deep, 0.25 + backWrap * 0.4);
    }

    let col: [number, number, number];
    if (skinStyle === 'anime') {
      if (ndotl >= 0.14) {
        col = mixRgb(clothPal.mid, clothPal.lit, smoothstep(0.14, 0.45, ndotl));
      } else if (ndotl >= -0.24) {
        col = mixRgb(clothPal.shd, clothPal.mid, smoothstep(-0.24, 0.08, ndotl));
      } else {
        col = mixRgb(clothPal.deep, clothPal.shd, smoothstep(-0.62, -0.22, ndotl));
      }
    } else {
      // Soft matte cotton/linen wrap-lighting that brings out lightweight vertical pleats naturally
      const wrap = clamp((ndotl + 0.46) / 1.46, 0, 1);
      if (wrap >= 0.62) {
        col = mixRgb(clothPal.mid, clothPal.lit, (wrap - 0.62) / 0.38);
      } else if (wrap >= 0.28) {
        col = mixRgb(clothPal.shd, clothPal.mid, (wrap - 0.28) / 0.34);
      } else {
        col = mixRgb(clothPal.deep, clothPal.shd, wrap / 0.28);
      }
    }

    // Subtle soft cotton sheen along grazing sunlit folds
    if (ncz < 0.42 && ndotl > -0.08) {
      const sheen = smoothstep(0.42, 0.06, ncz) * smoothstep(-0.08, 0.55, ndotl) * 0.14;
      col = mixRgb(col, clothPal.lit, sheen);
    }

    // Gentle rib-trim stitched hem/neckline/strap tint
    if (isTrim) {
      col = mixRgb(col, clothPal.trim, 0.18);
    }

    // Scene ambient bounce harmony (subtle cool bounce on dark studio palettes)
    if (!scenePal.paper && scenePal.pBounce && ncz < 0.46 && ndotl < 0.06) {
      const bw = smoothstep(0.46, 0.04, ncz) * smoothstep(0.06, -0.45, ndotl) * 0.22;
      col = mixRgb(col, scenePal.pBounce, bw);
    }
    return col;
  }

  private drawSmoothClothTriangle(
    sCtx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    L0: number,
    L1: number,
    L2: number,
    nczAvg: number,
    isTrim: boolean,
    isBackface: boolean,
    clothPal: ClothPalette,
    scenePal: StudioPalette,
    skinStyle: SkinStyleId
  ) {
    const tcx = (x0 + x1 + x2) / 3;
    const tcy = (y0 + y1 + y2) / 3;
    const pad = 0.55;
    const v0x = x0 - tcx;
    const v0y = y0 - tcy;
    const l0 = Math.hypot(v0x, v0y) || 1;
    const v1x = x1 - tcx;
    const v1y = y1 - tcy;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const v2x = x2 - tcx;
    const v2y = y2 - tcy;
    const l2 = Math.hypot(v2x, v2y) || 1;

    sCtx.beginPath();
    sCtx.moveTo(x0 + (v0x / l0) * pad, y0 + (v0y / l0) * pad);
    sCtx.lineTo(x1 + (v1x / l1) * pad, y1 + (v1y / l1) * pad);
    sCtx.lineTo(x2 + (v2x / l2) * pad, y2 + (v2y / l2) * pad);
    sCtx.closePath();

    if (isBackface) {
      const Lavg = (L0 + L1 + L2) / 3;
      sCtx.fillStyle = rgbStr(
        this.evalClothRgbAtL(Lavg, nczAvg, isTrim, true, clothPal, scenePal, skinStyle)
      );
      sCtx.fill();
      return;
    }

    const Lmin = Math.min(L0, L1, L2);
    const Lmax = Math.max(L0, L1, L2);
    const dL = Lmax - Lmin;

    const dx1 = x1 - x0;
    const dy1 = y1 - y0;
    const dx2 = x2 - x0;
    const dy2 = y2 - y0;
    const det = dx1 * dy2 - dx2 * dy1;

    if (dL > 0.018 && Math.abs(det) > 0.9) {
      const a = ((L1 - L0) * dy2 - (L2 - L0) * dy1) / det;
      const b = (dx1 * (L2 - L0) - dx2 * (L1 - L0)) / det;
      const g2 = a * a + b * b;

      if (g2 > 1e-10) {
        let sx = x0;
        let sy = y0;
        if (L1 <= L0 && L1 <= L2) {
          sx = x1;
          sy = y1;
        } else if (L2 <= L0 && L2 <= L1) {
          sx = x2;
          sy = y2;
        }
        const scale = dL / g2;
        const ex = sx + a * scale;
        const ey = sy + b * scale;

        if (Number.isFinite(ex) && Number.isFinite(ey) && Math.hypot(ex - sx, ey - sy) > 0.35) {
          const grad = sCtx.createLinearGradient(sx, sy, ex, ey);
          grad.addColorStop(
            0,
            rgbStr(this.evalClothRgbAtL(Lmin, nczAvg, isTrim, false, clothPal, scenePal, skinStyle))
          );
          const midStops = skinStyle === 'anime' ? [-0.24, 0.14] : [-0.05, 0.44];
          for (let s = 0; s < midStops.length; s++) {
            const Ls = midStops[s];
            if (Ls > Lmin + 0.004 && Ls < Lmax - 0.004) {
              const t = clamp((Ls - Lmin) / dL, 0.01, 0.99);
              grad.addColorStop(
                t,
                rgbStr(this.evalClothRgbAtL(Ls, nczAvg, isTrim, false, clothPal, scenePal, skinStyle))
              );
            }
          }
          grad.addColorStop(
            1,
            rgbStr(this.evalClothRgbAtL(Lmax, nczAvg, isTrim, false, clothPal, scenePal, skinStyle))
          );
          sCtx.fillStyle = grad;
          sCtx.fill();
          return;
        }
      }
    }

    const Lavg = (L0 + L1 + L2) / 3;
    sCtx.fillStyle = rgbStr(
      this.evalClothRgbAtL(Lavg, nczAvg, isTrim, false, clothPal, scenePal, skinStyle)
    );
    sCtx.fill();
  }

  private getFaceTintModifiers(
    shell: MeshShell,
    fi: number,
    pal: StudioPalette,
    smileAmt: number,
    skinStyle: SkinStyleId,
    lipTag: number
  ): [number, number, number, number] {
    if (lipTag !== 0) return [0, 0, 0, 0];
    const f3 = fi * 3;
    const cy = shell.fCenters[f3 + 1];
    if (cy <= 100 || cy >= 146) return [0, 0, 0, 0];

    const cz = shell.fCenters[f3 + 2];
    const ax = Math.abs(shell.fCenters[f3]);
    let blush = 0;
    let orbAmt = 0;
    let bucAmt = 0;
    let earAmt = 0;

    // Anime uses a smooth radial-gradient 2D cheek blush instead of per-polygon face blush
    if (skinStyle !== 'anime' && cz > 12 && ax < 25 && cy > 114 && cy < 133) {
      const cheekBase = skinStyle === 'humana' ? 0.14 : 0.18;
      const cheekBlush =
        gauss(ax, 15.5, 7.2) *
        gauss(cy, 123.0, 5.2) *
        smoothstep(12, 20, cz) *
        (cheekBase + smileAmt * 0.15);
      const noseTipBlush =
        gauss(ax, 0, 4.2) * gauss(cy, 120.5, 3.2) * smoothstep(23, 30, cz) * 0.18;
      blush = Math.max(cheekBlush, noseTipBlush);
    }

    if (skinStyle !== 'anime' && cz > 14 && ax > 5.5 && ax < 22 && cy > 132 && cy < 142) {
      const orb = gauss(ax, 14.2, 5.4) * gauss(cy, 137.4, 2.8) * smoothstep(14, 20, cz);
      if (orb > 0.03) {
        orbAmt = orb * (skinStyle === 'humana' ? 0.14 : pal.paper ? 0.22 : 0.32);
      }
    }

    if (skinStyle === 'fortiche' && cz > 2 && ax > 14 && ax < 24 && cy > 110 && cy < 121) {
      const buc = gauss(ax, 18.2, 4.4) * gauss(cy, 115.5, 4.4) * smoothstep(2, 12, cz);
      if (buc > 0.03) {
        bucAmt = buc * 0.22;
      }
    }

    // Subtle ear concha warmth/depth (works cleanly with sculpted ear concha!)
    if (ax > 23.5 && cz < 2 && cz > -16 && cy > 121 && cy < 141) {
      const earBowl = gauss(cz, -4.5, 4.8) * gauss(cy, 132.5, 5.6);
      earAmt = earBowl * (skinStyle === 'anime' ? 0.1 : 0.22);
    }

    return [blush, orbAmt, bucAmt, earAmt];
  }

  private collectVisibleFaces(
    shell: MeshShell,
    cam: CameraBasis,
    cloth?: TankTopShell | null,
    shorts?: ShortsShell | null,
    hair?: HairShell | null,
    isolationPart: IsolationPart = 'full',
    scalp?: ScalpShell | null,
    hairOnlyView = false,
    mageOutfit?: MageOutfitShell | null
  ): Array<{ fi: number; z: number; kind: 0 | 1 | 2 | 3 | 4 | 5; isBackface: boolean; partIdx?: number }> {
    const F = shell.faces.length;
    const list: Array<{
      fi: number;
      z: number;
      kind: 0 | 1 | 2 | 3 | 4 | 5;
      isBackface: boolean;
      partIdx?: number;
    }> = [];
    const ex = cam.eye[0];
    const ey = cam.eye[1];
    const ez = cam.eye[2];
    const pz = shell.pz;
    const fCenters = shell.fCenters;
    const fNorms = shell.fNorms;

    const nailTags = shell.rig.nailFaceTag;

    if (!hairOnlyView) {
      for (let fi = 0; fi < F; fi++) {
        const fv = shell.faces[fi].v;
        if (isolationPart !== 'full' && !faceMatchesIsolation(shell, fi, isolationPart)) {
          continue;
        }

        const f3 = fi * 3;
        const dot =
          fNorms[f3] * (ex - fCenters[f3]) +
          fNorms[f3 + 1] * (ey - fCenters[f3 + 1]) +
          fNorms[f3 + 2] * (ez - fCenters[f3 + 2]);
        if (dot <= -0.02) continue;

        let zSum = 0;
        for (let k = 0; k < fv.length; k++) zSum += pz[fv[k]];
        const nTag = nailTags ? nailTags[fi] : 0;
        const zBias = dot > 0.05 ? (nTag === 2 ? 0.65 : nTag === 1 ? 0.35 : 0) : 0;
        list.push({ fi, z: zSum / fv.length + zBias, kind: 0, isBackface: false });
      }
    }

    if (!hairOnlyView && shorts && shorts.faces.length > 0) {
      const sF = shorts.faces.length;
      const sPz = shorts.pz;
      const sCenters = shorts.fCenters;
      const sNorms = shorts.fNorms;
      const isRim = shorts.fIsRimCap;
      for (let fi = 0; fi < sF; fi++) {
        const f3 = fi * 3;
        const dot =
          sNorms[f3] * (ex - sCenters[f3]) +
          sNorms[f3 + 1] * (ey - sCenters[f3 + 1]) +
          sNorms[f3 + 2] * (ez - sCenters[f3 + 2]);
        const isBackface = dot <= 0.0;
        if (isBackface && isRim[fi] === 1) continue;
        const fv = shorts.faces[fi].v;
        let zSum = 0;
        for (let k = 0; k < fv.length; k++) zSum += sPz[fv[k]];
        const zBias = isBackface ? -0.85 : 1.55;
        list.push({ fi, z: zSum / fv.length + zBias, kind: 2, isBackface });
      }
    }

    if (!hairOnlyView && cloth) {
      const cF = cloth.faces.length;
      const cPz = cloth.pz;
      const cCenters = cloth.fCenters;
      const cNorms = cloth.fNorms;
      const singleSided = cloth.fSingleSided;
      for (let fi = 0; fi < cF; fi++) {
        const f3 = fi * 3;
        const dot =
          cNorms[f3] * (ex - cCenters[f3]) +
          cNorms[f3 + 1] * (ey - cCenters[f3 + 1]) +
          cNorms[f3 + 2] * (ez - cCenters[f3 + 2]);
        const isBackface = dot <= 0.0;
        if (isBackface && singleSided[fi] === 1) continue;
        const fv = cloth.faces[fi].v;
        let zSum = 0;
        for (let k = 0; k < fv.length; k++) zSum += cPz[fv[k]];
        // Front cloth beats underlying torso skin & shorts waistband cleanly without beating swinging arms
        const zBias = isBackface ? -0.9 : singleSided[fi] === 1 ? 4.2 : 2.25;
        list.push({ fi, z: zSum / fv.length + zBias, kind: 1, isBackface });
      }
    }

    if (scalp && scalp.faces.length > 0) {
      const scF = scalp.faces.length;
      const scPz = scalp.pz;
      const scCenters = scalp.fCenters;
      const scNorms = scalp.fNorms;
      for (let fi = 0; fi < scF; fi++) {
        const f3 = fi * 3;
        const dot =
          scNorms[f3] * (ex - scCenters[f3]) +
          scNorms[f3 + 1] * (ey - scCenters[f3 + 1]) +
          scNorms[f3 + 2] * (ez - scCenters[f3 + 2]);
        if (!hairOnlyView && dot <= -0.02) continue;
        const fv = scalp.faces[fi].v;
        let zSum = 0;
        for (let k = 0; k < fv.length; k++) zSum += scPz[fv[k]];
        const isBackface = dot <= 0.0;
        list.push({
          fi,
          z: zSum / fv.length + (isBackface ? -0.2 : 0.72),
          kind: 4,
          isBackface,
        });
      }
    }

    if (hair && hair.faces.length > 0) {
      const hF = hair.faces.length;
      const hPz = hair.pz;
      const hCenters = hair.fCenters;
      const hNorms = hair.fNorms;
      const hCardType = hair.vCardType;
      for (let fi = 0; fi < hF; fi++) {
        const f3 = fi * 3;
        const dot =
          hNorms[f3] * (ex - hCenters[f3]) +
          hNorms[f3 + 1] * (ey - hCenters[f3 + 1]) +
          hNorms[f3 + 2] * (ez - hCenters[f3 + 2]);
        const fv = hair.faces[fi].v;
        const isCard = hCardType && (hCardType[fv[0]] === 1 || hCardType[fv[0]] === 4);
        if (!isCard && dot <= -0.02) continue;
        let zSum = 0;
        for (let k = 0; k < fv.length; k++) zSum += hPz[fv[k]];
        list.push({ fi, z: zSum / fv.length + 1.2, kind: 3, isBackface: isCard && dot < 0 });
      }
    }

    if (!hairOnlyView && mageOutfit) {
      for (let pIdx = 0; pIdx < mageOutfit.partOrder.length; pIdx++) {
        const pName = mageOutfit.partOrder[pIdx];
        const p = mageOutfit.parts[pName];
        if (!p.visible) continue;
        const mc = this.magePartCache[p.name];
        if (!mc) continue;
        const pPos = p.pos;
        const pPz = mc.pz;
        const idxArr = p.indices;
        const triCount = (idxArr.length / 3) | 0;
        const zBiasFront =
          pName === 'cape'
            ? 2.35
            : pName === 'dress'
            ? 2.05
            : pName === 'petticoat'
            ? 1.75
            : pName === 'hat'
            ? 1.9
            : 2.65;
        for (let fi = 0; fi < triCount; fi++) {
          const t3 = fi * 3;
          const i0 = idxArr[t3];
          const i1 = idxArr[t3 + 1];
          const i2 = idxArr[t3 + 2];
          const x0 = pPos[i0 * 3], y0 = pPos[i0 * 3 + 1], z0 = pPos[i0 * 3 + 2];
          const x1 = pPos[i1 * 3], y1 = pPos[i1 * 3 + 1], z1 = pPos[i1 * 3 + 2];
          const x2 = pPos[i2 * 3], y2 = pPos[i2 * 3 + 1], z2 = pPos[i2 * 3 + 2];
          const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
          const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
          const nx = ay * bz - az * by;
          const ny = az * bx - ax * bz;
          const nz = ax * by - ay * bx;
          if (nx * nx + ny * ny + nz * nz < 1e-6) continue;
          const cx3 = (x0 + x1 + x2) / 3;
          const cy3 = (y0 + y1 + y2) / 3;
          const cz3 = (z0 + z1 + z2) / 3;
          const dot = nx * (ex - cx3) + ny * (ey - cy3) + nz * (ez - cz3);
          const isBackface = dot <= 0;
          if (isBackface && !p.doubleSided) continue;
          const zAvg = (pPz[i0] + pPz[i1] + pPz[i2]) / 3;
          list.push({
            fi,
            z: zAvg + (isBackface ? -0.45 : zBiasFront),
            kind: 5,
            isBackface,
            partIdx: pIdx,
          });
        }
      }
    }

    list.sort((a, b) => a.z - b.z);
    return list;
  }

  private traceFacePath(
    ctx: CanvasRenderingContext2D,
    px: Float32Array,
    py: Float32Array,
    fv: number[]
  ) {
    ctx.beginPath();
    ctx.moveTo(px[fv[0]], py[fv[0]]);
    for (let i = 1; i < fv.length; i++) ctx.lineTo(px[fv[i]], py[fv[i]]);
    ctx.closePath();
  }

  private drawArcaneEye(
    ctx: CanvasRenderingContext2D,
    shell: MeshShell,
    eye: FaceSideEyeRig,
    cam: CameraBasis,
    pal: StudioPalette,
    headYawRad: number,
    effBlink: number,
    skinStyle: SkinStyleId,
    artProfile?: FaceArtProfile | null
  ) {
    const s = eye.side;
    const nBaseX = s * 0.24;
    const nBaseZ = 0.97;
    const nRotX = nBaseX * Math.cos(headYawRad) + nBaseZ * Math.sin(headYawRad);
    const nRotZ = -nBaseX * Math.sin(headYawRad) + nBaseZ * Math.cos(headYawRad);
    const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
    if (ncz < 0.05) return;
    const alpha = smoothstep(0.05, 0.26, ncz);

    const px = shell.px;
    const py = shell.py;
    const up = eye.upperArc;
    const lo = eye.lowerArc;
    if (up.length < 2 || lo.length < 2 || eye.ring.length < 4) return;

    const inX = px[eye.innerIdx];
    const inY = py[eye.innerIdx];
    const outX = px[eye.outerIdx];
    const outY = py[eye.outerIdx];
    const midUpIdx = up[Math.floor(up.length * 0.5)];
    const midLoIdx = lo[Math.floor(lo.length * 0.5)];

    const topY = Math.min(py[midUpIdx], inY, outY);
    const botY = Math.max(py[midLoIdx], inY, outY);
    const eyeW = Math.max(4, Math.hypot(outX - inX, outY - inY));
    const eyeH = Math.max(1.2, Math.abs(py[midLoIdx] - py[midUpIdx]));

    let cx3 = 0;
    let cy3 = 0;
    let cz3 = 0;
    for (let k = 0; k < eye.ring.length; k++) {
      const v = shell.verts[eye.ring[k]];
      cx3 += v.x;
      cy3 += v.y;
      cz3 += v.z;
    }
    const inv = 1 / eye.ring.length;
    const [corX, corY] = this.projectPt(cam, cx3 * inv, cy3 * inv, cz3 * inv);

    const traceOpening = () => {
      ctx.beginPath();
      ctx.moveTo(px[eye.ring[0]], py[eye.ring[0]]);
      for (let k = 1; k < eye.ring.length; k++) {
        ctx.lineTo(px[eye.ring[k]], py[eye.ring[k]]);
      }
      ctx.closePath();
    };

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Upper Eyelid Crease (smooth Catmull-Rom Bezier arc — never angular polyline facets)
    const creaseOffY = -Math.max(2.0, eyeW * (skinStyle === 'anime' ? 0.2 : 0.24));
    ctx.save();
    ctx.strokeStyle =
      skinStyle === 'anime'
        ? 'rgba(84, 42, 48, 0.44)'
        : skinStyle === 'humana'
        ? 'rgba(110, 68, 74, 0.28)'
        : pal.paper
        ? 'rgba(116, 62, 78, 0.36)'
        : 'rgba(64, 24, 48, 0.52)';
    ctx.lineWidth = clamp(eyeW * (skinStyle === 'anime' ? 0.045 : 0.085), 0.65, 2.3);
    ctx.lineCap = 'round';
    const creasePts: Array<[number, number]> = [];
    for (let k = 1; k < up.length - 1; k++) {
      const t = k / (up.length - 1);
      const archLift = Math.sin(t * Math.PI);
      creasePts.push([px[up[k]], py[up[k]] + creaseOffY * (0.45 + 0.55 * archLift)]);
    }
    if (creasePts.length >= 2) {
      ctx.beginPath();
      this.drawSmoothPolyline(ctx, creasePts, true);
      ctx.stroke();
    }

    if (skinStyle === 'fortiche') {
      ctx.strokeStyle = pal.paper ? 'rgba(255, 244, 236, 0.42)' : 'rgba(255, 224, 206, 0.26)';
      ctx.lineWidth = clamp(eyeW * 0.075, 0.8, 2.0);
      ctx.beginPath();
      for (let k = 1; k < lo.length - 1; k++) {
        const cxp = px[lo[k]];
        const cyp = py[lo[k]] + Math.max(1.2, eyeW * 0.1);
        if (k === 1) ctx.moveTo(cxp, cyp);
        else ctx.lineTo(cxp, cyp);
      }
      ctx.stroke();
    }
    ctx.restore();

    if (effBlink > 0.78 || eyeH < eyeW * 0.08) {
      ctx.strokeStyle = pal.lidInk;
      ctx.lineWidth = clamp(eyeW * (skinStyle === 'humana' ? 0.11 : 0.16), 1.1, 4.0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(px[lo[0]], py[lo[0]]);
      for (let k = 1; k < lo.length; k++) ctx.lineTo(px[lo[k]], py[lo[k]]);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 2. Clip eyeball strictly inside the live-deforming eye loop
    ctx.save();
    traceOpening();
    ctx.clip();

    ctx.fillStyle =
      artProfile?.wingedAlmondLiner || skinStyle === 'anime' ? '#fdfbfa' : pal.sclera;
    traceOpening();
    ctx.fill();

    if (skinStyle !== 'anime') {
      ctx.fillStyle = 'rgba(196, 112, 114, 0.42)';
      ctx.beginPath();
      ctx.arc(inX, inY, Math.max(1.1, eyeW * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper-lid cast shadow across sclera & top of iris
    const lidShadow = ctx.createLinearGradient(0, topY, 0, botY);
    lidShadow.addColorStop(0.0, skinStyle === 'anime' ? 'rgba(54, 42, 76, 0.28)' : 'rgba(26, 10, 28, 0.42)');
    lidShadow.addColorStop(0.32, 'rgba(26, 10, 28, 0.09)');
    lidShadow.addColorStop(1.0, 'rgba(26, 10, 28, 0.0)');
    ctx.fillStyle = lidShadow;
    traceOpening();
    ctx.fill();

    // Iris sizing & rendering adapted per style
    const irxScale = skinStyle === 'anime' ? 0.345 : skinStyle === 'humana' ? 0.26 : 0.285;
    const iryScale = skinStyle === 'anime' ? 1.24 : 1.04;
    const irx = Math.max(1.6, eyeW * irxScale * clamp(ncz * 1.15, 0.56, 1.0));
    const iry = Math.max(2.0, Math.max(eyeH * (skinStyle === 'anime' ? 0.66 : 0.58), irx * iryScale));
    const ix = lerp((inX + outX) * 0.5, corX, 0.58);
    const iy = lerp((py[midUpIdx] + py[midLoIdx]) * 0.5, corY, 0.32) - eyeH * (skinStyle === 'anime' ? 0.02 : 0.05);

    if (skinStyle === 'anime') {
      // Jewel-like vertical Anime iris (deep dark top -> rich mid -> luminous lower crescent)
      const aGrad = ctx.createLinearGradient(ix, iy - iry, ix, iy + iry);
      aGrad.addColorStop(0.0, '#070b1a');
      aGrad.addColorStop(0.34, pal.iris[0]);
      aGrad.addColorStop(0.66, pal.iris[1]);
      aGrad.addColorStop(0.95, pal.iris[2]);
      ctx.fillStyle = aGrad;
      ctx.beginPath();
      ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bright luminous anime lower crescent
      ctx.fillStyle = 'rgba(224, 246, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(ix, iy + iry * 0.42, irx * 0.62, iry * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft deep central anime pupil
      ctx.fillStyle = 'rgba(10, 8, 22, 0.85)';
      ctx.beginPath();
      ctx.ellipse(ix, iy + iry * 0.04, irx * 0.44, iry * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Large expressive Anime primary catchlight + crisp lower sparkle
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(
        ix - irx * 0.32,
        iy - iry * 0.3,
        Math.max(1.0, irx * 0.34),
        Math.max(0.85, iry * 0.24),
        -0.3,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(ix + irx * 0.3, iy + iry * 0.34, Math.max(0.65, irx * 0.16), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const irisGrad = ctx.createRadialGradient(
        ix,
        iy + iry * (artProfile?.wingedAlmondLiner ? 0.14 : 0.26),
        irx * 0.08,
        ix,
        iy,
        irx * 1.05
      );
      irisGrad.addColorStop(0.0, pal.iris[2]);
      irisGrad.addColorStop(0.54, pal.iris[1]);
      irisGrad.addColorStop(0.84, pal.iris[0]);
      irisGrad.addColorStop(1.0, '#071b1c');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
      ctx.fill();

      if (skinStyle === 'fortiche' || artProfile?.wingedAlmondLiner) {
        ctx.fillStyle = artProfile?.wingedAlmondLiner
          ? 'rgba(176, 255, 244, 0.42)'
          : 'rgba(138, 224, 255, 0.46)';
        ctx.beginPath();
        ctx.ellipse(ix + irx * 0.04, iy + iry * 0.34, irx * 0.52, iry * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(8, 34, 34, 0.72)';
      ctx.lineWidth = clamp(irx * 0.14, 0.55, 1.5);
      ctx.beginPath();
      ctx.ellipse(ix, iy, irx * 0.96, iry * 0.96, 0, 0, Math.PI * 2);
      ctx.stroke();

      const pupilScale = artProfile?.wingedAlmondLiner ? 0.35 : 0.42;
      ctx.fillStyle = '#05040a';
      ctx.beginPath();
      ctx.ellipse(ix, iy - iry * 0.02, irx * pupilScale, iry * (pupilScale + 0.02), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ix - irx * 0.26, iy - iry * 0.28, Math.max(0.7, irx * 0.23), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(ix + irx * 0.24, iy + iry * 0.26, Math.max(0.42, irx * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 3. Upper & Lower Eyelashes adapted per style
    const dxEye = outX - inX;
    const dyEye = outY - inY;
    const wingedAlmond = Boolean(artProfile?.wingedAlmondLiner);
    const wingLen = wingedAlmond
      ? eyeW * 0.16
      : skinStyle === 'fortiche'
      ? eyeW * 0.16
      : skinStyle === 'anime'
      ? eyeW * 0.12
      : 0;
    const wingX = outX + (dxEye / eyeW) * wingLen;
    const wingY =
      outY +
      (dyEye / eyeW) * wingLen -
      (wingedAlmond ? eyeW * 0.065 : skinStyle === 'fortiche' ? eyeW * 0.08 : eyeW * 0.04);

    if (skinStyle === 'fortiche') {
      ctx.strokeStyle = pal.paper ? 'rgba(42, 16, 28, 0.34)' : 'rgba(28, 8, 22, 0.5)';
      ctx.lineWidth = clamp(eyeW * 0.22, 1.8, 5.2);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(px[up[1]], py[up[1]] - 0.5);
      for (let k = 2; k < up.length; k++) ctx.lineTo(px[up[k]], py[up[k]] - 0.4);
      ctx.lineTo(wingX, wingY);
      ctx.stroke();
    }

    ctx.strokeStyle = wingedAlmond ? '#141418' : pal.lidInk;
    ctx.lineWidth = clamp(
      eyeW * (wingedAlmond ? 0.145 : skinStyle === 'anime' ? 0.195 : skinStyle === 'humana' ? 0.105 : 0.155),
      1.0,
      4.5
    );
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const upLashPts: Array<[number, number]> = up.map((idx) => [px[idx], py[idx]]);
    if (wingLen > 0) upLashPts.push([wingX, wingY]);
    ctx.beginPath();
    this.drawSmoothPolyline(ctx, upLashPts, true);
    ctx.stroke();

    // Lower lid rim (very delicate on Anime, crisp on Portrait Winged Almond, soft on Humana/Fortiche)
    ctx.strokeStyle = wingedAlmond ? '#2c2224' : pal.lidInk;
    ctx.globalAlpha = alpha * (wingedAlmond ? 0.48 : skinStyle === 'anime' ? 0.22 : skinStyle === 'humana' ? 0.34 : 0.48);
    ctx.lineWidth = clamp(eyeW * (wingedAlmond ? 0.055 : skinStyle === 'anime' ? 0.042 : 0.065), 0.55, 1.6);
    const loStart = skinStyle === 'anime' ? 1 : 0;
    const loEnd = skinStyle === 'anime' ? lo.length - 1 : lo.length;
    const loPts: Array<[number, number]> = [];
    for (let k = loStart; k < loEnd; k++) loPts.push([px[lo[k]], py[lo[k]]]);
    if (loPts.length >= 2) {
      ctx.beginPath();
      this.drawSmoothPolyline(ctx, loPts, true);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawSmoothPolyline(
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    moveToFirst: boolean
  ) {
    if (pts.length === 0) return;
    if (moveToFirst) ctx.moveTo(pts[0][0], pts[0][1]);
    else ctx.lineTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) {
      ctx.lineTo(pts[1][0], pts[1][1]);
      return;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
    }
  }

  private drawEyebrow(
    ctx: CanvasRenderingContext2D,
    shell: MeshShell,
    eye: FaceSideEyeRig,
    cam: CameraBasis,
    pal: StudioPalette,
    headYawRad: number,
    skinStyle: SkinStyleId,
    artProfile?: FaceArtProfile | null
  ) {
    const s = eye.side;
    const nBaseX = s * 0.22;
    const nBaseZ = 0.975;
    const nRotX = nBaseX * Math.cos(headYawRad) + nBaseZ * Math.sin(headYawRad);
    const nRotZ = -nBaseX * Math.sin(headYawRad) + nBaseZ * Math.cos(headYawRad);
    const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
    if (ncz < 0.05) return;
    const alpha = smoothstep(0.05, 0.26, ncz);

    const straightAngled = artProfile?.browStyle === 'straightAngled';
    const browDrop = artProfile?.browDropY ?? 0;

    // Evaluate smooth 9-point barycentric 3D surface curve directly on live forehead triangles
    const pts: Array<[number, number, number]> = [];
    const curve = eye.browSurfaceCurve;
    if (curve && curve.length >= 4) {
      const verts = shell.verts;
      const faces = shell.faces;
      const vn = shell.vNorms;
      for (let k = 0; k < curve.length; k++) {
        const a = curve[k];
        const fv = faces[a.fi]?.v;
        if (!fv || fv.length < 3) continue;
        const i0 = a.v0 ?? fv[0];
        const i1 = a.v1 ?? fv[1];
        const i2 = a.v2 ?? fv[2];
        const v0 = verts[i0];
        const v1 = verts[i1];
        const v2 = verts[i2];
        const x = v0.x * a.w0 + v1.x * a.w1 + v2.x * a.w2;
        const y = v0.y * a.w0 + v1.y * a.w1 + v2.y * a.w2;
        const z = v0.z * a.w0 + v1.z * a.w1 + v2.z * a.w2;
        const nx = vn[i0 * 3] * a.w0 + vn[i1 * 3] * a.w1 + vn[i2 * 3] * a.w2;
        const ny = vn[i0 * 3 + 1] * a.w0 + vn[i1 * 3 + 1] * a.w1 + vn[i2 * 3 + 1] * a.w2;
        const nz = vn[i0 * 3 + 2] * a.w0 + vn[i1 * 3 + 2] * a.w1 + vn[i2 * 3 + 2] * a.w2;
        const t = k / (curve.length - 1);

        // Style-tailored 3D arch shaping on top of the flush forehead curve
        let yStyle = 0;
        if (artProfile?.exactSurfaceBrow) {
          yStyle = 0;
        } else if (straightAngled) {
          // Sleek, flatter portrait brow: low confident inner head, gentle rise to soft peak at t=0.60, clean smooth drop
          const gentleArch = t <= 0.60 ? (t / 0.60) * 0.68 : 0.68 - ((t - 0.60) / 0.40) * 0.95;
          yStyle = browDrop - 0.55 + gentleArch;
        } else if (skinStyle === 'anime') {
          yStyle = 1.45 + Math.sin(t * Math.PI) * 0.55;
        } else if (skinStyle === 'humana') {
          yStyle = -0.25 + Math.sin(t * Math.PI) * 0.25;
        } else {
          // Fortiche sculpted confident arch: slightly lower inner head, crisp peak at t = 0.65
          yStyle = -0.45 * (1 - t) + gauss(t, 0.66, 0.2) * 0.85;
        }

        const [sx, sy, , sc] = this.projectPt(
          cam,
          x + nx * 0.36,
          y + ny * 0.36 + yStyle,
          z + nz * 0.36
        );
        pts.push([sx, sy, sc]);
      }
    } else if (eye.browAnchors.length >= 2) {
      for (let k = 0; k < eye.browAnchors.length; k++) {
        const vi = eye.browAnchors[k];
        const v = shell.verts[vi];
        const v3 = vi * 3;
        const [sx, sy, , sc] = this.projectPt(
          cam,
          v.x + shell.vNorms[v3] * 0.4,
          v.y + shell.vNorms[v3 + 1] * 0.4 + browDrop,
          v.z + shell.vNorms[v3 + 2] * 0.4
        );
        pts.push([sx, sy, sc]);
      }
    }

    if (pts.length < 3) return;

    // Compute smooth local screen-space normals along the brow spine so thickness is always perpendicular!
    const topEdge: Array<[number, number]> = [];
    const botEdge: Array<[number, number]> = [];
    const scRef = pts[Math.floor(pts.length * 0.35)][2];

    const thickMult =
      artProfile?.browThicknessMult ??
      (skinStyle === 'anime' ? 0.64 : skinStyle === 'humana' ? 1.18 : 1.56);
    const baseThick = clamp(scRef * thickMult, 0.75, 5.2);

    for (let k = 0; k < pts.length; k++) {
      const t = k / (pts.length - 1);
      const pPrev = pts[Math.max(0, k - 1)];
      const pNext = pts[Math.min(pts.length - 1, k + 1)];
      const tx = pNext[0] - pPrev[0];
      const ty = pNext[1] - pPrev[1];
      const tl = Math.hypot(tx, ty) || 1;
      // Perpendicular pointing UP on screen (negative Y)
      let nx = -ty / tl;
      let ny = tx / tl;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }

      let halfH: number;
      if (straightAngled) {
        // Confident sculpted brow: strong straight inner body tapering sharply after peak at t=0.62
        const taper = t <= 0.62 ? 1.0 - t * 0.16 : Math.max(0.14, 0.9 - ((t - 0.62) / 0.38) * 0.78);
        halfH = baseThick * taper;
      } else if (skinStyle === 'anime') {
        // Slender, graceful tapered single-arch anime brow
        halfH = baseThick * (0.72 + Math.sin(t * Math.PI) * 0.36) * (1 - Math.pow(t, 1.8) * 0.76);
      } else if (skinStyle === 'humana') {
        // Soft natural brow tapering gently at both ends
        const headSoft = 0.72 + 0.28 * smoothstep(0, 0.18, t);
        halfH = baseThick * headSoft * (1 - Math.pow(t, 1.55) * 0.84);
      } else {
        // Fortiche bold geometric brow: fuller inner head, crisp peak at t=0.62, sharp tail
        const peakBoost = 1 + gauss(t, 0.56, 0.24) * 0.18;
        halfH = baseThick * peakBoost * (1.02 - Math.pow(t, 1.65) * 0.88);
      }

      topEdge.push([pts[k][0] + nx * halfH * 0.95, pts[k][1] + ny * halfH * 0.95]);
      botEdge.push([pts[k][0] - nx * halfH * 0.72, pts[k][1] - ny * halfH * 0.72]);
    }

    const botRev = botEdge.slice().reverse();

    ctx.save();
    // Softly tapered brow silhouette using smooth cubic Bezier splines on BOTH top and bottom edges
    const grad = ctx.createLinearGradient(
      pts[0][0],
      pts[0][1],
      pts[pts.length - 1][0],
      pts[pts.length - 1][1]
    );
    if (artProfile?.browColor) {
      grad.addColorStop(0.0, artProfile.browColor);
      grad.addColorStop(0.75, artProfile.browColor);
      grad.addColorStop(1.0, artProfile.browColor);
    } else if (skinStyle === 'humana') {
      grad.addColorStop(0.0, 'rgba(64, 38, 34, 0.52)');
      grad.addColorStop(0.22, 'rgba(54, 30, 28, 0.78)');
      grad.addColorStop(0.75, 'rgba(48, 26, 26, 0.74)');
      grad.addColorStop(1.0, 'rgba(58, 34, 32, 0.42)');
    } else if (skinStyle === 'anime') {
      grad.addColorStop(0.0, pal.brow);
      grad.addColorStop(0.85, pal.brow);
      grad.addColorStop(1.0, 'rgba(40, 20, 24, 0.55)');
    } else {
      grad.addColorStop(0.0, 'rgba(48, 22, 26, 0.74)');
      grad.addColorStop(0.18, pal.brow);
      grad.addColorStop(0.82, pal.brow);
      grad.addColorStop(1.0, 'rgba(34, 14, 18, 0.78)');
    }

    ctx.globalAlpha = alpha * (straightAngled ? 0.9 : skinStyle === 'humana' ? 0.85 : 0.94);
    ctx.fillStyle = grad;
    ctx.beginPath();
    this.drawSmoothPolyline(ctx, topEdge, true);
    this.drawSmoothPolyline(ctx, botRev, false);
    ctx.closePath();
    ctx.fill();

    // Crisp outline accent for portrait straight-angled brows & Fortiche painterly definition
    if (straightAngled || skinStyle === 'fortiche') {
      ctx.strokeStyle = straightAngled ? '#222026' : pal.lidInk;
      ctx.globalAlpha = alpha * (straightAngled ? 0.55 : 0.48);
      ctx.lineWidth = Math.max(0.65, baseThick * 0.24);
      ctx.lineCap = 'round';
      ctx.beginPath();
      this.drawSmoothPolyline(ctx, botEdge.slice(1), true);
      ctx.stroke();
    }

    // Fine directional brow hair strokes for Fortiche (inner head) and Humana (full natural feathering)
    if (skinStyle !== 'anime' && baseThick > 1.35) {
      const hairCount = skinStyle === 'humana' ? 14 : 6;
      const tMax = skinStyle === 'humana' ? 0.86 : 0.28;
      ctx.strokeStyle = pal.lidInk;
      ctx.lineWidth = Math.max(0.45, baseThick * 0.16);
      ctx.lineCap = 'round';
      ctx.globalAlpha = alpha * (skinStyle === 'humana' ? 0.42 : 0.38);

      for (let h = 0; h < hairCount; h++) {
        const u = (h / Math.max(1, hairCount - 1)) * tMax;
        const fIdx = u * (pts.length - 1);
        const i0 = Math.min(pts.length - 2, Math.floor(fIdx));
        const frac = fIdx - i0;
        const bx = lerp(botEdge[i0][0], botEdge[i0 + 1][0], frac);
        const by = lerp(botEdge[i0][1], botEdge[i0 + 1][1], frac);
        const tx = lerp(topEdge[i0][0], topEdge[i0 + 1][0], frac);
        const ty = lerp(topEdge[i0][1], topEdge[i0 + 1][1], frac);
        const slant = lerp(0.06, 0.34, u);
        const nxt = Math.min(pts.length - 1, i0 + 1);
        const dxDir = (pts[nxt][0] - pts[i0][0]) * slant;
        const dyDir = (pts[nxt][1] - pts[i0][1]) * slant;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(tx + dxDir, ty + dyDir);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawForticheNose(
    ctx: CanvasRenderingContext2D,
    shell: MeshShell,
    cam: CameraBasis,
    pal: StudioPalette,
    headYawRad: number,
    skinStyle: SkinStyleId,
    artProfile?: FaceArtProfile | null
  ) {
    const face = shell.rig.face;
    if (face.noseTipIdx < 0 || face.noseBridge.length < 2) return;

    const nRotX = Math.sin(headYawRad);
    const nRotZ = Math.cos(headYawRad);
    const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
    if (ncz < -0.12) return;
    const vis = smoothstep(-0.12, 0.22, ncz);

    const tipV = shell.verts[face.noseTipIdx];
    const [tipX, tipY, , tipSc] = this.projectPt(cam, tipV.x, tipV.y, tipV.z + 0.35);

    ctx.save();
    if (artProfile?.crispPortraitNose) {
      // Unified 3D+2D Portrait Nose: complements the 3D sculpted nose (zero floating duplicate nose!)
      if (ncz > 0.08) {
        const subV = face.subnasaleIdx >= 0 ? shell.verts[face.subnasaleIdx] : tipV;
        const [subX, subY] = this.projectPt(cam, subV.x, subV.y, subV.z);

        // Soft warm-ivory tip & bridge sheen (subtle, never an opaque white sticker)
        ctx.fillStyle = 'rgba(255, 248, 242, 0.32)';
        ctx.beginPath();
        ctx.ellipse(
          tipX,
          tipY - tipSc * 0.45,
          Math.max(0.85, tipSc * 0.92),
          Math.max(0.65, tipSc * 0.65),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Delicate septum / under-tip curve hugging the actual 3D tip
        ctx.strokeStyle = 'rgba(84, 52, 48, 0.56)';
        ctx.lineWidth = clamp(tipSc * 0.34, 0.75, 1.35);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(
          lerp(tipX, subX, 0.48),
          lerp(tipY, subY, 0.42),
          Math.max(1.2, tipSc * 1.15),
          0.26 * Math.PI,
          0.74 * Math.PI
        );
        ctx.stroke();

        // Normal-culled subtle nostrils & delicate wing creases tucked right beside the septum
        const drawPortraitNostril = (vi: number, side: 1 | -1) => {
          if (vi < 0) return;
          const v = shell.verts[vi];
          const nX = side * 0.48 * Math.cos(headYawRad) + 0.86 * Math.sin(headYawRad);
          const nZ = -side * 0.48 * Math.sin(headYawRad) + 0.86 * Math.cos(headYawRad);
          const nDot = nX * cam.fz[0] + nZ * cam.fz[2];
          if (nDot < 0.16) return;

          const [nx, ny, , nsc] = this.projectPt(cam, v.x, v.y, v.z + 0.25);
          const visN = smoothstep(0.16, 0.44, nDot);

          ctx.globalAlpha = visN * 0.65;
          ctx.fillStyle = 'rgba(62, 34, 34, 0.76)';
          ctx.beginPath();
          ctx.ellipse(
            nx,
            ny,
            Math.max(0.65, nsc * 0.92 * clamp(nDot * 1.05, 0.45, 1)),
            Math.max(0.32, nsc * 0.42),
            side * -0.24,
            0,
            Math.PI * 2
          );
          ctx.fill();

          // Very delicate outer alar crease only on camera-facing side (never detached parenthesis!)
          if (nDot > 0.35) {
            ctx.globalAlpha = smoothstep(0.35, 0.68, nDot) * 0.38;
            ctx.strokeStyle = 'rgba(84, 52, 48, 0.65)';
            ctx.lineWidth = clamp(nsc * 0.28, 0.65, 1.1);
            ctx.beginPath();
            ctx.arc(
              nx + side * nsc * 0.62,
              ny - nsc * 0.25,
              Math.max(1.0, nsc * 0.92),
              side > 0 ? -0.22 * Math.PI : 0.72 * Math.PI,
              side > 0 ? 0.28 * Math.PI : 1.22 * Math.PI
            );
            ctx.stroke();
          }
        };
        drawPortraitNostril(face.nostrilLIdx, 1);
        drawPortraitNostril(face.nostrilRIdx, -1);
      }
      ctx.restore();
      return;
    }

    if (skinStyle === 'anime') {
      // Minimalist Anime nose accent: tiny delicate side-shadow tick + subtle bright tip dot (no dark nostrils!)
      if (ncz > 0.12) {
        const subV = face.subnasaleIdx >= 0 ? shell.verts[face.subnasaleIdx] : tipV;
        const [subX, subY] = this.projectPt(cam, subV.x, subV.y, subV.z);
        ctx.globalAlpha = smoothstep(0.12, 0.42, ncz) * 0.52;
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = clamp(tipSc * 0.72, 0.75, 1.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipX + tipSc * 0.35, tipY - tipSc * 0.3);
        ctx.lineTo(lerp(tipX, subX, 0.42), lerp(tipY, subY, 0.45));
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 250, 246, 0.65)';
        ctx.beginPath();
        ctx.arc(tipX - tipSc * 0.45, tipY - tipSc * 0.4, Math.max(0.6, tipSc * 0.65), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Fortiche & Humana nose bridge highlight + warm tip catchlight
    if (ncz > 0.08) {
      const bridgePts: Array<[number, number]> = [];
      for (let k = 0; k < face.noseBridge.length; k++) {
        const vi = face.noseBridge[k];
        const v = shell.verts[vi];
        const v3 = vi * 3;
        const [bx, by] = this.projectPt(
          cam,
          v.x + shell.vNorms[v3] * 0.35,
          v.y + shell.vNorms[v3 + 1] * 0.35,
          v.z + shell.vNorms[v3 + 2] * 0.35
        );
        bridgePts.push([bx, by]);
      }
      ctx.strokeStyle = pal.paper ? 'rgba(255, 246, 238, 0.42)' : 'rgba(255, 236, 218, 0.32)';
      ctx.lineWidth = clamp(tipSc * (skinStyle === 'humana' ? 1.1 : 1.45), 0.8, 3.2);
      ctx.lineCap = 'round';
      ctx.globalAlpha = smoothstep(0.08, 0.45, ncz) * (skinStyle === 'humana' ? 0.55 : 0.85);
      ctx.beginPath();
      ctx.moveTo(bridgePts[0][0], bridgePts[0][1]);
      for (let k = 1; k < bridgePts.length; k++) ctx.lineTo(bridgePts[k][0], bridgePts[k][1]);
      ctx.stroke();

      ctx.fillStyle = pal.paper ? 'rgba(255, 249, 244, 0.52)' : 'rgba(255, 240, 224, 0.44)';
      ctx.beginPath();
      ctx.ellipse(
        tipX,
        tipY - tipSc * 0.35,
        Math.max(0.8, tipSc * 1.1),
        Math.max(0.65, tipSc * 0.8),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Under-nose shadow & sculpted nostrils
    if (face.subnasaleIdx >= 0) {
      const subV = shell.verts[face.subnasaleIdx];
      const [subX, subY] = this.projectPt(cam, subV.x, subV.y, subV.z);
      ctx.globalAlpha = vis * (skinStyle === 'humana' ? 0.24 : pal.paper ? 0.34 : 0.48);
      ctx.fillStyle = pal.paper ? '#6b323e' : '#3d1424';
      ctx.beginPath();
      ctx.ellipse(
        lerp(tipX, subX, 0.55),
        lerp(tipY, subY, 0.62),
        Math.max(1.4, tipSc * 3.0 * clamp(ncz * 1.15, 0.35, 1)),
        Math.max(0.7, tipSc * 1.0),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    const drawNostril = (vi: number, side: 1 | -1) => {
      if (vi < 0) return;
      const v = shell.verts[vi];
      const nX = side * 0.42 * Math.cos(headYawRad) + 0.88 * Math.sin(headYawRad);
      const nZ = -side * 0.42 * Math.sin(headYawRad) + 0.88 * Math.cos(headYawRad);
      const nDot = nX * cam.fz[0] + nZ * cam.fz[2];
      if (nDot < 0.08) return;
      const [nx, ny, , nsc] = this.projectPt(cam, v.x, v.y, v.z + 0.25);
      ctx.globalAlpha =
        smoothstep(0.08, 0.35, nDot) * (skinStyle === 'humana' ? 0.52 : pal.paper ? 0.68 : 0.82);
      ctx.fillStyle = pal.paper ? '#4c1e2a' : '#240914';
      ctx.beginPath();
      ctx.ellipse(
        nx,
        ny,
        Math.max(0.7, nsc * 1.2 * clamp(nDot * 1.1, 0.45, 1)),
        Math.max(0.42, nsc * 0.58),
        side * -0.22,
        0,
        Math.PI * 2
      );
      ctx.fill();
    };

    drawNostril(face.nostrilLIdx, 1);
    drawNostril(face.nostrilRIdx, -1);
    ctx.restore();
  }

  private drawAnchoredFreckles(
    ctx: CanvasRenderingContext2D,
    shell: MeshShell,
    cam: CameraBasis,
    pal: StudioPalette
  ) {
    const freckles = shell.rig.face.freckles;
    if (!freckles || freckles.length === 0) return;

    const ex = cam.eye[0];
    const ey = cam.eye[1];
    const ez = cam.eye[2];
    const fNorms = shell.fNorms;
    const fCenters = shell.fCenters;
    const verts = shell.verts;
    const faces = shell.faces;

    ctx.save();
    ctx.fillStyle = pal.paper ? '#8d4d3e' : '#7a352c';

    for (let i = 0; i < freckles.length; i++) {
      const fr = freckles[i];
      const f3 = fr.fi * 3;
      const dx = ex - fCenters[f3];
      const dy = ey - fCenters[f3 + 1];
      const dz = ez - fCenters[f3 + 2];
      const invL = 1 / (Math.hypot(dx, dy, dz) || 1);
      const ndotv = (fNorms[f3] * dx + fNorms[f3 + 1] * dy + fNorms[f3 + 2] * dz) * invL;
      if (ndotv < 0.16) continue;

      const fv = faces[fr.fi].v;
      const v0 = verts[fv[0]];
      const v1 = verts[fv[1]];
      const v2 = verts[fv[2]];
      const x = v0.x * fr.w0 + v1.x * fr.w1 + v2.x * fr.w2;
      const y = v0.y * fr.w0 + v1.y * fr.w1 + v2.y * fr.w2;
      const z = v0.z * fr.w0 + v1.z * fr.w1 + v2.z * fr.w2;
      const [sx, sy, , sc] = this.projectPt(cam, x, y, z);
      const rad = fr.r * sc;
      if (rad < 0.35) continue;

      ctx.globalAlpha = fr.a * smoothstep(0.16, 0.5, ndotv) * clamp(sc * 0.45, 0.45, 1.0);
      ctx.beginPath();
      ctx.arc(sx, sy, clamp(rad, 0.45, 2.2), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawMouth(
    ctx: CanvasRenderingContext2D,
    shell: MeshShell,
    cam: CameraBasis,
    pal: StudioPalette,
    headYawRad: number,
    smileAmt: number,
    mouthOpenAmt: number,
    skinStyle: SkinStyleId,
    artProfile?: FaceArtProfile | null
  ) {
    const face = shell.rig.face;
    if (face.mouthRing.length < 6) return;

    const nRotX = Math.sin(headYawRad);
    const nRotZ = Math.cos(headYawRad);
    const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
    if (ncz < 0.05) return;
    const alpha = smoothstep(0.05, 0.25, ncz);

    const px = shell.px;
    const py = shell.py;
    const up = face.mouthUpperArc;
    const lo = face.mouthLowerArc;
    if (up.length < 2 || lo.length < 2) return;

    const leftIdx = up[0];
    const rightIdx = up[up.length - 1];
    const midUpIdx = up[Math.floor(up.length * 0.5)];
    const midLoIdx = lo[Math.floor(lo.length * 0.5)];

    const mouthW = Math.max(4, Math.hypot(px[rightIdx] - px[leftIdx], py[rightIdx] - py[leftIdx]));
    const mouthH = Math.abs(py[midLoIdx] - py[midUpIdx]);

    const traceMouth = () => {
      ctx.beginPath();
      ctx.moveTo(px[face.mouthRing[0]], py[face.mouthRing[0]]);
      for (let k = 1; k < face.mouthRing.length; k++) {
        ctx.lineTo(px[face.mouthRing[k]], py[face.mouthRing[k]]);
      }
      ctx.closePath();
    };

    ctx.save();
    ctx.globalAlpha = alpha;

    const naturalPortrait = Boolean(artProfile?.naturalPortraitLips);

    // 1. Style-tailored Painted Lips (Portrait natural peach-nude, Fortiche sculpted berry, Humana soft rose, Anime dainty tint)
    if (face.upperLipOuter.length >= 5 && face.lowerLipOuter.length >= 5) {
      const upOut = face.upperLipOuter;
      const loOut = face.lowerLipOuter;
      const loMidOutIdx = loOut[Math.floor(loOut.length * 0.5)];

      if (skinStyle !== 'anime') {
        if (naturalPortrait) {
          ctx.save();
          // Smooth sculpted Cupid's bow Bezier contour (eliminates jagged hexagonal coarse-vertex lip edge!)
          const lx = px[leftIdx];
          const ly = py[leftIdx];
          const rx = px[rightIdx];
          const ry = py[rightIdx];
          const mx = (px[midUpIdx] + px[midLoIdx]) * 0.5;
          const mUpY = py[midUpIdx];
          const mLoY = py[midLoIdx];

          const axisX = rx - lx;
          const axisY = ry - ly;
          const chord = Math.hypot(axisX, axisY) || 1;
          // Perpendicular unit vector pointing upward in screen Y (for symmetric rotated head!)
          let upNx = axisY / chord;
          let upNy = -axisX / chord;
          if (upNy > 0) {
            upNx = -upNx;
            upNy = -upNy;
          }

          const upPeakRise = clamp(chord * 0.145, 2.2, 8.5);
          const upDipRise = upPeakRise * 0.68;
          const loDepth = clamp(chord * 0.195, 2.8, 11.5);

          const pCupidC: [number, number] = [mx + upNx * upDipRise, mUpY + upNy * upDipRise];
          const pPeakL: [number, number] = [
            lerp(mx, lx, 0.28) + upNx * upPeakRise,
            lerp(mUpY, ly, 0.28) + upNy * upPeakRise,
          ];
          const pPeakR: [number, number] = [
            lerp(mx, rx, 0.28) + upNx * upPeakRise,
            lerp(mUpY, ry, 0.28) + upNy * upPeakRise,
          ];
          const pLoBot: [number, number] = [mx - upNx * loDepth, mLoY - upNy * loDepth];

          const smoothUpGrad = ctx.createLinearGradient(
            pCupidC[0],
            pPeakL[1] - 1,
            pCupidC[0],
            mUpY + 1
          );
          smoothUpGrad.addColorStop(0.0, rgbStr(mixRgb(pal.lipUp, pal.lipLo, 0.30)));
          smoothUpGrad.addColorStop(1.0, rgbStr(pal.lipUp));

          ctx.globalAlpha = alpha * 0.90;
          ctx.fillStyle = smoothUpGrad;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.bezierCurveTo(
            lerp(lx, pPeakL[0], 0.62),
            lerp(ly, pPeakL[1], 0.35),
            lerp(lx, pPeakL[0], 0.82),
            pPeakL[1],
            pPeakL[0],
            pPeakL[1]
          );
          ctx.quadraticCurveTo(lerp(pPeakL[0], pCupidC[0], 0.55), lerp(pPeakL[1], pCupidC[1], 0.72), pCupidC[0], pCupidC[1]);
          ctx.quadraticCurveTo(lerp(pPeakR[0], pCupidC[0], 0.55), lerp(pPeakR[1], pCupidC[1], 0.72), pPeakR[0], pPeakR[1]);
          ctx.bezierCurveTo(
            lerp(rx, pPeakR[0], 0.82),
            pPeakR[1],
            lerp(rx, pPeakR[0], 0.62),
            lerp(ry, pPeakR[1], 0.35),
            rx,
            ry
          );
          ctx.quadraticCurveTo(mx, mUpY, lx, ly);
          ctx.closePath();
          ctx.fill();

          const smoothLoGrad = ctx.createLinearGradient(mx, mLoY, pLoBot[0], pLoBot[1]);
          smoothLoGrad.addColorStop(0.0, rgbStr(pal.lipLo));
          smoothLoGrad.addColorStop(0.68, rgbStr(mixRgb(pal.lipLo, pal.lipUp, 0.25)));
          smoothLoGrad.addColorStop(1.0, rgbStr(mixRgb(pal.lipUp, pal.pShd, 0.16)));

          ctx.fillStyle = smoothLoGrad;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.quadraticCurveTo(mx, mLoY, rx, ry);
          ctx.bezierCurveTo(
            lerp(rx, pLoBot[0], 0.38),
            lerp(ry, pLoBot[1], 0.72),
            lerp(mx, rx, 0.34) - upNx * loDepth,
            lerp(mLoY, ry, 0.34) - upNy * loDepth,
            pLoBot[0],
            pLoBot[1]
          );
          ctx.bezierCurveTo(
            lerp(mx, lx, 0.34) - upNx * loDepth,
            lerp(mLoY, ly, 0.34) - upNy * loDepth,
            lerp(lx, pLoBot[0], 0.38),
            lerp(ly, pLoBot[1], 0.72),
            lx,
            ly
          );
          ctx.closePath();
          ctx.fill();

          // Soft illustrated outline around Cupid's bow & lower pillow
          ctx.strokeStyle = 'rgba(116, 68, 60, 0.52)';
          ctx.lineWidth = clamp(mouthW * 0.024, 0.75, 1.35);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(lerp(lx, pPeakL[0], 0.25), lerp(ly, pPeakL[1], 0.25));
          ctx.quadraticCurveTo(pPeakL[0], pPeakL[1], pCupidC[0], pCupidC[1]);
          ctx.quadraticCurveTo(pPeakR[0], pPeakR[1], lerp(rx, pPeakR[0], 0.25), lerp(ry, pPeakR[1], 0.25));
          ctx.stroke();

          ctx.strokeStyle = 'rgba(116, 68, 60, 0.42)';
          ctx.beginPath();
          ctx.moveTo(lerp(lx, pLoBot[0], 0.46), lerp(ly, pLoBot[1], 0.76));
          ctx.quadraticCurveTo(pLoBot[0], pLoBot[1], lerp(rx, pLoBot[0], 0.46), lerp(ry, pLoBot[1], 0.76));
          ctx.stroke();

          // Soft central cushion highlight
          const hlX = lerp(mx, pLoBot[0], 0.44);
          const hlY = lerp(mLoY, pLoBot[1], 0.44);
          ctx.fillStyle = 'rgba(255, 246, 238, 0.48)';
          ctx.beginPath();
          ctx.ellipse(
            hlX,
            hlY,
            Math.max(1.0, mouthW * 0.14 * clamp(ncz, 0.4, 1)),
            Math.max(0.45, loDepth * 0.19),
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        } else {
          const upTopY = Math.min(
            py[upOut[Math.floor(upOut.length * 0.35)]],
            py[upOut[Math.floor(upOut.length * 0.65)]]
          );
          const upBotY = py[midUpIdx];
          const upGrad = ctx.createLinearGradient(0, upTopY, 0, Math.max(upTopY + 1, upBotY));
          upGrad.addColorStop(0.0, rgbStr(mixRgb(pal.lipUp, pal.lipLo, skinStyle === 'humana' ? 0.45 : 0.25)));
          upGrad.addColorStop(1.0, rgbStr(mixRgb(pal.pDeep, pal.lipUp, skinStyle === 'humana' ? 0.8 : 0.65)));

          const upOutPts: Array<[number, number]> = upOut.map((idx) => [px[idx], py[idx]]);
          const upInRevPts: Array<[number, number]> = [...up].reverse().map((idx) => [px[idx], py[idx]]);
          const loInPts: Array<[number, number]> = lo.map((idx) => [px[idx], py[idx]]);
          const loOutRevPts: Array<[number, number]> = [...loOut].reverse().map((idx) => [px[idx], py[idx]]);

          ctx.save();
          ctx.globalAlpha = alpha * (skinStyle === 'humana' ? 0.66 : 0.86);
          ctx.fillStyle = upGrad;
          ctx.beginPath();
          this.drawSmoothPolyline(ctx, upOutPts, true);
          this.drawSmoothPolyline(ctx, upInRevPts, false);
          ctx.closePath();
          ctx.fill();

          const loTopY = py[midLoIdx];
          const loBotY = Math.max(loTopY + 1.5, py[loMidOutIdx]);
          const loGrad = ctx.createLinearGradient(0, loTopY, 0, loBotY);
          loGrad.addColorStop(0.0, rgbStr(pal.lipLo));
          loGrad.addColorStop(0.68, rgbStr(mixRgb(pal.lipLo, pal.lipUp, 0.32)));
          loGrad.addColorStop(1.0, rgbStr(mixRgb(pal.lipUp, pal.pShd, 0.32)));

          ctx.fillStyle = loGrad;
          ctx.beginPath();
          this.drawSmoothPolyline(ctx, loInPts, true);
          this.drawSmoothPolyline(ctx, loOutRevPts, false);
          ctx.closePath();
          ctx.fill();

          // Glossy specular highlight on center lower lip cushion
          const hlX = lerp(px[midLoIdx], px[loMidOutIdx], 0.42);
          const hlY = lerp(py[midLoIdx], py[loMidOutIdx], 0.44);
          const lipThick = Math.max(1.2, Math.abs(py[loMidOutIdx] - py[midLoIdx]));
          ctx.fillStyle = pal.paper ? 'rgba(255, 245, 240, 0.5)' : 'rgba(255, 232, 224, 0.6)';
          ctx.beginPath();
          ctx.ellipse(
            hlX,
            hlY,
            Math.max(1.1, mouthW * 0.16 * clamp(ncz, 0.4, 1)),
            Math.max(0.55, lipThick * 0.22),
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        }
      } else {
        // Clean studio Anime mouth: delicate soft peach-coral tint beneath mouth line + crisp tiny highlight
        const hlX = lerp(px[midLoIdx], px[loMidOutIdx], 0.36);
        const hlY = lerp(py[midLoIdx], py[loMidOutIdx], 0.36);
        const lipThick = Math.max(1.0, Math.abs(py[loMidOutIdx] - py[midLoIdx]));
        ctx.save();
        const blushR = Math.max(2.5, mouthW * 0.36);
        const lipGlow = ctx.createRadialGradient(hlX, hlY, 0.2, hlX, hlY, blushR);
        const lc = pal.lipLo;
        lipGlow.addColorStop(0, `rgba(${lc[0]}, ${lc[1]}, ${lc[2]}, 0.38)`);
        lipGlow.addColorStop(1, `rgba(${lc[0]}, ${lc[1]}, ${lc[2]}, 0)`);
        ctx.fillStyle = lipGlow;
        ctx.beginPath();
        ctx.ellipse(hlX, hlY, blushR, Math.max(1.0, lipThick * 0.52), 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alpha * 0.72;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(hlX, hlY - lipThick * 0.06, Math.max(0.9, mouthW * 0.12), Math.max(0.4, lipThick * 0.14), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Soft mentolabial chin cleft shadow right beneath lower lip (skip flat oval sticker when portrait 3D mesh handles chin shading)
    if (face.chinCleftIdx >= 0 && skinStyle !== 'anime' && !naturalPortrait) {
      const cleftV = shell.verts[face.chinCleftIdx];
      const [clX, clY, , clSc] = this.projectPt(cam, cleftV.x, cleftV.y, cleftV.z);
      ctx.save();
      ctx.globalAlpha = alpha * (skinStyle === 'humana' ? 0.18 : pal.paper ? 0.24 : 0.38);
      ctx.fillStyle = pal.paper ? '#6b3240' : '#3a1426';
      ctx.beginPath();
      ctx.ellipse(
        clX,
        clY,
        Math.max(1.8, mouthW * 0.26),
        Math.max(0.75, clSc * 1.15),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    // 3. Dark warm oral cavity clipped inside the live-deforming mouth opening (softened when natural portrait mouth is closed!)
    const showOralCavity =
      (!naturalPortrait && skinStyle !== 'anime') || mouthOpenAmt > 0.06 || smileAmt > 0.35;
    ctx.save();
    traceMouth();
    ctx.clip();

    if (showOralCavity) {
      ctx.fillStyle = skinStyle === 'anime' ? '#8c3548' : pal.paper ? '#4a1824' : '#2a0b15';
      traceMouth();
      ctx.fill();
    } else if (naturalPortrait) {
      // Soft natural warm peach-rose interior lip fold (eliminates harsh dark brown bar on closed relaxed mouth!)
      ctx.fillStyle = rgbStr(mixRgb(pal.lipUp, pal.lipLo, 0.25));
      traceMouth();
      ctx.fill();
    }

    // 4. Subtle upper teeth arc when smiling or opening mouth
    if (mouthH > 1.7 && (smileAmt > 0.22 || mouthOpenAmt > 0.08)) {
      const teethVis = clamp((mouthH - 1.5) / 5.5, 0, 1);
      const tLeft = lerp(px[leftIdx], px[rightIdx], 0.14);
      const tRight = lerp(px[leftIdx], px[rightIdx], 0.86);
      const tTopY = Math.min(py[midUpIdx], py[leftIdx], py[rightIdx]);
      const tBotY = py[midUpIdx] + Math.min(mouthH * 0.58, mouthW * 0.18);

      const teethGrad = ctx.createLinearGradient(tLeft, tTopY, tRight, tTopY);
      teethGrad.addColorStop(0.0, 'rgba(215, 198, 192, 0.85)');
      teethGrad.addColorStop(0.25, '#faf4ef');
      teethGrad.addColorStop(0.75, '#faf4ef');
      teethGrad.addColorStop(1.0, 'rgba(215, 198, 192, 0.85)');

      ctx.globalAlpha = alpha * teethVis * 0.94;
      ctx.fillStyle = teethGrad;
      ctx.beginPath();
      ctx.moveTo(tLeft, tTopY - 2);
      ctx.lineTo(tRight, tTopY - 2);
      ctx.lineTo(tRight, tBotY);
      ctx.quadraticCurveTo((tLeft + tRight) * 0.5, tBotY + mouthH * 0.12, tLeft, tBotY);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // 5. Crisp lip parting crease line (smooth Catmull-Rom curve)
    const creasePts: Array<[number, number]> = up.map((idx, k) => {
      if (skinStyle === 'anime' && !showOralCavity && lo.length >= 2) {
        const t = up.length > 1 ? k / (up.length - 1) : 0.5;
        const loPos = t * (lo.length - 1);
        const loA = lo[Math.floor(loPos)];
        const loB = lo[Math.min(lo.length - 1, Math.ceil(loPos))];
        const frac = loPos - Math.floor(loPos);
        const lx = lerp(px[loA], px[loB], frac);
        const ly = lerp(py[loA], py[loB], frac);
        return [(px[idx] + lx) * 0.5, (py[idx] + ly) * 0.5];
      }
      return [px[idx], py[idx]];
    });
    const creaseGrad = ctx.createLinearGradient(px[leftIdx], py[leftIdx], px[rightIdx], py[rightIdx]);
    if (skinStyle === 'anime') {
      creaseGrad.addColorStop(0.0, 'rgba(138, 72, 62, 0.28)');
      creaseGrad.addColorStop(0.25, 'rgba(116, 54, 48, 0.82)');
      creaseGrad.addColorStop(0.75, 'rgba(116, 54, 48, 0.82)');
      creaseGrad.addColorStop(1.0, 'rgba(138, 72, 62, 0.28)');
    } else {
      const col = pal.paper ? 'rgba(78, 24, 38, 0.78)' : 'rgba(34, 8, 22, 0.88)';
      creaseGrad.addColorStop(0.0, col);
      creaseGrad.addColorStop(1.0, col);
    }
    ctx.strokeStyle = creaseGrad;
    ctx.lineWidth = clamp(mouthW * (skinStyle === 'anime' ? 0.044 : 0.048), 0.85, 2.0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.drawSmoothPolyline(ctx, creasePts, true);
    ctx.stroke();

    ctx.restore();
  }

  public renderViewport(
    targetCtx: CanvasRenderingContext2D,
    shell: MeshShell,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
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
    if (vw < 8 || vh < 8) return;
    const skin = opts.skinLayer ?? DEFAULT_SKIN_LAYER;
    const skinStyle = skin.style;
    const pal = resolveLayeredPalette(PALETTES[opts.paletteKey] || PALETTES.paper, skin);
    const facePose = opts.facePose ?? DEFAULT_FACE_POSE;
    const effBlink = clamp(facePose.blink + (opts.autoBlinkAmount ?? 0), 0, 1);
    const headYawRad = (clamp(facePose.headYaw, -35, 35) * Math.PI) / 180;
    const lightVec = this.getKeyLightVec(opts.lightAngleDeg);
    const cam = this.makeCameraBasis(
      yawDeg,
      pitchDeg,
      dist,
      targetX,
      targetY,
      targetZ,
      vw,
      vh,
      ox,
      oy
    );

    this.projectShell(shell, cam);
    this.computeVertexLighting(shell, cam, lightVec, skinStyle, headYawRad);
    const isoPart: IsolationPart = opts.isolationPart ?? (opts.headOnly ? 'head' : 'full');
    const isFull = isoPart === 'full';
    const hasHead = isoPart === 'full' || isoPart === 'head';
    const activeCloth = !isFull || opts.clothState?.enabled === false ? null : opts.cloth ?? null;
    const clothCfg = opts.clothState ?? DEFAULT_CLOTHING_LAYER;
    const clothPal = CLOTH_PALETTES[clothCfg.color] || CLOTH_PALETTES.linho;
    if (activeCloth) {
      this.projectCloth(activeCloth, cam);
      this.computeClothLighting(activeCloth, cam, lightVec);
    }

    const activeShorts =
      !isFull || opts.shortsState?.enabled === false ? null : opts.shorts ?? null;
    const shortsCfg = opts.shortsState ?? DEFAULT_SHORTS_LAYER;
    const sPalRaw = SHORTS_PALETTES[shortsCfg.color] || SHORTS_PALETTES.jeans;
    const shortsPal: ClothPalette = {
      label: sPalRaw.label,
      swatch: sPalRaw.swatch,
      lit: sPalRaw.lit,
      mid: sPalRaw.mid,
      shd: sPalRaw.shd,
      deep: sPalRaw.deep,
      inner: sPalRaw.inner,
      trim: sPalRaw.stitch,
    };
    if (activeShorts && activeShorts.verts.length > 0) {
      this.projectCloth(activeShorts, cam);
      this.computeShortsLighting(activeShorts, cam, lightVec);
    }

    const activeHair = !hasHead || opts.hairState?.enabled === false ? null : opts.hair ?? null;
    const activeScalp =
      !hasHead || opts.hairState?.enabled === false ? null : opts.scalp ?? null;
    const hairOnlyView = Boolean(opts.hairOnlyView && hasHead);
    const hairCfg = opts.hairState ?? DEFAULT_HAIR_LAYER;
    const hPalRaw = HAIR_PALETTES[hairCfg.color] || HAIR_PALETTES.castanho;
    const hairPal: ClothPalette = {
      label: hPalRaw.label,
      swatch: hPalRaw.swatch,
      lit: hPalRaw.lit,
      mid: hPalRaw.mid,
      shd: hPalRaw.shd,
      deep: hPalRaw.deep,
      inner: hPalRaw.deep,
      trim: hPalRaw.tie,
    };
    if (activeHair && activeHair.verts.length > 0) {
      this.projectCloth(activeHair, cam);
      this.computeHairLighting(activeHair, cam, lightVec);
    }
    if (activeScalp && activeScalp.verts.length > 0) {
      this.projectCloth(activeScalp, cam);
      this.computeScalpLighting(activeScalp, cam, lightVec);
    }

    const activeMageOutfit =
      !isFull || hairOnlyView || !opts.mageOutfit || !opts.mageOutfitState?.enabled
        ? null
        : opts.mageOutfit;
    const mageCfg = opts.mageOutfitState ?? DEFAULT_MAGE_OUTFIT_LAYER;
    const magePal = MAGE_OUTFIT_PALETTES[mageCfg.color] || MAGE_OUTFIT_PALETTES.ametista;
    if (activeMageOutfit) {
      for (let pIdx = 0; pIdx < activeMageOutfit.partOrder.length; pIdx++) {
        const p = activeMageOutfit.parts[activeMageOutfit.partOrder[pIdx]];
        if (p.visible) {
          this.projectAndLightMagePart(p, cam, lightVec);
        }
      }
    }

    const visFaces = this.collectVisibleFaces(
      shell,
      cam,
      activeCloth,
      activeShorts,
      activeHair,
      isoPart,
      activeScalp,
      hairOnlyView,
      activeMageOutfit
    );
    if (!visFaces.length) return;

    const drawW = Math.max(1, vw);
    const drawH = Math.max(1, vh);
    const { pw, ph } = this.ensureOffscreenSize(drawW, drawH, opts.dpr);

    const mCtx = this.offMask.getContext('2d')!;
    const sCtx = this.offShade.getContext('2d')!;
    const cCtx = this.offComp.getContext('2d')!;
    const rCtx = this.offRim.getContext('2d')!;
    const iCtx = this.offInk.getContext('2d')!;
    [mCtx, sCtx, cCtx, rCtx, iCtx].forEach((g) => this.resetOffCtx(g, pw, ph, opts.dpr));

    const maskBaseCol = rgbStr(pal.pMid);
    mCtx.fillStyle = maskBaseCol;
    mCtx.strokeStyle = maskBaseCol;
    mCtx.lineWidth = 0.9;
    mCtx.lineJoin = 'round';
    sCtx.lineJoin = 'round';

    const px = shell.px;
    const py = shell.py;
    const vL = this.vNdotL;
    const vNcz = this.vNcz;
    const lipTags = shell.rig.face.lipFaceTag;
    const nailTags = shell.rig.nailFaceTag;
    const fCav = shell.fCavity;

    const cPx = activeCloth ? activeCloth.px : null;
    const cPy = activeCloth ? activeCloth.py : null;
    const cL = this.clothNdotL;
    const cNcz = this.clothNcz;

    const sPx = activeShorts ? activeShorts.px : null;
    const sPy = activeShorts ? activeShorts.py : null;
    const sL = this.shortsNdotL;
    const sNcz = this.shortsNcz;

    const hPx = activeHair ? activeHair.px : null;
    const hPy = activeHair ? activeHair.py : null;
    const hL = this.hairNdotL;
    const hNcz = this.hairNcz;

    const scPx = activeScalp ? activeScalp.px : null;
    const scPy = activeScalp ? activeScalp.py : null;
    const scL = this.scalpNdotL;
    const scNcz = this.scalpNcz;

    for (let i = 0; i < visFaces.length; i++) {
      const entry = visFaces[i];
      const { fi, kind, isBackface } = entry;

      if (kind === 4 && activeScalp && scPx && scPy) {
        const fv = activeScalp.faces[fi].v;
        const i0 = fv[0];
        const i1 = fv[1];
        const i2 = fv[2];
        const alphaAvg = (activeScalp.vAlpha[i0] + activeScalp.vAlpha[i1] + activeScalp.vAlpha[i2]) / 3;
        if (alphaAvg < 0.04) continue;
        if (alphaAvg > 0.45) {
          this.traceFacePath(mCtx, scPx, scPy, fv);
          mCtx.fill();
          mCtx.stroke();
        }
        const nczAvg = (scNcz[i0] + scNcz[i1] + scNcz[i2]) / 3;
        sCtx.save();
        sCtx.globalAlpha = clamp(alphaAvg, 0, 1);
        this.drawSmoothClothTriangle(
          sCtx,
          scPx[i0],
          scPy[i0],
          scPx[i1],
          scPy[i1],
          scPx[i2],
          scPy[i2],
          scL[i0],
          scL[i1],
          scL[i2],
          nczAvg,
          false,
          isBackface,
          hairPal,
          pal,
          skinStyle
        );
        sCtx.restore();
        continue;
      }

      if (kind === 1 && activeCloth && cPx && cPy) {
        const fv = activeCloth.faces[fi].v;
        this.traceFacePath(mCtx, cPx, cPy, fv);
        mCtx.fill();
        mCtx.stroke();

        const isTrim = activeCloth.fTrimTag[fi] === 1;
        const i0 = fv[0];
        for (let k = 1; k < fv.length - 1; k++) {
          const i1 = fv[k];
          const i2 = fv[k + 1];
          const nczAvg = (cNcz[i0] + cNcz[i1] + cNcz[i2]) / 3;
          this.drawSmoothClothTriangle(
            sCtx,
            cPx[i0],
            cPy[i0],
            cPx[i1],
            cPy[i1],
            cPx[i2],
            cPy[i2],
            cL[i0],
            cL[i1],
            cL[i2],
            nczAvg,
            isTrim,
            isBackface,
            clothPal,
            pal,
            skinStyle
          );
        }
        continue;
      }

      if (kind === 2 && activeShorts && sPx && sPy) {
        const fv = activeShorts.faces[fi].v;
        this.traceFacePath(mCtx, sPx, sPy, fv);
        mCtx.fill();
        mCtx.stroke();

        const i0 = fv[0];
        const i1 = fv[1];
        const i2 = fv[2];
        const isTrim =
          (activeShorts.vStitch[i0] + activeShorts.vStitch[i1] + activeShorts.vStitch[i2]) * 0.333 > 0.35;
        const nczAvg = (sNcz[i0] + sNcz[i1] + sNcz[i2]) / 3;
        this.drawSmoothClothTriangle(
          sCtx,
          sPx[i0],
          sPy[i0],
          sPx[i1],
          sPy[i1],
          sPx[i2],
          sPy[i2],
          sL[i0],
          sL[i1],
          sL[i2],
          nczAvg,
          isTrim,
          isBackface,
          shortsPal,
          pal,
          skinStyle
        );
        continue;
      }

      if (kind === 3 && activeHair && hPx && hPy) {
        const fv = activeHair.faces[fi].v;
        this.traceFacePath(mCtx, hPx, hPy, fv);
        mCtx.fill();
        mCtx.stroke();

        const i0 = fv[0];
        const i1 = fv[1];
        const i2 = fv[2];
        const isTie = activeHair.vTieTag[i0] === 1 || activeHair.vTieTag[i1] === 1;
        const haloBoost =
          ((activeHair.vHalo[i0] + activeHair.vHalo[i1] + activeHair.vHalo[i2]) / 3) * 0.28;
        const nczAvg = (hNcz[i0] + hNcz[i1] + hNcz[i2]) / 3;
        this.drawSmoothClothTriangle(
          sCtx,
          hPx[i0],
          hPy[i0],
          hPx[i1],
          hPy[i1],
          hPx[i2],
          hPy[i2],
          clamp(hL[i0] + haloBoost, -1, 1),
          clamp(hL[i1] + haloBoost, -1, 1),
          clamp(hL[i2] + haloBoost, -1, 1),
          nczAvg,
          isTie,
          false,
          hairPal,
          pal,
          skinStyle
        );
        continue;
      }

      if (kind === 5 && activeMageOutfit && entry.partIdx !== undefined) {
        const pName = activeMageOutfit.partOrder[entry.partIdx];
        const p = activeMageOutfit.parts[pName];
        const mc = this.magePartCache[p.name];
        if (!mc) continue;
        const mPx = mc.px;
        const mPy = mc.py;
        const mL = mc.ndotl;
        const t3 = fi * 3;
        const i0 = p.indices[t3];
        const i1 = p.indices[t3 + 1];
        const i2 = p.indices[t3 + 2];

        const x0 = mPx[i0], y0 = mPy[i0];
        const x1 = mPx[i1], y1 = mPy[i1];
        const x2 = mPx[i2], y2 = mPy[i2];
        const tcx = (x0 + x1 + x2) / 3;
        const tcy = (y0 + y1 + y2) / 3;
        const pad = 0.45;
        const v0x = x0 - tcx, v0y = y0 - tcy, l0 = Math.hypot(v0x, v0y) || 1;
        const v1x = x1 - tcx, v1y = y1 - tcy, l1 = Math.hypot(v1x, v1y) || 1;
        const v2x = x2 - tcx, v2y = y2 - tcy, l2 = Math.hypot(v2x, v2y) || 1;
        const px0 = x0 + (v0x / l0) * pad, py0 = y0 + (v0y / l0) * pad;
        const px1 = x1 + (v1x / l1) * pad, py1 = y1 + (v1y / l1) * pad;
        const px2 = x2 + (v2x / l2) * pad, py2 = y2 + (v2y / l2) * pad;

        mCtx.beginPath();
        mCtx.moveTo(px0, py0);
        mCtx.lineTo(px1, py1);
        mCtx.lineTo(px2, py2);
        mCtx.closePath();
        mCtx.fill();
        mCtx.stroke();

        const rawL = ((mL[i0] + mL[i1] + mL[i2]) / 3) * (isBackface ? -1 : 1);
        const shade =
          pName === 'crystal'
            ? 0.85 + 0.3 * smoothstep(-0.4, 0.9, rawL)
            : pName === 'metal'
            ? 0.56 + 0.62 * smoothstep(-0.55, 0.9, rawL)
            : 0.44 + 0.64 * smoothstep(-0.7, 0.85, rawL);

        let rCol = 0;
        let gCol = 0;
        let bCol = 0;
        if (isBackface) {
          const base = pName === 'petticoat' ? ([230, 224, 242] as [number, number, number]) : magePal.innerNavy;
          rCol = Math.round(clamp(base[0] * (0.62 + 0.34 * shade), 0, 255));
          gCol = Math.round(clamp(base[1] * (0.62 + 0.34 * shade), 0, 255));
          bCol = Math.round(clamp(base[2] * (0.62 + 0.34 * shade), 0, 255));
        } else {
          const vc = p.colors;
          const rAvg = ((vc[i0 * 3] + vc[i1 * 3] + vc[i2 * 3]) / 3) * 255;
          const gAvg = ((vc[i0 * 3 + 1] + vc[i1 * 3 + 1] + vc[i2 * 3 + 1]) / 3) * 255;
          const bAvg = ((vc[i0 * 3 + 2] + vc[i1 * 3 + 2] + vc[i2 * 3 + 2]) / 3) * 255;
          rCol = Math.round(clamp(rAvg * shade, 0, 255));
          gCol = Math.round(clamp(gAvg * shade, 0, 255));
          bCol = Math.round(clamp(bAvg * shade, 0, 255));
        }

        sCtx.beginPath();
        sCtx.moveTo(px0, py0);
        sCtx.lineTo(px1, py1);
        sCtx.lineTo(px2, py2);
        sCtx.closePath();
        sCtx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        sCtx.fill();
        continue;
      }

      const fv = shell.faces[fi].v;
      this.traceFacePath(mCtx, px, py, fv);
      mCtx.fill();
      mCtx.stroke();

      const lipTag = lipTags[fi] || 0;
      const nailTag = nailTags ? nailTags[fi] || 0 : 0;
      const cav = fCav[fi] || 0;
      const [blush, orbAmt, bucAmt, earAmt] = this.getFaceTintModifiers(
        shell,
        fi,
        pal,
        facePose.smile,
        skinStyle,
        lipTag
      );

      if (fv.length === 3) {
        const i0 = fv[0];
        const i1 = fv[1];
        const i2 = fv[2];
        const nczAvg = (vNcz[i0] + vNcz[i1] + vNcz[i2]) / 3;
        this.drawSmoothShadedTriangle(
          sCtx,
          px[i0],
          py[i0],
          px[i1],
          py[i1],
          px[i2],
          py[i2],
          vL[i0],
          vL[i1],
          vL[i2],
          nczAvg,
          cav,
          lipTag,
          nailTag,
          blush,
          orbAmt,
          bucAmt,
          earAmt,
          pal,
          skinStyle
        );
      } else {
        // Fan-triangulate quads (Catmull-Clark) so every face receives smooth continuous gradient shading
        const i0 = fv[0];
        for (let k = 1; k < fv.length - 1; k++) {
          const i1 = fv[k];
          const i2 = fv[k + 1];
          const nczAvg = (vNcz[i0] + vNcz[i1] + vNcz[i2]) / 3;
          this.drawSmoothShadedTriangle(
            sCtx,
            px[i0],
            py[i0],
            px[i1],
            py[i1],
            px[i2],
            py[i2],
            vL[i0],
            vL[i1],
            vL[i2],
            nczAvg,
            cav,
            lipTag,
            nailTag,
            blush,
            orbAmt,
            bucAmt,
            earAmt,
            pal,
            skinStyle
          );
        }
      }
    }

    cCtx.drawImage(this.offMask, 0, 0, drawW, drawH);
    cCtx.globalCompositeOperation = 'source-atop';
    cCtx.drawImage(this.offShade, 0, 0, drawW, drawH);

    // Subtle micro-polish pass ("Pele Lisa") — shadows are already pixel-smooth via gradient interpolation,
    // so only a crisp micro-feather is needed, preserving ear helix, nostrils, and fingernail bed detail!
    if (opts.smoothSkin) {
      const zoomFactor = clamp(1520 / Math.max(200, dist), 0.7, 5.2);
      const blurMult = skinStyle === 'anime' ? 0.16 : skinStyle === 'humana' ? 0.34 : 0.24;
      const blurPx = clamp(0.45 + zoomFactor * blurMult, 0.5, 1.45);
      cCtx.save();
      cCtx.globalCompositeOperation = 'source-atop';
      cCtx.filter = `blur(${blurPx.toFixed(2)}px)`;
      cCtx.globalAlpha = skinStyle === 'anime' ? 0.45 : 0.72;
      cCtx.drawImage(this.offShade, 0, 0, drawW, drawH);
      cCtx.filter = 'none';
      cCtx.restore();
    }

    if (opts.showRim && !pal.paper) {
      const rimX = (opts.lightAngleDeg <= 0 ? -1 : 1) * clamp(vw * 0.01, 2.0, 4.6);
      const rimY = clamp(vh * 0.004, 0.8, 1.8);
      rCtx.drawImage(this.offMask, 0, 0, drawW, drawH);
      rCtx.globalCompositeOperation = 'destination-out';
      rCtx.drawImage(this.offMask, rimX, rimY, drawW, drawH);
      rCtx.globalCompositeOperation = 'source-in';
      rCtx.fillStyle = pal.rim;
      rCtx.fillRect(0, 0, drawW, drawH);

      cCtx.save();
      cCtx.globalCompositeOperation = 'source-atop';
      cCtx.globalAlpha = skinStyle === 'anime' ? 0.65 : 0.84;
      cCtx.drawImage(this.offRim, 0, 0, drawW, drawH);
      cCtx.restore();
    }

    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(vx, vy, vw, vh);
    targetCtx.clip();
    targetCtx.translate(vx, vy);

    // Soft ground shadow (shown in Full Body and Isolated Feet views)
    if (isFull || isoPart === 'feet') {
      const floorP = this.projectPt(cam, 0, -412, 0);
      targetCtx.fillStyle = pal.paper ? 'rgba(15, 23, 42, 0.12)' : 'rgba(0, 0, 0, 0.34)';
      targetCtx.beginPath();
      targetCtx.ellipse(floorP[0], floorP[1] + 2, 54 * floorP[3], 12 * floorP[3], 0, 0, Math.PI * 2);
      targetCtx.fill();
    }

    // Pure 2D Canvas Painted Hair — BACK layer (only when head is visible)
    const hair2d = opts.hair2d;
    const hairState2d = opts.hairState ?? DEFAULT_HAIR_LAYER;
    if (hasHead && hair2d && hairState2d.enabled) {
      hair2d.renderBack(targetCtx, {
        shell,
        hairState: hairState2d,
        action: opts.action ?? 'idle',
        animTime: opts.animTime ?? 0,
        headYawDeg: facePose.headYaw,
        paletteKey: opts.paletteKey,
        skinStyle,
        lightAngleDeg: opts.lightAngleDeg,
        showInk: opts.showInk,
        showRim: opts.showRim,
        vx: 0,
        vy: 0,
        vw,
        vh,
        yawDeg,
        pitchDeg,
        dist,
        targetX,
        targetY,
        targetZ,
        ox,
        oy,
      });
    }

    // Crisp outer silhouette ink outline
    if (opts.showInk) {
      iCtx.drawImage(this.offMask, 0, 0, drawW, drawH);
      iCtx.globalCompositeOperation = 'source-in';
      iCtx.fillStyle = pal.ink;
      iCtx.fillRect(0, 0, drawW, drawH);

      targetCtx.save();
      const inkW = clamp(
        Math.min(vw, vh) * (skinStyle === 'anime' ? 0.0031 : skinStyle === 'humana' ? 0.0022 : 0.0028),
        0.8,
        1.65
      );
      targetCtx.globalAlpha = skinStyle === 'humana' ? 0.62 : 0.82;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        targetCtx.drawImage(this.offInk, Math.cos(a) * inkW, Math.sin(a) * inkW, drawW, drawH);
      }
      targetCtx.restore();
    }

    targetCtx.drawImage(this.offComp, 0, 0, drawW, drawH);

    // Crisp 2D Character Face Art Layer anchored directly to live 3D deformed mesh
    const face = shell.rig.face;
    if (hasHead && face.valid && !hairOnlyView) {
      // Smooth airbrushed radial cheek blush (Anime vibrant pink, Fortiche soft warm peach-rose)
      if ((skinStyle === 'anime' || skinStyle === 'fortiche') && face.eyeL && face.eyeR) {
        const drawAirbrushBlush = (eye: FaceSideEyeRig) => {
          const s = eye.side;
          const nRotX = s * 0.28 * Math.cos(headYawRad) + 0.96 * Math.sin(headYawRad);
          const nRotZ = -s * 0.28 * Math.sin(headYawRad) + 0.96 * Math.cos(headYawRad);
          const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
          if (ncz < 0.08) return;
          const inX = shell.px[eye.innerIdx];
          const inY = shell.py[eye.innerIdx];
          const outX = shell.px[eye.outerIdx];
          const outY = shell.py[eye.outerIdx];
          const eyeSpan = Math.max(4, Math.hypot(outX - inX, outY - inY));
          const bx = lerp(inX, outX, 0.56);
          const by = lerp(inY, outY, 0.55) + eyeSpan * (skinStyle === 'fortiche' ? 0.7 : 0.62);
          const rx = Math.max(3, eyeSpan * (skinStyle === 'fortiche' ? 0.72 : 0.62) * clamp(ncz, 0.45, 1));
          const ry = Math.max(2, eyeSpan * (skinStyle === 'fortiche' ? 0.42 : 0.34));
          targetCtx.save();
          targetCtx.translate(bx, by);
          targetCtx.scale(1, ry / rx);
          const g = targetCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
          const baseAlpha = skinStyle === 'fortiche' ? 0.12 : 0.16;
          const aBlush = smoothstep(0.08, 0.35, ncz) * (baseAlpha + facePose.smile * 0.12);
          const rgb = skinStyle === 'fortiche' ? '224, 114, 102' : '248, 138, 134';
          g.addColorStop(0, `rgba(${rgb}, ${aBlush.toFixed(3)})`);
          g.addColorStop(1, `rgba(${rgb}, 0)`);
          targetCtx.fillStyle = g;
          targetCtx.beginPath();
          targetCtx.arc(0, 0, rx, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.restore();
        };
        drawAirbrushBlush(face.eyeL);
        drawAirbrushBlush(face.eyeR);
      }
      if (skin.freckles) {
        this.drawAnchoredFreckles(targetCtx, shell, cam, pal);
      }
      this.drawForticheNose(targetCtx, shell, cam, pal, headYawRad, skinStyle);
      this.drawMouth(
        targetCtx,
        shell,
        cam,
        pal,
        headYawRad,
        facePose.smile,
        facePose.mouthOpen,
        skinStyle
      );
      if (face.eyeL) {
        this.drawArcaneEye(targetCtx, shell, face.eyeL, cam, pal, headYawRad, effBlink, skinStyle);
        this.drawEyebrow(targetCtx, shell, face.eyeL, cam, pal, headYawRad, skinStyle);
      }
      if (face.eyeR) {
        this.drawArcaneEye(targetCtx, shell, face.eyeR, cam, pal, headYawRad, effBlink, skinStyle);
        this.drawEyebrow(targetCtx, shell, face.eyeR, cam, pal, headYawRad, skinStyle);
      }
    }

    // Pure 2D Canvas Painted Hair — FRONT layer (only when head is visible)
    if (hasHead && hair2d && hairState2d.enabled) {
      hair2d.renderFront(targetCtx, {
        shell,
        hairState: hairState2d,
        action: opts.action ?? 'idle',
        animTime: opts.animTime ?? 0,
        headYawDeg: facePose.headYaw,
        paletteKey: opts.paletteKey,
        skinStyle,
        lightAngleDeg: opts.lightAngleDeg,
        showInk: opts.showInk,
        showRim: opts.showRim,
        vx: 0,
        vy: 0,
        vw,
        vh,
        yawDeg,
        pitchDeg,
        dist,
        targetX,
        targetY,
        targetZ,
        ox,
        oy,
      });
    }

    // Optional wireframe / quads overlay (with crisp coral-red highlight on concentric nail cavities + emerald cloth mesh)
    if (opts.showQuadsOverlay) {
      targetCtx.save();
      const bx = shell.px;
      const by = shell.py;
      const nailTags = shell.rig.nailFaceTag;
      const baseLineW = dist < 520 ? 0.72 : 0.55;

      targetCtx.strokeStyle = pal.paper ? 'rgba(15, 23, 42, 0.34)' : 'rgba(125, 211, 252, 0.28)';
      targetCtx.lineWidth = baseLineW;
      targetCtx.beginPath();
      for (let i = 0; i < visFaces.length; i++) {
        if (visFaces[i].kind !== 0) continue;
        const fi = visFaces[i].fi;
        if (nailTags && nailTags[fi] > 0) continue;
        const fv = shell.faces[fi].v;
        targetCtx.moveTo(bx[fv[0]], by[fv[0]]);
        for (let k = 1; k < fv.length; k++) targetCtx.lineTo(bx[fv[k]], by[fv[k]]);
        targetCtx.closePath();
      }
      targetCtx.stroke();

      if (nailTags) {
        // Concentric U-cavity loops in coral-red (matches studio retopo reference)
        targetCtx.strokeStyle = pal.paper ? 'rgba(220, 38, 38, 0.82)' : 'rgba(248, 113, 113, 0.85)';
        targetCtx.lineWidth = baseLineW * 1.15;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          if (visFaces[i].kind !== 0) continue;
          const fi = visFaces[i].fi;
          if (nailTags[fi] !== 1) continue;
          const fv = shell.faces[fi].v;
          targetCtx.moveTo(bx[fv[0]], by[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(bx[fv[k]], by[fv[k]]);
          targetCtx.closePath();
        }
        targetCtx.stroke();

        // Structured 3x3 nail plate quads in crisp dark slate / cyan
        targetCtx.strokeStyle = pal.paper ? 'rgba(15, 23, 42, 0.65)' : 'rgba(186, 230, 253, 0.68)';
        targetCtx.lineWidth = baseLineW * 1.05;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          if (visFaces[i].kind !== 0) continue;
          const fi = visFaces[i].fi;
          if (nailTags[fi] !== 2) continue;
          const fv = shell.faces[fi].v;
          targetCtx.moveTo(bx[fv[0]], by[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(bx[fv[k]], by[fv[k]]);
          targetCtx.closePath();
        }
        targetCtx.stroke();
      }

      // Independent Camada 2 cloth quads in crisp emerald/teal
      if (activeCloth && cPx && cPy) {
        targetCtx.strokeStyle = pal.paper ? 'rgba(13, 148, 136, 0.56)' : 'rgba(52, 211, 153, 0.54)';
        targetCtx.lineWidth = baseLineW * 1.05;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          if (visFaces[i].kind !== 1 || visFaces[i].isBackface) continue;
          const fv = activeCloth.faces[visFaces[i].fi].v;
          targetCtx.moveTo(cPx[fv[0]], cPy[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(cPx[fv[k]], cPy[fv[k]]);
          targetCtx.closePath();
        }
        targetCtx.stroke();
      }

      // Camada 2 shorts mesh in indigo/sky
      if (activeShorts && sPx && sPy) {
        targetCtx.strokeStyle = pal.paper ? 'rgba(67, 56, 202, 0.52)' : 'rgba(96, 165, 250, 0.55)';
        targetCtx.lineWidth = baseLineW * 1.0;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          if (visFaces[i].kind !== 2 || visFaces[i].isBackface) continue;
          const fv = activeShorts.faces[visFaces[i].fi].v;
          targetCtx.moveTo(sPx[fv[0]], sPy[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(sPx[fv[k]], sPy[fv[k]]);
          targetCtx.closePath();
        }
        targetCtx.stroke();
      }

      // Camada 2 sculpted hair mesh in warm amber
      if (activeHair && hPx && hPy) {
        targetCtx.strokeStyle = pal.paper ? 'rgba(180, 83, 9, 0.52)' : 'rgba(251, 191, 36, 0.55)';
        targetCtx.lineWidth = baseLineW * 0.95;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          if (visFaces[i].kind !== 3) continue;
          const fv = activeHair.faces[visFaces[i].fi].v;
          targetCtx.moveTo(hPx[fv[0]], hPy[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(hPx[fv[k]], hPy[fv[k]]);
          targetCtx.closePath();
        }
        targetCtx.stroke();
      }

      // Camada 2 Outfit da Maga wireframe (violet/gold)
      if (activeMageOutfit) {
        targetCtx.strokeStyle = pal.paper ? 'rgba(109, 40, 217, 0.45)' : 'rgba(196, 181, 253, 0.48)';
        targetCtx.lineWidth = baseLineW * 0.95;
        targetCtx.beginPath();
        for (let i = 0; i < visFaces.length; i++) {
          const vf = visFaces[i];
          if (vf.kind !== 5 || vf.isBackface || vf.partIdx === undefined) continue;
          const p = activeMageOutfit.parts[activeMageOutfit.partOrder[vf.partIdx]];
          const mc = this.magePartCache[p.name];
          if (!mc) continue;
          const t3 = vf.fi * 3;
          const i0 = p.indices[t3];
          const i1 = p.indices[t3 + 1];
          const i2 = p.indices[t3 + 2];
          targetCtx.moveTo(mc.px[i0], mc.py[i0]);
          targetCtx.lineTo(mc.px[i1], mc.py[i1]);
          targetCtx.lineTo(mc.px[i2], mc.py[i2]);
          targetCtx.closePath();
        }
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // Real-time Micro-Rebuild Heat Visualizer (thorax breathing, thighs/calves/knees/toes, face expressions & knuckles)
    if (opts.showRebuildOverlay && shell.vRebuildHeat) {
      targetCtx.save();
      const heat = shell.vRebuildHeat;
      const bx = shell.px;
      const by = shell.py;
      targetCtx.lineJoin = 'round';
      const strokeW = dist < 520 ? 1.05 : 0.8;
      for (let i = 0; i < visFaces.length; i++) {
        if (visFaces[i].kind !== 0) continue;
        const fv = shell.faces[visFaces[i].fi].v;
        let hSum = 0;
        for (let k = 0; k < fv.length; k++) hSum += heat[fv[k]];
        const hAvg = hSum / fv.length;
        if (hAvg > 0.08) {
          const a = clamp((hAvg - 0.07) * 1.18, 0, 0.88);
          targetCtx.fillStyle = `rgba(16, 185, 129, ${(a * 0.28).toFixed(3)})`;
          targetCtx.strokeStyle = `rgba(5, 150, 105, ${(a * 0.88).toFixed(3)})`;
          targetCtx.lineWidth = strokeW;
          targetCtx.beginPath();
          targetCtx.moveTo(bx[fv[0]], by[fv[0]]);
          for (let k = 1; k < fv.length; k++) targetCtx.lineTo(bx[fv[k]], by[fv[k]]);
          targetCtx.closePath();
          targetCtx.fill();
          targetCtx.stroke();
        }
      }
      targetCtx.restore();
    }

    // Optional 2D structural symmetry guide overlay
    if (opts.showRedesenhoGLB) {
      targetCtx.save();
      targetCtx.strokeStyle = pal.paper ? 'rgba(13, 148, 136, 0.55)' : 'rgba(94, 234, 212, 0.55)';
      targetCtx.lineWidth = 1.1;
      targetCtx.setLineDash([4, 4]);
      const topP = this.projectPt(cam, 0, 185, 0);
      const botP = this.projectPt(cam, 0, -415, 0);
      targetCtx.beginPath();
      targetCtx.moveTo(topP[0], topP[1]);
      targetCtx.lineTo(botP[0], botP[1]);
      targetCtx.stroke();

      const landmarks = [138, 60, 26, -35, -95, -245];
      targetCtx.strokeStyle = pal.paper ? 'rgba(13, 148, 136, 0.28)' : 'rgba(94, 234, 212, 0.28)';
      for (let i = 0; i < landmarks.length; i++) {
        const ly = landmarks[i];
        const lP = this.projectPt(cam, -72, ly, 0);
        const rP = this.projectPt(cam, 72, ly, 0);
        targetCtx.beginPath();
        targetCtx.moveTo(lP[0], lP[1]);
        targetCtx.lineTo(rP[0], rP[1]);
        targetCtx.stroke();
      }
      targetCtx.setLineDash([]);
      targetCtx.restore();
    }

    // Optional Magnetic Surface-Anchor Pins overlay (ombro, busto, costas, cava)
    if (opts.clothState?.showMagneticPins && activeCloth && activeCloth.magneticPins.length > 0) {
      targetCtx.save();
      const pinColors: Record<string, string> = {
        ombro: '#38bdf8',
        busto: '#f472b6',
        costas: '#2dd4bf',
        cava: '#fbbf24',
      };
      const radiusBase = clamp(Math.min(vw, vh) * 0.0055, 3.0, 4.6);
      for (let i = 0; i < activeCloth.magneticPins.length; i++) {
        const pin = activeCloth.magneticPins[i];
        const vxP = cam.eye[0] - pin.x;
        const vyP = cam.eye[1] - pin.y;
        const vzP = cam.eye[2] - pin.z;
        const vLen = Math.hypot(vxP, vyP, vzP) || 1;
        const ndot = (pin.nx * vxP + pin.ny * vyP + pin.nz * vzP) / vLen;
        if (ndot < -0.12) continue;

        const proj = this.projectPt(cam, pin.x, pin.y, pin.z);
        const pxPin = proj[0];
        const pyPin = proj[1];
        const col = pinColors[pin.zone] || '#38bdf8';
        const alpha = smoothstep(-0.12, 0.2, ndot);

        targetCtx.globalAlpha = alpha * 0.28;
        targetCtx.fillStyle = col;
        targetCtx.beginPath();
        targetCtx.arc(pxPin, pyPin, radiusBase * 1.95, 0, Math.PI * 2);
        targetCtx.fill();

        targetCtx.globalAlpha = alpha;
        targetCtx.fillStyle = col;
        targetCtx.strokeStyle = '#ffffff';
        targetCtx.lineWidth = 1.35;
        targetCtx.beginPath();
        targetCtx.arc(pxPin, pyPin, radiusBase, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // Armature Spine Stick ("Palito no meio") & Joint Bones 2D Overlay
    if (opts.showRigSkeleton && shell.liveRigPose) {
      const lr = shell.liveRigPose;
      const isoPart: IsolationPart = opts.isolationPart ?? (opts.headOnly ? 'head' : 'full');
      const isFull = isoPart === 'full';
      const showHead = isFull || isoPart === 'head';
      const showArms = isFull || isoPart === 'arms';
      const showHandL = showArms || isoPart === 'hands' || isoPart === 'handL';
      const showHandR = showArms || isoPart === 'hands' || isoPart === 'handR';
      const showLegs = isFull || isoPart === 'legs';
      const showFeet = showLegs || isoPart === 'feet';

      targetCtx.save();
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';

      const drawSeg = (a: [number, number, number], b: [number, number, number], col: string, w: number, dashed = false) => {
        const pa = this.projectPt(cam, a[0], a[1], a[2]);
        const pb = this.projectPt(cam, b[0], b[1], b[2]);
        targetCtx.strokeStyle = col;
        targetCtx.lineWidth = w;
        targetCtx.setLineDash(dashed ? [5, 4] : []);
        targetCtx.beginPath();
        targetCtx.moveTo(pa[0], pa[1]);
        targetCtx.lineTo(pb[0], pb[1]);
        targetCtx.stroke();
      };
      const drawJoint = (p: [number, number, number], col: string, r: number) => {
        const pp = this.projectPt(cam, p[0], p[1], p[2]);
        targetCtx.fillStyle = col;
        targetCtx.strokeStyle = pal.paper ? '#0f172a' : '#020617';
        targetCtx.lineWidth = 1.1;
        targetCtx.setLineDash([]);
        targetCtx.beginPath();
        targetCtx.arc(pp[0], pp[1], r, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.stroke();
      };

      const spineCol = pal.paper ? '#0284c7' : '#22d3ee';
      const bridgeCol = pal.paper ? '#0f766e' : '#5eead4';
      const leftCol = pal.paper ? '#2563eb' : '#38bdf8';
      const rightCol = pal.paper ? '#d97706' : '#fb923c';
      const leftTipCol = pal.paper ? '#0ea5e9' : '#7dd3fc';
      const rightTipCol = pal.paper ? '#f59e0b' : '#fdba74';
      const hatCol = '#f472b6';
      const staffCol = pal.paper ? '#7c3aed' : '#c084fc';
      const staffGripCol = '#fbbf24';

      if (isFull) {
        // Central Spine Stick ("Palito da Coluna")
        drawSeg(lr.pelvis, lr.waist, spineCol, 4.2);
        drawSeg(lr.waist, lr.chest, spineCol, 4.2);
        drawSeg(lr.chest, lr.neck, spineCol, 3.8);
        drawSeg(lr.neck, lr.head, spineCol, 3.6);
        drawSeg(lr.head, lr.headTop, spineCol, 3.2);

        drawSeg(lr.chest, lr.shL, bridgeCol, 2.4);
        drawSeg(lr.chest, lr.shR, bridgeCol, 2.4);
        drawSeg(lr.pelvis, lr.hipL, bridgeCol, 2.4);
        drawSeg(lr.pelvis, lr.hipR, bridgeCol, 2.4);
      } else if (showHead) {
        drawSeg(lr.neck, lr.head, spineCol, 3.6);
        drawSeg(lr.head, lr.headTop, spineCol, 3.2);
      } else if (isoPart === 'arms') {
        drawSeg(lr.chest, lr.shL, bridgeCol, 2.4);
        drawSeg(lr.chest, lr.shR, bridgeCol, 2.4);
      }

      if (showArms) {
        drawSeg(lr.shL, lr.elL, leftCol, 2.8);
        drawSeg(lr.elL, lr.wrL, leftCol, 2.6);
        drawSeg(lr.shR, lr.elR, rightCol, 2.8);
        drawSeg(lr.elR, lr.wrR, rightCol, 2.6);
      }
      if (showHandL) {
        drawSeg(lr.wrL, lr.handL, leftCol, 1.9);
        for (let fi = 0; fi < lr.fingersL.length; fi++) {
          const f = lr.fingersL[fi];
          drawSeg(lr.wrL, f.mcp, leftCol, 1.35);
          drawSeg(f.mcp, f.pip, leftCol, 1.25);
          drawSeg(f.pip, f.tip, leftTipCol, 1.15);
        }
      }
      if (showHandR) {
        drawSeg(lr.wrR, lr.handR, rightCol, 1.9);
        for (let fi = 0; fi < lr.fingersR.length; fi++) {
          const f = lr.fingersR[fi];
          drawSeg(lr.wrR, f.mcp, rightCol, 1.35);
          drawSeg(f.mcp, f.pip, rightCol, 1.25);
          drawSeg(f.pip, f.tip, rightTipCol, 1.15);
        }
      }

      if (showLegs) {
        drawSeg(lr.hipL, lr.kneeL, leftCol, 2.8);
        drawSeg(lr.kneeL, lr.ankleL, leftCol, 2.6);
        drawSeg(lr.hipR, lr.kneeR, rightCol, 2.8);
        drawSeg(lr.kneeR, lr.ankleR, rightCol, 2.6);
      }
      if (showFeet) {
        drawSeg(lr.ankleL, lr.toeL, leftCol, 2.1);
        drawSeg(lr.ankleR, lr.toeR, rightCol, 2.1);
      }

      const showStaff = lr.hasStaff && (isFull || isoPart === 'arms');
      if (showStaff) {
        drawSeg(lr.staffBase, lr.staffGrip, staffCol, 2.6);
        drawSeg(lr.staffGrip, lr.staffTop, staffCol, 2.6);
        const gripDist = Math.hypot(
          lr.wrR[0] - lr.staffGrip[0],
          lr.wrR[1] - lr.staffGrip[1],
          lr.wrR[2] - lr.staffGrip[2]
        );
        if (gripDist < 34) {
          drawSeg(lr.wrR, lr.staffGrip, staffGripCol, 1.6, true);
        }
      }

      if (showHead && lr.hasHat) {
        if (lr.hatDetached) {
          drawSeg(lr.headTop, lr.hatPivot, hatCol, 1.8, true);
        }
        drawJoint(lr.hatPivot, hatCol, 4.6);
      }

      if (isFull) {
        drawJoint(lr.pelvis, '#facc15', 4.3);
        drawJoint(lr.waist, spineCol, 3.6);
        drawJoint(lr.chest, '#facc15', 4.3);
        drawJoint(lr.neck, spineCol, 3.4);
        drawJoint(lr.head, '#facc15', 4.0);
        drawJoint(lr.headTop, spineCol, 3.1);
      } else if (showHead) {
        drawJoint(lr.neck, spineCol, 3.4);
        drawJoint(lr.head, '#facc15', 4.0);
        drawJoint(lr.headTop, spineCol, 3.1);
      }
      if (showArms) {
        drawJoint(lr.shL, leftCol, 3.5);
        drawJoint(lr.elL, leftCol, 3.3);
        drawJoint(lr.shR, rightCol, 3.5);
        drawJoint(lr.elR, rightCol, 3.3);
      }
      if (showHandL) {
        drawJoint(lr.wrL, leftCol, 3.0);
        drawJoint(lr.handL, leftCol, 2.2);
        for (let fi = 0; fi < lr.fingersL.length; fi++) {
          const f = lr.fingersL[fi];
          drawJoint(f.mcp, leftCol, 1.6);
          drawJoint(f.pip, leftCol, 1.5);
          drawJoint(f.tip, leftTipCol, 2.0);
        }
      }
      if (showHandR) {
        drawJoint(lr.wrR, rightCol, 3.0);
        drawJoint(lr.handR, rightCol, 2.2);
        for (let fi = 0; fi < lr.fingersR.length; fi++) {
          const f = lr.fingersR[fi];
          drawJoint(f.mcp, rightCol, 1.6);
          drawJoint(f.pip, rightCol, 1.5);
          drawJoint(f.tip, rightTipCol, 2.0);
        }
      }
      if (showStaff) {
        drawJoint(lr.staffBase, staffCol, 3.2);
        drawJoint(lr.staffGrip, staffGripCol, 4.1);
        drawJoint(lr.staffTop, staffCol, 3.6);
      }
      if (showLegs) {
        drawJoint(lr.hipL, leftCol, 3.5);
        drawJoint(lr.kneeL, leftCol, 3.3);
        drawJoint(lr.hipR, rightCol, 3.5);
        drawJoint(lr.kneeR, rightCol, 3.3);
      }
      if (showFeet) {
        drawJoint(lr.ankleL, leftCol, 3.0);
        drawJoint(lr.toeL, leftCol, 2.5);
        drawJoint(lr.ankleR, rightCol, 3.0);
        drawJoint(lr.toeR, rightCol, 2.5);
      }

      targetCtx.setLineDash([]);
      targetCtx.restore();
    }

    targetCtx.restore();
  }

  /**
   * Renders ONLY the crisp 2D Character Face Art Layer (eyes, eyebrows, nose, mouth, blush & freckles)
   * aligned to the exact same 3D camera frustum used by StudioRenderer3D (fov = 31 deg).
   */
  public renderFaceOverlayOnly(
    targetCtx: CanvasRenderingContext2D,
    shell: MeshShell,
    vx: number,
    vy: number,
    vw: number,
    vh: number,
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
    if (vw < 8 || vh < 8) return;
    const face = shell.rig.face;
    if (!face.valid) return;

    const skin = opts.skinLayer ?? DEFAULT_SKIN_LAYER;
    const skinStyle = skin.style;
    if (skinStyle === 'argila' || skinStyle === 'zonas' || skinStyle === 'normal') return;
    const artProfile = opts.faceArtProfile ?? null;
    const basePal = PALETTES[opts.paletteKey] || PALETTES.paper;
    const pal = applyFaceArtProfileToPalette(resolveLayeredPalette(basePal, skin), artProfile);
    const facePose = opts.facePose ?? DEFAULT_FACE_POSE;
    const effBlink = clamp(Math.max(facePose.blink, opts.autoBlinkAmount ?? 0), 0, 1);
    const headYawRad = (facePose.headYaw * Math.PI) / 180;

    const cam = this.makeCameraBasis(
      yawDeg,
      pitchDeg,
      dist,
      targetX,
      targetY,
      targetZ,
      vw,
      vh,
      ox,
      oy
    );
    this.projectShell(shell, cam);

    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(vx, vy, vw, vh);
    targetCtx.clip();
    targetCtx.translate(vx, vy);

    if (!artProfile?.suppressDefaultBlush && (skinStyle === 'anime' || skinStyle === 'fortiche') && face.eyeL && face.eyeR) {
      const drawAirbrushBlush = (eye: FaceSideEyeRig) => {
        const s = eye.side;
        const nRotX = s * 0.28 * Math.cos(headYawRad) + 0.96 * Math.sin(headYawRad);
        const nRotZ = -s * 0.28 * Math.sin(headYawRad) + 0.96 * Math.cos(headYawRad);
        const ncz = nRotX * cam.fz[0] + nRotZ * cam.fz[2];
        if (ncz < 0.08) return;
        const inX = shell.px[eye.innerIdx];
        const inY = shell.py[eye.innerIdx];
        const outX = shell.px[eye.outerIdx];
        const outY = shell.py[eye.outerIdx];
        const eyeSpan = Math.max(4, Math.hypot(outX - inX, outY - inY));
        const bx = lerp(inX, outX, 0.56);
        const by = lerp(inY, outY, 0.55) + eyeSpan * (skinStyle === 'fortiche' ? 0.7 : 0.62);
        const rx = Math.max(3, eyeSpan * (skinStyle === 'fortiche' ? 0.72 : 0.62) * clamp(ncz, 0.45, 1));
        const ry = Math.max(2, eyeSpan * (skinStyle === 'fortiche' ? 0.42 : 0.34));
        targetCtx.save();
        targetCtx.translate(bx, by);
        targetCtx.scale(1, ry / rx);
        const g = targetCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
        const baseAlpha = skinStyle === 'fortiche' ? 0.12 : 0.16;
        const aBlush = smoothstep(0.08, 0.35, ncz) * (baseAlpha + facePose.smile * 0.12);
        const rgb = skinStyle === 'fortiche' ? '224, 114, 102' : '248, 138, 134';
        g.addColorStop(0, `rgba(${rgb}, ${aBlush.toFixed(3)})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        targetCtx.fillStyle = g;
        targetCtx.beginPath();
        targetCtx.arc(0, 0, rx, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
      };
      drawAirbrushBlush(face.eyeL);
      drawAirbrushBlush(face.eyeR);
    }

    if (skin.freckles) {
      this.drawAnchoredFreckles(targetCtx, shell, cam, pal);
    }
    this.drawForticheNose(targetCtx, shell, cam, pal, headYawRad, skinStyle, artProfile);
    this.drawMouth(
      targetCtx,
      shell,
      cam,
      pal,
      headYawRad,
      facePose.smile,
      facePose.mouthOpen,
      skinStyle,
      artProfile
    );
    if (face.eyeL) {
      this.drawArcaneEye(targetCtx, shell, face.eyeL, cam, pal, headYawRad, effBlink, skinStyle, artProfile);
      this.drawEyebrow(targetCtx, shell, face.eyeL, cam, pal, headYawRad, skinStyle, artProfile);
    }
    if (face.eyeR) {
      this.drawArcaneEye(targetCtx, shell, face.eyeR, cam, pal, headYawRad, effBlink, skinStyle, artProfile);
      this.drawEyebrow(targetCtx, shell, face.eyeR, cam, pal, headYawRad, skinStyle, artProfile);
    }

    targetCtx.restore();
  }
}
