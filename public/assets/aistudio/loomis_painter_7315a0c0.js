/**
 * Procedural 2D->2.5D Painted Anime Character Engine using Andrew Loomis Head Projection.
 * Zero external bitmap images: 100% deterministic canvas brushwork, gouache wash,
 * colored wine-plum lineart, and angle-adaptive head/eye/hair repainting.
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let _gouacheCanvas = null;
let _gouachePattern = null;

function getGouacheOverlay() {
  if (_gouacheCanvas) return _gouacheCanvas;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const rng = mulberry32(88421);

  ctx.clearRect(0, 0, 256, 256);
  // Subtle watercolor paper grain & organic translucent brush dabs
  for (let i = 0; i < 420; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const rx = 8 + rng() * 26;
    const ry = 3 + rng() * 9;
    const ang = -0.35 + (rng() - 0.5) * 0.55;
    const warm = rng() > 0.45;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = warm ? 'rgba(255, 224, 200, 0.045)' : 'rgba(92, 38, 64, 0.045)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 600; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,235,0.035)' : 'rgba(60,24,42,0.03)';
    ctx.fillRect(x, y, 2, 1.5);
  }
  _gouacheCanvas = c;
  return c;
}

function applyGouacheBrushPass(ctx, w, h, alpha = 0.85) {
  const tex = getGouacheOverlay();
  if (!_gouachePattern) _gouachePattern = ctx.createPattern(tex, 'repeat');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = _gouachePattern;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

const INK = '#3c1b2b';
const INK_SOFT = '#6e364a';
const INK_RIM = '#b56d68';

function strokeInk(ctx, width = 2.4, color = INK) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** Smooth 3D point rotation: Yaw around +Y, then Pitch around +X. */
function projectLoomisPoint(x, y, z, yawRad, pitchRad, cx, cy) {
  const cyaw = Math.cos(yawRad);
  const syaw = Math.sin(yawRad);
  const x1 = x * cyaw + z * syaw;
  const z1 = -x * syaw + z * cyaw;

  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;

  // Orthographic/mild perspective projection (canvas Y goes down => -y2)
  const persp = 1.0 + z2 * 0.00055;
  return {
    x: cx + x1 * persp,
    y: cy - y2 * persp,
    z: z2,
  };
}

