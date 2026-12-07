import type { PixelPaletteTheme } from './pixelArtHDCompositor';

export type RealPixelResolutionId = '64x48' | '96x64' | '144x96' | '192x128';
export type RealPixelScenarioId = 'urban' | 'grid';
export type RealPixelFocusId = 'scene' | 'character' | 'portrait';
export type RealPixelGenderId = 'female' | 'male';
export type RealPixelOutfitId = 'casual' | 'skirt' | 'scout';
export type RealPixelHairId = 'long' | 'chanel' | 'ponytail' | 'short';
export type RealPixelPoseId = 'idle' | 'walk' | 'wave';
export type RealPixelExprId = 'calm' | 'happy' | 'blink' | 'fierce';

export interface RealPixel2DSettings {
  resolution: RealPixelResolutionId;
  scenario: RealPixelScenarioId;
  focus: RealPixelFocusId;
  paletteTheme: PixelPaletteTheme;
  gender: RealPixelGenderId;
  outfit: RealPixelOutfitId;
  hairStyle: RealPixelHairId;
  hairColor: string;
  topColor: string;
  bottomColor: string;
  pose: RealPixelPoseId;
  expression: RealPixelExprId;
  gridStrength: number; // 0..1 visible quadriculado lines
  outlineOn: boolean;
  sunsetWarmth: number;
}

export const DEFAULT_REAL_PIXEL_2D_SETTINGS: RealPixel2DSettings = {
  resolution: '144x96',
  scenario: 'urban',
  focus: 'scene',
  paletteTheme: 'sunset',
  gender: 'female',
  outfit: 'casual',
  hairStyle: 'long',
  hairColor: '#1f1d2e',
  topColor: '#f5f1e8',
  bottomColor: '#263248',
  pose: 'idle',
  expression: 'calm',
  gridStrength: 0.34,
  outlineOn: true,
  sunsetWarmth: 0.72,
};

export const RESOLUTION_MAP: Record<RealPixelResolutionId, { w: number; h: number }> = {
  '64x48': { w: 64, h: 48 },
  '96x64': { w: 96, h: 64 },
  '144x96': { w: 144, h: 96 },
  '192x128': { w: 192, h: 128 },
};

const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbPack(r: number, g: number, b: number, a = 255): number {
  return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function packHex(hex: string, a = 255): number {
  const [r, g, b] = hexToRgb(hex);
  return rgbPack(r, g, b, a);
}

function shadeHex(hex: string, mul: number, shiftR = 0, shiftG = 0, shiftB = 0): number {
  const [r, g, b] = hexToRgb(hex);
  const nr = Math.max(0, Math.min(255, Math.round(r * mul + shiftR)));
  const ng = Math.max(0, Math.min(255, Math.round(g * mul + shiftG)));
  const nb = Math.max(0, Math.min(255, Math.round(b * mul + shiftB)));
  return rgbPack(nr, ng, nb, 255);
}

function blendPacked(dst: number, r: number, g: number, b: number, alpha: number): number {
  const dr = dst & 255;
  const dg = (dst >> 8) & 255;
  const db = (dst >> 16) & 255;
  const ia = 1 - alpha;
  return rgbPack(
    Math.round(dr * ia + r * alpha),
    Math.round(dg * ia + g * alpha),
    Math.round(db * ia + b * alpha),
    255
  );
}

/**
 * Pure integer RGBA pixel buffer (`Uint32Array`) with crisp zero-AA primitives,
 * Bayer 4x4 ordered pixel dithering, and 1px silhouette outlining.
 */
class PixelBuffer {
  public readonly w: number;
  public readonly h: number;
  public readonly data: Uint32Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint32Array(w * h);
  }

  public clear(col = 0): void {
    this.data.fill(col);
  }

  public px(x: number, y: number, col: number): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    this.data[iy * this.w + ix] = col;
  }

  public getPx(x: number, y: number): number {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return 0;
    return this.data[y * this.w + x];
  }

  public pxAlpha(x: number, y: number, hex: string, alpha: number): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    const idx = iy * this.w + ix;
    const [r, g, b] = hexToRgb(hex);
    this.data[idx] = blendPacked(this.data[idx], r, g, b, alpha);
  }

  public rect(x: number, y: number, w: number, h: number, col: number): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * this.w;
      for (let xx = x0; xx < x1; xx++) {
        this.data[row + xx] = col;
      }
    }
  }

  public ditherRect(x: number, y: number, w: number, h: number, colA: number, colB: number, ratio: number): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * this.w;
      const by = (yy & 3) * 4;
      for (let xx = x0; xx < x1; xx++) {
        const thresh = (BAYER4[by + (xx & 3)] + 0.5) / 16;
        this.data[row + xx] = ratio > thresh ? colB : colA;
      }
    }
  }

  public line(x0: number, y0: number, x1: number, y1: number, col: number): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.px(ix0, iy0, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  public ellipse(cx: number, cy: number, rx: number, ry: number, col: number): void {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const irx = Math.max(1, Math.round(rx));
    const iry = Math.max(1, Math.round(ry));
    for (let dy = -iry; dy <= iry; dy++) {
      for (let dx = -irx; dx <= irx; dx++) {
        const d = (dx * dx) / (irx * irx) + (dy * dy) / (iry * iry);
        if (d <= 1.05) {
          this.px(icx + dx, icy + dy, col);
        }
      }
    }
  }

  public blitSpriteWithOutline(
    sprite: PixelBuffer,
    dstX: number,
    dstY: number,
    outlineCol: number | null
  ): void {
    const ox = Math.round(dstX);
    const oy = Math.round(dstY);
    if (outlineCol !== null) {
      for (let sy = 0; sy < sprite.h; sy++) {
        for (let sx = 0; sx < sprite.w; sx++) {
          if (sprite.getPx(sx, sy) !== 0) continue;
          const hasNeighbor =
            sprite.getPx(sx - 1, sy) !== 0 ||
            sprite.getPx(sx + 1, sy) !== 0 ||
            sprite.getPx(sx, sy - 1) !== 0 ||
            sprite.getPx(sx, sy + 1) !== 0;
          if (hasNeighbor) {
            this.px(ox + sx, oy + sy, outlineCol);
          }
        }
      }
    }
    for (let sy = 0; sy < sprite.h; sy++) {
      for (let sx = 0; sx < sprite.w; sx++) {
        const c = sprite.getPx(sx, sy);
        if (c !== 0) {
          this.px(ox + sx, oy + sy, c);
        }
      }
    }
  }
}

/**
 * Draws the articulated pixel-art Female (or Male) character on a crisp sprite buffer (~54px tall).
 * Can be rendered at 1x inside the city street OR 2x/portrait scale in Character Focus mode!
 */
