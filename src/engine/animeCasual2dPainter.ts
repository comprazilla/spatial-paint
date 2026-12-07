/**
 * Pure HTML5 Canvas 2D Procedural Anime Character Painter (`Anime Casual · Blusa Branca & Calça Moletom`).
 * Hand-painted directly in 2D Canvas code using Bezier splines, cel-shading clip layers,
 * variable-weight ink lineart, multi-layered anime eyes, layered hair highlights, and fabric folds.
 */

export interface AnimeCasual2DPalette {
  bgTop: string;
  bgBottom: string;
  ink: string;
  inkSoft: string;
  skinLit: string;
  skinMid: string;
  skinShd: string;
  blush: string;
  hairLit: string;
  hairMid: string;
  hairShd: string;
  hairDeep: string;
  hairInk: string;
  blouseLit: string;
  blouseMid: string;
  blouseShd: string;
  blouseDeep: string;
  blouseInk: string;
  pantsLit: string;
  pantsMid: string;
  pantsShd: string;
  pantsDeep: string;
  pantsCuff: string;
  pantsCord: string;
  shoeWhite: string;
  shoeShade: string;
  shoeNavy: string;
  irisTop: string;
  irisMid: string;
  irisGlow: string;
  irisRim: string;
}

export const ANIME_CASUAL_PALETTE: AnimeCasual2DPalette = {
  bgTop: '#0d1f30',
  bgBottom: '#081421',
  ink: '#221721',
  inkSoft: '#493542',
  skinLit: '#ffece0',
  skinMid: '#fbdac8',
  skinShd: '#e4b3a3',
  blush: 'rgba(242, 126, 134, 0.34)',
  hairLit: '#a8745c',
  hairMid: '#593b33',
  hairShd: '#3e2724',
  hairDeep: '#281818',
  hairInk: '#1c1012',
  blouseLit: '#ffffff',
  blouseMid: '#f3f6fb',
  blouseShd: '#d7e0ec',
  blouseDeep: '#b8c5d8',
  blouseInk: '#2a3444',
  pantsLit: '#b6bec9',
  pantsMid: '#98a1ae',
  pantsShd: '#76808f',
  pantsDeep: '#5b6472',
  pantsCuff: '#858f9d',
  pantsCord: '#f1f5f9',
  shoeWhite: '#f8fafc',
  shoeShade: '#cfd8e5',
  shoeNavy: '#1e3554',
  irisTop: '#4a2414',
  irisMid: '#a55b1e',
  irisGlow: '#f2b750',
  irisRim: '#2c150e',
};

function drawTurnaroundGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  showGuides: boolean
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, ANIME_CASUAL_PALETTE.bgTop);
  bg.addColorStop(1, ANIME_CASUAL_PALETTE.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle floor shadow lines under the three views
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(110, 748);
  ctx.lineTo(w - 110, 748);
  ctx.stroke();

  if (showGuides) {
    const marks: Array<[number, string]> = [
      [66, 'Topo'],
      [122, 'Olhos'],
      [158, 'Queixo'],
      [194, 'Ombros'],
      [248, 'Busto'],
      [306, 'Cintura'],
      [368, 'Quadril'],
      [544, 'Joelho'],
      [686, 'Punho'],
      [746, 'Sola'],
    ];
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const [y, label] of marks) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(78, y);
      ctx.lineTo(w - 50, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.68)';
      ctx.fillText(label, 18, y);
    }
  }
  ctx.restore();
}

function drawGroundEllipse(ctx: CanvasRenderingContext2D, cx: number, y: number, rx: number): void {
  ctx.save();
  const g = ctx.createRadialGradient(cx, y, 2, cx, y, rx);
  g.addColorStop(0, 'rgba(3, 8, 16, 0.52)');
  g.addColorStop(1, 'rgba(3, 8, 16, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, y, rx, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function traceSymmetricTorsoAndNeckPath(ctx: CanvasRenderingContext2D, cx: number): void {
  ctx.beginPath();
  // Start left neck top -> shoulder -> side -> waist -> hip -> bottom
  ctx.moveTo(cx - 14.5, 152);
  ctx.bezierCurveTo(cx - 14.5, 168, cx - 15.5, 178, cx - 22, 184);
  ctx.bezierCurveTo(cx - 34, 188, cx - 47, 191, cx - 53, 198);
  ctx.lineTo(cx - 43, 232);
  ctx.bezierCurveTo(cx - 40, 260, cx - 35, 286, cx - 34, 308);
  ctx.bezierCurveTo(cx - 35, 326, cx - 43, 342, cx - 45, 352);
  ctx.lineTo(cx + 45, 352);
  ctx.bezierCurveTo(cx + 43, 342, cx + 35, 326, cx + 34, 308);
  ctx.bezierCurveTo(cx + 35, 286, cx + 40, 260, cx + 43, 232);
  ctx.lineTo(cx + 53, 198);
  ctx.bezierCurveTo(cx + 47, 191, cx + 34, 188, cx + 22, 184);
  ctx.bezierCurveTo(cx + 15.5, 178, cx + 14.5, 168, cx + 14.5, 152);
  ctx.closePath();
}

function paintNeckSkinFront(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();
  traceSymmetricTorsoAndNeckPath(ctx, cx);
  ctx.fillStyle = pal.skinMid;
  ctx.fill();

  // Neck cel-shadow cast under chin & collarbone contour
  ctx.save();
  traceSymmetricTorsoAndNeckPath(ctx, cx);
  ctx.clip();

  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.moveTo(cx - 24, 150);
  ctx.lineTo(cx + 24, 150);
  ctx.lineTo(cx + 24, 176);
  ctx.bezierCurveTo(cx + 10, 173, cx + 4, 178, cx, 178);
  ctx.bezierCurveTo(cx - 4, 178, cx - 10, 173, cx - 24, 176);
  ctx.closePath();
  ctx.fill();

  // Side neck vertical shadow (right side cool shadow)
  ctx.beginPath();
  ctx.moveTo(cx + 9, 154);
  ctx.bezierCurveTo(cx + 12, 172, cx + 16, 182, cx + 28, 188);
  ctx.lineTo(cx + 30, 196);
  ctx.lineTo(cx + 18, 192);
  ctx.bezierCurveTo(cx + 12, 182, cx + 10, 172, cx + 7, 154);
  ctx.closePath();
  ctx.fill();

  // Soft collarbone shadow strokes
  ctx.strokeStyle = pal.skinShd;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 5, 189);
  ctx.quadraticCurveTo(cx - 18, 187, cx - 29, 184);
  ctx.moveTo(cx + 5, 189);
  ctx.quadraticCurveTo(cx + 18, 187, cx + 29, 184);
  ctx.stroke();

  ctx.restore();

  // Neck ink lines
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 14.2, 154);
  ctx.bezierCurveTo(cx - 14.2, 168, cx - 15.2, 178, cx - 22, 184);
  ctx.moveTo(cx + 14.2, 154);
  ctx.bezierCurveTo(cx + 14.2, 168, cx + 15.2, 178, cx + 22, 184);
  ctx.stroke();
  ctx.restore();
}

