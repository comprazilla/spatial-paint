import { DEFAULT_FACE_POSE } from './handRig';
import type { FacePoseState } from './types';

const W = 256;
const H = 256;

let _canvas: HTMLCanvasElement | null = null;
let _ctx: CanvasRenderingContext2D | null = null;
let _baseImageData: ImageData | null = null;
let _workImageData: ImageData | null = null;
let _hasExternalBase = false;
let _lastSig = '';
let _lastFacePose: FacePoseState = { ...DEFAULT_FACE_POSE };
let _lastAutoBlink = 0;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function setPx(data: Uint8ClampedArray, x: number, y: number, r: number, g: number, b: number, a = 255) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const idx = (y * W + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = a;
}

/**
 * Fills a UV rectangle [u0..u1, v0..v1] in glTF UV space (`flipY = false`, where `y = Math.floor(v * H)`).
 */
function fillUVRect(
  data: Uint8ClampedArray,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  fn: (u: number, v: number, x: number, y: number) => [number, number, number, number] | null
) {
  const x0 = Math.max(0, Math.floor(u0 * W));
  const x1 = Math.min(W - 1, Math.ceil(u1 * W));
  const y0 = Math.max(0, Math.floor(v0 * H));
  const y1 = Math.min(H - 1, Math.ceil(v1 * H));
  for (let y = y0; y <= y1; y++) {
    const v = (y + 0.5) / H;
    for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5) / W;
      const res = fn(u, v, x, y);
      if (res) {
        setPx(data, x, y, res[0], res[1], res[2], res[3]);
      }
    }
  }
}

function ensureCanvas(): void {
  if (_canvas && _ctx && _baseImageData && _workImageData) return;
  _canvas = document.createElement('canvas');
  _canvas.width = W;
  _canvas.height = H;
  _ctx = _canvas.getContext('2d');
  if (!_ctx) return;
  _baseImageData = _ctx.createImageData(W, H);
  _workImageData = _ctx.createImageData(W, H);
}

/**
 * Seeds the expression painter with Maga Astral's pixel-accurate 256x256 Texture 1 image
 * decoded from `maga_astral_mirai.json` (`asset.textures[1].dataUri`), preserving 100% of
 * Mono Monet's hand-painted alpha masks for eyebrows, eyelashes, ears, hair shell, and face skin.
 */
export function setMagaAstralBaseImage(img: HTMLImageElement): void {
  ensureCanvas();
  if (!_ctx || !_canvas) return;
  _ctx.clearRect(0, 0, W, H);
  _ctx.drawImage(img, 0, 0, W, H);
  _baseImageData = _ctx.getImageData(0, 0, W, H);
  _hasExternalBase = true;
  _lastSig = '';
  updateMagaAstralExpressionCanvas(_lastFacePose, _lastAutoBlink);
}

/**
 * Updates and returns the live 256x256 Face & Expression Canvas for Maga Astral.
 * `changed` is true whenever the texture pixels were updated and Three.js needs `tex.needsUpdate = true`.
 */