// -----------------------------------------------------------------------------
// LAYER 1: BACK HAIR (512 x 640)
// -----------------------------------------------------------------------------
export function paintBackHair(ctx, w, h, state) {
  ctx.clearRect(0, 0, w, h);
  const t = state.time || 0;
  const sweep = state.poleSweep || 0;
  const gust = 1.0 + sweep * 0.55;
  const w1 = Math.sin(t * 2.9) * 14 * gust;
  const w2 = Math.cos(t * 4.4 + 0.7) * 8 * gust;
  const yawShift = (state.relYaw || 0) * 32;

  ctx.save();
  // Anchor behind head/shoulders center
  const topX = 285 - yawShift * 0.45;
  const topY = 92;

  // Main flowing plum-chestnut back hair mass sweeping gently left (catching AC/window breeze)
  ctx.beginPath();
  ctx.moveTo(topX - 68, topY + 25);
  ctx.bezierCurveTo(165, 190, 95 + w1 * 0.6, 335, 62 + w1, 468 + w2 * 0.4);
  ctx.quadraticCurveTo(108 + w1 * 0.8, 520, 152 + w1 * 0.7, 502);
  ctx.bezierCurveTo(175 + w1 * 0.5, 540, 212 + w2 * 0.6, 560, 248 + w1 * 0.4, 524);
  ctx.bezierCurveTo(280, 560, 326 + w2 * 0.4, 545, 368, 490);
  ctx.bezierCurveTo(405, 405, 402, 230, topX + 76, topY + 38);
  ctx.closePath();

  const grad = ctx.createLinearGradient(70, 140, 380, 520);
  grad.addColorStop(0.0, '#8d4c5c');
  grad.addColorStop(0.35, '#59283c');
  grad.addColorStop(1.0, '#361526');
  ctx.fillStyle = grad;
  ctx.save();
  ctx.clip();
  ctx.fillRect(0, 0, w, h);

  // Inner painted lock ribs & deep plum crevice strokes
  for (let i = 0; i < 6; i++) {
    const ox = 115 + i * 42 + w1 * (0.8 - i * 0.1);
    ctx.beginPath();
    ctx.moveTo(topX - 42 + i * 18, topY + 45);
    ctx.bezierCurveTo(topX - 65 + i * 24, 240, ox - 18, 380, ox + 6, 520);
    ctx.lineWidth = 10 - i * 0.8;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(42, 16, 30, 0.42)' : 'rgba(176, 102, 104, 0.28)';
    ctx.stroke();
  }

  // Warm Makoto Shinkai golden-peach sunset rim glow along left outer hair sweep
  const rimGrad = ctx.createLinearGradient(55, 220, 190, 480);
  rimGrad.addColorStop(0.0, 'rgba(255, 204, 162, 0.72)');
  rimGrad.addColorStop(0.45, 'rgba(245, 142, 134, 0.35)');
  rimGrad.addColorStop(1.0, 'rgba(245, 142, 134, 0.0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(45, 120, 160, 420);

  applyGouacheBrushPass(ctx, w, h, 0.95);
  ctx.restore();
  strokeInk(ctx, 2.2, INK_SOFT);

  // Two delicate stray outer hair wisps animated separately
  for (const [bx, by, len, phase] of [
    [138, 250, 95, 0.2],
    [102, 345, 84, 1.4],
  ]) {
    const ww = Math.sin(t * 3.8 + phase) * 14 * gust;
    ctx.beginPath();
    ctx.moveTo(bx + w1 * 0.4, by);
    ctx.quadraticCurveTo(bx - 42 + ww * 0.6, by + len * 0.45, bx - 54 + ww, by + len);
    ctx.quadraticCurveTo(bx - 24 + ww * 0.5, by + len * 0.62, bx + 12 + w1 * 0.3, by + 18);
    ctx.closePath();
    ctx.fillStyle = '#7f4455';
    ctx.fill();
    strokeInk(ctx, 1.5, INK_RIM);
  }

  ctx.restore();
}

// -----------------------------------------------------------------------------
// LAYER 2: SEATED BODY (768 x 1024)
// Exact vertical alignment for 1.28m Three.js plane at Y=0..1.28m:
//   - Seat cushion surface (Y=0.44m) => v=0.34375 => canvas y = 672px
//   - Train floor (Y=0.00m)         => v=0.0     => canvas y = 1018px
// -----------------------------------------------------------------------------
export function paintSeatedBody(ctx, w, h, state) {
  ctx.clearRect(0, 0, w, h);
  const breath = state.breath || 0;
  const yaw = state.relYaw || 0;
  const brY = -breath * 5.0; // gentle chest/shoulder rise

  ctx.save();

  // --- A. SHINS, WHITE SOCKS & BROWN LOAFERS (y: 620 -> 1014) ---
  // Left leg (further on viewer right, slightly tucked) and Right leg (closer)
  const legs = [
    {
      name: 'far',
      kneeX: 492,
      kneeY: 632,
      ankleX: 520,
      ankleY: 912,
      toeX: 562,
      toeY: 992,
      heelX: 486,
      heelY: 974,
      thighTopX: 422,
      thighTopY: 572,
      shade: 0.14,
    },
    {
      name: 'near',
      kneeX: 424,
      kneeY: 642,
      ankleX: 454,
      ankleY: 926,
      toeX: 500,
      toeY: 1006,
      heelX: 418,
      heelY: 988,
      thighTopX: 350,
      thighTopY: 582,
      shade: 0.0,
    },
  ];

  for (const leg of legs) {
    // Thigh + Lower leg silhouette from hip/skirt hem -> knee -> ankle
    ctx.beginPath();
    ctx.moveTo(leg.thighTopX - 24, leg.thighTopY + 42);
    ctx.bezierCurveTo(leg.thighTopX + 20, leg.thighTopY - 8, leg.kneeX - 10, leg.kneeY - 26, leg.kneeX + 22, leg.kneeY - 8);
    ctx.bezierCurveTo(leg.kneeX + 34, leg.kneeY + 12, leg.ankleX + 18, leg.ankleY - 60, leg.ankleX + 12, leg.ankleY);
    ctx.lineTo(leg.ankleX - 18, leg.ankleY + 4);
    ctx.bezierCurveTo(leg.kneeX - 26, leg.kneeY + 45, leg.kneeX - 26, leg.kneeY + 18, leg.kneeX - 22, leg.kneeY + 10);
    ctx.bezierCurveTo(leg.kneeX - 58, leg.kneeY + 26, leg.thighTopX - 20, leg.thighTopY + 78, leg.thighTopX - 24, leg.thighTopY + 42);
    ctx.closePath();

    const skinGrad = ctx.createLinearGradient(leg.thighTopX, leg.thighTopY, leg.ankleX + 25, leg.ankleY);
    skinGrad.addColorStop(0.0, '#fbd8cc');
    skinGrad.addColorStop(0.55, '#f6cbbd');
    skinGrad.addColorStop(1.0, '#dca49e');
    ctx.save();
    ctx.fillStyle = skinGrad;
    ctx.clip();
    ctx.fillRect(250, 520, 380, 440);
    // Warm underside thigh/calf cel shadow
    ctx.fillStyle = `rgba(148, 78, 92, ${0.22 + leg.shade})`;
    ctx.beginPath();
    ctx.ellipse(leg.kneeX - 24, leg.kneeY + 34, 48, 28, -0.35, 0, Math.PI * 2);
    ctx.fill();
    // Soft peach knee blush
    ctx.fillStyle = 'rgba(235, 130, 128, 0.24)';
    ctx.beginPath();
    ctx.ellipse(leg.kneeX + 6, leg.kneeY + 4, 16, 14, 0.2, 0, Math.PI * 2);
    ctx.fill();
    applyGouacheBrushPass(ctx, w, h, 0.65);
    ctx.restore();
    strokeInk(ctx, 2.0, INK_SOFT);

    // Crisp White School Socks (y ~ 788 -> ankle)
    const sockTopY = leg.ankleY - 122;
    ctx.beginPath();
    ctx.moveTo(leg.ankleX - 24, sockTopY);
    ctx.quadraticCurveTo(leg.ankleX - 2, sockTopY + 8, leg.ankleX + 16, sockTopY - 2);
    ctx.lineTo(leg.ankleX + 13, leg.ankleY + 12);
    ctx.lineTo(leg.ankleX - 18, leg.ankleY + 14);
    ctx.closePath();
    const sockGrad = ctx.createLinearGradient(leg.ankleX - 20, sockTopY, leg.ankleX + 16, leg.ankleY);
    sockGrad.addColorStop(0.0, '#fff7f4');
    sockGrad.addColorStop(1.0, '#d8bec6');
    ctx.save();
    ctx.fillStyle = sockGrad;
    ctx.clip();
    ctx.fillRect(leg.ankleX - 30, sockTopY - 6, 60, 150);
    ctx.fillStyle = `rgba(110, 62, 86, ${0.22 + leg.shade})`;
    ctx.fillRect(leg.ankleX - 24, sockTopY, 15, 140);
    ctx.restore();
    strokeInk(ctx, 1.8, INK_SOFT);

    // Classic Brown School Loafer resting right on train floor (y ~ 980..1016)
    ctx.beginPath();
    ctx.moveTo(leg.heelX + 4, leg.ankleY - 10);
    ctx.quadraticCurveTo(leg.heelX - 10, leg.heelY + 20, leg.heelX + 2, leg.heelY + 26);
    ctx.lineTo(leg.toeX - 12, leg.toeY + 20);
    ctx.bezierCurveTo(leg.toeX + 22, leg.toeY + 22, leg.toeX + 24, leg.toeY - 6, leg.toeX - 4, leg.toeY - 14);
    ctx.quadraticCurveTo(leg.ankleX + 14, leg.ankleY + 12, leg.ankleX + 12, leg.ankleY - 6);
    ctx.closePath();

    const shoeGrad = ctx.createLinearGradient(leg.heelX, leg.ankleY, leg.toeX, leg.toeY + 20);
    shoeGrad.addColorStop(0.0, '#78423c');
    shoeGrad.addColorStop(0.55, '#542a2c');
    shoeGrad.addColorStop(1.0, '#36191e');
    ctx.save();
    ctx.fillStyle = shoeGrad;
    ctx.clip();
    ctx.fillRect(leg.heelX - 20, leg.ankleY - 20, 130, 130);
    // Warm sunset specular streak on loafer vamp
    ctx.fillStyle = 'rgba(255, 198, 168, 0.35)';
    ctx.beginPath();
    ctx.ellipse(leg.toeX - 16, leg.toeY - 2, 18, 6, 0.45, 0, Math.PI * 2);
    ctx.fill();
    applyGouacheBrushPass(ctx, w, h, 0.7);
    ctx.restore();
    strokeInk(ctx, 2.0, INK);
  }

  // --- B. PLEATED DUSTY-ROSE/PLUM SKIRT DRAPED OVER BENCH & LAP (y: 488 -> 670) ---
  ctx.beginPath();
  ctx.moveTo(278, 498 + brY * 0.4);
  ctx.bezierCurveTo(232, 565, 224, 622, 236, 668); // rests squarely on Y=0.44m seat cushion (672px)
  ctx.bezierCurveTo(295, 678, 365, 662, 456, 616); // drapes cleanly over seated thighs!
  ctx.bezierCurveTo(468, 575, 444, 520, 410, 496 + brY * 0.4);
  ctx.closePath();

  const skirtGrad = ctx.createLinearGradient(230, 505, 460, 665);
  skirtGrad.addColorStop(0.0, '#9d5066');
  skirtGrad.addColorStop(0.5, '#72324c');
  skirtGrad.addColorStop(1.0, '#441a32');
  ctx.save();
  ctx.fillStyle = skirtGrad;
  ctx.clip();
  ctx.fillRect(210, 480, 290, 220);

  // Painted pleated folds fanning from waist toward seated lap
  for (let i = 0; i < 7; i++) {
    const tx = 282 + i * 20;
    const bx = 248 + i * 32;
    ctx.beginPath();
    ctx.moveTo(tx, 498);
    ctx.lineTo(bx, 668 - i * 6);
    ctx.lineWidth = i % 2 === 0 ? 7 : 4;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(42, 14, 30, 0.42)' : 'rgba(222, 138, 148, 0.28)';
    ctx.stroke();
  }
  // White double sailor stripe near hem
  ctx.beginPath();
  ctx.moveTo(234, 650);
  ctx.bezierCurveTo(298, 658, 368, 642, 452, 600);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255, 232, 225, 0.72)';
  ctx.stroke();

  applyGouacheBrushPass(ctx, w, h, 0.9);
  ctx.restore();
  strokeInk(ctx, 2.2, INK);

  // --- C. TORSO: PEACH-ROSE CARDIGAN + CREAM BLOUSE + CRIMSON RIBBON (y: 300 -> 516) ---
  // Outer back-right sleeve silhouette (behind book)
  ctx.beginPath();
  ctx.moveTo(410, 344 + brY);
  ctx.bezierCurveTo(445, 368 + brY, 456, 425 + brY * 0.7, 444, 468);
  ctx.lineTo(404, 462);
  ctx.bezierCurveTo(405, 420, 398, 380, 385, 355 + brY);
  ctx.closePath();
  ctx.fillStyle = '#cf7d7d';
  ctx.fill();
  strokeInk(ctx, 2.0, INK);

  // Cream-white school blouse V-opening & collar (under cardigan)
  ctx.beginPath();
  ctx.moveTo(334, 308 + brY);
  ctx.lineTo(395, 314 + brY);
  ctx.lineTo(402, 502 + brY * 0.4);
  ctx.lineTo(340, 502 + brY * 0.4);
  ctx.closePath();
  const blouseGrad = ctx.createLinearGradient(334, 310, 405, 495);
  blouseGrad.addColorStop(0.0, '#fff7f1');
  blouseGrad.addColorStop(1.0, '#dec2ca');
  ctx.fillStyle = blouseGrad;
  ctx.fill();
  strokeInk(ctx, 1.8, INK_SOFT);

  // Neck column connecting smoothly behind LoomisHead
  ctx.beginPath();
  ctx.moveTo(342, 272 + brY);
  ctx.lineTo(386, 274 + brY);
  ctx.lineTo(390, 336 + brY);
  ctx.quadraticCurveTo(364, 346 + brY, 338, 332 + brY);
  ctx.closePath();
  ctx.fillStyle = '#fbd4c6';
  ctx.fill();
  // Chin shadow under jawline
  ctx.fillStyle = 'rgba(176, 98, 108, 0.36)';
  ctx.beginPath();
  ctx.ellipse(366, 294 + brY, 24, 14, 0.1, 0, Math.PI * 2);
  ctx.fill();
  strokeInk(ctx, 1.8, INK_SOFT);

  // Crimson-berry school ribbon bow at collar
  ctx.save();
  ctx.translate(376 + yaw * 8, 362 + brY);
  ctx.fillStyle = '#a82a4c';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(dir * 24, -14, dir * 20, 12);
    ctx.closePath();
    ctx.fill();
    strokeInk(ctx, 1.6, INK);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(dir * 13, 46);
    ctx.lineTo(dir * 2, 49);
    ctx.closePath();
    ctx.fill();
    strokeInk(ctx, 1.6, INK);
  }
  ctx.beginPath();
  ctx.arc(0, 2, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#c43b5e';
  ctx.fill();
  strokeInk(ctx, 1.6, INK);
  ctx.restore();

  // Peach-rose knit cardigan body (left panel + right lapel curving cleanly past blouse)
  ctx.beginPath();
  ctx.moveTo(334, 316 + brY);
  ctx.bezierCurveTo(276, 336 + brY, 258, 412 + brY * 0.6, 266, 514 + brY * 0.4);
  ctx.quadraticCurveTo(318, 526 + brY * 0.4, 368, 516 + brY * 0.4);
  ctx.lineTo(364, 396 + brY);
  ctx.quadraticCurveTo(346, 344 + brY, 334, 316 + brY);
  ctx.closePath();

  const cardGrad = ctx.createLinearGradient(256, 320, 405, 515);
  cardGrad.addColorStop(0.0, '#f8b9a5'); // sunlit peach highlight on left shoulder
  cardGrad.addColorStop(0.45, '#ea988b');
  cardGrad.addColorStop(1.0, '#b55d6c'); // warm rose shadow
  ctx.save();
  ctx.fillStyle = cardGrad;
  ctx.clip();
  ctx.fillRect(245, 305, 190, 230);

  // Soft cel knit folds + warm sunset rim stroke on left back
  ctx.fillStyle = 'rgba(132, 54, 74, 0.25)';
  ctx.beginPath();
  ctx.ellipse(310, 470, 52, 26, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 198, 0.68)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(272, 348 + brY);
  ctx.quadraticCurveTo(258, 415, 268, 505);
  ctx.stroke();

  applyGouacheBrushPass(ctx, w, h, 0.9);
  ctx.restore();
  strokeInk(ctx, 2.2, INK);

  // Cardigan right lapel & sailor collar trim
  ctx.beginPath();
  ctx.moveTo(395, 316 + brY);
  ctx.bezierCurveTo(426, 334 + brY, 434, 418 + brY * 0.6, 422, 512 + brY * 0.4);
  ctx.lineTo(392, 512 + brY * 0.4);
  ctx.lineTo(384, 385 + brY);
  ctx.closePath();
  ctx.fillStyle = '#dd847e';
  ctx.fill();
  strokeInk(ctx, 2.0, INK);

  // Crisp sailor white collar over shoulders (ties nicely to school look!)
  ctx.beginPath();
  ctx.moveTo(334, 316 + brY);
  ctx.lineTo(312, 346 + brY);
  ctx.lineTo(366, 386 + brY);
  ctx.lineTo(408, 342 + brY);
  ctx.lineTo(394, 316 + brY);
  ctx.closePath();
  ctx.fillStyle = '#fdf3ee';
  ctx.fill();
  strokeInk(ctx, 1.8, INK_SOFT);

  // Near upper arm resting down into lap (connects cleanly behind HandsAndBook layer)
  ctx.beginPath();
  ctx.moveTo(286, 348 + brY);
  ctx.bezierCurveTo(266, 396 + brY * 0.7, 268, 456, 294, 488);
  ctx.lineTo(342, 476);
  ctx.bezierCurveTo(324, 444, 322, 392 + brY * 0.8, 326, 356 + brY);
  ctx.closePath();
  const sleeveGrad = ctx.createLinearGradient(264, 350, 345, 490);
  sleeveGrad.addColorStop(0.0, '#f6b3a0');
  sleeveGrad.addColorStop(1.0, '#bd6472');
  ctx.fillStyle = sleeveGrad;
  ctx.fill();
  strokeInk(ctx, 2.2, INK);

  ctx.restore();
}