function paintArmAndHandFrontOrBack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  side: 1 | -1,
  isBack: boolean,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();
  // Forearm emerging from sleeve cuff (~x=cx+side*74, y=276) down to wrist (~x=cx+side*112, y=354)
  const sx = cx + side * 74;
  const sy = 276;
  const wx = cx + side * 112;
  const wy = 354;

  // Forearm path
  const traceArm = () => {
    ctx.beginPath();
    ctx.moveTo(sx + side * 12, sy - 6);
    ctx.bezierCurveTo(sx + side * 24, sy + 18, wx + side * 12, wy - 26, wx + side * 6.5, wy);
    ctx.lineTo(wx - side * 7.5, wy + 4);
    ctx.bezierCurveTo(wx - side * 12, wy - 20, sx - side * 4, sy + 20, sx - side * 10, sy + 6);
    ctx.closePath();
  };

  traceArm();
  ctx.fillStyle = pal.skinMid;
  ctx.fill();

  // Inner forearm shadow + highlight
  ctx.save();
  traceArm();
  ctx.clip();
  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.moveTo(sx - side * 12, sy);
  ctx.bezierCurveTo(sx - side * 2, sy + 24, wx - side * 6, wy - 16, wx - side * 1.5, wy + 5);
  ctx.lineTo(wx - side * 12, wy + 8);
  ctx.lineTo(sx - side * 16, sy + 10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.skinLit;
  ctx.beginPath();
  ctx.moveTo(sx + side * 12, sy);
  ctx.quadraticCurveTo(sx + side * 20, (sy + wy) * 0.5, wx + side * 5, wy);
  ctx.lineTo(wx + side * 1, wy);
  ctx.quadraticCurveTo(sx + side * 14, (sy + wy) * 0.5, sx + side * 7, sy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  traceArm();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.65;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Anatomical 5-finger Hand angled softly outward/downward from wrist
  const hx = wx;
  const hy = wy + 1;
  const p = (dx: number, dy: number): [number, number] => [hx + side * dx, hy + dy];

  ctx.beginPath();
  // Thumb on inner side (front view: thumb is inner side toward body; back view: thumb is inner side too!)
  const [t0x, t0y] = p(-6.8, 3);
  const [t1x, t1y] = p(-12.5, 14);
  const [t2x, t2y] = p(-10.5, 25);
  const [t3x, t3y] = p(-5.5, 23);
  const [t4x, t4y] = p(-3.5, 17);
  // Index
  const [i1x, i1y] = p(-3.5, 41);
  const [i2x, i2y] = p(-0.5, 42);
  const [i3x, i3y] = p(0.8, 25);
  // Middle
  const [m1x, m1y] = p(2.4, 46);
  const [m2x, m2y] = p(5.8, 46);
  const [m3x, m3y] = p(5.5, 25);
  // Ring
  const [r1x, r1y] = p(7.6, 43);
  const [r2x, r2y] = p(10.6, 42);
  const [r3x, r3y] = p(9.2, 23);
  // Pinky
  const [k1x, k1y] = p(11.8, 36);
  const [k2x, k2y] = p(14.6, 34);
  const [k3x, k3y] = p(12.0, 17);
  const [wOx, wOy] = p(6.5, -1);

  ctx.moveTo(t0x, t0y);
  ctx.quadraticCurveTo(t1x, t1y, t2x, t2y);
  ctx.quadraticCurveTo(t3x, t3y, t4x, t4y);
  ctx.lineTo(p(-4.5, 25)[0], p(-4.5, 25)[1]);
  ctx.lineTo(i1x, i1y);
  ctx.quadraticCurveTo(p(-2.2, 44)[0], p(-2.2, 44)[1], i2x, i2y);
  ctx.lineTo(i3x, i3y);
  ctx.lineTo(m1x, m1y);
  ctx.quadraticCurveTo(p(4.2, 49)[0], p(4.2, 49)[1], m2x, m2y);
  ctx.lineTo(m3x, m3y);
  ctx.lineTo(r1x, r1y);
  ctx.quadraticCurveTo(p(9.3, 45)[0], p(9.3, 45)[1], r2x, r2y);
  ctx.lineTo(r3x, r3y);
  ctx.lineTo(k1x, k1y);
  ctx.quadraticCurveTo(p(13.6, 37)[0], p(13.6, 37)[1], k2x, k2y);
  ctx.quadraticCurveTo(p(14.5, 22)[0], p(14.5, 22)[1], k3x, k3y);
  ctx.quadraticCurveTo(p(10.0, 9)[0], p(10.0, 9)[1], wOx, wOy);
  ctx.closePath();

  ctx.fillStyle = isBack ? pal.skinMid : pal.skinLit;
  ctx.fill();

  // Soft shadow inside finger gaps / palm
  ctx.save();
  ctx.clip();
  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.ellipse(p(-2, 16)[0], p(-2, 16)[1], 9, 14, side * -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.45;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Knuckle / palm line hint
  ctx.strokeStyle = 'rgba(130, 76, 68, 0.42)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  if (isBack) {
    ctx.moveTo(p(0, 18)[0], p(0, 18)[1]);
    ctx.lineTo(p(9, 16)[0], p(9, 16)[1]);
  } else {
    ctx.moveTo(p(-3, 15)[0], p(-3, 15)[1]);
    ctx.quadraticCurveTo(p(3, 18)[0], p(3, 18)[1], p(9, 15)[0], p(9, 15)[1]);
  }
  ctx.stroke();
  ctx.restore();
}

function paintWhiteBlouseFrontOrBack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  isBack: boolean,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();

  const traceBlouse = () => {
    ctx.beginPath();
    // Collar dip (front deeper, back higher)
    const collarDrop = isBack ? 186 : 199;
    ctx.moveTo(cx - 21, 181);
    ctx.quadraticCurveTo(cx, collarDrop, cx + 21, 181);
    // Right (+X) shoulder seam to elbow sleeve
    ctx.bezierCurveTo(cx + 38, 184, cx + 52, 187, cx + 61, 198);
    ctx.bezierCurveTo(cx + 76, 222, cx + 88, 246, cx + 92, 267);
    // Sleeve cuff right
    ctx.quadraticCurveTo(cx + 80, 279, cx + 63, 279);
    // Underarm crease & right torso taper into tucked waist
    ctx.bezierCurveTo(cx + 58, 260, cx + 50, 244, cx + 44, 232);
    ctx.bezierCurveTo(cx + 46, 256, cx + 40, 286, cx + 38, 310);
    ctx.bezierCurveTo(cx + 39, 326, cx + 44, 338, cx + 44, 347);
    // Blouse hem tucked into sweatpants waistband
    ctx.quadraticCurveTo(cx, 353, cx - 44, 347);
    ctx.bezierCurveTo(cx - 44, 338, cx - 39, 326, cx - 38, 310);
    ctx.bezierCurveTo(cx - 40, 286, cx - 46, 256, cx - 44, 232);
    ctx.bezierCurveTo(cx - 50, 244, cx - 58, 260, cx - 63, 279);
    ctx.quadraticCurveTo(cx - 80, 279, cx - 92, 267);
    ctx.bezierCurveTo(cx - 88, 246, cx - 76, 222, cx - 61, 198);
    ctx.bezierCurveTo(cx - 52, 187, cx - 38, 184, cx - 21, 181);
    ctx.closePath();
  };

  traceBlouse();
  ctx.fillStyle = pal.blouseMid;
  ctx.fill();

  // Cel-shading inside blouse clip
  ctx.save();
  traceBlouse();
  ctx.clip();

  // Left highlight mass (warm/bright top-left light)
  ctx.fillStyle = pal.blouseLit;
  ctx.beginPath();
  ctx.ellipse(cx - 18, 236, 36, 56, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Right side & under-bust / scapula cel-shadow
  ctx.fillStyle = pal.blouseShd;
  ctx.beginPath();
  ctx.moveTo(cx + 22, 182);
  ctx.lineTo(cx + 96, 182);
  ctx.lineTo(cx + 96, 358);
  ctx.lineTo(cx - 48, 358);
  ctx.lineTo(cx - 48, 336);
  ctx.bezierCurveTo(cx - 12, 342, cx + 18, 336, cx + 25, 304);
  ctx.bezierCurveTo(cx + 30, 272, cx + 28, 240, cx + 24, 210);
  ctx.closePath();
  ctx.fill();

  if (!isBack) {
    // Under-bust gentle crescent shadow
    ctx.fillStyle = pal.blouseShd;
    ctx.beginPath();
    ctx.moveTo(cx - 38, 256);
    ctx.quadraticCurveTo(cx - 18, 271, cx - 2, 260);
    ctx.quadraticCurveTo(cx + 16, 272, cx + 38, 256);
    ctx.quadraticCurveTo(cx + 28, 280, cx, 277);
    ctx.quadraticCurveTo(cx - 28, 280, cx - 38, 256);
    ctx.closePath();
    ctx.fill();
  } else {
    // Subtle shoulder-blade & spine shadow in back view
    ctx.fillStyle = pal.blouseShd;
    ctx.beginPath();
    ctx.moveTo(cx - 2, 210);
    ctx.lineTo(cx + 6, 210);
    ctx.lineTo(cx + 12, 330);
    ctx.lineTo(cx - 4, 330);
    ctx.closePath();
    ctx.fill();
  }

  // Deep under-arm sleeve shadow
  ctx.fillStyle = pal.blouseDeep;
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 42, 230);
    ctx.quadraticCurveTo(cx + s * 62, 256, cx + s * 74, 282);
    ctx.lineTo(cx + s * 56, 286);
    ctx.quadraticCurveTo(cx + s * 46, 258, cx + s * 38, 232);
    ctx.closePath();
    ctx.fill();
  }

  // Ribbed crew-neck band
  const bandDrop = isBack ? 192 : 206;
  ctx.strokeStyle = pal.blouseShd;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(cx - 22, 181);
  ctx.quadraticCurveTo(cx, bandDrop, cx + 22, 181);
  ctx.stroke();

  ctx.restore();

  // Outer blouse ink contour
  traceBlouse();
  ctx.strokeStyle = pal.blouseInk;
  ctx.lineWidth = 1.75;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Neckband inner stitch seam + sleeve cuff seam + crisp anime fabric tension folds
  ctx.strokeStyle = pal.blouseInk;
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 23, 183);
  ctx.quadraticCurveTo(cx, isBack ? 193 : 208, cx + 23, 183);

  // Sleeve cuff double fold lines
  for (const s of [-1, 1] as const) {
    ctx.moveTo(cx + s * 90, 261);
    ctx.quadraticCurveTo(cx + s * 78, 272, cx + s * 64, 272);
    // Armpit tension V-folds
    ctx.moveTo(cx + s * 44, 231);
    ctx.quadraticCurveTo(cx + s * 52, 224, cx + s * 58, 217);
    ctx.moveTo(cx + s * 43, 235);
    ctx.quadraticCurveTo(cx + s * 38, 245, cx + s * 33, 252);
  }

  // Waist tuck vertical creases
  if (!isBack) {
    ctx.moveTo(cx - 22, 326);
    ctx.quadraticCurveTo(cx - 20, 337, cx - 17, 345);
    ctx.moveTo(cx + 12, 316);
    ctx.quadraticCurveTo(cx + 11, 333, cx + 15, 345);
    ctx.moveTo(cx - 5, 286);
    ctx.quadraticCurveTo(cx - 2, 298, cx + 4, 306);
  } else {
    ctx.moveTo(cx - 18, 322);
    ctx.quadraticCurveTo(cx - 15, 336, cx - 12, 345);
    ctx.moveTo(cx + 16, 320);
    ctx.quadraticCurveTo(cx + 15, 334, cx + 12, 345);
  }
  ctx.stroke();

  ctx.restore();
}