export function updateMagaAstralExpressionCanvas(
  facePose: FacePoseState,
  autoBlinkAmount = 0
): { canvas: HTMLCanvasElement; changed: boolean } {
  ensureCanvas();
  const canvas = _canvas!;
  const ctx = _ctx!;
  const baseData = _baseImageData!.data;
  const workImg = _workImageData!;
  const data = workImg.data;

  _lastFacePose = facePose;
  _lastAutoBlink = autoBlinkAmount;

  if (!_hasExternalBase) {
    return { canvas, changed: false };
  }

  const smile = clamp(facePose.smile, 0, 1);
  const mouthOpen = clamp(facePose.mouthOpen, 0, 1);
  const brow = clamp(facePose.brow, -1, 1);
  const effBlink = clamp(Math.max(facePose.blink, autoBlinkAmount), 0, 1);

  const sig = `${Math.round(smile * 40)}|${Math.round(mouthOpen * 40)}|${Math.round(brow * 40)}|${Math.round(effBlink * 40)}`;
  if (sig === _lastSig) {
    return { canvas, changed: false };
  }
  _lastSig = sig;

  // 1. Copy pixel-accurate 256x256 base texture from maga_astral_mirai.json
  data.set(baseData);

  // 2. Dynamic Cheek Blush Boost on Smile (only inside cheek blush circles on the face skin island)
  if (smile > 0.05) {
    const extraBlush = smile * 0.22;
    fillUVRect(data, 0.035, 0.245, 0.720, 0.795, (u, v, x, y) => {
      const dL = Math.hypot((u - 0.082) / 0.038, (v - 0.756) / 0.025);
      const dR = Math.hypot((u - 0.195) / 0.038, (v - 0.756) / 0.025);
      const bAmt = Math.max(Math.exp(-dL * dL * 1.9), Math.exp(-dR * dR * 1.9)) * extraBlush;
      if (bAmt < 0.01) return null;
      const idx = (y * W + x) * 4;
      const r0 = baseData[idx];
      const g0 = baseData[idx + 1];
      const b0 = baseData[idx + 2];
      const a0 = baseData[idx + 3];
      if (a0 < 200) return null;
      return [
        Math.round(r0 * (1 - bAmt * 0.35) + 246 * (bAmt * 0.35)),
        Math.round(g0 * (1 - bAmt * 0.65) + 106 * (bAmt * 0.65)),
        Math.round(b0 * (1 - bAmt * 0.55) + 132 * (bAmt * 0.55)),
        a0,
      ];
    });
  }

  // 3. Sclera Eyelid Sweep during Blink (u in [0.244, 0.299], v in [0.670, 0.732])
  if (effBlink > 0.02) {
    fillUVRect(data, 0.244, 0.299, 0.670, 0.732, (_u, v) => {
      const tv = clamp((v - 0.672) / (0.729 - 0.672), 0, 1); // 0 = bottom, 1 = top
      const lidLine = 1.0 - effBlink * 0.96;
      if (tv > lidLine + 0.04) {
        return [253, 224, 211, 255];
      }
      if (tv > lidLine - 0.04 && effBlink > 0.05) {
        return [24, 6, 34, 255];
      }
      return null;
    });
  }

  // 4. High-Contrast Golden-Amber & Crimson-Ruby Arcane Iris (u in [0.300, 0.390], v in [0.750, 0.854])
  // Animates pupil dilation with brow/smile, starlight sparkle, and eyelid closure curtain during blink
  const pupilScale = clamp(1.0 - brow * 0.16 + smile * 0.08, 0.76, 1.18);
  fillUVRect(data, 0.300, 0.390, 0.750, 0.854, (u, v, x, y) => {
    const idx = (y * W + x) * 4;
    const baseA = baseData[idx + 3];
    if (baseA < 16) return null;

    const cx = 0.3445, cy = 0.802;
    const rx = 0.042, ry = 0.048;
    const nx = (u - cx) / rx;
    const ny = (v - cy) / ry; // -1 = bottom (v=0.752), +1 = top (v=0.852)
    const r = Math.hypot(nx, ny);

    // Eyelid closure curtain over iris during blink
    const lidY = 1.05 - effBlink * 2.15;
    if (ny > lidY + 0.12) {
      return [0, 0, 0, 0];
    }
    if (ny > lidY - 0.12 && effBlink > 0.04) {
      return [22, 5, 32, baseA];
    }

    if (r > 0.82) {
      return [24, 6, 34, baseA];
    }

    // Starlight catchlight + smile sparkle
    const hl1 = Math.hypot(nx + 0.34, ny - 0.38);
    const hl2 = Math.hypot(nx - 0.36, ny + 0.36);
    const isStarCross =
      (Math.abs(nx + 0.34) < 0.06 && Math.abs(ny - 0.38) < 0.33) ||
      (Math.abs(nx + 0.34) < 0.33 && Math.abs(ny - 0.38) < 0.06);
    if (hl1 < 0.20 + smile * 0.03 || isStarCross) {
      return [255, 255, 255, baseA];
    }
    if (hl2 < 0.12 + smile * 0.04) {
      return [255, 245, 220, baseA];
    }

    const pupilR = Math.hypot(nx / (0.30 * pupilScale), ny / (0.38 * pupilScale));
    if (pupilR < 0.82) {
      return [18, 4, 26, baseA];
    }
    if (pupilR < 1.05) {
      return [255, 215, 85, baseA];
    }

    const tVert = clamp((ny + 0.85) / 1.7, 0, 1);
    const angle = Math.atan2(ny, nx);
    const rays = Math.sin(angle * 16) * 0.5 + 0.5;
    let ir = Math.round(255 * (1 - tVert) + (155 + rays * 35) * tVert);
    let ig = Math.round((195 + rays * 45) * (1 - tVert) + (18 + rays * 14) * tVert);
    let ib = Math.round(25 * (1 - tVert) + (75 + rays * 25) * tVert);

    if (ny > 0.45) {
      const shade = (ny - 0.45) / 0.45;
      ir = Math.round(ir * (1 - shade * 0.42));
      ig = Math.round(ig * (1 - shade * 0.42));
      ib = Math.round(ib * (1 - shade * 0.30));
    }
    return [ir, ig, ib, baseA];
  });

  // 5. Eye Highlight Quads (Object_185: u in [0.365, 0.426], v in [0.548, 0.608]) — fade out when eye closes
  if (effBlink > 0.02) {
    const hlAlphaScale = clamp(1.0 - effBlink * 1.4, 0, 1);
    fillUVRect(data, 0.365, 0.426, 0.548, 0.608, (_u, _v, x, y) => {
      const idx = (y * W + x) * 4;
      return [
        baseData[idx],
        baseData[idx + 1],
        baseData[idx + 2],
        Math.round(baseData[idx + 3] * hlAlphaScale),
      ];
    });
  }

  ctx.putImageData(workImg, 0, 0);
  return { canvas, changed: true };
}