function renderHeroSprite(
  time: number,
  settings: RealPixel2DSettings
): PixelBuffer {
  const sp = new PixelBuffer(40, 62);
  const cx = 20;
  const isFem = settings.gender === 'female';

  // Palette colors with authentic 3-step pixel shading (Lit, Mid, Shadow)
  const skinLit = packHex('#fbe0cb');
  const skinMid = packHex('#efc1a3');
  const skinShd = packHex('#cc8f78');
  const blush = packHex('#ee8c88');
  const lipCol = isFem ? packHex('#d65c67') : packHex('#bc736a');

  const hairBase = packHex(settings.hairColor);
  const hairShd = shadeHex(settings.hairColor, 0.58, -4, -4, 6);
  const hairHi = shadeHex(settings.hairColor, 1.48, 22, 22, 34);

  const topLit = packHex(settings.topColor);
  const topMid = shadeHex(settings.topColor, 0.84, -4, -4, 2);
  const topShd = shadeHex(settings.topColor, 0.64, -8, -8, 10);

  const botLit = shadeHex(settings.bottomColor, 1.18, 6, 6, 8);
  const botMid = packHex(settings.bottomColor);
  const botShd = shadeHex(settings.bottomColor, 0.68, -6, -6, 4);

  const shoeMain = packHex('#f2efe9');
  const shoeAccent = isFem ? packHex('#d95e6a') : packHex('#3b6fa3');
  const shoeSole = packHex('#2b2f3c');
  const scoutCape = packHex('#285239');
  const scoutCapeShd = packHex('#193625');
  const scoutJacket = packHex('#8a5838');
  const scoutJacketShd = packHex('#5c3822');

  // Animation timers (discrete clean pixel-art beats)
  const isWalking = settings.pose === 'walk';
  const isWaving = settings.pose === 'wave';
  const walkCycle = Math.floor(time * 7) % 4;
  const breath = Math.floor((Math.sin(time * 2.5) + 1) * 0.52); // 0 or 1px subtle breath
  const hairSway = Math.round(Math.sin(time * (isWalking ? 6 : 2.1)) * (isWalking ? 1.2 : 0.7));
  const autoBlink = (time % 3.6) > 3.44;
  const isBlinking = settings.expression === 'blink' || autoBlink;

  const headBob = isWalking ? (walkCycle % 2 === 1 ? -1 : 0) : breath;
  const torsoBob = isWalking ? (walkCycle % 2 === 1 ? -1 : 0) : 0;

  // 1. Back Hair Silhouette (behind head & shoulders so long anime / ponytail flows cleanly!)
  const headY = 10 + headBob;
  if (settings.hairStyle === 'long') {
    const backH = isFem ? 28 : 16;
    for (let dy = 0; dy < backH; dy++) {
      const t = dy / backH;
      const halfW = Math.round(7 + Math.sin(t * Math.PI * 0.75) * 3.5 - (t > 0.75 ? (t - 0.75) * 8 : 0));
      const sway = Math.round(hairSway * t * 1.4);
      sp.rect(cx - halfW + sway, headY + 2 + dy, halfW * 2, 1, dy > 14 ? hairShd : hairBase);
    }
    // Hair tips points
    sp.px(cx - 5 + hairSway, headY + backH + 2, hairShd);
    sp.px(cx + 4 + hairSway, headY + backH + 2, hairShd);
  } else if (settings.hairStyle === 'chanel') {
    sp.rect(cx - 8, headY + 3, 16, 15, hairBase);
    sp.rect(cx - 9 + hairSway, headY + 9, 18, 8, hairShd);
  } else if (settings.hairStyle === 'ponytail') {
    sp.rect(cx - 7, headY + 2, 14, 11, hairBase);
    const tailX = cx + 6 + hairSway;
    sp.rect(tailX, headY + 4, 5, 6, hairBase);
    sp.rect(tailX + 1, headY + 10, 4, 9, hairShd);
    sp.px(tailX + 2, headY + 19, hairShd);
    sp.px(cx + 6, headY + 5, packHex('#d9534f')); // hair tie
  }

  // Optional Scout Cape behind body
  if (settings.outfit === 'scout') {
    sp.rect(cx - 8, headY + 14, 16, 17, scoutCape);
    sp.rect(cx - 9 + hairSway, headY + 22, 18, 9, scoutCapeShd);
  }

  // 2. Legs & Footwear (with 4-frame walk cycle or clean feminine stance!)
  const hipY = 34 + torsoBob;
  const legStrideL = isWalking ? [0, 1, 0, -1][walkCycle] : 0;
  const legStrideR = isWalking ? [0, -1, 0, 1][walkCycle] : 0;

  const drawLeg = (lx: number, stride: number, isLeft: boolean) => {
    const legCol = settings.outfit === 'skirt' ? (isLeft ? skinMid : skinLit) : isLeft ? botShd : botMid;
    const thighW = isFem ? 4 : 4;
    const yBase = hipY + 3;
    const lift = stride < 0 ? -2 : 0;

    if (settings.outfit === 'skirt') {
      // Knee-high socks + sculpted legs
      sp.rect(lx, yBase, thighW, 11 + lift, legCol);
      sp.rect(lx, yBase + 11 + lift, 3, 7, packHex('#282c3a'));
      sp.px(lx, yBase + 11 + lift, packHex('#f3efe6'));
      sp.px(lx + 1, yBase + 11 + lift, packHex('#f3efe6'));
      sp.px(lx + 2, yBase + 11 + lift, packHex('#f3efe6'));
    } else {
      // Fitted Trousers / Sweatpants with shading
      sp.rect(lx, yBase, thighW, 10 + lift, isLeft ? botMid : botLit);
      sp.rect(lx, yBase + 9 + lift, 3, 9, legCol);
      if (isFem && !isLeft) sp.px(lx + 3, yBase + 1, botLit);
    }
    // Sneakers
    const sy = yBase + 18 + lift;
    sp.rect(lx - (isLeft ? 0 : 0), sy, 4, 3, shoeMain);
    sp.px(lx + 1, sy, shoeAccent);
    sp.rect(lx, sy + 3, 4, 1, shoeSole);
  };

  drawLeg(cx - 5 + legStrideL, legStrideL, true);
  drawLeg(cx + 1 + legStrideR, legStrideR, false);

  // 3. Feminine Hip, Waist & Bust Silhouette + Outfit
  const torsoY = 22 + torsoBob;
  const isScout = settings.outfit === 'scout';
  const chestMain = isScout ? scoutJacket : topLit;
  const chestSide = isScout ? scoutJacketShd : topMid;
  const chestShadow = isScout ? scoutJacketShd : topShd;

  // Neck
  sp.rect(cx - 2, torsoY - 3, 4, 4, skinShd);
  sp.rect(cx - 1, torsoY - 2, 2, 3, skinLit);

  if (isFem) {
    // Soft feminine sloped shoulders & fitted upper bust
    sp.rect(cx - 5, torsoY, 10, 3, chestMain);
    sp.rect(cx - 5, torsoY, 2, 3, chestSide); // left shadow shoulder
    // Bust highlight & under-bust shadow line
    sp.rect(cx - 4, torsoY + 3, 9, 4, chestMain);
    sp.rect(cx - 4, torsoY + 3, 2, 4, chestSide);
    sp.rect(cx - 3, torsoY + 6, 7, 1, chestShadow);
    // Cinched hourglass waist!
    sp.rect(cx - 3, torsoY + 7, 7, 4, chestMain);
    sp.rect(cx - 3, torsoY + 7, 2, 4, chestSide);
    sp.px(cx + 3, torsoY + 7, chestShadow);
    // Smooth flared feminine hips / skirt or high-waisted pants
    if (settings.outfit === 'skirt') {
      sp.rect(cx - 5, hipY - 2, 10, 3, botMid);
      sp.rect(cx - 6, hipY + 1, 12, 4, botLit);
      sp.rect(cx - 6, hipY + 1, 3, 4, botShd);
      sp.rect(cx - 5, hipY + 4, 10, 1, botShd);
      // Pleat accents
      sp.px(cx - 2, hipY + 2, botShd);
      sp.px(cx + 2, hipY + 2, botShd);
    } else {
      sp.rect(cx - 4, hipY - 2, 9, 2, botLit);
      sp.rect(cx - 5, hipY, 10, 4, botMid);
      sp.rect(cx - 5, hipY, 2, 4, botShd);
      sp.px(cx + 4, hipY + 1, botLit);
    }
  } else {
    // Athletic straight masculine torso
    sp.rect(cx - 6, torsoY, 12, 7, chestMain);
    sp.rect(cx - 6, torsoY, 3, 7, chestSide);
    sp.rect(cx - 5, torsoY + 7, 10, 5, chestMain);
    sp.rect(cx - 5, torsoY + 7, 2, 5, chestShadow);
    sp.rect(cx - 5, hipY - 1, 10, 5, botMid);
    sp.rect(cx - 5, hipY - 1, 2, 5, botShd);
  }

  // Collar / Cravat detail
  if (isScout) {
    sp.rect(cx - 3, torsoY + 1, 6, 5, packHex('#f3efe7'));
    sp.rect(cx - 2, torsoY + 6, 4, 2, packHex('#ddd6ca'));
  } else {
    sp.rect(cx - 2, torsoY, 4, 1, skinLit);
    sp.px(cx - 3, torsoY + 1, chestShadow);
    sp.px(cx + 2, torsoY + 1, chestShadow);
  }

  // 4. Arms & Hands (with feminine slimness, wave pose, or walk swing)
  const armW = isFem ? 2 : 3;
  const armSwingL = isWalking ? [0, -1, 0, 1][walkCycle] : 0;
  const armSwingR = isWalking ? [0, 1, 0, -1][walkCycle] : 0;

  // Left arm (screen left)
  const lxArm = cx - (isFem ? 7 : 8);
  sp.rect(lxArm, torsoY + 1 + armSwingL, armW, 4, chestSide);
  sp.rect(lxArm, torsoY + 5 + armSwingL, armW, 6, skinMid);
  sp.rect(lxArm, torsoY + 11 + armSwingL, armW, 2, skinShd);

  // Right arm (screen right — waves cheerfully when pose === 'wave'!)
  const rxArm = cx + (isFem ? 5 : 6);
  if (isWaving) {
    const waveOff = Math.round(Math.sin(time * 8) * 1.1);
    sp.rect(rxArm, torsoY - 1, armW, 4, chestMain);
    sp.rect(rxArm + 2, torsoY - 5 + waveOff, 2, 5, skinLit);
    sp.rect(rxArm + 2, torsoY - 7 + waveOff, 3, 2, skinLit);
  } else {
    sp.rect(rxArm, torsoY + 1 + armSwingR, armW, 4, chestMain);
    sp.rect(rxArm, torsoY + 5 + armSwingR, armW, 6, skinLit);
    sp.rect(rxArm, torsoY + 11 + armSwingR, armW, 2, skinMid);
  }

  // 5. Head, Anime Eyes, Blush, Lips & Front Bangs
  // Cranium + softly tapered feminine chin
  sp.rect(cx - 5, headY, 10, 10, skinLit);
  sp.rect(cx - 6, headY + 2, 12, 7, skinLit);
  sp.rect(cx - 6, headY + 2, 2, 7, skinMid); // left shadow cheek
  sp.rect(cx - 4, headY + 10, 8, 2, skinLit);
  sp.rect(cx - 4, headY + 10, 2, 2, skinMid);
  if (isFem) {
    sp.rect(cx - 2, headY + 12, 4, 1, skinShd); // delicate chin point
  } else {
    sp.rect(cx - 3, headY + 12, 6, 1, skinMid);
  }

  // Ears
  sp.rect(cx - 7, headY + 5, 1, 3, skinShd);
  sp.rect(cx + 6, headY + 5, 1, 3, skinMid);

  // Expressive Pixel Eyes!
  const eyeY = headY + 6;
  const eyeCol = isFem ? packHex('#296a7a') : packHex('#3b4a5e');
  const eyeDark = packHex('#181926');
  const sclera = packHex('#ffffff');
  const whiteHi = packHex('#ffffff');

  if (isBlinking) {
    sp.rect(cx - 4, eyeY + 1, 3, 1, eyeDark);
    sp.rect(cx + 2, eyeY + 1, 3, 1, eyeDark);
  } else if (settings.expression === 'happy') {
    // Cheerful curved anime smile-eyes ^_^
    sp.px(cx - 4, eyeY + 1, eyeDark);
    sp.px(cx - 3, eyeY, eyeDark);
    sp.px(cx - 2, eyeY + 1, eyeDark);
    sp.px(cx + 2, eyeY + 1, eyeDark);
    sp.px(cx + 3, eyeY, eyeDark);
    sp.px(cx + 4, eyeY + 1, eyeDark);
  } else {
    // Crisp 3x3 pixel anime eyes (upper lash + iris + white catchlight!)
    // Left eye
    sp.rect(cx - 4, eyeY, 3, 1, eyeDark); // upper lash
    sp.px(cx - 4, eyeY + 1, sclera);
    sp.px(cx - 3, eyeY + 1, eyeCol);
    sp.px(cx - 2, eyeY + 1, eyeDark);
    sp.px(cx - 3, eyeY + 2, eyeDark);
    sp.px(cx - 2, eyeY + 2, eyeCol);
    sp.px(cx - 4, eyeY + 2, whiteHi);
    // Right eye
    sp.rect(cx + 2, eyeY, 3, 1, eyeDark); // upper lash
    sp.px(cx + 2, eyeY + 1, eyeCol);
    sp.px(cx + 3, eyeY + 1, eyeDark);
    sp.px(cx + 4, eyeY + 1, sclera);
    sp.px(cx + 2, eyeY + 2, eyeCol);
    sp.px(cx + 3, eyeY + 2, eyeDark);
    sp.px(cx + 4, eyeY + 2, whiteHi);

    // Eyebrows
    if (settings.expression === 'fierce') {
      sp.line(cx - 4, eyeY - 2, cx - 2, eyeY - 1, hairShd);
      sp.line(cx + 4, eyeY - 2, cx + 2, eyeY - 1, hairShd);
    } else {
      sp.rect(cx - 4, eyeY - 2, 3, 1, hairShd);
      sp.rect(cx + 2, eyeY - 2, 3, 1, hairShd);
    }
  }

  // Blush + Nose dot + Mouth
  if (isFem) {
    sp.px(cx - 5, eyeY + 3, blush);
    sp.px(cx + 5, eyeY + 3, blush);
  }
  sp.px(cx, eyeY + 3, skinShd); // nose shadow
  if (settings.expression === 'happy') {
    sp.rect(cx - 1, headY + 10, 3, 1, lipCol);
  } else {
    sp.rect(cx - 1, headY + 10, 2, 1, lipCol);
  }

  // Top Hair Crown + Layered Anime Bangs + Side Locks + Specular Band
  sp.rect(cx - 6, headY - 2, 12, 5, hairBase);
  sp.rect(cx - 5, headY - 3, 10, 2, hairBase);
  // Crisp anime specular highlight strip across hair
  sp.rect(cx - 3, headY, 2, 1, hairHi);
  sp.rect(cx + 1, headY, 3, 1, hairHi);

  // Bangs framing forehead
  sp.rect(cx - 6, headY + 2, 3, 4, hairBase);
  sp.rect(cx - 2, headY + 2, 2, 3, hairBase);
  sp.rect(cx + 1, headY + 2, 2, 3, hairBase);
  sp.rect(cx + 4, headY + 2, 2, 4, hairBase);

  // Cheek-framing locks for feminine hairstyles
  if (settings.hairStyle === 'long' || settings.hairStyle === 'chanel' || settings.hairStyle === 'ponytail') {
    sp.rect(cx - 7, headY + 2, 2, 10, hairShd);
    sp.rect(cx + 5, headY + 2, 2, 10, hairBase);
  }

  return sp;
}