function paintSweatpantsAndShoesFrontOrBack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  isBack: boolean,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();

  // 1. Bare ankles peeking neatly between sweatpants cuffs (y=705) and shoes (y=712)
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = pal.skinMid;
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(cx + s * 22 - 8.5, 703, 17, 14);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + s * 13.5, 704);
    ctx.lineTo(cx + s * 13.5, 714);
    ctx.moveTo(cx + s * 30.5, 704);
    ctx.lineTo(cx + s * 30.5, 714);
    ctx.stroke();
  }

  // 2. Casual Low-Top Sneakers (White & Navy)
  for (const s of [-1, 1] as const) {
    const sx = cx + s * 24;
    ctx.save();
    const traceShoe = () => {
      ctx.beginPath();
      if (!isBack) {
        ctx.moveTo(sx - s * 10, 710);
        ctx.bezierCurveTo(sx - s * 13, 722, sx - s * 16, 734, sx - s * 15, 742);
        ctx.quadraticCurveTo(sx + s * 2, 748, sx + s * 18, 743);
        ctx.bezierCurveTo(sx + s * 20, 734, sx + s * 15, 720, sx + s * 9, 710);
        ctx.quadraticCurveTo(sx, 714, sx - s * 10, 710);
      } else {
        ctx.moveTo(sx - s * 10, 710);
        ctx.lineTo(sx - s * 13, 742);
        ctx.quadraticCurveTo(sx, 747, sx + s * 14, 742);
        ctx.lineTo(sx + s * 11, 710);
        ctx.quadraticCurveTo(sx, 714, sx - s * 10, 710);
      }
      ctx.closePath();
    };
    traceShoe();
    ctx.fillStyle = pal.shoeWhite;
    ctx.fill();

    ctx.save();
    traceShoe();
    ctx.clip();
    // Navy tongue/collar/heel patch
    ctx.fillStyle = pal.shoeNavy;
    if (!isBack) {
      ctx.fillRect(sx - 18, 708, 36, 12);
      ctx.beginPath();
      ctx.moveTo(sx + s * 6, 726);
      ctx.lineTo(sx + s * 22, 722);
      ctx.lineTo(sx + s * 22, 737);
      ctx.lineTo(sx + s * 4, 737);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(sx - 16, 718, 32, 20);
    }
    // Sole band
    ctx.fillStyle = pal.shoeShade;
    ctx.fillRect(sx - 22, 737, 44, 12);
    ctx.restore();

    traceShoe();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Sole separator & shoelaces
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(sx - 14, 738);
    ctx.quadraticCurveTo(sx, 741, sx + 16, 738);
    if (!isBack) {
      ctx.moveTo(sx - 5, 720);
      ctx.lineTo(sx + 5, 720);
      ctx.moveTo(sx - 6, 724);
      ctx.lineTo(sx + 6, 724);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Relaxed Heather-Gray Sweatpants (`Calça Moletom`)
  const tracePants = () => {
    ctx.beginPath();
    // Waistband top
    ctx.moveTo(cx - 43, 343);
    ctx.quadraticCurveTo(cx, 349, cx + 43, 343);
    // Right outer hip -> thigh -> relaxed knee -> ankle puff -> cuff
    ctx.bezierCurveTo(cx + 53, 368, cx + 56, 405, cx + 51, 466);
    ctx.bezierCurveTo(cx + 47, 515, cx + 46, 544, cx + 44, 578);
    ctx.bezierCurveTo(cx + 43, 622, cx + 42, 658, cx + 38, 686);
    // Right ankle ribbed cuff
    ctx.lineTo(cx + 32, 688);
    ctx.lineTo(cx + 31, 706);
    ctx.quadraticCurveTo(cx + 22, 708, cx + 12.5, 706);
    ctx.lineTo(cx + 12, 688);
    ctx.lineTo(cx + 7, 686);
    // Right inner leg up to crotch
    ctx.bezierCurveTo(cx + 8, 636, cx + 10, 586, cx + 11, 544);
    ctx.bezierCurveTo(cx + 10, 495, cx + 7, 444, cx + 3, 401);
    ctx.quadraticCurveTo(cx, 398, cx - 3, 401);
    // Left inner leg down to ankle cuff
    ctx.bezierCurveTo(cx - 7, 444, cx - 10, 495, cx - 11, 544);
    ctx.bezierCurveTo(cx - 10, 586, cx - 8, 636, cx - 7, 686);
    ctx.lineTo(cx - 12, 688);
    ctx.lineTo(cx - 12.5, 706);
    ctx.quadraticCurveTo(cx - 22, 708, cx - 31, 706);
    ctx.lineTo(cx - 32, 688);
    ctx.lineTo(cx - 38, 686);
    // Left outer leg back up to waist
    ctx.bezierCurveTo(cx - 42, 658, cx - 43, 622, cx - 44, 578);
    ctx.bezierCurveTo(cx - 46, 544, cx - 47, 515, cx - 51, 466);
    ctx.bezierCurveTo(cx - 56, 405, cx - 53, 368, cx - 43, 343);
    ctx.closePath();
  };

  tracePants();
  ctx.fillStyle = pal.pantsMid;
  ctx.fill();

  // Cel-shading inside sweatpants clip
  ctx.save();
  tracePants();
  ctx.clip();

  // Left-front lit area
  ctx.fillStyle = pal.pantsLit;
  ctx.beginPath();
  ctx.ellipse(cx - 28, 456, 19, 98, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 18, 462, 12, 86, -0.03, 0, Math.PI * 2);
  ctx.fill();

  // Inner leg & right-side ambient shadow
  ctx.fillStyle = pal.pantsShd;
  ctx.beginPath();
  ctx.moveTo(cx + 30, 344);
  ctx.lineTo(cx + 62, 344);
  ctx.lineTo(cx + 58, 712);
  ctx.lineTo(cx + 28, 712);
  ctx.bezierCurveTo(cx + 31, 610, cx + 34, 480, cx + 30, 344);
  ctx.closePath();
  ctx.fill();

  // Inner thigh shadow triangle
  ctx.beginPath();
  ctx.moveTo(cx - 14, 396);
  ctx.lineTo(cx + 14, 396);
  ctx.lineTo(cx + 14, 712);
  ctx.lineTo(cx - 14, 712);
  ctx.closePath();
  ctx.fill();

  // Ribbed elastic waistband fill
  ctx.fillStyle = pal.pantsCuff;
  ctx.beginPath();
  ctx.moveTo(cx - 48, 342);
  ctx.quadraticCurveTo(cx, 349, cx + 48, 342);
  ctx.lineTo(cx + 50, 364);
  ctx.quadraticCurveTo(cx, 370, cx - 50, 364);
  ctx.closePath();
  ctx.fill();

  // Ribbed ankle cuffs fill
  ctx.fillRect(cx - 42, 686, 84, 24);

  // Subtle puff shadow right above ankle cuffs
  ctx.fillStyle = pal.pantsDeep;
  ctx.fillRect(cx - 42, 678, 84, 8);
  ctx.restore();

  // Sweatpants outline
  tracePants();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.75;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Waistband seam, cuff seams, pocket seams & moletom folds
  ctx.strokeStyle = pal.inkSoft;
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Waistband bottom seam
  ctx.moveTo(cx - 46, 363);
  ctx.quadraticCurveTo(cx, 369, cx + 46, 363);
  // Elastic gather ticks on waistband
  for (const gx of [-30, -18, -8, 8, 18, 30]) {
    ctx.moveTo(cx + gx, 347);
    ctx.lineTo(cx + gx * 1.04, 361);
  }
  // Ankle cuff top seams & ribbing ticks
  for (const s of [-1, 1] as const) {
    ctx.moveTo(cx + s * 36, 686);
    ctx.lineTo(cx + s * 8, 686);
    ctx.moveTo(cx + s * 18, 688);
    ctx.lineTo(cx + s * 18, 704);
    ctx.moveTo(cx + s * 25, 688);
    ctx.lineTo(cx + s * 25, 704);
  }

  if (!isBack) {
    // Side pockets
    for (const s of [-1, 1] as const) {
      ctx.moveTo(cx + s * 46, 374);
      ctx.quadraticCurveTo(cx + s * 40, 398, cx + s * 49, 418);
    }
    // Fly/inseam hint & relaxed knee drape folds
    ctx.moveTo(cx, 368);
    ctx.quadraticCurveTo(cx + 1, 386, cx, 399);
    for (const s of [-1, 1] as const) {
      ctx.moveTo(cx + s * 18, 536);
      ctx.quadraticCurveTo(cx + s * 28, 542, cx + s * 39, 535);
      ctx.moveTo(cx + s * 15, 549);
      ctx.quadraticCurveTo(cx + s * 26, 554, cx + s * 35, 550);
      // Puff folds above cuff
      ctx.moveTo(cx + s * 12, 675);
      ctx.quadraticCurveTo(cx + s * 23, 681, cx + s * 35, 676);
    }
  } else {
    // Back center seam + glute contour + hamstring folds
    ctx.moveTo(cx, 365);
    ctx.lineTo(cx, 399);
    for (const s of [-1, 1] as const) {
      ctx.moveTo(cx + s * 8, 412);
      ctx.quadraticCurveTo(cx + s * 28, 418, cx + s * 44, 405);
      ctx.moveTo(cx + s * 15, 542);
      ctx.quadraticCurveTo(cx + s * 26, 546, cx + s * 38, 540);
      ctx.moveTo(cx + s * 12, 675);
      ctx.quadraticCurveTo(cx + s * 23, 681, cx + s * 35, 676);
    }
  }
  ctx.stroke();

  // Drawstring bow at center front waistband
  if (!isBack) {
    ctx.strokeStyle = pal.inkSoft;
    ctx.fillStyle = pal.pantsCord;
    ctx.lineWidth = 1.3;
    // Left & right loops
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx, 355);
      ctx.bezierCurveTo(cx + s * 10, 346, cx + s * 14, 357, cx + s * 2, 357);
      ctx.fill();
      ctx.stroke();
    }
    // Hanging cords
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = pal.inkSoft;
    ctx.beginPath();
    ctx.moveTo(cx - 2, 357);
    ctx.quadraticCurveTo(cx - 5, 376, cx - 4, 392);
    ctx.moveTo(cx + 2, 357);
    ctx.quadraticCurveTo(cx + 6, 374, cx + 5, 389);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = pal.pantsCord;
    ctx.beginPath();
    ctx.moveTo(cx - 2, 357);
    ctx.quadraticCurveTo(cx - 5, 376, cx - 4, 392);
    ctx.moveTo(cx + 2, 357);
    ctx.quadraticCurveTo(cx + 6, 374, cx + 5, 389);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAnimeEye(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  side: 1 | -1, // -1 = viewer left, +1 = viewer right
  pal: AnimeCasual2DPalette
): void {
  ctx.save();

  // Sclera almond clip
  const traceEye = () => {
    ctx.beginPath();
    ctx.moveTo(ex - side * 12.2, ey + 0.8);
    ctx.bezierCurveTo(ex - side * 8.5, ey - 8.2, ex + side * 6.5, ey - 8.8, ex + side * 12.6, ey - 0.5);
    ctx.bezierCurveTo(ex + side * 8.8, ey + 7.2, ex - side * 6.5, ey + 7.5, ex - side * 12.2, ey + 0.8);
    ctx.closePath();
  };

  traceEye();
  ctx.fillStyle = '#fcfdff';
  ctx.fill();

  ctx.save();
  traceEye();
  ctx.clip();

  // Soft cool upper eyelid shadow on sclera
  ctx.fillStyle = 'rgba(182, 194, 224, 0.45)';
  ctx.fillRect(ex - 16, ey - 10, 32, 4.6);

  // Iris ellipse
  const ix = ex - side * 0.5;
  const iy = ey + 0.4;
  const irx = 6.9;
  const iry = 8.4;

  const irisGrad = ctx.createLinearGradient(ix, iy - iry, ix, iy + iry);
  irisGrad.addColorStop(0.0, pal.irisTop);
  irisGrad.addColorStop(0.45, pal.irisMid);
  irisGrad.addColorStop(0.82, pal.irisGlow);
  irisGrad.addColorStop(1.0, '#f9d478');

  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle dark upper iris shadow crescent
  ctx.fillStyle = 'rgba(38, 16, 12, 0.36)';
  ctx.beginPath();
  ctx.ellipse(ix, iy - 3.6, irx, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Limbal outer ring
  ctx.strokeStyle = pal.irisRim;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Dark pupil
  ctx.fillStyle = '#241210';
  ctx.beginPath();
  ctx.ellipse(ix, iy - 0.2, 2.8, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Luminous golden bottom crescent inside iris
  ctx.strokeStyle = 'rgba(255, 240, 178, 0.72)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(ix, iy + 0.5, 4.8, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();

  // Specular catchlights (upper-left crisp oval + lower-right dot)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.ellipse(ix - 2.6, iy - 3.2, 2.1, 1.7, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ix + 2.5, iy + 3.0, 1.05, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Double eyelid crease above eye
  ctx.strokeStyle = 'rgba(132, 76, 66, 0.56)';
  ctx.lineWidth = 0.85;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ex - side * 9.5, ey - 6.8);
  ctx.quadraticCurveTo(ex + side * 1.5, ey - 10.6, ex + side * 10.5, ey - 5.2);
  ctx.stroke();

  // Thick tapered upper lash line + outer wing
  ctx.strokeStyle = pal.ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(ex - side * 11.4, ey + 0.2);
  ctx.bezierCurveTo(ex - side * 8.0, ey - 8.4, ex + side * 6.5, ey - 8.8, ex + side * 13.6, ey - 1.4);
  ctx.stroke();

  // Outer wing flick
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(ex + side * 11.5, ey - 2.4);
  ctx.lineTo(ex + side * 14.8, ey - 3.5);
  ctx.stroke();

  // Soft lower lash accent
  ctx.strokeStyle = 'rgba(54, 34, 42, 0.72)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(ex - side * 5.2, ey + 6.4);
  ctx.quadraticCurveTo(ex + side * 2.0, ey + 7.2, ex + side * 8.4, ey + 4.4);
  ctx.stroke();

  ctx.restore();
}

function paintHeadAndFaceFront(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();

  // Ears peeking symmetrically
  for (const s of [-1, 1] as const) {
    ctx.fillStyle = pal.skinMid;
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx + s * 36.2, 127, 4.6, 8.8, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = pal.skinShd;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx + s * 35.8, 127, 2.3, 0, Math.PI);
    ctx.stroke();
  }

  // Face / Skull silhouette
  const traceFace = () => {
    ctx.beginPath();
    ctx.moveTo(cx, 70);
    ctx.bezierCurveTo(cx + 28, 70, cx + 38, 92, cx + 36.5, 118);
    ctx.bezierCurveTo(cx + 35.5, 134, cx + 27, 145, cx + 14, 154);
    ctx.quadraticCurveTo(cx, 161, cx - 14, 154);
    ctx.bezierCurveTo(cx - 27, 145, cx - 35.5, 134, cx - 36.5, 118);
    ctx.bezierCurveTo(cx - 38, 92, cx - 28, 70, cx, 70);
    ctx.closePath();
  };

  traceFace();
  ctx.fillStyle = pal.skinMid;
  ctx.fill();

  ctx.save();
  traceFace();
  ctx.clip();

  // Warm forehead & cheek highlight
  ctx.fillStyle = pal.skinLit;
  ctx.beginPath();
  ctx.ellipse(cx - 8, 122, 24, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft rosy anime cheek blush
  for (const s of [-1, 1] as const) {
    const bg = ctx.createRadialGradient(cx + s * 20, 134, 1, cx + s * 20, 134, 12);
    bg.addColorStop(0, pal.blush);
    bg.addColorStop(1, 'rgba(242, 126, 134, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx + s * 20, 134, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft hair-cast forehead shadow
  ctx.fillStyle = 'rgba(220, 164, 148, 0.36)';
  ctx.beginPath();
  ctx.moveTo(cx - 38, 70);
  ctx.lineTo(cx + 38, 70);
  ctx.lineTo(cx + 38, 114);
  ctx.quadraticCurveTo(cx, 108, cx - 38, 114);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Jawline ink
  traceFace();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // Eyes (left & right)
  drawAnimeEye(ctx, cx - 16.5, 122, -1, pal);
  drawAnimeEye(ctx, cx + 16.5, 122, 1, pal);

  // Eyebrows
  ctx.strokeStyle = pal.hairShd;
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 7.5, 108.5);
    ctx.quadraticCurveTo(cx + s * 17.0, 104.8, cx + s * 26.8, 109.5);
    ctx.stroke();
  }

  // Nose dot + warm shadow
  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.moveTo(cx + 0.5, 132);
  ctx.lineTo(cx + 2.4, 136);
  ctx.lineTo(cx - 0.5, 136.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = pal.inkSoft;
  ctx.beginPath();
  ctx.arc(cx - 0.6, 135.8, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Gentle smile
  ctx.strokeStyle = '#6c3430';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 7.8, 145.6);
  ctx.quadraticCurveTo(cx, 148.6, cx + 7.8, 145.6);
  ctx.stroke();
  // Subtle lower lip shadow dash
  ctx.strokeStyle = 'rgba(220, 152, 140, 0.65)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - 3.2, 150.2);
  ctx.lineTo(cx + 3.2, 150.2);
  ctx.stroke();

  ctx.restore();
}

function paintHairBackLayer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();
  const traceBackHair = () => {
    ctx.beginPath();
    ctx.moveTo(cx, 62);
    ctx.bezierCurveTo(cx + 38, 62, cx + 49, 96, cx + 48, 138);
    ctx.bezierCurveTo(cx + 48, 174, cx + 52, 206, cx + 48, 232);
    ctx.quadraticCurveTo(cx + 38, 240, cx + 28, 228);
    ctx.lineTo(cx - 28, 228);
    ctx.quadraticCurveTo(cx - 38, 240, cx - 48, 232);
    ctx.bezierCurveTo(cx - 52, 206, cx - 48, 174, cx - 48, 138);
    ctx.bezierCurveTo(cx - 49, 96, cx - 38, 62, cx, 62);
    ctx.closePath();
  };
  traceBackHair();
  ctx.fillStyle = pal.hairDeep;
  ctx.fill();
  ctx.strokeStyle = pal.hairInk;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.restore();
}

function paintHairFrontBangsAndLocks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();

  const traceFrontHair = () => {
    ctx.beginPath();
    // Outer crown dome
    ctx.moveTo(cx, 62);
    ctx.bezierCurveTo(cx + 34, 62, cx + 47, 90, cx + 47, 132);
    // Right shoulder-length side lock tapering cleanly to collar/clavicle
    ctx.bezierCurveTo(cx + 48, 166, cx + 49, 198, cx + 41, 224);
    ctx.quadraticCurveTo(cx + 34, 212, cx + 33, 192);
    ctx.bezierCurveTo(cx + 35, 170, cx + 36, 146, cx + 34, 122);
    // Wispy side bang right
    ctx.quadraticCurveTo(cx + 28, 114, cx + 24, 108);
    ctx.quadraticCurveTo(cx + 21, 114, cx + 18, 116);
    // Center bangs (3 tapered anime locks across forehead)
    ctx.quadraticCurveTo(cx + 15, 104, cx + 11, 98);
    ctx.quadraticCurveTo(cx + 8, 112, cx + 2, 116);
    ctx.quadraticCurveTo(cx - 1, 106, cx - 4, 96);
    ctx.quadraticCurveTo(cx - 8, 111, cx - 14, 116);
    ctx.quadraticCurveTo(cx - 17, 104, cx - 20, 99);
    ctx.quadraticCurveTo(cx - 24, 111, cx - 34, 122);
    // Left shoulder-length side lock
    ctx.bezierCurveTo(cx - 36, 146, cx - 35, 170, cx - 33, 192);
    ctx.quadraticCurveTo(cx - 34, 212, cx - 41, 224);
    ctx.bezierCurveTo(cx - 49, 198, cx - 48, 166, cx - 47, 132);
    ctx.bezierCurveTo(cx - 47, 90, cx - 34, 62, cx, 62);
    ctx.closePath();
  };

  traceFrontHair();
  ctx.fillStyle = pal.hairMid;
  ctx.fill();

  ctx.save();
  traceFrontHair();
  ctx.clip();

  // Deeper shadow at tips & right side
  ctx.fillStyle = pal.hairShd;
  ctx.beginPath();
  ctx.moveTo(cx + 12, 60);
  ctx.lineTo(cx + 55, 60);
  ctx.lineTo(cx + 55, 240);
  ctx.lineTo(cx + 18, 240);
  ctx.bezierCurveTo(cx + 28, 175, cx + 28, 115, cx + 12, 60);
  ctx.closePath();
  ctx.fill();

  // Broken anime hair-shine halo ribbon across crown/bangs
  ctx.fillStyle = pal.hairLit;
  ctx.beginPath();
  ctx.moveTo(cx - 32, 87);
  ctx.quadraticCurveTo(cx - 14, 80, cx + 4, 84);
  ctx.quadraticCurveTo(cx + 22, 81, cx + 35, 89);
  ctx.quadraticCurveTo(cx + 22, 87, cx + 4, 89);
  ctx.quadraticCurveTo(cx - 14, 86, cx - 32, 92);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  traceFrontHair();
  ctx.strokeStyle = pal.hairInk;
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle internal strand lines
  ctx.strokeStyle = pal.hairDeep;
  ctx.lineWidth = 1.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, 66);
  ctx.quadraticCurveTo(cx - 2, 78, cx - 4, 92);
  ctx.moveTo(cx + 26, 75);
  ctx.quadraticCurveTo(cx + 38, 110, cx + 38, 152);
  ctx.moveTo(cx - 26, 75);
  ctx.quadraticCurveTo(cx - 38, 110, cx - 38, 152);
  ctx.stroke();

  ctx.restore();
}

