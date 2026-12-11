import * as THREE from 'three';
import { splitOrthographicDatasheetIfWide } from './datasheetSplitter';
import { captureMultiPoseReference } from './referenceCapture3D';
import type { CharacterDNA, ReferenceCaptureResult } from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * REAL Runtime 1..4 Pose Reference Image Capture Pipeline (with Automatic 3-Panel Datasheet Support):
 * 1. Auto-detects wide 3-panel turnaround datasheets (Bald Front | Bald Side 90° | Finished) and splits cleanly.
 * 2. BiRefNet-style dichotomous foreground matting + DoG contours + 48-band Front X & Side Z profiles.
 * 3. Preserves original URL keys so PlaygroundStudio cache matching works seamlessly.
 */
export async function captureReferenceImage(
  imageUrl: string,
  sideImageUrl?: string,
  backImageUrl?: string,
  pose4ImageUrl?: string
): Promise<ReferenceCaptureResult> {
  const split = await splitOrthographicDatasheetIfWide(imageUrl);
  if (split.isThreePanelDatasheet && split.sideMannequinUrl) {
    const [res, dressedRes] = await Promise.all([
      captureMultiPoseReference(
        split.frontMannequinUrl,
        split.sideMannequinUrl,
        backImageUrl,
        split.dressedFrontUrl ?? pose4ImageUrl
      ),
      split.dressedFrontUrl ? captureMultiPoseReference(split.dressedFrontUrl) : Promise.resolve(null),
    ]);
    return {
      ...res,
      palette: dressedRes
        ? {
            ...dressedRes.palette,
            skin: res.palette.skin,
            blush: res.palette.blush,
            lip: res.palette.lip,
            iris: res.palette.iris,
          }
        : res.palette,
      detectedStyle: dressedRes ? dressedRes.detectedStyle : res.detectedStyle,
      dressedCapture: dressedRes ?? undefined,
      imageUrl,
      sideImageUrl,
      backImageUrl,
      pose4ImageUrl,
    };
  }
  return captureMultiPoseReference(imageUrl, sideImageUrl, backImageUrl, pose4ImageUrl);
}

/**
 * Generates high-resolution 1024x1024 PBR Skin Atlas (Albedo + Roughness + Micro-Bump).
 * UV Layout used by baseMeshAdapter.ts:
 * - Upper-left quadrant (u: 0.0..0.5, v: 0.5..1.0): Front Face Planar Map!
 *   Centered at (u=0.25, v=0.75) with eye level ~v=0.77, nose ~v=0.72, mouth ~v=0.66.
 * - Rest of atlas (u: 0.5..1.0 & v: 0.0..0.5): Body skin with subtle collarbone/knee/elbow warmth & pores.
 */