/**
 * Draws the tiny 16px-tall pixel-art people inside the Mercearia & Café windows or sidewalk!
 */
function drawTinyPixelPerson(
  buf: PixelBuffer,
  x: number,
  footY: number,
  shirtHex: string,
  pantsHex: string,
  hairHex: string,
  apronHex: string | null,
  armLift: number,
  stepPhase: number,
  facingRight: boolean,
  propColor?: string
): void {
  const skin = packHex('#f2c6a6');
  const shirt = packHex(shirtHex);
  const pants = packHex(pantsHex);
  const hair = packHex(hairHex);
  const dark = packHex('#1b1926');

  // Outline silhouette + body
  const lx = Math.round(x);
  const ly = Math.round(footY);

  // Legs
  buf.rect(lx - 2 + stepPhase, ly - 5, 2, 5, pants);
  buf.rect(lx + 1 - stepPhase, ly - 5, 2, 5, pants);
  // Torso
  buf.rect(lx - 2, ly - 10, 5, 5, shirt);
  if (apronHex) {
    buf.rect(lx - 1, ly - 9, 3, 5, packHex(apronHex));
  }
  // Head + Hair
  buf.rect(lx - 2, ly - 14, 4, 4, skin);
  buf.rect(lx - 2, ly - 15, 4, 2, hair);
  buf.px(facingRight ? lx + 1 : lx - 2, ly - 13, dark); // eye

  // Animated Arm reaching / scanning / holding basket
  const armDir = facingRight ? 1 : -1;
  const ay = ly - 9 - Math.round(armLift);
  buf.rect(lx + armDir * 3, ay, 2, 3, skin);
  if (propColor) {
    buf.rect(lx + armDir * 4, ay + 2, 3, 2, packHex(propColor));
  }
}