function paintFullBackHair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(cx, 62);
    ctx.bezierCurveTo(cx + 38, 62, cx + 50, 96, cx + 49, 142);
    ctx.bezierCurveTo(cx + 50, 180, cx + 50, 214, cx + 42, 236);
    ctx.quadraticCurveTo(cx + 30, 228, cx + 22, 240);
    ctx.quadraticCurveTo(cx + 10, 230, cx, 242);
    ctx.quadraticCurveTo(cx - 10, 230, cx - 22, 240);
    ctx.quadraticCurveTo(cx - 30, 228, cx - 42, 236);
    ctx.bezierCurveTo(cx - 50, 214, cx - 50, 180, cx - 49, 142);
    ctx.bezierCurveTo(cx - 50, 96, cx - 38, 62, cx, 62);
    ctx.closePath();
  };
  trace();
  ctx.fillStyle = pal.hairMid;
  ctx.fill();

  ctx.save();
  trace();
  ctx.clip();

  // Lower layered shadow
  ctx.fillStyle = pal.hairShd;
  ctx.beginPath();
  ctx.moveTo(cx - 54, 184);
  ctx.quadraticCurveTo(cx, 198, cx + 54, 184);
  ctx.lineTo(cx + 54, 248);
  ctx.lineTo(cx - 54, 248);
  ctx.closePath();
  ctx.fill();

  // Crown shine arc
  ctx.fillStyle = pal.hairLit;
  ctx.beginPath();
  ctx.moveTo(cx - 33, 94);
  ctx.quadraticCurveTo(cx, 84, cx + 33, 94);
  ctx.quadraticCurveTo(cx, 91, cx - 33, 99);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  trace();
  ctx.strokeStyle = pal.hairInk;
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Vertical hair volume grooves
  ctx.strokeStyle = pal.hairDeep;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 18, 128);
  ctx.quadraticCurveTo(cx - 21, 182, cx - 22, 232);
  ctx.moveTo(cx + 18, 128);
  ctx.quadraticCurveTo(cx + 21, 182, cx + 22, 232);
  ctx.stroke();
  ctx.restore();
}