export function createSkinPBRTextures(dna: CharacterDNA): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const [sr, sg, sb] = hexToRgb(dna.skinColor);
  const [br, bg, bb] = hexToRgb(dna.blushColor);
  const [lr, lg, lb] = hexToRgb(dna.lipColor);

  // Base fill
  ctx.fillStyle = dna.skinColor;
  ctx.fillRect(0, 0, size, size);

  // Velvety matte Pixar skin roughness base (~0.78 -> zero plastic specular shine!)
  rCtx.fillStyle = 'rgb(202, 202, 202)';
  rCtx.fillRect(0, 0, size, size);

  // Neutral bump
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  // Subtle organic skin micro-variation (prevents plastic flat look)
  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    const bright = (i % 2 === 0 ? 1 : -1) * 4;
    ctx.fillStyle = `rgba(${clamp(sr + bright, 0, 255)}, ${clamp(sg + bright, 0, 255)}, ${clamp(sb + bright, 0, 255)}, 0.14)`;
    ctx.fillRect(px, py, 3, 3);
    const bv = 128 + (i % 2 === 0 ? 5 : -5);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.16)`;
    bCtx.fillRect(px, py, 2, 2);
  }

  // Body subtle subsurface warmth (knees, elbows, clavicle, fingertips) on right half (u: 0.5..1.0)
  const addSoftRadial = (
    targetCtx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    colorRgba: string,
    clearRgba: string
  ) => {
    targetCtx.save();
    targetCtx.translate(cx, cy);
    targetCtx.scale(1, ry / Math.max(1, rx));
    const g = targetCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, colorRgba);
    g.addColorStop(1, clearRgba);
    targetCtx.fillStyle = g;
    targetCtx.beginPath();
    targetCtx.arc(0, 0, rx, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.restore();
  };

  // Body zone warmth (body UV maps v=0 feet -> v=1 neck, on canvas Y=size*(1-v))
  // Knees around v=0.30 -> canvasY = 0.70*size
  addSoftRadial(ctx, size * 0.75, size * 0.70, size * 0.16, size * 0.055, `rgba(${br},${bg},${bb},0.22)`, `rgba(${br},${bg},${bb},0)`);
  // Clavicle / chest warmth around v=0.80 -> canvasY = 0.20*size
  addSoftRadial(ctx, size * 0.75, size * 0.22, size * 0.18, size * 0.06, `rgba(${br},${bg},${bb},0.16)`, `rgba(${br},${bg},${bb},0)`);

  // === FRONT FACE PLANAR QUADRANT (u: 0..0.5 -> canvasX: 0..512, v: 0.5..1.0 -> canvasY: 0..512) ===
  // Center of face is u=0.25 (px=256), v=0.75 (py=256). Note: Canvas Y = (1 - v) * size!
  const faceCx = size * 0.25;
  const eyeY = size * 0.235; // v = 0.765
  const cheekY = size * 0.285; // v = 0.715
  const noseTipY = size * 0.282;
  const mouthY = size * 0.342; // v = 0.658
  const chinY = size * 0.395;

  const isAnime = dna.style === 'anime';

  if (isAnime) {
    // === CLEAN ILLUSTRATED ANIME FACE SKIN (3D eyelid creases & lashes are real 3D geometry — zero double lines!) ===
    // Soft luminous anime peach blush across upper-outer cheeks
    addSoftRadial(ctx, faceCx - 74, cheekY + 2, 50, 24, `rgba(${br},${bg},${bb},0.36)`, `rgba(${br},${bg},${bb},0)`);
    addSoftRadial(ctx, faceCx + 74, cheekY + 2, 50, 24, `rgba(${br},${bg},${bb},0.36)`, `rgba(${br},${bg},${bb},0)`);

    // Tiny delicate anime nose-tip highlight + warm shadow dot (clean Front & 3/4 read matching 3-view headsheet!)
    ctx.save();
    addSoftRadial(ctx, faceCx, noseTipY - 2, 8, 6, 'rgba(255, 250, 246, 0.34)', 'rgba(255, 250, 246, 0)');
    ctx.fillStyle = 'rgba(176, 122, 108, 0.44)';
    ctx.beginPath();
    ctx.ellipse(faceCx + 1.2, noseTipY + 4, 2.8, 1.9, -0.25, 0, Math.PI * 2);
    ctx.fill();

    // Crisp, serene, delicate closed curved anime smile line aligned 1:1 with morphed mouth UV!
    ctx.strokeStyle = 'rgba(150, 92, 88, 0.84)';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(faceCx - 17, mouthY - 1.5);
    ctx.quadraticCurveTo(faceCx, mouthY + 4.2, faceCx + 17, mouthY - 1.5);
    ctx.stroke();

    // Whisper-soft lower lip shadow tint right beneath the anime smile line
    addSoftRadial(ctx, faceCx, mouthY + 7.5, 11, 3.5, `rgba(196, 126, 114, 0.18)`, `rgba(196, 126, 114, 0)`);
    ctx.restore();

    // Smooth matte cel-anime roughness across whole face (zero glossy lip/nose blobs)
    rCtx.fillStyle = 'rgb(232, 232, 232)';
    rCtx.fillRect(0, 0, size, size);
  } else {
    // Warm forehead & soft temple ambient shading
    addSoftRadial(ctx, faceCx, size * 0.14, 110, 62, `rgba(255, 240, 226, 0.18)`, `rgba(255, 240, 226, 0)`);

    // Rosy Pixar cheeks (soft peach-coral flush)
    const blushAlpha = dna.gender === 'female' ? 0.54 : 0.20;
    addSoftRadial(ctx, faceCx - 72, cheekY, 58, 36, `rgba(${br},${bg},${bb},${blushAlpha})`, `rgba(${br},${bg},${bb},0)`);
    addSoftRadial(ctx, faceCx + 72, cheekY, 58, 36, `rgba(${br},${bg},${bb},${blushAlpha})`, `rgba(${br},${bg},${bb},0)`);

    // Cute warm nose-tip & bridge blush + very subtle velvet sheen
    addSoftRadial(ctx, faceCx, noseTipY, 28, 18, `rgba(${br},${bg},${bb},${blushAlpha * 0.78})`, `rgba(${br},${bg},${bb},0)`);
    addSoftRadial(rCtx, faceCx, noseTipY, 22, 16, `rgba(165,165,165,0.45)`, `rgba(202,202,202,0)`);
    addSoftRadial(rCtx, faceCx - 66, cheekY - 6, 36, 26, `rgba(176,176,176,0.35)`, `rgba(202,202,202,0)`);
    addSoftRadial(rCtx, faceCx + 66, cheekY - 6, 36, 26, `rgba(176,176,176,0.35)`, `rgba(202,202,202,0)`);

    // Soft upper-eyelid warm crease shadow above each eye (adds Pixar depth without painting fake eyes!)
    addSoftRadial(ctx, faceCx - 58, eyeY - 24, 42, 14, `rgba(${Math.round(sr * 0.66)},${Math.round(sg * 0.48)},${Math.round(sb * 0.42)},0.48)`, `rgba(140,85,70,0)`);
    addSoftRadial(ctx, faceCx + 58, eyeY - 24, 42, 14, `rgba(${Math.round(sr * 0.66)},${Math.round(sg * 0.48)},${Math.round(sb * 0.42)},0.48)`, `rgba(140,85,70,0)`);

    // Subtle nostrils shade under nose tip
    addSoftRadial(ctx, faceCx - 11, noseTipY + 12, 8, 5, `rgba(${Math.round(sr * 0.58)},${Math.round(sg * 0.40)},${Math.round(sb * 0.36)},0.40)`, `rgba(120,70,60,0)`);
    addSoftRadial(ctx, faceCx + 11, noseTipY + 12, 8, 5, `rgba(${Math.round(sr * 0.58)},${Math.round(sg * 0.40)},${Math.round(sb * 0.36)},0.40)`, `rgba(120,70,60,0)`);

    // Soft chin highlight
    addSoftRadial(ctx, faceCx, chinY, 28, 18, `rgba(255, 232, 214, 0.22)`, `rgba(255, 232, 214, 0)`);

    // Cute golden-brown Pixar freckles across cheeks and nose bridge (Eliana signature!)
    if (dna.freckles) {
      const freckleSpots: Array<[number, number, number, number]> = [
        [-46, 0, 2.5, 0.56], [-58, -5, 2.1, 0.48], [-68, 4, 2.8, 0.60], [-79, -2, 2.3, 0.50],
        [-52, 10, 2.2, 0.48], [-64, 13, 2.6, 0.54], [-74, 10, 2.0, 0.46], [-86, 6, 2.4, 0.48],
        [-40, 8, 1.9, 0.42], [-56, -12, 1.8, 0.40], [-71, -9, 2.1, 0.44], [-92, 1, 1.9, 0.40],
        [-14, -4, 2.0, 0.44], [-5, -1, 1.9, 0.42], [7, -3, 2.1, 0.44], [15, -5, 1.9, 0.40],
        [0, -7, 1.8, 0.38],
        [45, 1, 2.4, 0.56], [57, -6, 2.2, 0.48], [69, 3, 2.7, 0.58], [80, -3, 2.3, 0.48],
        [51, 11, 2.1, 0.48], [63, 12, 2.5, 0.54], [75, 9, 2.2, 0.46], [87, 5, 2.3, 0.46],
        [41, 7, 1.9, 0.42], [58, -11, 1.8, 0.40], [72, -8, 2.0, 0.44], [93, 2, 1.9, 0.40],
      ];
      for (const [dx, dy, rad, alpha] of freckleSpots) {
        addSoftRadial(
          ctx,
          faceCx + dx,
          cheekY + dy - 4,
          rad * 1.45,
          rad * 1.35,
          `rgba(148, 72, 38, ${alpha})`,
          `rgba(148, 72, 38, 0)`
        );
      }
    }

    // Sculpted natural rosy Pixar lips sized cleanly to real 3D mouth corners (warm upward smile!)
    const lipA = dna.gender === 'female' ? 0.86 : 0.54;
    ctx.save();
    ctx.fillStyle = `rgba(${Math.round(lr * 0.94)},${Math.round(lg * 0.90)},${Math.round(lb * 0.90)},${lipA})`;
    ctx.beginPath();
    ctx.moveTo(faceCx - 29, mouthY - 2);
    ctx.quadraticCurveTo(faceCx - 11, mouthY - 12, faceCx, mouthY - 7);
    ctx.quadraticCurveTo(faceCx + 11, mouthY - 12, faceCx + 29, mouthY - 2);
    ctx.quadraticCurveTo(faceCx, mouthY + 2, faceCx - 29, mouthY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(${lr},${lg},${lb},${lipA * 0.90})`;
    ctx.beginPath();
    ctx.moveTo(faceCx - 28, mouthY - 1);
    ctx.quadraticCurveTo(faceCx, mouthY + 16, faceCx + 28, mouthY - 1);
    ctx.quadraticCurveTo(faceCx, mouthY + 4, faceCx - 28, mouthY - 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    addSoftRadial(ctx, faceCx, mouthY + 1, 32, 13, `rgba(${lr},${lg},${lb},${lipA * 0.36})`, `rgba(${lr},${lg},${lb},0)`);
    addSoftRadial(rCtx, faceCx, mouthY + 2, 30, 12, `rgba(116,116,116,0.58)`, `rgba(202,202,202,0)`);
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  return { map, roughnessMap, bumpMap };
}