/**
 * Draws a crisp 26x12 pixel-art vehicle with rotating wheel hub pixels, windows, headlights & taillights!
 */
function drawPixelCar(
  buf: PixelBuffer,
  x: number,
  roadBottomY: number,
  bodyHex: string,
  dir: 1 | -1,
  wheelPhase: number,
  isVan: boolean,
  isTaxi: boolean,
  isNight: boolean
): void {
  const body = packHex(bodyHex);
  const bodyShd = shadeHex(bodyHex, 0.72, -4, -4, 4);
  const bodyHi = shadeHex(bodyHex, 1.25, 18, 18, 12);
  const dark = packHex('#14131d');
  const win = packHex('#8ed0ef');
  const winHi = packHex('#dcf4ff');
  const tire = packHex('#1c1e26');
  const hub = wheelPhase % 2 === 0 ? packHex('#d5dce6') : packHex('#8a93a3');

  const cx = Math.round(x);
  const by = Math.round(roadBottomY);
  const w = isVan ? 26 : 24;
  const hw = Math.floor(w / 2);

  // Drop shadow on asphalt
  buf.rect(cx - hw + 1, by, w - 2, 1, packHex('#1b1d26'));

  // Lower body + outline
  buf.rect(cx - hw, by - 6, w, 5, dark);
  buf.rect(cx - hw + 1, by - 5, w - 2, 3, body);
  buf.rect(cx - hw + 1, by - 3, w - 2, 1, bodyShd);

  // Cabin / Roof
  if (isVan) {
    buf.rect(cx - hw, by - 11, w - 1, 6, dark);
    buf.rect(cx - hw + 1, by - 10, w - 3, 5, body);
    buf.rect(cx - hw + 2, by - 10, w - 5, 1, bodyHi);
    // Van side windows
    buf.rect(cx - hw + 3, by - 9, 5, 3, win);
    buf.rect(cx - hw + 10, by - 9, 5, 3, win);
    buf.rect(cx + (dir > 0 ? 5 : -hw + 2), by - 9, 4, 3, winHi);
  } else {
    const cabX = dir > 0 ? cx - 7 : cx - 5;
    buf.rect(cabX - 1, by - 10, 14, 5, dark);
    buf.rect(cabX, by - 9, 12, 4, body);
    buf.rect(cabX + 1, by - 9, 10, 1, bodyHi);
    buf.rect(cabX + 1, by - 8, 4, 2, win);
    buf.rect(cabX + 6, by - 8, 5, 2, win);
    buf.px(cabX + (dir > 0 ? 9 : 2), by - 8, winHi);
    if (isTaxi) {
      buf.rect(cx - 2, by - 12, 4, 2, packHex('#ffe97d'));
    }
  }

  // Headlight + beam + Taillight
  const frontX = dir > 0 ? cx + hw - 1 : cx - hw;
  const backX = dir > 0 ? cx - hw : cx + hw - 1;
  buf.px(frontX, by - 4, packHex('#fff7b8'));
  buf.px(backX, by - 4, packHex('#ff3838'));
  if (isNight) {
    for (let k = 1; k <= 5; k++) {
      buf.pxAlpha(frontX + dir * k, by - 4, '#ffe696', 0.45 - k * 0.07);
      if (k <= 3) buf.pxAlpha(frontX + dir * k, by - 3, '#ffe696', 0.25);
    }
    buf.pxAlpha(backX - dir, by - 4, '#ff4040', 0.45);
  }

  // 2 Rotating Wheels
  for (const wx of [cx - 7, cx + 6]) {
    buf.rect(wx - 2, by - 3, 4, 4, tire);
    buf.px(wx - 1, by - 2, hub);
    buf.px(wx, by - 1, hub);
  }
}