function paintSideProfileView(
  ctx: CanvasRenderingContext2D,
  cx: number,
  pal: AnimeCasual2DPalette
): void {
  ctx.save();
  drawGroundEllipse(ctx, cx, 746, 52);

  // 1. Head & Neck Side Profile (facing LEFT `-X`)
  const traceHeadSide = () => {
    ctx.beginPath();
    ctx.moveTo(cx + 4, 70);
    ctx.bezierCurveTo(cx - 22, 70, cx - 32, 86, cx - 33, 108);
    ctx.lineTo(cx - 33, 120); // brow
    ctx.lineTo(cx - 40, 134); // cute anime nose tip
    ctx.lineTo(cx - 34, 138); // philtrum
    ctx.lineTo(cx - 36, 143); // upper lip
    ctx.lineTo(cx - 34, 146); // mouth crease
    ctx.lineTo(cx - 35, 149); // lower lip
    ctx.quadraticCurveTo(cx - 32, 157, cx - 25, 158); // chin
    ctx.quadraticCurveTo(cx - 15, 158, cx - 11, 153); // under-chin
    ctx.lineTo(cx - 10, 184); // throat front
    ctx.lineTo(cx + 16, 184); // neck back
    ctx.bezierCurveTo(cx + 16, 165, cx + 22, 150, cx + 31, 138);
    ctx.bezierCurveTo(cx + 39, 124, cx + 38, 72, cx + 4, 70);
    ctx.closePath();
  };
  traceHeadSide();
  ctx.fillStyle = pal.skinMid;
  ctx.fill();

  ctx.save();
  traceHeadSide();
  ctx.clip();
  ctx.fillStyle = pal.skinShd;
  // Jawline & neck shadow
  ctx.beginPath();
  ctx.moveTo(cx - 26, 152);
  ctx.quadraticCurveTo(cx - 10, 154, cx + 2, 144);
  ctx.lineTo(cx + 22, 188);
  ctx.lineTo(cx - 14, 188);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  traceHeadSide();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.65;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Side-profile anime eye
  ctx.save();
  ctx.fillStyle = '#fcfdff';
  ctx.beginPath();
  ctx.ellipse(cx - 27.5, 122, 4.2, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pal.irisMid;
  ctx.beginPath();
  ctx.ellipse(cx - 28.5, 122.4, 2.7, 6.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 29.0, 119.5, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 32.8, 118.2);
  ctx.quadraticCurveTo(cx - 26.5, 114.2, cx - 22.0, 120.0);
  ctx.stroke();
  ctx.strokeStyle = pal.hairShd;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 33.5, 108.5);
  ctx.quadraticCurveTo(cx - 26.0, 105.5, cx - 20.5, 109.5);
  ctx.stroke();
  ctx.restore();

  // 2. White Blouse Side Profile
  const traceSideBlouse = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 13, 182);
    ctx.quadraticCurveTo(cx - 23, 198, cx - 21, 214);
    ctx.bezierCurveTo(cx - 33, 234, cx - 34, 255, cx - 23, 272); // bust curve
    ctx.bezierCurveTo(cx - 20, 294, cx - 19, 322, cx - 22, 347); // front waist tuck
    ctx.quadraticCurveTo(cx + 2, 353, cx + 26, 346);
    ctx.bezierCurveTo(cx + 23, 322, cx + 21, 298, cx + 23, 274); // lumbar curve
    ctx.bezierCurveTo(cx + 28, 240, cx + 27, 204, cx + 16, 182);
    ctx.closePath();
  };
  traceSideBlouse();
  ctx.fillStyle = pal.blouseMid;
  ctx.fill();
  ctx.save();
  traceSideBlouse();
  ctx.clip();
  ctx.fillStyle = pal.blouseLit;
  ctx.fillRect(cx - 38, 180, 34, 174);
  ctx.fillStyle = pal.blouseShd;
  ctx.fillRect(cx + 8, 180, 26, 174);
  ctx.restore();
  traceSideBlouse();
  ctx.strokeStyle = pal.blouseInk;
  ctx.lineWidth = 1.75;
  ctx.stroke();

  // 3. Sweatpants Side Profile
  const traceSidePants = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 23, 345);
    ctx.bezierCurveTo(cx - 25, 376, cx - 26, 422, cx - 23, 474);
    ctx.bezierCurveTo(cx - 20, 520, cx - 21, 560, cx - 19, 610);
    ctx.bezierCurveTo(cx - 18, 646, cx - 19, 672, cx - 17, 687);
    ctx.lineTo(cx - 12, 688);
    ctx.lineTo(cx - 12, 706);
    ctx.lineTo(cx + 12, 706);
    ctx.lineTo(cx + 12, 688);
    ctx.lineTo(cx + 18, 686);
    ctx.bezierCurveTo(cx + 20, 644, cx + 22, 594, cx + 20, 544);
    ctx.bezierCurveTo(cx + 25, 488, cx + 31, 422, cx + 33, 378);
    ctx.bezierCurveTo(cx + 34, 360, cx + 29, 348, cx + 26, 344);
    ctx.closePath();
  };
  traceSidePants();
  ctx.fillStyle = pal.pantsMid;
  ctx.fill();
  ctx.save();
  traceSidePants();
  ctx.clip();
  ctx.fillStyle = pal.pantsLit;
  ctx.fillRect(cx - 30, 344, 24, 368);
  ctx.fillStyle = pal.pantsShd;
  ctx.fillRect(cx + 12, 344, 28, 368);
  ctx.fillStyle = pal.pantsCuff;
  ctx.fillRect(cx - 32, 344, 68, 21);
  ctx.fillRect(cx - 22, 686, 44, 22);
  ctx.restore();
  traceSidePants();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.75;
  ctx.stroke();

  // Drawstring & side pocket line
  ctx.strokeStyle = pal.inkSoft;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - 24, 364);
  ctx.lineTo(cx + 28, 364);
  ctx.moveTo(cx - 6, 372);
  ctx.quadraticCurveTo(cx - 2, 405, cx - 5, 425);
  ctx.stroke();
  // Hanging cord front edge
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = pal.inkSoft;
  ctx.beginPath();
  ctx.moveTo(cx - 23, 355);
  ctx.quadraticCurveTo(cx - 31, 368, cx - 28, 389);
  ctx.stroke();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = pal.pantsCord;
  ctx.stroke();

  // Bare ankle & Side Sneaker
  ctx.fillStyle = pal.skinMid;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.5;
  ctx.fillRect(cx - 9, 704, 18, 12);
  ctx.strokeRect(cx - 9, 704, 18, 12);

  const traceSideShoe = () => {
    ctx.beginPath();
    ctx.moveTo(cx - 10, 711);
    ctx.bezierCurveTo(cx - 24, 723, cx - 44, 725, cx - 46, 738);
    ctx.lineTo(cx - 45, 745);
    ctx.lineTo(cx + 22, 745);
    ctx.quadraticCurveTo(cx + 25, 730, cx + 14, 711);
    ctx.quadraticCurveTo(cx + 2, 717, cx - 10, 711);
    ctx.closePath();
  };
  traceSideShoe();
  ctx.fillStyle = pal.shoeWhite;
  ctx.fill();
  ctx.save();
  traceSideShoe();
  ctx.clip();
  ctx.fillStyle = pal.shoeNavy;
  ctx.fillRect(cx + 2, 711, 24, 24);
  ctx.fillStyle = pal.shoeShade;
  ctx.fillRect(cx - 48, 736, 75, 10);
  ctx.restore();
  traceSideShoe();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // 4. Side Sleeve & Natural Arm at Side (shows torso silhouette cleanly without blocking)
  // Forearm & hand gently down
  ctx.fillStyle = pal.skinMid;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - 6, 276);
  ctx.bezierCurveTo(cx - 10, 310, cx - 12, 338, cx - 12, 360);
  ctx.lineTo(cx - 17, 388);
  ctx.quadraticCurveTo(cx - 11, 405, cx - 3, 402);
  ctx.lineTo(cx + 3, 362);
  ctx.bezierCurveTo(cx + 8, 336, cx + 10, 308, cx + 11, 276);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Relaxed Side Sleeve
  const traceSideSleeve = () => {
    ctx.beginPath();
    ctx.moveTo(cx + 1, 194);
    ctx.bezierCurveTo(cx - 12, 198, cx - 14, 232, cx - 12, 278);
    ctx.quadraticCurveTo(cx + 3, 282, cx + 18, 278);
    ctx.bezierCurveTo(cx + 20, 232, cx + 18, 198, cx + 1, 194);
    ctx.closePath();
  };
  traceSideSleeve();
  ctx.fillStyle = pal.blouseMid;
  ctx.fill();
  ctx.save();
  traceSideSleeve();
  ctx.clip();
  ctx.fillStyle = pal.blouseShd;
  ctx.fillRect(cx + 5, 192, 18, 92);
  ctx.restore();
  traceSideSleeve();
  ctx.strokeStyle = pal.blouseInk;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // 5. Hair Side Profile (bangs + ear lock + layered back)
  const traceSideHair = () => {
    ctx.beginPath();
    ctx.moveTo(cx + 4, 62);
    ctx.bezierCurveTo(cx - 24, 62, cx - 37, 82, cx - 39, 108);
    ctx.quadraticCurveTo(cx - 32, 112, cx - 27, 102);
    ctx.quadraticCurveTo(cx - 25, 114, cx - 22, 120);
    ctx.quadraticCurveTo(cx - 16, 112, cx - 13, 102);
    ctx.bezierCurveTo(cx - 10, 128, cx - 8, 178, cx - 11, 212);
    ctx.quadraticCurveTo(cx - 2, 200, cx, 178);
    ctx.bezierCurveTo(cx + 6, 204, cx + 24, 230, cx + 38, 234);
    ctx.bezierCurveTo(cx + 46, 196, cx + 48, 134, cx + 42, 92);
    ctx.bezierCurveTo(cx + 36, 68, cx + 22, 62, cx + 4, 62);
    ctx.closePath();
  };
  traceSideHair();
  ctx.fillStyle = pal.hairMid;
  ctx.fill();
  ctx.save();
  traceSideHair();
  ctx.clip();
  ctx.fillStyle = pal.hairShd;
  ctx.fillRect(cx + 12, 62, 42, 180);
  ctx.fillStyle = pal.hairLit;
  ctx.beginPath();
  ctx.moveTo(cx - 26, 86);
  ctx.quadraticCurveTo(cx + 4, 78, cx + 36, 90);
  ctx.quadraticCurveTo(cx + 4, 85, cx - 26, 91);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  traceSideHair();
  ctx.strokeStyle = pal.hairInk;
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // Side ear peek
  ctx.fillStyle = pal.skinMid;
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx + 3.5, 128, 4.5, 8.2, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function paintAnimeCasual2DReferenceSheet(
  canvas: HTMLCanvasElement,
  showGuides = true
): void {
  const W = 1440;
  const H = 820;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = ANIME_CASUAL_PALETTE;
  drawTurnaroundGrid(ctx, W, H, showGuides);

  // Subtle view captions
  ctx.save();
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
  ctx.textAlign = 'center';
  ctx.fillText('FRENTE (POSE A)', 300, 786);
  ctx.fillText('PERFIL LATERAL', 720, 786);
  ctx.fillText('COSTAS', 1140, 786);
  ctx.restore();

  // 1. FRONT VIEW (cx = 300)
  drawGroundEllipse(ctx, 300, 746, 74);
  paintHairBackLayer(ctx, 300, pal);
  paintNeckSkinFront(ctx, 300, pal);
  paintArmAndHandFrontOrBack(ctx, 300, -1, false, pal);
  paintArmAndHandFrontOrBack(ctx, 300, 1, false, pal);
  paintSweatpantsAndShoesFrontOrBack(ctx, 300, false, pal);
  paintWhiteBlouseFrontOrBack(ctx, 300, false, pal);
  paintHeadAndFaceFront(ctx, 300, pal);
  paintHairFrontBangsAndLocks(ctx, 300, pal);

  // 2. SIDE PROFILE VIEW (cx = 720)
  paintSideProfileView(ctx, 720, pal);

  // 3. BACK VIEW (cx = 1140)
  drawGroundEllipse(ctx, 1140, 746, 74);
  paintNeckSkinFront(ctx, 1140, pal);
  paintArmAndHandFrontOrBack(ctx, 1140, -1, true, pal);
  paintArmAndHandFrontOrBack(ctx, 1140, 1, true, pal);
  paintSweatpantsAndShoesFrontOrBack(ctx, 1140, true, pal);
  paintWhiteBlouseFrontOrBack(ctx, 1140, true, pal);
  paintFullBackHair(ctx, 1140, pal);
}