// -----------------------------------------------------------------------------
// LAYER 3: ANDREW LOOMIS 3D-PROJECTED ANIME HEAD (640 x 640)
// Repainted cleanly every frame for live (relYaw, relPitch) & eye blink!
// -----------------------------------------------------------------------------
export function paintLoomisHead(ctx, w, h, state) {
  ctx.clearRect(0, 0, w, h);

  const yaw = state.relYaw || 0;     // radians: +yaw turns head right toward viewer's right
  const pitch = state.relPitch || 0; // radians: negative tilts head downward toward book
  const blink = state.blink || 0;    // 0 = open, 1 = closed
  const t = state.time || 0;
  const cx = w * 0.50;
  const cy = h * 0.48;
  const R = 112; // Loomis cranium radius

  const P = (x, y, z) => projectLoomisPoint(x, y, z, yaw, pitch, cx, cy);

  // 1. Key Loomis landmarks projected from 3D head sphere
  const crownTop = P(0, 1.04 * R, 0);
  const chin = P(0, -1.26 * R, 0.56 * R);

  // Determine which side faces viewer vs turns away
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  // Side jaw corners & cheeks (asymmetrical foreshortening as head turns)
  const jawL = P(-0.84 * R, -0.58 * R, 0.14 * R);
  const jawR = P(+0.84 * R, -0.58 * R, 0.14 * R);
  const cheekL = P(-0.92 * R, -0.18 * R, 0.36 * R);
  const cheekR = P(+0.92 * R, -0.18 * R, 0.36 * R);
  const templeL = P(-0.94 * R, 0.25 * R, 0.12 * R);
  const templeR = P(+0.94 * R, 0.25 * R, 0.12 * R);

  // Subtle cheekbone dip on the turning-away edge
  const farCheekPull = Math.min(1.0, Math.abs(sinY) * 1.4);
  const farJawX = yaw >= 0 ? cheekR.x - farCheekPull * 6 : cheekL.x + farCheekPull * 6;

  // --- EAR(S) ON LOOMIS SIDE PLANE (at x = ±0.92R, y = -0.16R, z = -0.10R) ---
  const drawEar = (side) => {
    const ep = P(side * 0.94 * R, -0.16 * R, -0.10 * R);
    const vis = side * sinY < 0.26; // hide far ear behind jaw once head turns cleanly away
    if (!vis) return;
    const scaleX = Math.max(0.35, 1.0 - Math.abs(sinY) * 0.65);
    ctx.save();
    ctx.translate(ep.x, ep.y);
    ctx.rotate(side * 0.12);
    ctx.scale(scaleX, 1.0);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 23, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f4c5b8';
    ctx.fill();
    strokeInk(ctx, 1.9, INK_SOFT);
    ctx.beginPath();
    ctx.arc(-side * 2, 1, 6, 0.4, 2.7);
    strokeInk(ctx, 1.3, INK_RIM);
    ctx.restore();
  };
  drawEar(-1);
  drawEar(1);

  // --- FACE & LOOMIS JAW SILHOUETTE ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(templeL.x, templeL.y);
  ctx.bezierCurveTo(
    templeL.x - 4, crownTop.y + 8,
    crownTop.x - 45, crownTop.y - 4,
    crownTop.x, crownTop.y
  );
  ctx.bezierCurveTo(
    crownTop.x + 45, crownTop.y - 4,
    templeR.x + 4, templeR.y,
    templeR.x, templeR.y
  );
  // Right cheek down to jaw -> chin
  ctx.quadraticCurveTo(yaw >= 0 ? farJawX : cheekR.x, cheekR.y, jawR.x, jawR.y);
  ctx.quadraticCurveTo((jawR.x + chin.x) * 0.5 + 4, chin.y - 12, chin.x, chin.y);
  // Chin -> left jaw -> left temple
  ctx.quadraticCurveTo((jawL.x + chin.x) * 0.5 - 4, chin.y - 12, jawL.x, jawL.y);
  ctx.quadraticCurveTo(yaw < 0 ? farJawX : cheekL.x, cheekL.y, templeL.x, templeL.y);
  ctx.closePath();

  const skinGrad = ctx.createLinearGradient(cx - R, cy - R * 0.8, cx + R * 0.9, cy + R * 1.1);
  skinGrad.addColorStop(0.0, '#ffece1'); // sunlit sunset face side
  skinGrad.addColorStop(0.55, '#fbd9cc');
  skinGrad.addColorStop(1.0, '#e8b6af'); // warm rose shadow plane
  ctx.save();
  ctx.fillStyle = skinGrad;
  ctx.clip();
  ctx.fillRect(0, 0, w, h);

  // Loomis Side-Plane & Bangs Cast Shadow (crisp soft anime cel shadow, zero muddy 3D gray!)
  ctx.fillStyle = 'rgba(184, 108, 118, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx + (sinY >= 0 ? 52 : -52), cy + 16, 62, 95, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Warm watercolor blush under eyes
  for (const s of [-1, 1]) {
    const bp = P(s * 0.44 * R, -0.34 * R, 0.86 * R);
    const bg = ctx.createRadialGradient(bp.x, bp.y, 2, bp.x, bp.y, 28);
    bg.addColorStop(0.0, 'rgba(242, 134, 138, 0.36)');
    bg.addColorStop(1.0, 'rgba(242, 134, 138, 0.0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 28 * Math.max(0.55, cosY), 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  applyGouacheBrushPass(ctx, w, h, 0.55);
  ctx.restore();
  strokeInk(ctx, 2.2, INK_SOFT);
  ctx.restore();

  // --- ANIME EYES ALONG LOOMIS EYE LINE (y = -0.10R, z = 0.90R) ---
  for (const side of [-1, 1]) {
    const ep = P(side * 0.39 * R, -0.10 * R, 0.92 * R);
    // Natural foreshortening when head rotates in yaw
    const angleCos = Math.max(0.45, Math.cos(yaw - side * 0.22));
    const ew = 26 * angleCos;
    const eh = 21 * (1.0 - Math.abs(Math.sin(pitch)) * 0.14);

    ctx.save();
    ctx.translate(ep.x, ep.y);
    ctx.rotate(side * -0.05 + yaw * 0.06);

    if (blink > 0.72) {
      // Closed serene eyelash curve
      ctx.beginPath();
      ctx.moveTo(-ew * 0.95, 2);
      ctx.quadraticCurveTo(0, eh * 0.38, ew * 0.98, 1);
      strokeInk(ctx, 2.8, INK);
    } else {
      const openScaleY = 1.0 - blink * 0.92;
      ctx.save();
      ctx.scale(1.0, openScaleY);

      // Crisp cream sclera & soft upper shadow
      ctx.beginPath();
      ctx.moveTo(-ew, 2);
      ctx.quadraticCurveTo(0, -eh * 0.95, ew, 1);
      ctx.quadraticCurveTo(0, eh * 0.88, -ew, 2);
      ctx.closePath();
      ctx.fillStyle = '#fff9f7';
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Upper sclera ambient shadow
      ctx.fillStyle = 'rgba(176, 134, 154, 0.26)';
      ctx.fillRect(-ew, -eh, ew * 2, eh * 0.55);

      // Multi-layered Kyoto Animation Iris (plum upper -> glowing rose-amber lower crescent!)
      const irisShiftX = side * -1.2;
      const irW = ew * 0.58;
      const irH = eh * 0.88;
      const irisGrad = ctx.createLinearGradient(0, -irH, 0, irH);
      irisGrad.addColorStop(0.0, '#2e1324');
      irisGrad.addColorStop(0.45, '#682a42');
      irisGrad.addColorStop(0.82, '#c8606a');
      irisGrad.addColorStop(1.0, '#f4a98c');
      ctx.beginPath();
      ctx.ellipse(irisShiftX, 1, irW, irH, 0, 0, Math.PI * 2);
      ctx.fillStyle = irisGrad;
      ctx.fill();

      // Pupil
      ctx.beginPath();
      ctx.ellipse(irisShiftX, 0, irW * 0.42, irH * 0.44, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#240c18';
      ctx.fill();

      // Luminous crescent reflection
      ctx.beginPath();
      ctx.ellipse(irisShiftX, irH * 0.42, irW * 0.56, irH * 0.24, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 224, 198, 0.55)';
      ctx.fill();

      // Dual sharp anime catchlights
      ctx.beginPath();
      ctx.ellipse(irisShiftX - irW * 0.46, -irH * 0.34, irW * 0.28, irH * 0.24, -0.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(irisShiftX + irW * 0.38, irH * 0.32, Math.max(1.8, irW * 0.14), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fill();
      ctx.restore();

      // Upper dark-plum curved eyelash with delicate outer wing
      ctx.beginPath();
      ctx.moveTo(-ew * 1.04, 2);
      ctx.bezierCurveTo(-ew * 0.45, -eh * 0.98, ew * 0.45, -eh * 0.96, ew * 1.08, -1);
      strokeInk(ctx, 3.6, INK);
      // Eyelid crease line above
      ctx.beginPath();
      ctx.moveTo(-ew * 0.65, -eh * 0.98);
      ctx.quadraticCurveTo(0, -eh * 1.24, ew * 0.72, -eh * 0.92);
      strokeInk(ctx, 1.2, INK_RIM);
      // Subtle lower lash hint
      ctx.beginPath();
      ctx.moveTo(-ew * 0.45, eh * 0.76);
      ctx.quadraticCurveTo(0, eh * 0.88, ew * 0.55, eh * 0.74);
      strokeInk(ctx, 1.2, INK_SOFT);
      ctx.restore();
    }

    // Expressive eyebrow above eye socket
    ctx.beginPath();
    ctx.moveTo(-ew * 0.85, -eh * 1.42);
    ctx.quadraticCurveTo(0, -eh * 1.65, ew * 0.85, -eh * 1.36);
    strokeInk(ctx, 1.9, '#4c2233');
    ctx.restore();
  }

  // --- LOOMIS NOSE & SERENE MOUTH ---
  const noseTip = P(0, -0.48 * R, 1.02 * R);
  const noseShadow = P(yaw >= 0 ? -4 : 4, -0.44 * R, 0.98 * R);
  ctx.beginPath();
  ctx.moveTo(noseShadow.x, noseShadow.y - 7);
  ctx.quadraticCurveTo(noseTip.x, noseTip.y, noseShadow.x, noseTip.y + 3);
  strokeInk(ctx, 1.6, INK_RIM);

  const mouthC = P(0, -0.82 * R, 0.84 * R);
  const mouthW = 14 * Math.max(0.6, cosY);
  ctx.beginPath();
  ctx.moveTo(mouthC.x - mouthW, mouthC.y - 1);
  ctx.quadraticCurveTo(mouthC.x, mouthC.y + 3.5, mouthC.x + mouthW, mouthC.y - 1);
  strokeInk(ctx, 1.7, '#8e4552');

  // --- HAIR CROWN, PARTING, BANGS & SIDE LOCKS (projected to cranium!) ---
  const hairSway = Math.sin(t * 3.1) * 3.5;
  const crownTopHair = P(0, 1.18 * R, 0.02 * R);
  const partPt = P(-0.08 * R, 0.88 * R, 0.62 * R);

  ctx.save();
  // Top hair helmet dome wrapping forehead & temples
  ctx.beginPath();
  ctx.moveTo(templeL.x - 10, templeL.y + 8);
  ctx.bezierCurveTo(
    templeL.x - 16, crownTopHair.y + 22,
    crownTopHair.x - 58, crownTopHair.y - 4,
    crownTopHair.x, crownTopHair.y
  );
  ctx.bezierCurveTo(
    crownTopHair.x + 62, crownTopHair.y - 4,
    templeR.x + 14, crownTopHair.y + 22,
    templeR.x + 8, templeR.y + 10
  );
  // Forehead jagged anime bangs curving across brow
  const b1 = P(0.65 * R, 0.14 * R, 0.88 * R);
  const b2 = P(0.32 * R, 0.02 * R, 0.96 * R);
  const b3 = P(0.05 * R, -0.02 * R, 1.00 * R);
  const b4 = P(-0.26 * R, 0.04 * R, 0.96 * R);
  const b5 = P(-0.62 * R, 0.16 * R, 0.86 * R);

  ctx.quadraticCurveTo(templeR.x + 2, b1.y - 18, b1.x + hairSway * 0.4, b1.y + 16);
  ctx.quadraticCurveTo(b2.x + 10, b2.y - 26, b2.x + hairSway * 0.5, b2.y + 10);
  ctx.quadraticCurveTo(b3.x + 10, b3.y - 30, b3.x + hairSway * 0.4, b3.y + 12);
  ctx.quadraticCurveTo(b4.x + 8, b4.y - 28, b4.x + hairSway * 0.3, b4.y + 10);
  ctx.quadraticCurveTo(b5.x + 10, b5.y - 24, b5.x, b5.y + 8);
  ctx.closePath();

  const hairGrad = ctx.createLinearGradient(cx - R, crownTopHair.y, cx + R, cy + 40);
  hairGrad.addColorStop(0.0, '#8e4d5e');
  hairGrad.addColorStop(0.45, '#59293c');
  hairGrad.addColorStop(1.0, '#3a1728');
  ctx.save();
  ctx.fillStyle = hairGrad;
  ctx.clip();
  ctx.fillRect(0, 0, w, h);

  // Makoto Shinkai anime crown hair highlight band (zig-zag specular halo across bangs)
  ctx.beginPath();
  ctx.moveTo(partPt.x - 86, partPt.y + 28);
  ctx.quadraticCurveTo(partPt.x, partPt.y - 6, partPt.x + 88, partPt.y + 30);
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(255, 206, 174, 0.55)';
  ctx.stroke();

  // Warm sunset rim along left side of crown
  ctx.beginPath();
  ctx.arc(crownTopHair.x - 38, crownTopHair.y + 42, 74, 2.2, 3.9);
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(255, 214, 176, 0.48)';
  ctx.stroke();

  applyGouacheBrushPass(ctx, w, h, 0.85);
  ctx.restore();
  strokeInk(ctx, 2.1, INK);

  // Flowing front cheek/temple side-locks framing jaw cleanly
  for (const s of [-1, 1]) {
    const topLock = P(s * 0.90 * R, 0.20 * R, 0.34 * R);
    const midLock = P(s * 0.88 * R, -0.68 * R, 0.42 * R);
    const tipLock = P(s * 0.66 * R, -1.48 * R, 0.48 * R);
    const sway = Math.sin(t * 3.4 + s) * 6;
    ctx.beginPath();
    ctx.moveTo(topLock.x - s * 10, topLock.y);
    ctx.quadraticCurveTo(midLock.x - s * 14, midLock.y, tipLock.x + sway, tipLock.y);
    ctx.quadraticCurveTo(midLock.x + s * 12, midLock.y - 8, topLock.x + s * 12, topLock.y + 8);
    ctx.closePath();
    ctx.fillStyle = s < 0 ? '#6d3548' : '#4b2134';
    ctx.fill();
    strokeInk(ctx, 1.9, INK);
  }

  ctx.restore();
}

// -----------------------------------------------------------------------------
// LAYER 4: FOREARMS, PAINTED HANDS & OPEN ROSE-PINK BOOK (640 x 512)
// -----------------------------------------------------------------------------
export function paintHandsAndBook(ctx, w, h, state) {
  ctx.clearRect(0, 0, w, h);
  const breath = state.breath || 0;
  const yaw = state.relYaw || 0;
  const dy = -breath * 4.5;
  const px = yaw * 14;

  ctx.save();
  ctx.translate(px * 0.35, dy);

  // Far right sleeve + hand behind book edge
  ctx.beginPath();
  ctx.moveTo(418, 180);
  ctx.quadraticCurveTo(445, 240, 405, 290);
  ctx.lineTo(385, 282);
  ctx.quadraticCurveTo(410, 235, 396, 180);
  ctx.closePath();
  ctx.fillStyle = '#cc7a7a';
  ctx.fill();
  strokeInk(ctx, 2.0, INK);

  // Far right fingers cradling outer right book cover
  ctx.beginPath();
  ctx.ellipse(408, 284, 15, 11, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = '#f4c7ba';
  ctx.fill();
  strokeInk(ctx, 1.7, INK_SOFT);

  // --- OPEN ROSE-PINK HARDCOVER BOOK ---
  const bx = 335;
  const by = 248;
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(-0.18);

  // Left & Right rose-pink hardcover boards
  ctx.beginPath();
  ctx.moveTo(-78, 22);
  ctx.lineTo(-10, -24);
  ctx.lineTo(14, 58);
  ctx.lineTo(-52, 92);
  ctx.closePath();
  const coverGrad = ctx.createLinearGradient(-75, -20, 40, 95);
  coverGrad.addColorStop(0.0, '#ea7996');
  coverGrad.addColorStop(1.0, '#b54466');
  ctx.fillStyle = coverGrad;
  ctx.fill();
  strokeInk(ctx, 2.1, INK);

  ctx.beginPath();
  ctx.moveTo(14, 58);
  ctx.lineTo(-10, -24);
  ctx.lineTo(76, -42);
  ctx.lineTo(82, 34);
  ctx.closePath();
  ctx.fillStyle = '#cf5a7c';
  ctx.fill();
  strokeInk(ctx, 2.1, INK);

  // Fluttering cream book pages fanning upward
  const flutter = Math.sin((state.time || 0) * 2.3) * 2.5;
  ctx.beginPath();
  ctx.moveTo(-6, -20);
  ctx.quadraticCurveTo(32, -52 + flutter, 72, -38 + flutter);
  ctx.lineTo(74, 24);
  ctx.quadraticCurveTo(34, 14, 12, 48);
  ctx.closePath();
  const pageGrad = ctx.createLinearGradient(0, -45, 75, 45);
  pageGrad.addColorStop(0.0, '#fffaf2');
  pageGrad.addColorStop(1.0, '#e8d0cb');
  ctx.fillStyle = pageGrad;
  ctx.fill();
  strokeInk(ctx, 1.6, INK_SOFT);

  ctx.beginPath();
  ctx.moveTo(-68, 18);
  ctx.quadraticCurveTo(-36, -18, -8, -18);
  ctx.lineTo(12, 48);
  ctx.quadraticCurveTo(-20, 48, -46, 82);
  ctx.closePath();
  ctx.fillStyle = '#faeae2';
  ctx.fill();
  strokeInk(ctx, 1.6, INK_SOFT);

  ctx.restore();

  // --- NEAR LEFT SLEEVE + RIBBED CUFF + DELICATE HAND ---
  ctx.beginPath();
  ctx.moveTo(154, 230);
  ctx.bezierCurveTo(175, 286, 224, 310, 274, 314);
  ctx.lineTo(286, 284);
  ctx.bezierCurveTo(238, 272, 206, 250, 198, 204);
  ctx.closePath();
  const cuffGrad = ctx.createLinearGradient(154, 210, 285, 315);
  cuffGrad.addColorStop(0.0, '#f4af9c');
  cuffGrad.addColorStop(1.0, '#bd6472');
  ctx.save();
  ctx.fillStyle = cuffGrad;
  ctx.clip();
  ctx.fillRect(145, 195, 150, 130);
  // Ribbed cuff texture lines
  ctx.strokeStyle = 'rgba(130, 56, 74, 0.32)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(260 + i * 5, 284 + i * 2);
    ctx.lineTo(250 + i * 5, 312 + i * 1);
    ctx.stroke();
  }
  applyGouacheBrushPass(ctx, w, h, 0.85);
  ctx.restore();
  strokeInk(ctx, 2.2, INK);

  // Near delicate anime hand holding lower-left spine/edge of book
  ctx.beginPath();
  ctx.moveTo(276, 290);
  ctx.bezierCurveTo(302, 278, 328, 286, 336, 296);
  ctx.bezierCurveTo(324, 314, 298, 318, 274, 310);
  ctx.closePath();
  ctx.fillStyle = '#fbd8cc';
  ctx.fill();
  strokeInk(ctx, 1.8, INK_SOFT);

  // Delicate thumb resting over left cover
  ctx.beginPath();
  ctx.ellipse(306, 284, 14, 5.5, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = '#ffece2';
  ctx.fill();
  strokeInk(ctx, 1.5, INK_SOFT);

  ctx.restore();
}