/**
 * Draws the full living Pixel-Art Urban City Block (Mercearia & Café windows with animated interiors,
 * passing cars, crosswalk, sidewalk & streetlamp) inside the exact integer buffer `buf`.
 */
function renderUrbanBackdrop2D(
  buf: PixelBuffer,
  time: number,
  settings: RealPixel2DSettings
): void {
  const W = buf.w;
  const H = buf.h;
  const isNight = settings.paletteTheme === 'night';
  const isSunset = settings.paletteTheme === 'sunset';
  const isPaper = settings.paletteTheme === 'paper';

  // Vertical layout fractions so 64x48, 96x64, 144x96, and 192x128 all compose cleanly!
  const skyH = Math.round(H * 0.66);
  const farWalkY = Math.round(H * 0.63);
  const roadTopY = Math.round(H * 0.69);
  const roadBotY = Math.round(H * 0.85);
  const nearWalkY = roadBotY;

  // 1. Quantized Bayer-dithered Sky Gradient
  const skyStops = isNight
    ? ['#0f1428', '#1a2442', '#28385c', '#384e78']
    : isPaper
    ? ['#dfe6ee', '#ebe6dc', '#f2ede2', '#e8e2d6']
    : isSunset
    ? ['#2b2345', '#6e3b54', '#c2614d', '#efb166']
    : ['#3c6cb0', '#6498d2', '#97c2eb', '#cbe1f5'];

  const bandH = Math.ceil(skyH / 3);
  for (let b = 0; b < 3; b++) {
    const cA = packHex(skyStops[b]);
    const cB = packHex(skyStops[b + 1]);
    const yStart = b * bandH;
    const hBand = Math.min(bandH, skyH - yStart);
    for (let dy = 0; dy < hBand; dy++) {
      buf.ditherRect(0, yStart + dy, W, 1, cA, cB, dy / Math.max(1, hBand));
    }
  }

  // Drifting pixel clouds or night stars
  if (isNight) {
    const starCol = packHex('#fff8d6');
    for (let i = 0; i < 14; i++) {
      const sx = (i * 29 + 7) % W;
      const sy = (i * 17 + 3) % Math.max(8, Math.floor(H * 0.28));
      if (((Math.floor(time * 2 + i) % 5) !== 0)) {
        buf.px(sx, sy, starCol);
      }
    }
  } else {
    const cloudCol = packHex(isSunset ? '#f7ca8f' : '#ffffff');
    const cloudShd = packHex(isSunset ? '#d68265' : '#c6d6eb');
    for (let c = 0; c < 3; c++) {
      const cx = Math.floor(((c * 58 + time * 2.2) % (W + 40)) - 20);
      const cy = 6 + (c % 2) * 7;
      buf.rect(cx, cy + 2, 22, 3, cloudShd);
      buf.rect(cx + 2, cy + 1, 18, 2, cloudCol);
      buf.rect(cx + 6, cy, 9, 2, cloudCol);
    }
  }

  // 2. Distant Skyline Silhouettes behind rooftops
  const silCol = packHex(isNight ? '#1b2238' : isSunset ? '#4c3451' : '#7388a6');
  const bldgHeights = [0.46, 0.56, 0.42, 0.52, 0.44];
  const segW = Math.ceil(W / bldgHeights.length);
  for (let i = 0; i < bldgHeights.length; i++) {
    const bh = Math.round(H * bldgHeights[i]);
    buf.rect(i * segW, farWalkY - bh, segW - 2, bh, silCol);
  }

  // 3. Main City Block Storefronts: LIVRARIA (left) + MERCEARIA (center-left) + CAFÉ (right)
  const bldgTop = Math.round(H * 0.14);
  const bldgH = farWalkY - bldgTop;
  const mercX = Math.round(W * 0.16);
  const mercW = Math.round(W * 0.44);
  const cafeX = mercX + mercW + 2;
  const cafeW = Math.max(24, W - cafeX + 2);

  const brickA = packHex(isNight ? '#4d2b31' : '#9c4b40');
  const brickB = packHex(isNight ? '#3c2128' : '#853d34');
  const brickMortar = packHex(isNight ? '#2b1820' : '#653732');
  const creamWall = packHex(isNight ? '#7a6f68' : '#d2bc9d');
  const darkTrim = packHex('#222634');
  const winGlow = packHex(isNight ? '#ffda78' : isSunset ? '#ffe399' : '#d6ecf7');
  const winWarm = packHex(isNight ? '#f6b34e' : isSunset ? '#f5be6b' : '#b7d4e6');

  // Left Bookshop edge
  buf.rect(0, bldgTop + 6, mercX - 1, bldgH - 6, packHex(isNight ? '#273c46' : '#4a6f75'));
  buf.rect(2, farWalkY - Math.round(bldgH * 0.45), Math.max(6, mercX - 6), Math.round(bldgH * 0.36), winWarm);
  buf.rect(0, bldgTop + 10, Math.max(4, mercX - 4), 4, packHex('#2b4f78'));

  // MERCEARIA Brick Building + Upper Floor Lit Apartment Windows
  buf.rect(mercX, bldgTop, mercW, bldgH, brickMortar);
  for (let py = bldgTop; py < farWalkY; py += 2) {
    for (let px = mercX; px < mercX + mercW; px += 4) {
      const off = ((py >> 1) & 1) * 2;
      buf.rect(px + off, py, 3, 1, ((px + py) % 6 === 0) ? brickB : brickA);
    }
  }
  buf.rect(mercX - 1, bldgTop - 2, mercW + 2, 3, creamWall); // cornice
  // Rooftop Water Tower silhouette
  const wtX = mercX + mercW - 14;
  buf.px(wtX + 2, bldgTop - 4, darkTrim);
  buf.px(wtX + 7, bldgTop - 4, darkTrim);
  buf.rect(wtX + 1, bldgTop - 10, 8, 6, packHex('#7d5438'));
  buf.rect(wtX, bldgTop - 12, 10, 2, darkTrim);

  // Upper Apartment Windows on Mercearia
  const aptY = bldgTop + 6;
  const aptWinW = Math.max(5, Math.round(mercW * 0.14));
  const aptWinH = Math.max(6, Math.round(bldgH * 0.22));
  for (let wi = 0; wi < 3; wi++) {
    const wx = mercX + Math.round((mercW - 6) * (0.12 + wi * 0.33));
    buf.rect(wx - 1, aptY - 1, aptWinW + 2, aptWinH + 2, darkTrim);
    buf.rect(wx, aptY, aptWinW, aptWinH, wi === 1 && isNight ? packHex('#3b4258') : winGlow);
    // Tiny window crossbar & flower box
    buf.rect(wx, aptY + Math.floor(aptWinH / 2), aptWinW, 1, darkTrim);
    buf.rect(wx - 1, aptY + aptWinH + 1, aptWinW + 2, 2, packHex('#3c7844'));
  }

  // MERCEARIA Ground-Floor Illuminated Storefront Interior (clearly visible through window!)
  const shopTop = farWalkY - Math.max(16, Math.round(H * 0.27));
  const shopH = farWalkY - shopTop;
  const winLeft = mercX + 4;
  const winW = Math.max(18, mercW - 8);
  const winTop = shopTop + 5;
  const winH = Math.max(11, shopH - 7);

  // Shop header & pixel signboard + green-cream striped awning
  buf.rect(mercX + 1, shopTop - 3, mercW - 2, 5, packHex('#1c4631'));
  buf.rect(mercX + 6, shopTop - 2, Math.max(10, mercW - 12), 3, packHex('#f3ce74'));
  for (let ax = mercX + 2; ax < mercX + mercW - 2; ax += 2) {
    buf.rect(ax, shopTop + 2, 1, 3, (ax & 2) === 0 ? packHex('#286d48') : packHex('#f3ead6'));
  }

  // Interior warm wall + ceiling lamp glow
  buf.rect(winLeft, winTop, winW, winH, packHex('#efe0c1'));
  buf.rect(winLeft, winTop, winW, 2, packHex('#d5bf96'));
  // Hanging warm bulb inside Mercearia
  const bulbX = winLeft + Math.floor(winW * 0.45);
  buf.px(bulbX, winTop + 1, darkTrim);
  buf.rect(bulbX - 1, winTop + 2, 3, 1, packHex('#ffe88a'));

  // Stocked Grocery Shelves inside Mercearia (colorful fruit & jar pixels!)
  const shelfX = winLeft + 3;
  const shelfW = Math.max(10, winW - 6);
  const itemColors = ['#e04c3c', '#f3a638', '#4da852', '#4c8ac8', '#f2df6d'];
  for (let sr = 0; sr < 2; sr++) {
    const sy = winTop + 4 + sr * 4;
    buf.rect(shelfX, sy + 2, shelfW, 1, packHex('#7b4f30'));
    for (let sx = shelfX; sx < shelfX + shelfW - 1; sx += 3) {
      buf.rect(sx, sy, 2, 2, packHex(itemColors[(sx + sr) % itemColors.length]));
    }
  }

  // Grocer (behind counter) & Shopper (with red basket) animated INSIDE Mercearia!
  const gArm = Math.sin(time * 2.5) > 0 ? 2 : 0;
  const grocerX = winLeft + Math.floor(winW * 0.30);
  drawTinyPixelPerson(buf, grocerX, farWalkY - 1, '#f4efe4', '#2e3646', '#4a3224', '#2c6b47', gArm, 0, true);

  // Shopper pacing gently inside Mercearia aisle
  const shopWalk = Math.round(Math.sin(time * 0.9) * Math.max(2, winW * 0.14));
  const shopperX = winLeft + Math.floor(winW * 0.68) + shopWalk;
  const sArm = Math.sin(time * 2.1) > 0.3 ? 2 : 0;
  drawTinyPixelPerson(
    buf,
    shopperX,
    farWalkY - 1,
    '#dc6c54',
    '#344966',
    '#1f1b24',
    null,
    sArm,
    Math.abs(shopWalk) % 2,
    shopWalk <= 0,
    '#d9483b'
  );

  // Foreground Checkout Counter inside bottom of Mercearia window (drawn in front of grocer waist!)
  const cntW = Math.max(8, Math.floor(winW * 0.42));
  buf.rect(winLeft + 2, farWalkY - 6, cntW, 5, packHex('#8a5738'));
  buf.rect(winLeft + 2, farWalkY - 7, cntW, 1, packHex('#f3e8d2'));
  buf.rect(winLeft + 4, farWalkY - 9, 3, 2, packHex('#7c8796')); // register

  // Glass window border + crisp diagonal glass shine pixels!
  buf.rect(winLeft - 1, winTop - 1, winW + 2, 1, darkTrim);
  buf.rect(winLeft - 1, farWalkY - 2, winW + 2, 2, darkTrim);
  for (let g = 0; g < Math.min(8, winH - 2); g++) {
    buf.pxAlpha(winLeft + 3 + g, winTop + winH - 2 - g, '#e8f7ff', 0.48);
    if (winW > 22) buf.pxAlpha(winLeft + 18 + g, winTop + winH - 2 - g, '#e8f7ff', 0.36);
  }

  // Outdoor fruit crates under Mercearia awning
  buf.rect(mercX + 2, farWalkY - 4, 5, 4, packHex('#8f5e3b'));
  buf.rect(mercX + 2, farWalkY - 5, 5, 1, packHex('#e8523c'));
  buf.rect(mercX + 8, farWalkY - 4, 5, 4, packHex('#8f5e3b'));
  buf.rect(mercX + 8, farWalkY - 5, 5, 1, packHex('#64b54a'));

  // CAFÉ & PADARIA (Right Storefront with Barista & Customer inside window!)
  buf.rect(cafeX, bldgTop + 4, cafeW, bldgH - 4, creamWall);
  for (let wi = 0; wi < 2; wi++) {
    const wx = cafeX + 5 + wi * Math.max(10, Math.floor(cafeW * 0.42));
    if (wx + 6 < W) {
      buf.rect(wx, aptY + 2, 6, aptWinH, winGlow);
      buf.rect(wx, aptY + 2 + Math.floor(aptWinH / 2), 6, 1, darkTrim);
    }
  }
  const cWinL = cafeX + 3;
  const cWinW = Math.max(14, cafeW - 6);
  buf.rect(cafeX + 1, shopTop - 3, cafeW - 2, 5, packHex('#44261d'));
  for (let ax = cafeX + 2; ax < cafeX + cafeW - 2; ax += 2) {
    buf.rect(ax, shopTop + 2, 1, 3, (ax & 2) === 0 ? packHex('#ab4631') : packHex('#f3e7d4'));
  }
  buf.rect(cWinL, winTop, cWinW, winH, packHex('#ecd3ad'));
  // Barista pouring espresso inside Café!
  const bArm = Math.sin(time * 3.1) > 0 ? 2 : 0;
  drawTinyPixelPerson(buf, cWinL + 6, farWalkY - 1, '#f0e7d8', '#252734', '#5c3b28', '#5e3424', bArm, 0, true);
  if (cWinW > 22) {
    const sip = Math.sin(time * 1.8) > 0.2 ? 2 : 0;
    drawTinyPixelPerson(buf, cWinL + cWinW - 7, farWalkY - 1, '#3b6b7d', '#292e3d', '#1c1d28', null, sip, 0, false, '#ffffff');
  }
  buf.rect(cWinL + 2, farWalkY - 6, Math.min(12, cWinW - 4), 5, packHex('#5e3726'));
  buf.rect(cWinL - 1, farWalkY - 2, cWinW + 2, 2, darkTrim);
  for (let g = 0; g < Math.min(6, winH - 2); g++) {
    buf.pxAlpha(cWinL + 2 + g, winTop + winH - 2 - g, '#e8f7ff', 0.42);
  }

  // 4. Far Sidewalk + Strolling Pedestrian
  buf.rect(0, farWalkY, W, Math.max(3, roadTopY - farWalkY - 1), packHex('#9da3ad'));
  buf.rect(0, roadTopY - 2, W, 2, packHex('#727882'));
  const pedX = Math.floor(((time * 9) % (W + 24)) - 12);
  const pedStep = Math.floor(time * 5) % 2;
  drawTinyPixelPerson(buf, pedX, roadTopY - 1, '#d8b454', '#2e384b', '#38271e', null, pedStep, pedStep, true);

  // 5. Two-Lane Asphalt Road + Crosswalk + Passing Animated Cars
  buf.rect(0, roadTopY, W, roadBotY - roadTopY, packHex('#353944'));
  // Subtle road grain
  for (let rx = 0; rx < W; rx += 5) {
    buf.px(rx, roadTopY + 3, packHex('#2b2f39'));
    buf.px(rx + 2, roadBotY - 3, packHex('#404552'));
  }
  // Dashed yellow lane divider
  const midRoadY = Math.round((roadTopY + roadBotY) * 0.5);
  for (let dx = 2; dx < W; dx += 10) {
    buf.rect(dx, midRoadY, 5, 1, packHex('#e6be53'));
  }
  // Zebra crosswalk stripes
  const cwX = Math.round(W * 0.34);
  for (let cy = roadTopY + 1; cy < roadBotY - 1; cy += 3) {
    buf.rect(cwX, cy, 12, 2, packHex('#e9e5d8'));
  }

  // Passing Pixel Cars (far lane moving left, near lane moving right!)
  const wrapW = W + 44;
  const wheelTick = Math.floor(time * 10);
  const car1X = wrapW - ((Math.round(time * 24) + 20) % wrapW) - 22;
  const car2X = ((Math.round(time * 21) + 45) % wrapW) - 22;
  const car3X = ((Math.round(time * 21) + Math.floor(wrapW * 0.54)) % wrapW) - 22;

  drawPixelCar(buf, car1X, midRoadY + 1, '#4476aa', -1, wheelTick, false, false, isNight);
  drawPixelCar(buf, car2X, roadBotY - 1, '#e6b83c', 1, wheelTick, false, true, isNight);
  drawPixelCar(buf, car3X, roadBotY - 1, '#5ca084', 1, wheelTick, true, false, isNight);

  // 6. Foreground Sidewalk + Curb + Retro Streetlamp + Bench
  buf.rect(0, nearWalkY, W, 2, packHex('#747b85'));
  buf.rect(0, nearWalkY + 2, W, H - nearWalkY - 2, packHex('#9ba1ab'));
  // Sidewalk slab lines
  for (let sy = nearWalkY + 5; sy < H; sy += 4) {
    buf.rect(0, sy, W, 1, packHex('#848a94'));
  }
  for (let sx = 8; sx < W; sx += 18) {
    buf.line(sx, nearWalkY + 2, sx - 6, H, packHex('#848a94'));
  }

  // Retro Streetlamp (left off-center)
  const lampX = Math.max(10, Math.round(W * 0.10));
  const lampTopY = Math.round(H * 0.42);
  buf.rect(lampX - 1, lampTopY, 2, nearWalkY + 3 - lampTopY, darkTrim);
  buf.rect(lampX - 2, nearWalkY + 1, 4, 3, darkTrim);
  buf.rect(lampX, lampTopY, 5, 1, darkTrim);
  buf.rect(lampX + 3, lampTopY + 1, 3, 3, packHex('#ffe68a'));
  if (isNight || isSunset) {
    for (let dy = -3; dy <= 4; dy++) {
      for (let dx = -3; dx <= 4; dx++) {
        if (dx * dx + dy * dy <= 14) {
          buf.pxAlpha(lampX + 4 + dx, lampTopY + 2 + dy, '#ffd978', isNight ? 0.24 : 0.14);
        }
      }
    }
  }
}