export function paintAnimeCasual2DPortrait(canvas: HTMLCanvasElement): void {
  const S = 840;
  if (canvas.width !== S) canvas.width = S;
  if (canvas.height !== S) canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = ANIME_CASUAL_PALETTE;
  const bg = ctx.createRadialGradient(S * 0.5, S * 0.42, 40, S * 0.5, S * 0.5, S * 0.72);
  bg.addColorStop(0, '#132b42');
  bg.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Scale up exact same painted front head + bust proportions (origin at cx=0, y=54 -> y=340)
  ctx.save();
  const scale = 3.25;
  ctx.translate(S * 0.5, -108);
  ctx.scale(scale, scale);

  paintHairBackLayer(ctx, 0, pal);
  paintNeckSkinFront(ctx, 0, pal);
  paintArmAndHandFrontOrBack(ctx, 0, -1, false, pal);
  paintArmAndHandFrontOrBack(ctx, 0, 1, false, pal);
  paintWhiteBlouseFrontOrBack(ctx, 0, false, pal);
  paintHeadAndFaceFront(ctx, 0, pal);
  paintHairFrontBangsAndLocks(ctx, 0, pal);

  ctx.restore();
}

/**
 * Single focused 2D Face + Integrated Neck Study:
 * - Sculpted planar anime skull & face (no ball/sphere silhouette: explicit temporal cut-in,
 *   zygomatic cheekbone flare, gonial jaw corner, tapered chin).
 * - Head, jaw, throat, sternocleidomastoid (SCM), trapezius, and clavicle base painted as
 *   ONE continuous unified anatomical form (neck is never a separate tube).
 */