/**
 * Generates a high-res 512x512 Eye Texture:
 * - style === 'anime': Crisp Genshin/Anime luminous jewel golden-amber eye (dark upper crescent + radiant lower gold glow + twin anime catchlights).
 * - default: Expressive Pixar eye texture.
 */
export function createIrisTexture(irisHex: string, style: CharacterDNA['style'] = 'pixar'): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const [ir, ig, ib] = hexToRgb(irisHex);

  if (style === 'anime') {
    // Crisp bright anime sclera with gentle cool-lavender upper eyelid cast shadow
    ctx.fillStyle = '#fdfbf9';
    ctx.fillRect(0, 0, size, size);
    const scGrad = ctx.createLinearGradient(0, 0, 0, size * 0.42);
    scGrad.addColorStop(0.0, 'rgba(98, 90, 128, 0.34)');
    scGrad.addColorStop(0.55, 'rgba(142, 134, 168, 0.10)');
    scGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = scGrad;
    ctx.fillRect(0, 0, size, size * 0.45);

    const cx = size * 0.5;
    const cy = size * 0.50;
    const rx = size * 0.37;
    const ry = size * 0.41;

    ctx.save();
    // Crisp warm dark-espresso limbal border
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2c190e';
    ctx.fill();

    // Clip inside iris ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.91, ry * 0.92, 0, 0, Math.PI * 2);
    ctx.clip();

    // Luminous vertical golden-amber jewel gradient matching 3-view headsheet!
    const grad = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    grad.addColorStop(0.0, '#3a200d');
    grad.addColorStop(0.24, `rgb(${Math.round(ir * 0.68)},${Math.round(ig * 0.52)},${Math.round(ib * 0.22)})`);
    grad.addColorStop(0.54, `rgb(${ir},${ig},${ib})`);
    grad.addColorStop(0.80, `rgb(${clamp(ir + 48, 0, 255)},${clamp(ig + 68, 0, 255)},${clamp(ib + 56, 0, 255)})`);
    grad.addColorStop(1.0, '#fff09c');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);

    // Radiant lower-crescent honey-gold anime inner glow
    const crescent = ctx.createRadialGradient(cx, cy + ry * 0.44, 6, cx, cy + ry * 0.44, rx * 0.78);
    crescent.addColorStop(0.0, 'rgba(255, 252, 200, 0.96)');
    crescent.addColorStop(0.55, 'rgba(255, 222, 108, 0.52)');
    crescent.addColorStop(1.0, 'rgba(255, 196, 48, 0)');
    ctx.fillStyle = crescent;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);

    // Crisp vertical oval anime pupil
    ctx.fillStyle = '#24140c';
    ctx.beginPath();
    ctx.ellipse(cx, cy - ry * 0.03, rx * 0.30, ry * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft upper lash shadow overlay across top third of iris
    const topSh = ctx.createLinearGradient(0, cy - ry, 0, cy + ry * 0.04);
    topSh.addColorStop(0.0, 'rgba(26, 16, 28, 0.66)');
    topSh.addColorStop(0.52, 'rgba(34, 22, 34, 0.20)');
    topSh.addColorStop(1.0, 'rgba(34, 22, 34, 0)');
    ctx.fillStyle = topSh;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 1.05);
    ctx.restore();

    // Iconic twin crisp anime catchlights (large upper-left oval + crisp lower-right sparkle)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.99)';
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.40, cy - ry * 0.28, rx * 0.21, ry * 0.16, -0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + rx * 0.34, cy + ry * 0.34, rx * 0.105, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  const darkRing = mixRgb([ir, ig, ib], [14, 7, 4], 0.86);
  const glowLower = mixRgb([ir, ig, ib], [248, 198, 92], 0.50);

  // Soft warm sclera (avoids harsh pure white glare)
  ctx.fillStyle = '#ece6df';
  ctx.fillRect(0, 0, size, size);

  // Upper eyelid cast shadow over top of sclera & eye corners
  const scleraGrad = ctx.createLinearGradient(0, 0, 0, size);
  scleraGrad.addColorStop(0.0, 'rgba(65, 42, 38, 0.65)');
  scleraGrad.addColorStop(0.30, 'rgba(95, 68, 60, 0.24)');
  scleraGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  scleraGrad.addColorStop(1.0, 'rgba(145, 118, 110, 0.24)');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // LARGE expressive Pixar iris centered at (0.5, 0.52) on front pole UV!
  const cx = size * 0.5;
  const cy = size * 0.51;
  const irisR = size * 0.355;
  const pupilR = irisR * 0.47;

  // Deep limbal ring + rich amber iris gradient
  const irisGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.72, cx, cy, irisR);
  irisGrad.addColorStop(0.0, `rgb(${Math.round(darkRing[0])},${Math.round(darkRing[1])},${Math.round(darkRing[2])})`);
  irisGrad.addColorStop(0.36, `rgb(${Math.round(ir * 0.85)},${Math.round(ig * 0.76)},${Math.round(ib * 0.62)})`);
  irisGrad.addColorStop(0.74, `rgb(${Math.round(ir * 1.08)},${Math.round(ig * 0.98)},${Math.round(ib * 0.82)})`);
  irisGrad.addColorStop(0.86, `rgb(${Math.round(darkRing[0])},${Math.round(darkRing[1])},${Math.round(darkRing[2])})`);
  irisGrad.addColorStop(0.96, `rgb(${Math.round(darkRing[0])},${Math.round(darkRing[1])},${Math.round(darkRing[2])})`);
  irisGrad.addColorStop(1.0, 'rgba(24, 12, 8, 0)');

  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Golden lower-crescent subsurface light bounce inside iris (Pixar jewel depth!)
  const bounceGrad = ctx.createRadialGradient(cx, cy + irisR * 0.34, 4, cx, cy + irisR * 0.30, irisR * 0.64);
  bounceGrad.addColorStop(0, `rgba(${Math.round(glowLower[0])},${Math.round(glowLower[1])},${Math.round(glowLower[2])},0.84)`);
  bounceGrad.addColorStop(1, `rgba(${Math.round(glowLower[0])},${Math.round(glowLower[1])},${Math.round(glowLower[2])},0)`);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.86, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = bounceGrad;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 2);

  // Crisp radial iris fibers
  for (let i = 0; i < 108; i++) {
    const a = (i / 108) * Math.PI * 2;
    const bright = i % 3 === 0;
    ctx.strokeStyle = bright
      ? `rgba(${Math.round(glowLower[0])},${Math.round(glowLower[1])},${Math.round(glowLower[2])},0.32)`
      : `rgba(${Math.round(darkRing[0])},${Math.round(darkRing[1])},${Math.round(darkRing[2])},0.34)`;
    ctx.lineWidth = bright ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * pupilR * 0.94, cy + Math.sin(a) * pupilR * 0.94);
    ctx.lineTo(cx + Math.cos(a) * irisR * 0.87, cy + Math.sin(a) * irisR * 0.87);
    ctx.stroke();
  }

  // Strong realistic upper shadow cast by upper eyelid across top 26% of iris!
  const lidShadow = ctx.createLinearGradient(0, cy - irisR, 0, cy + irisR * 0.05);
  lidShadow.addColorStop(0, 'rgba(14, 7, 5, 0.72)');
  lidShadow.addColorStop(0.52, 'rgba(14, 7, 5, 0.24)');
  lidShadow.addColorStop(1, 'rgba(14, 7, 5, 0)');
  ctx.fillStyle = lidShadow;
  ctx.fillRect(cx - irisR, cy - irisR, irisR * 2, irisR * 1.15);
  ctx.restore();

  // Deep velvety black pupil
  ctx.fillStyle = '#090605';
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp Pixar twin specular catchlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.ellipse(cx - irisR * 0.34, cy - irisR * 0.28, irisR * 0.17, irisR * 0.14, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 250, 240, 0.88)';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.34, cy + irisR * 0.32, irisR * 0.075, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates high-resolution 512x512 procedural PBR maps for garments & hair strands.
 */