/**
 * Pure Checkerboard Quadriculado Backdrop (no street clutter — showcases the character directly inside the pixel grid!)
 */
function renderPureGridBackdrop2D(buf: PixelBuffer, theme: PixelPaletteTheme): void {
  const isPaper = theme === 'paper';
  const cA = packHex(isPaper ? '#ece8e0' : '#1b202e');
  const cB = packHex(isPaper ? '#ded9cf' : '#242a3c');
  for (let y = 0; y < buf.h; y++) {
    const row = y * buf.w;
    for (let x = 0; x < buf.w; x++) {
      buf.data[row + x] = ((x + y) & 1) === 0 ? cA : cB;
    }
  }
}

/**
 * Renders the complete Real Pixel Art 2D scene (`Uint32Array` integer buffer + optional custom painted pixels)
 * onto the visible HTML5 canvas with nearest-neighbor scaling AND crisp visible square grid lines ("Quadriculado")!
 */
export class RealPixelArt2DRenderer {
  private buf = new PixelBuffer(144, 96);
  private offCanvas: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private imgData: ImageData;

  constructor() {
    this.offCanvas = document.createElement('canvas');
    this.offCanvas.width = 144;
    this.offCanvas.height = 96;
    const ctx = this.offCanvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.offCtx = ctx;
    this.imgData = ctx.createImageData(144, 96);
  }