export function paintAnimeFaceOnly2DStudy(
  canvas: HTMLCanvasElement,
  showPlanes = false
): void {
  const W = 840;
  const H = 840;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = ANIME_CASUAL_PALETTE;
  const cx = W * 0.5;

  // Clean studio backdrop
  const bg = ctx.createRadialGradient(cx, 330, 40, cx, 420, 560);
  bg.addColorStop(0, '#132a40');
  bg.addColorStop(1, '#08131f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural grid
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 60; x < W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 60; y < H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();

  // Helper: draw one continuous outer silhouette containing Cranium + Face + Neck + Trapezius + Shoulders
  // Notice: ears sit behind the temple/ramus notch; neck emerges organically behind the jaw corner.
  const traceUnifiedSilhouette = () => {
    ctx.beginPath();
    // Crown peak (slightly sculpted parietal arch, not a compass circle)
    ctx.moveTo(cx, 102);
    // Right (+X) parietal -> temple plane indent -> cheekbone flare -> jaw corner -> neck -> trapezius -> shoulder
    ctx.bezierCurveTo(cx + 68, 102, cx + 114, 144, cx + 118, 206);
    ctx.bezierCurveTo(cx + 119, 232, cx + 113, 250, cx + 111, 272); // subtle temple cut-in
    ctx.bezierCurveTo(cx + 118, 296, cx + 120, 322, cx + 113, 348); // zygomatic cheek plane
    ctx.bezierCurveTo(cx + 107, 372, cx + 98, 390, cx + 84, 405); // gonial corner
    ctx.quadraticCurveTo(cx + 71, 417, cx + 59, 424); // angled jaw slope meeting neck side
    // Continuous transition from behind the jaw into the neck (NO separate neck!)
    ctx.bezierCurveTo(cx + 53, 440, cx + 50, 456, cx + 50, 476);
    ctx.bezierCurveTo(cx + 50, 504, cx + 56, 528, cx + 76, 550); // SCM / lower neck curve
    ctx.bezierCurveTo(cx + 106, 578, cx + 158, 594, cx + 216, 622); // trapezius slope to shoulder
    ctx.bezierCurveTo(cx + 252, 640, cx + 268, 692, cx + 268, 764);
    ctx.quadraticCurveTo(cx, 782, cx - 268, 764);
    // Left (-X) mirror back up
    ctx.bezierCurveTo(cx - 268, 692, cx - 252, 640, cx - 216, 622);
    ctx.bezierCurveTo(cx - 158, 594, cx - 106, 578, cx - 76, 550);
    ctx.bezierCurveTo(cx - 56, 528, cx - 50, 504, cx - 50, 476);
    ctx.bezierCurveTo(cx - 50, 456, cx - 53, 440, cx - 59, 424);
    ctx.quadraticCurveTo(cx - 71, 417, cx - 84, 405);
    ctx.bezierCurveTo(cx - 98, 390, cx - 107, 372, cx - 113, 348);
    ctx.bezierCurveTo(cx - 120, 322, cx - 118, 296, cx - 111, 272);
    ctx.bezierCurveTo(cx - 113, 250, cx - 119, 232, cx - 118, 206);
    ctx.bezierCurveTo(cx - 114, 144, cx - 68, 102, cx, 102);
    ctx.closePath();
  };

  // 1. Ears tucked behind the zygomatic/gonial transition (drawn behind main face plane, seamlessly shaded)
  for (const s of [-1, 1] as const) {
    ctx.save();
    const traceEar = () => {
      ctx.beginPath();
      ctx.moveTo(cx + s * 112, 294);
      ctx.bezierCurveTo(cx + s * 131, 286, cx + s * 138, 314, cx + s * 132, 348);
      ctx.bezierCurveTo(cx + s * 128, 372, cx + s * 114, 384, cx + s * 98, 376);
      ctx.closePath();
    };
    traceEar();
    ctx.fillStyle = s === 1 ? pal.skinShd : pal.skinMid;
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner ear cartilage (antihelix + concha shadow)
    ctx.fillStyle = 'rgba(182, 118, 108, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx + s * 118, 336, 6.5, 16, s * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = pal.inkSoft;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + s * 115, 308);
    ctx.quadraticCurveTo(cx + s * 126, 314, cx + s * 122, 334);
    ctx.quadraticCurveTo(cx + s * 119, 349, cx + s * 113, 356);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Unified Head + Neck + Shoulder Base Fill
  ctx.save();
  traceUnifiedSilhouette();
  ctx.fillStyle = pal.skinMid;
  ctx.fill();

  // All planar lighting & shading clipped inside ONE unified silhouette
  ctx.save();
  traceUnifiedSilhouette();
  ctx.clip();

  // A. Key-lit planar front mass (top-left light: forehead plane, left cheek, bridge, chin center, clavicle top)
  ctx.fillStyle = pal.skinLit;
  ctx.beginPath();
  ctx.moveTo(cx - 82, 132);
  ctx.quadraticCurveTo(cx, 120, cx + 64, 146);
  ctx.lineTo(cx + 68, 250); // right forehead plane break
  ctx.lineTo(cx + 58, 342); // right malar boundary
  ctx.quadraticCurveTo(cx + 32, 434, cx - 2, 452);
  ctx.quadraticCurveTo(cx - 56, 432, cx - 88, 356);
  ctx.lineTo(cx - 94, 246);
  ctx.closePath();
  ctx.fill();

  // Lit left neck SCM ribbon + front chest plane
  ctx.beginPath();
  ctx.moveTo(cx - 52, 444);
  ctx.bezierCurveTo(cx - 46, 510, cx - 22, 578, cx + 8, 636);
  ctx.lineTo(cx - 196, 650);
  ctx.lineTo(cx - 190, 560);
  ctx.bezierCurveTo(cx - 110, 540, cx - 64, 502, cx - 52, 444);
  ctx.closePath();
  ctx.fill();

  // B. Temporal & Side-Head Planes (Breaks the sphere illusion!)
  // Right (+X) side plane (cranium side, temple, ramus, jaw shadow)
  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.moveTo(cx + 64, 108);
  ctx.lineTo(cx + 140, 108);
  ctx.lineTo(cx + 140, 440);
  ctx.lineTo(cx + 62, 432);
  ctx.lineTo(cx + 82, 346); // cheekbone side facet
  ctx.lineTo(cx + 84, 254); // brow corner plane break
  ctx.bezierCurveTo(cx + 82, 198, cx + 76, 146, cx + 64, 108);
  ctx.closePath();
  ctx.fill();

  // Left (-X) subtle temple facet (so both sides read as sculpted planes, not round balloon)
  ctx.fillStyle = 'rgba(224, 174, 160, 0.52)';
  ctx.beginPath();
  ctx.moveTo(cx - 86, 128);
  ctx.lineTo(cx - 126, 160);
  ctx.lineTo(cx - 126, 336);
  ctx.lineTo(cx - 94, 342);
  ctx.lineTo(cx - 94, 248);
  ctx.closePath();
  ctx.fill();

  // C. Orbital Socket Planes (subtle recessed brow-to-eyelid plane)
  ctx.fillStyle = 'rgba(218, 164, 152, 0.45)';
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 16, 254);
    ctx.quadraticCurveTo(cx + s * 54, 244, cx + s * 92, 260);
    ctx.quadraticCurveTo(cx + s * 86, 286, cx + s * 54, 284);
    ctx.quadraticCurveTo(cx + s * 22, 284, cx + s * 16, 254);
    ctx.closePath();
    ctx.fill();
  }

  // D. Sub-malar hollow plane (below cheekbones, tapers diagonally toward mouth/chin)
  ctx.fillStyle = 'rgba(220, 166, 152, 0.36)';
  ctx.beginPath();
  ctx.moveTo(cx + 58, 342);
  ctx.lineTo(cx + 108, 348);
  ctx.lineTo(cx + 84, 412);
  ctx.lineTo(cx + 36, 442);
  ctx.quadraticCurveTo(cx + 48, 386, cx + 58, 342);
  ctx.closePath();
  ctx.fill();

  // E. Soft natural cheek blush
  for (const s of [-1, 1] as const) {
    const cg = ctx.createRadialGradient(cx + s * 66, 346, 4, cx + s * 66, 346, 40);
    cg.addColorStop(0, 'rgba(242, 126, 134, 0.28)');
    cg.addColorStop(1, 'rgba(242, 126, 134, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx + s * 66, 346, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  // F. Continuous Submental & Neck Integration Shadow (Flows directly from jaw/chin into throat & SCM!)
  // Base neck shadow mass
  ctx.fillStyle = pal.skinShd;
  ctx.beginPath();
  ctx.moveTo(cx - 88, 404);
  ctx.quadraticCurveTo(cx - 42, 448, cx, 456);
  ctx.quadraticCurveTo(cx + 42, 448, cx + 92, 400);
  ctx.lineTo(cx + 275, 580);
  ctx.lineTo(cx + 275, 780);
  ctx.lineTo(cx + 12, 780);
  ctx.bezierCurveTo(cx + 20, 650, cx + 24, 578, cx + 6, 542);
  // Under-chin V cast shadow flowing continuously down the throat center
  ctx.bezierCurveTo(cx - 18, 520, cx - 34, 492, cx - 44, 458);
  ctx.quadraticCurveTo(cx - 66, 434, cx - 88, 404);
  ctx.closePath();
  ctx.fill();

  // Deep crisp under-chin cast shadow (defines chin plane WITHOUT disconnecting the neck!)
  ctx.fillStyle = 'rgba(196, 134, 124, 0.56)';
  ctx.beginPath();
  ctx.moveTo(cx - 62, 424);
  ctx.quadraticCurveTo(cx - 24, 454, cx, 456);
  ctx.quadraticCurveTo(cx + 24, 454, cx + 66, 420);
  ctx.bezierCurveTo(cx + 52, 462, cx + 26, 488, cx + 4, 490);
  ctx.bezierCurveTo(cx - 22, 488, cx - 48, 464, cx - 62, 424);
  ctx.closePath();
  ctx.fill();

  // Sternocleidomastoid (SCM) muscle bands & suprasternal notch (connects behind ears -> collarbone pit)
  ctx.fillStyle = 'rgba(194, 134, 124, 0.42)';
  // Right SCM inner edge shadow
  ctx.beginPath();
  ctx.moveTo(cx + 58, 432);
  ctx.bezierCurveTo(cx + 44, 494, cx + 26, 548, cx + 10, 594);
  ctx.lineTo(cx + 28, 594);
  ctx.bezierCurveTo(cx + 46, 546, cx + 62, 496, cx + 66, 438);
  ctx.closePath();
  ctx.fill();
  // Left SCM gentle shadow
  ctx.beginPath();
  ctx.moveTo(cx - 56, 436);
  ctx.bezierCurveTo(cx - 42, 496, cx - 24, 548, cx - 8, 594);
  ctx.lineTo(cx - 20, 594);
  ctx.bezierCurveTo(cx - 38, 548, cx - 54, 498, cx - 60, 442);
  ctx.closePath();
  ctx.fill();

  // Sternal notch & clavicle hollow shadows
  ctx.fillStyle = 'rgba(186, 122, 114, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx, 596, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 16, 595);
    ctx.quadraticCurveTo(cx + s * 86, 578, cx + s * 168, 592);
    ctx.quadraticCurveTo(cx + s * 96, 566, cx + s * 18, 586);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore(); // end clip

  // 3. Unified Outer Silhouette Ink (Cranium + Cheek + Jaw Edge + Neck + Trapezius in ONE clean stroke)
  traceUnifiedSilhouette();
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 4. Sculpted Jawline / Chin Edge (Integrated cleanly — strokes sides of jaw, tapers soft near chin!)
  // Notice: we draw the outer jaw slope inward toward the chin, leaving the chin-to-throat plane alive,
  // NOT sealing a hard black circle across the neck!
  ctx.lineCap = 'round';
  for (const s of [-1, 1] as const) {
    // Crisp side jaw segment (gonial slope -> mid-jaw)
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2.05;
    ctx.beginPath();
    ctx.moveTo(cx + s * 61, 423);
    ctx.quadraticCurveTo(cx + s * 45, 439, cx + s * 28, 450);
    ctx.stroke();

    // Soft tapered chin corner arc (breaks gently near center X=0 so throat merges naturally)
    ctx.strokeStyle = 'rgba(54, 34, 42, 0.58)';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(cx + s * 28, 450);
    ctx.quadraticCurveTo(cx + s * 16, 456, cx + s * 7, 457);
    ctx.stroke();
  }

  // 5. Subtle Anatomical Neck / Clavicle Lineart (SCM tendons + collarbones)
  ctx.strokeStyle = 'rgba(130, 74, 68, 0.48)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (const s of [-1, 1] as const) {
    // SCM tendon curve
    ctx.beginPath();
    ctx.moveTo(cx + s * 49, 468);
    ctx.quadraticCurveTo(cx + s * 30, 536, cx + s * 10, 588);
    ctx.stroke();

    // Clavicle line
    ctx.beginPath();
    ctx.moveTo(cx + s * 16, 594);
    ctx.bezierCurveTo(cx + s * 62, 582, cx + s * 118, 580, cx + s * 172, 592);
    ctx.stroke();
  }

  // 6. Eyes (Scaled clean anime eyes matching the planar face proportions)
  for (const s of [-1, 1] as const) {
    ctx.save();
    ctx.translate(cx + s * 55, 294);
    ctx.scale(2.25, 2.25);
    drawAnimeEye(ctx, 0, 0, s, pal);
    ctx.restore();
  }

  // 7. Eyebrows following brow ridge plane
  ctx.strokeStyle = pal.hairShd;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (const s of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 24, 250);
    ctx.quadraticCurveTo(cx + s * 55, 239, cx + s * 88, 252);
    ctx.stroke();
  }

  // 8. Planar Anime Nose (Bridge facet + tip wedge + soft nostrils)
  ctx.fillStyle = 'rgba(210, 148, 136, 0.55)';
  ctx.beginPath();
  ctx.moveTo(cx + 1, 292);
  ctx.lineTo(cx + 9, 344);
  ctx.lineTo(cx + 14, 360);
  ctx.lineTo(cx + 1, 366);
  ctx.lineTo(cx - 5, 358);
  ctx.closePath();
  ctx.fill();

  // Crisp subtle nose bridge & tip line
  ctx.strokeStyle = pal.inkSoft;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 2, 316);
  ctx.quadraticCurveTo(cx + 6, 342, cx + 8, 356);
  ctx.quadraticCurveTo(cx + 3, 362, cx - 2, 360);
  ctx.stroke();

  // Tiny nostril shadow dashes
  ctx.fillStyle = pal.inkSoft;
  ctx.beginPath();
  ctx.ellipse(cx - 7.5, 361, 2.2, 1.1, -0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 7.5, 361, 2.2, 1.1, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // 9. Simple Clean Anime Mouth + Philtrum + Lower Lip Shadow
  // Subtle philtrum dimple
  ctx.fillStyle = 'rgba(218, 160, 148, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx, 384, 5.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle natural lip tint
  ctx.fillStyle = 'rgba(226, 126, 126, 0.26)';
  ctx.beginPath();
  ctx.ellipse(cx, 405, 19, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Simple mouth contour (subtle Cupid's bow smile)
  ctx.strokeStyle = '#68312e';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 21, 402);
  ctx.quadraticCurveTo(cx - 9, 407, cx, 405);
  ctx.quadraticCurveTo(cx + 9, 407, cx + 21, 402);
  ctx.stroke();

  // Lower lip shadow crescent
  ctx.strokeStyle = 'rgba(186, 116, 108, 0.62)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 10, 415);
  ctx.quadraticCurveTo(cx, 418.5, cx + 10, 415);
  ctx.stroke();

  // 10. Optional Structural Plane / Topology Flow Guide Overlay (for 3D Three.js verification)
  if (showPlanes) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    // Center symmetry axis X=0
    ctx.moveTo(cx, 98);
    ctx.lineTo(cx, 760);
    // Horizontal brow, eye, cheekbone, mouth, jaw-neck loops
    ctx.moveTo(cx - 111, 250);
    ctx.quadraticCurveTo(cx, 240, cx + 111, 250);
    ctx.moveTo(cx - 114, 326);
    ctx.quadraticCurveTo(cx, 356, cx + 114, 326);
    ctx.moveTo(cx - 84, 402);
    ctx.quadraticCurveTo(cx, 420, cx + 84, 402);
    ctx.stroke();

    // Amber planar break lines (temple -> cheekbone -> gonial -> SCM neck integration)
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = 1.4;
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 64, 112);
      ctx.lineTo(cx + s * 84, 254);
      ctx.lineTo(cx + s * 58, 342);
      ctx.lineTo(cx + s * 32, 444);
      // Continues directly from jaw plane into SCM neck flow!
      ctx.moveTo(cx + s * 82, 404);
      ctx.lineTo(cx + s * 52, 466);
      ctx.lineTo(cx + s * 10, 590);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Clean subtle caption footer
  ctx.save();
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
  ctx.textAlign = 'center';
  ctx.fillText('ESTUDO 2D · ROSTO PLANAR + PESCOÇO INTEGRADO (SEM BOLA / SEM CORTE)', cx, 810);
  ctx.restore();

  ctx.restore();
}