export function createFabricPBRTextures(
  kind: 'tubeTop' | 'croppedTank' | 'denimShorts' | 'cotton' | 'hair',
  baseHex: string,
  highlightHex?: string,
  opts?: { trimWhite?: boolean; animeStyle?: boolean }
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const [r, g, b] = hexToRgb(baseHex);
  const [hr, hg, hb] = hexToRgb(highlightHex || baseHex);
  const lum = r * 0.3 + g * 0.59 + b * 0.11;
  const isDark = lum < 130;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  if (kind === 'hair') {
    if (opts?.animeStyle) {
      // Smooth silky anime cel hair texture (soft tonal depth from crown to tips, ZERO harsh noisy stripes!)
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0.0, `rgb(${Math.round(r * 0.88)},${Math.round(g * 0.88)},${Math.round(b * 0.92)})`);
      grad.addColorStop(0.32, baseHex);
      grad.addColorStop(0.72, `rgb(${Math.round(r * 0.94)},${Math.round(g * 0.93)},${Math.round(b * 0.96)})`);
      grad.addColorStop(1.0, `rgb(${Math.round(r * 0.78)},${Math.round(g * 0.76)},${Math.round(b * 0.82)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Very delicate silky strand sheen lines (low contrast so cel shader + halo read cleanly!)
      for (let i = 0; i < 180; i++) {
        const x = (i / 180) * size + Math.sin(i * 2.1) * 1.5;
        const isHi = i % 4 === 0;
        ctx.strokeStyle = isHi
          ? `rgba(${clamp(hr + 12, 0, 255)}, ${clamp(hg + 12, 0, 255)}, ${clamp(hb + 18, 0, 255)}, 0.11)`
          : `rgba(${Math.round(r * 0.58)}, ${Math.round(g * 0.56)}, ${Math.round(b * 0.64)}, 0.13)`;
        ctx.lineWidth = isHi ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
        ctx.stroke();

        bCtx.strokeStyle = isHi ? 'rgba(144,144,144,0.22)' : 'rgba(112,112,112,0.22)';
        bCtx.lineWidth = 1.6;
        bCtx.beginPath();
        bCtx.moveTo(x, 0);
        bCtx.lineTo(x, size);
        bCtx.stroke();
      }
    } else {
      // Rich anisotropic-looking hair strand streaks (Pixar / stylized hair)
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0.0, `rgb(${Math.round(r * 0.78)},${Math.round(g * 0.78)},${Math.round(b * 0.80)})`);
      grad.addColorStop(0.24, `rgb(${Math.round(hr)},${Math.round(hg)},${Math.round(hb)})`);
      grad.addColorStop(0.55, baseHex);
      grad.addColorStop(1.0, `rgb(${Math.round(r * 0.64)},${Math.round(g * 0.62)},${Math.round(b * 0.66)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      const hiBoost = isDark ? 16 : 36;
      const hiAlpha = isDark ? 0.22 : 0.32;
      for (let i = 0; i < 360; i++) {
        const x = (i / 360) * size + (Math.sin(i * 3.7) * 2.5);
        const isHi = i % 3 === 0;
        ctx.strokeStyle = isHi
          ? `rgba(${clamp(hr + hiBoost, 0, 255)}, ${clamp(hg + hiBoost, 0, 255)}, ${clamp(hb + hiBoost + 6, 0, 255)}, ${hiAlpha})`
          : `rgba(${Math.round(r * 0.48)}, ${Math.round(g * 0.45)}, ${Math.round(b * 0.50)}, 0.36)`;
        ctx.lineWidth = isHi ? 1.6 : 1.4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + Math.sin(i) * 4, size * 0.33, x - Math.cos(i) * 4, size * 0.66, x, size);
        ctx.stroke();

        bCtx.strokeStyle = isHi ? 'rgba(176,176,176,0.40)' : 'rgba(88,88,88,0.40)';
        bCtx.lineWidth = 1.6;
        bCtx.beginPath();
        bCtx.moveTo(x, 0);
        bCtx.lineTo(x, size);
        bCtx.stroke();
      }
    }
  } else if (kind === 'denimShorts') {
    const seamDark = isDark ? 'rgba(12, 16, 26, 0.86)' : 'rgba(84, 78, 72, 0.68)';
    const stitchLight = isDark ? 'rgba(165, 182, 208, 0.42)' : 'rgba(92, 86, 80, 0.55)';
    const shadeFill = isDark ? 'rgba(10, 14, 22, 0.28)' : 'rgba(60, 54, 48, 0.08)';

    // Diagonal denim twill weave
    for (let i = -size; i < size * 2; i += 4) {
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.032)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
      bCtx.strokeStyle = 'rgba(148,148,148,0.22)';
      bCtx.beginPath();
      bCtx.moveTo(i, 0);
      bCtx.lineTo(i + size, size);
      bCtx.stroke();
    }

    // Waistband near top (v ~ 0.88..1.0 -> y ~ 0..64)
    const wbY = 64;
    const wbGrad = ctx.createLinearGradient(0, 0, 0, wbY + 18);
    wbGrad.addColorStop(0.0, isDark ? 'rgba(10, 14, 22, 0.42)' : 'rgba(72, 66, 60, 0.24)');
    wbGrad.addColorStop(0.35, isDark ? 'rgba(10, 14, 22, 0.16)' : 'rgba(72, 66, 60, 0.08)');
    wbGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wbGrad;
    ctx.fillRect(0, 0, size, wbY + 18);

    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, wbY);
    ctx.lineTo(size, wbY);
    ctx.stroke();

    ctx.strokeStyle = stitchLight;
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, wbY - 7);
    ctx.lineTo(size, wbY - 7);
    ctx.moveTo(0, 10);
    ctx.lineTo(size, 10);
    ctx.stroke();
    ctx.setLineDash([]);

    // 5 Belt Loops around waistband (back center u=0/1, front sides u=0.37/0.63, back sides u=0.17/0.83)
    const drawBeltLoop = (cx: number) => {
      ctx.fillStyle = isDark ? 'rgba(20, 26, 38, 0.42)' : 'rgba(92, 86, 80, 0.14)';
      ctx.strokeStyle = seamDark;
      ctx.lineWidth = 2.0;
      ctx.fillRect(cx - 8, 4, 16, wbY - 4);
      ctx.strokeRect(cx - 8, 4, 16, wbY - 4);
    };
    drawBeltLoop(size * 0.37);
    drawBeltLoop(size * 0.63);
    drawBeltLoop(size * 0.17);
    drawBeltLoop(size * 0.83);
    drawBeltLoop(2);
    drawBeltLoop(size - 2);

    // Center front button & fly seam (at u = 0.5 -> x = 256)
    ctx.fillStyle = isDark ? 'rgba(95, 106, 124, 0.96)' : 'rgba(182, 176, 170, 0.98)';
    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(size * 0.5, wbY * 0.52, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // J-shaped front fly stitching
    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, wbY);
    ctx.lineTo(size * 0.5, 226);
    ctx.moveTo(size * 0.5 + 16, wbY);
    ctx.lineTo(size * 0.5 + 16, 200);
    ctx.quadraticCurveTo(size * 0.5 + 16, 222, size * 0.5, 224);
    ctx.stroke();

    // Curved front pockets + metallic rivets
    const drawFrontPocket = (sign: number) => {
      const sx = size * 0.5 + sign * 84;
      const ex = size * 0.5 + sign * 166;
      ctx.strokeStyle = seamDark;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sx, wbY + 2);
      ctx.quadraticCurveTo(sx + sign * 12, wbY + 72, ex, wbY + 88);
      ctx.stroke();
      ctx.fillStyle = isDark ? 'rgba(165, 176, 192, 0.92)' : 'rgba(155, 148, 140, 0.96)';
      ctx.beginPath();
      ctx.arc(sx + sign * 4, wbY + 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    };
    drawFrontPocket(-1);
    drawFrontPocket(1);

    // === BACK VIEW DETAILS (u ~ 0.0..0.24 and 0.76..1.0): Yoke Seam + Twin Pentagonal Back Pockets! ===
    // Center-back vertical seam (at u = 0 / u = 1)
    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(1, wbY);
    ctx.lineTo(1, size - 62);
    ctx.moveTo(size - 1, wbY);
    ctx.lineTo(size - 1, size - 62);
    ctx.stroke();

    // Classic V-angled denim back yoke seam sloping down toward center back
    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, wbY + 46);
    ctx.lineTo(size * 0.24, wbY + 18);
    ctx.moveTo(size, wbY + 46);
    ctx.lineTo(size * 0.76, wbY + 18);
    ctx.stroke();

    // Twin pentagonal stitched back patch pockets (matches back reference!)
    const drawBackPocket = (cx: number) => {
      const pw = 42;
      const topY = wbY + 62;
      const midY = topY + 110;
      const botY = midY + 26;
      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(18, 24, 36, 0.24)' : 'rgba(90, 82, 76, 0.05)';
      ctx.beginPath();
      ctx.moveTo(cx - pw, topY);
      ctx.lineTo(cx + pw, topY);
      ctx.lineTo(cx + pw - 4, midY);
      ctx.lineTo(cx, botY);
      ctx.lineTo(cx - pw + 4, midY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = seamDark;
      ctx.lineWidth = 2.8;
      ctx.stroke();

      // Inner top-stitch double border
      ctx.strokeStyle = stitchLight;
      ctx.setLineDash([5, 3]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - pw + 6, topY + 6);
      ctx.lineTo(cx + pw - 6, topY + 6);
      ctx.lineTo(cx + pw - 9, midY - 4);
      ctx.lineTo(cx, botY - 7);
      ctx.lineTo(cx - pw + 9, midY - 4);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Bump map ridge for pocket edge
      bCtx.strokeStyle = 'rgba(66,66,66,0.75)';
      bCtx.lineWidth = 3;
      bCtx.beginPath();
      bCtx.moveTo(cx - pw, topY);
      bCtx.lineTo(cx + pw, topY);
      bCtx.lineTo(cx + pw - 4, midY);
      bCtx.lineTo(cx, botY);
      bCtx.lineTo(cx - pw + 4, midY);
      bCtx.closePath();
      bCtx.stroke();
    };
    drawBackPocket(size * 0.115);
    drawBackPocket(size * 0.885);

    // Rolled cuff crease & seam near bottom
    ctx.fillStyle = shadeFill;
    ctx.fillRect(0, size - 62, size, 62);
    ctx.strokeStyle = seamDark;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(0, size - 62);
    ctx.lineTo(size, size - 62);
    ctx.stroke();
    bCtx.strokeStyle = 'rgba(64,64,64,0.82)';
    bCtx.lineWidth = 4.5;
    bCtx.beginPath();
    bCtx.moveTo(0, wbY);
    bCtx.lineTo(size, wbY);
    bCtx.moveTo(0, size - 62);
    bCtx.lineTo(size, size - 62);
    bCtx.stroke();
  } else if (kind === 'croppedTank') {
    // Athletic cropped tank top with fine vertical knit & optional white ribbed trim (pure cobalt for V-pose 3-view!)
    for (let x = 0; x < size; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(0,0,0,0.024)' : 'rgba(255,255,255,0.022)';
      ctx.fillRect(x, 0, 1.5, size);
      bCtx.fillStyle = x % 6 === 0 ? 'rgba(116,116,116,0.30)' : 'rgba(140,140,140,0.30)';
      bCtx.fillRect(x, 0, 1.5, size);
    }
    // Clean anime cel shading under bust & back shoulder blades
    const underBustGrad = ctx.createLinearGradient(0, size * 0.48, 0, size * 0.68);
    underBustGrad.addColorStop(0, 'rgba(12, 24, 64, 0)');
    underBustGrad.addColorStop(0.5, 'rgba(12, 24, 64, 0.22)');
    underBustGrad.addColorStop(1, 'rgba(12, 24, 64, 0)');
    ctx.fillStyle = underBustGrad;
    ctx.fillRect(0, size * 0.48, size, size * 0.20);

    if (opts?.trimWhite) {
      const trimH = 20;
      ctx.fillStyle = '#f3f4f8';
      ctx.fillRect(0, size - trimH, size, trimH);
      ctx.strokeStyle = 'rgba(28, 44, 92, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, size - trimH);
      ctx.lineTo(size, size - trimH);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(165, 174, 195, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, size - 5);
      ctx.lineTo(size, size - 5);
      ctx.stroke();
      bCtx.strokeStyle = 'rgba(72,72,72,0.85)';
      bCtx.lineWidth = 4;
      bCtx.beginPath();
      bCtx.moveTo(0, size - trimH);
      bCtx.lineTo(size, size - trimH);
      bCtx.stroke();
    } else {
      // Crisp dark-cobalt athletic stitched bottom hem (matches 3-view V-pose references!)
      ctx.strokeStyle = 'rgba(12, 24, 64, 0.68)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, size - 14);
      ctx.lineTo(size, size - 14);
      ctx.stroke();
      bCtx.strokeStyle = 'rgba(78,78,78,0.80)';
      bCtx.lineWidth = 3.5;
      bCtx.beginPath();
      bCtx.moveTo(0, size - 14);
      bCtx.lineTo(size, size - 14);
      bCtx.stroke();
    }
  } else {
    // Tube top / cotton knit weave + subtle soft tension folds
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.022)' : 'rgba(255,255,255,0.022)';
      ctx.fillRect(0, y, size, 1.5);
      bCtx.fillStyle = y % 6 === 0 ? 'rgba(116,116,116,0.35)' : 'rgba(140,140,140,0.35)';
      bCtx.fillRect(0, y, size, 1.5);
    }
    if (kind === 'tubeTop') {
      // Soft horizontal tension creases under bust and at waist (gives crisp realism to white tube top!)
      const folds = [170, 215, 315, 365, 435];
      for (const fy of folds) {
        const gFold = ctx.createLinearGradient(0, fy - 18, 0, fy + 18);
        gFold.addColorStop(0, 'rgba(0,0,0,0)');
        gFold.addColorStop(0.45, 'rgba(98, 86, 78, 0.11)');
        gFold.addColorStop(0.62, 'rgba(255, 255, 255, 0.10)');
        gFold.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gFold;
        ctx.fillRect(0, fy - 18, size, 36);

        const bFold = bCtx.createLinearGradient(0, fy - 14, 0, fy + 14);
        bFold.addColorStop(0, 'rgba(128,128,128,0)');
        bFold.addColorStop(0.5, 'rgba(86,86,86,0.60)');
        bFold.addColorStop(1, 'rgba(128,128,128,0)');
        bCtx.fillStyle = bFold;
        bCtx.fillRect(0, fy - 14, size, 28);
      }
      // Subtle top elastic stitch + crisp bottom waist hem shadow band separating top from shorts!
      const hemGrad = ctx.createLinearGradient(0, size - 28, 0, size);
      hemGrad.addColorStop(0, 'rgba(90, 82, 76, 0)');
      hemGrad.addColorStop(0.75, 'rgba(90, 82, 76, 0.16)');
      hemGrad.addColorStop(1, 'rgba(72, 66, 60, 0.34)');
      ctx.fillStyle = hemGrad;
      ctx.fillRect(0, size - 28, size, 28);
      ctx.strokeStyle = 'rgba(110, 102, 96, 0.42)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(size, 18);
      ctx.moveTo(0, size - 16);
      ctx.lineTo(size, size - 16);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, bumpMap };
}