  public getGridSize(settings: RealPixel2DSettings): { w: number; h: number } {
    return RESOLUTION_MAP[settings.resolution];
  }

  /**
   * Maps viewport client offset (px) to exact integer pixel coordinates inside the visible grid!
   */
  public clientToGridCell(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    settings: RealPixel2DSettings
  ): { gx: number; gy: number; rect: { x: number; y: number; w: number; h: number; cellSize: number } } | null {
    const bounds = canvas.getBoundingClientRect();
    const { w: gw, h: gh } = this.getGridSize(settings);
    const drawRect = this.computeDrawRect(canvas.width, canvas.height, gw, gh);
    const scaleX = canvas.width / Math.max(1, bounds.width);
    const scaleY = canvas.height / Math.max(1, bounds.height);
    const cx = (clientX - bounds.left) * scaleX;
    const cy = (clientY - bounds.top) * scaleY;
    const gx = Math.floor((cx - drawRect.x) / drawRect.cellSize);
    const gy = Math.floor((cy - drawRect.y) / drawRect.cellSize);
    if (gx < 0 || gx >= gw || gy < 0 || gy >= gh) return null;
    return { gx, gy, rect: drawRect };
  }

  private computeDrawRect(cw: number, ch: number, gw: number, gh: number) {
    const cellSize = Math.max(1, Math.min(cw / gw, ch / gh));
    const dw = gw * cellSize;
    const dh = gh * cellSize;
    return {
      x: Math.floor((cw - dw) * 0.5),
      y: Math.floor((ch - dh) * 0.5),
      w: dw,
      h: dh,
      cellSize,
    };
  }

  public render(
    targetCanvas: HTMLCanvasElement,
    time: number,
    settings: RealPixel2DSettings,
    paintedPixels: Map<number, string>,
    hoverCell: { gx: number; gy: number } | null
  ): void {
    const { w: gw, h: gh } = this.getGridSize(settings);
    if (this.buf.w !== gw || this.buf.h !== gh) {
      this.buf = new PixelBuffer(gw, gh);
      this.offCanvas.width = gw;
      this.offCanvas.height = gh;
      this.imgData = this.offCtx.createImageData(gw, gh);
    }

    // 1. Background / Urban City Block or Pure Quadriculado Checkerboard
    if (settings.scenario === 'urban') {
      renderUrbanBackdrop2D(this.buf, time, settings);
    } else {
      renderPureGridBackdrop2D(this.buf, settings.paletteTheme);
    }

    // 2. Hero Character inside the Pixel Grid!
    const heroSprite = renderHeroSprite(time, settings);
    const outlineCol = settings.outlineOn ? packHex('#14121d') : null;

    if (settings.focus === 'portrait') {
      // Scale upper-body portrait cleanly 2x inside the grid so facial pixels & hair shine stand out!
      const scale = gh >= 96 ? 2 : 1;
      const sx0 = 6;
      const sy0 = 6;
      const sw = 28;
      const sh = 30;
      const dstX = Math.floor((gw - sw * scale) * 0.5);
      const dstY = Math.floor((gh - sh * scale) * 0.5);
      // Draw 2x scaled silhouette + outline
      const scaled = new PixelBuffer(sw * scale, sh * scale);
      for (let py = 0; py < sh; py++) {
        for (let px = 0; px < sw; px++) {
          const c = heroSprite.getPx(sx0 + px, sy0 + py);
          if (c !== 0) {
            scaled.rect(px * scale, py * scale, scale, scale, c);
          }
        }
      }
      this.buf.blitSpriteWithOutline(scaled, dstX, dstY, outlineCol);
    } else if (settings.focus === 'character') {
      // Center full-body zoomed to fill grid cleanly
      const scale = gh >= 120 ? 2 : 1;
      if (scale === 2) {
        const scaled = new PixelBuffer(heroSprite.w * 2, heroSprite.h * 2);
        for (let py = 0; py < heroSprite.h; py++) {
          for (let px = 0; px < heroSprite.w; px++) {
            const c = heroSprite.getPx(px, py);
            if (c !== 0) scaled.rect(px * 2, py * 2, 2, 2, c);
          }
        }
        const dx = Math.floor((gw - scaled.w) * 0.5);
        const dy = Math.floor((gh - scaled.h) * 0.5);
        this.buf.blitSpriteWithOutline(scaled, dx, dy, outlineCol);
      } else {
        const dx = Math.floor((gw - heroSprite.w) * 0.5);
        const dy = Math.floor((gh - heroSprite.h) * 0.5);
        this.buf.blitSpriteWithOutline(heroSprite, dx, dy, outlineCol);
      }
    } else {
      // Full Scene: character standing right on the foreground sidewalk in front of the Mercearia & crosswalk!
      const footTargetY = settings.scenario === 'urban'
        ? Math.round(gh * 0.96)
        : Math.round(gh * 0.5 + heroSprite.h * 0.5 - 3);
      const scale = gh >= 124 ? 2 : 1;
      if (scale === 2) {
        const scaled = new PixelBuffer(heroSprite.w * 2, heroSprite.h * 2);
        for (let py = 0; py < heroSprite.h; py++) {
          for (let px = 0; px < heroSprite.w; px++) {
            const c = heroSprite.getPx(px, py);
            if (c !== 0) scaled.rect(px * 2, py * 2, 2, 2, c);
          }
        }
        const dx = Math.floor(gw * 0.58 - scaled.w * 0.5);
        const dy = footTargetY - (56 * 2);
        this.buf.blitSpriteWithOutline(scaled, dx, dy, outlineCol);
      } else {
        const dx = Math.floor(gw * 0.58 - heroSprite.w * 0.5);
        const dy = footTargetY - 56;
        // Ground contact shadow on sidewalk
        this.buf.rect(dx + 14, footTargetY - 1, 13, 2, packHex('#5f6470'));
        this.buf.blitSpriteWithOutline(heroSprite, dx, dy, outlineCol);
      }
    }

    // 3. Overlay user custom pixels painted inside the grid
    paintedPixels.forEach((hex, key) => {
      const gx = key % 4096;
      const gy = Math.floor(key / 4096);
      if (gx >= 0 && gx < gw && gy >= 0 && gy < gh) {
        this.buf.px(gx, gy, packHex(hex));
      }
    });

    // 4. Write integer buffer to offscreen canvas & nearest-neighbor scale to viewport canvas
    const out32 = new Uint32Array(this.imgData.data.buffer);
    out32.set(this.buf.data);
    this.offCtx.putImageData(this.imgData, 0, 0);

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;
    const cw = targetCanvas.width;
    const ch = targetCanvas.height;

    ctx.fillStyle = settings.paletteTheme === 'paper' ? '#dedad2' : '#0f0d16';
    ctx.fillRect(0, 0, cw, ch);

    const draw = this.computeDrawRect(cw, ch, gw, gh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offCanvas, draw.x, draw.y, draw.w, draw.h);

    // 5. Crisp Visible Pixel Grid ("Aquele Quadriculado") across every pixel square!
    if (settings.gridStrength > 0.01 && draw.cellSize >= 2.2) {
      const isPaper = settings.paletteTheme === 'paper';
      const alpha = Math.min(0.65, settings.gridStrength * 0.72);
      ctx.strokeStyle = isPaper
        ? `rgba(24, 28, 40, ${alpha.toFixed(2)})`
        : `rgba(255, 255, 255, ${(alpha * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= gw; gx++) {
        const px = Math.floor(draw.x + gx * draw.cellSize) + 0.5;
        ctx.moveTo(px, draw.y);
        ctx.lineTo(px, draw.y + draw.h);
      }
      for (let gy = 0; gy <= gh; gy++) {
        const py = Math.floor(draw.y + gy * draw.cellSize) + 0.5;
        ctx.moveTo(draw.x, py);
        ctx.lineTo(draw.x + draw.w, py);
      }
      ctx.stroke();
    }

    // 6. Crisp Hover Cursor Square inside the Quadriculado
    if (hoverCell && hoverCell.gx >= 0 && hoverCell.gx < gw && hoverCell.gy >= 0 && hoverCell.gy < gh) {
      const hx = draw.x + hoverCell.gx * draw.cellSize;
      const hy = draw.y + hoverCell.gy * draw.cellSize;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(hx + 1, hy + 1, Math.max(2, draw.cellSize - 2), Math.max(2, draw.cellSize - 2));
    }
  }
}
