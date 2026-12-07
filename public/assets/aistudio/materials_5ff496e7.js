// Humanoid PBR materials with butterfly-inspired procedural textures.
// Exports: createHumanMaterials(THREE, options = {}) -> { ... , update(time) }
// Deterministic (mulberry32), no external deps besides THREE, WebGL-friendly CanvasTextures.

function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, min, max) => Math.min(Math.max(x, min), max);
const lerp = (a, b, t) => a + (b - a) * t;

function makeCanvas(size) {
  const hasDOM = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (hasDOM) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) return { canvas: c, ctx };
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const c = new OffscreenCanvas(size, size);
      const ctx = c.getContext('2d');
      if (ctx) return { canvas: c, ctx };
    } catch (_) { /* ignore */ }
  }
  return null;
}

function canvasTexture(THREE, canvas, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = opts.wrap ?? THREE.RepeatWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  if (opts.colorSpace !== undefined) tex.colorSpace = opts.colorSpace;
  else tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

function dataTextureFallback(THREE, size, rgbaFn, colorSpace) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const [r, g, b, a] = rgbaFn(x, y, i);
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace ?? THREE.SRGBColorSpace;
  return tex;
}

function strokeVein(ctx, pts, width, color) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  ctx.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// Butterfly wing textures (veias/escamas/padrões + iridescence maps), adapted from butterfly reference.
function generateButterflyWingTextures(THREE, seed = 1337, size = 1024) {
  const rand = mulberry32((seed ^ 0xa53c9e1) >>> 0);
  const d = makeCanvas(size), e = makeCanvas(size), t = makeCanvas(size), b = makeCanvas(size);
  if (!d || !e || !t || !b) {
    const s = 64;
    return {
      diffuse: dataTextureFallback(THREE, s, (x, y) => [0, 140 + ((x + y) % 40), 220, 255], THREE.SRGBColorSpace),
      emissive: dataTextureFallback(THREE, s, (x, y) => ((x % 9 === 0) ? [0, 245, 212, 255] : [0, 0, 0, 255]), THREE.SRGBColorSpace),
      thickness: dataTextureFallback(THREE, s, () => [150, 150, 150, 255], THREE.NoColorSpace),
      bump: dataTextureFallback(THREE, s, () => [128, 128, 128, 255], THREE.NoColorSpace),
    };
  }
  const ctxD = d.ctx, ctxE = e.ctx, ctxT = t.ctx, ctxB = b.ctx;

  // Diffuse base gradient (Morpho-inspired structural blue/teal with violet edge)
  const bg = ctxD.createLinearGradient(0, size, size, 0);
  bg.addColorStop(0.00, '#030816');
  bg.addColorStop(0.18, '#062046');
  bg.addColorStop(0.38, '#004b8d');
  bg.addColorStop(0.58, '#0090d8');
  bg.addColorStop(0.78, '#00d4c8');
  bg.addColorStop(0.92, '#8ef0ff');
  bg.addColorStop(1.00, '#1a0630');
  ctxD.fillStyle = bg;
  ctxD.fillRect(0, 0, size, size);
  const sheen = ctxD.createRadialGradient(size * 0.45, size * 0.55, size * 0.08, size * 0.5, size * 0.5, size * 0.75);
  sheen.addColorStop(0.0, 'rgba(170, 90, 255, 0.20)');
  sheen.addColorStop(0.5, 'rgba(0, 245, 212, 0.14)');
  sheen.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctxD.fillStyle = sheen;
  ctxD.fillRect(0, 0, size, size);

  ctxE.fillStyle = '#000000'; ctxE.fillRect(0, 0, size, size);
  ctxT.fillStyle = '#748494'; ctxT.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080'; ctxB.fillRect(0, 0, size, size);

  // Micro-scales (escamas)
  const scaleCount = Math.floor(size * size * 0.0065);
  for (let i = 0; i < scaleCount; i++) {
    const x = rand() * size, y = rand() * size;
    const angle = Math.atan2(size - y, x) + (rand() - 0.5) * 0.5;
    const len = (size / 2048) * (10 + rand() * 16);
    const wid = (size / 2048) * (3 + rand() * 4);
    const h = rand();
    let col, a;
    if (h < 0.45) { col = `0, ${Math.floor(170 + rand() * 80)}, 255`; a = 0.10 + rand() * 0.22; }
    else if (h < 0.75) { col = `0, 255, ${Math.floor(190 + rand() * 60)}`; a = 0.08 + rand() * 0.20; }
    else if (h < 0.92) { col = `185, 70, 255`; a = 0.06 + rand() * 0.16; }
    else { col = `235, 250, 255`; a = 0.28 + rand() * 0.35; }
    ctxD.save(); ctxD.translate(x, y); ctxD.rotate(angle);
    ctxD.fillStyle = `rgba(${col}, ${a})`;
    ctxD.fillRect(-len * 0.5, -wid * 0.5, len, wid);
    ctxD.restore();
    if (i % 3 === 0) {
      ctxB.save(); ctxB.translate(x, y); ctxB.rotate(angle);
      ctxB.fillStyle = rand() > 0.5 ? 'rgba(210,210,210,0.16)' : 'rgba(45,45,45,0.16)';
      ctxB.fillRect(-len * 0.4, -wid * 0.4, len * 0.8, wid * 0.8);
      ctxB.restore();
    }
  }

  // Wing venation (veias) radiating from root
  const rootX = size * 0.12, rootY = size * 0.88;
  const majorVeins = [
    [size * 0.15, size * 0.50, size * 0.25, size * 0.18, size * 0.46, size * 0.04],
    [size * 0.20, size * 0.52, size * 0.35, size * 0.22, size * 0.66, size * 0.06],
    [size * 0.25, size * 0.55, size * 0.42, size * 0.28, size * 0.82, size * 0.11],
    [size * 0.30, size * 0.58, size * 0.50, size * 0.35, size * 0.94, size * 0.22],
    [size * 0.35, size * 0.62, size * 0.58, size * 0.45, size * 0.98, size * 0.36],
    [size * 0.38, size * 0.68, size * 0.65, size * 0.56, size * 0.95, size * 0.54],
    [size * 0.36, size * 0.74, size * 0.68, size * 0.68, size * 0.90, size * 0.70],
    [size * 0.32, size * 0.78, size * 0.62, size * 0.78, size * 0.82, size * 0.84],
    [size * 0.26, size * 0.82, size * 0.52, size * 0.86, size * 0.70, size * 0.95],
    [size * 0.20, size * 0.86, size * 0.38, size * 0.92, size * 0.50, size * 0.98],
  ];
  const cellPts = [[rootX, rootY], [size * 0.28, size * 0.62], [size * 0.46, size * 0.55], [size * 0.48, size * 0.68], [size * 0.32, size * 0.80]];
  function drawCell(ctx, width, color) {
    ctx.beginPath(); ctx.moveTo(cellPts[0][0], cellPts[0][1]);
    for (let i = 1; i < cellPts.length; i++) ctx.lineTo(cellPts[i][0], cellPts[i][1]);
    ctx.closePath(); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.stroke();
  }

  majorVeins.forEach(v => {
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.013, 'rgba(8, 20, 36, 0.80)');
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.007, 'rgba(18, 55, 78, 0.88)');
  });
  drawCell(ctxD, size * 0.012, 'rgba(8, 20, 36, 0.80)');

  majorVeins.forEach((v, idx) => {
    const mag = idx % 3 === 1;
    const glow = mag ? 'rgba(247, 37, 133, 0.90)' : 'rgba(0, 245, 212, 0.92)';
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.0032, glow);
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.0014, 'rgba(240, 255, 255, 0.98)');

    strokeVein(ctxE, [rootX, rootY, ...v], size * 0.016, mag ? 'rgba(247, 37, 133, 0.22)' : 'rgba(0, 229, 255, 0.24)');
    strokeVein(ctxE, [rootX, rootY, ...v], size * 0.006, mag ? 'rgba(255, 0, 128, 0.82)' : 'rgba(0, 245, 212, 0.90)');
    strokeVein(ctxE, [rootX, rootY, ...v], size * 0.0018, 'rgba(245, 255, 255, 1.0)');

    strokeVein(ctxB, [rootX, rootY, ...v], size * 0.011, 'rgba(235, 235, 235, 0.42)');
    strokeVein(ctxB, [rootX, rootY, ...v], size * 0.004, 'rgba(255, 255, 255, 0.65)');
    strokeVein(ctxT, [rootX, rootY, ...v], size * 0.010, 'rgba(30, 30, 30, 0.50)');
  });
  drawCell(ctxD, size * 0.0032, 'rgba(0, 245, 212, 0.92)');
  drawCell(ctxE, size * 0.007, 'rgba(0, 229, 255, 0.82)');
  drawCell(ctxE, size * 0.0018, 'rgba(245, 255, 255, 1.0)');
  drawCell(ctxB, size * 0.009, 'rgba(240, 240, 240, 0.50)');

  // Cross-vein lattice
  for (let i = 0; i < 26; i++) {
    const v1i = Math.floor(rand() * (majorVeins.length - 1));
    const v2i = v1i + 1;
    const tt = 0.28 + rand() * 0.6;
    const v1 = majorVeins[v1i], v2 = majorVeins[v2i];
    const p1x = lerp(rootX, v1[4], tt) + (rand() - 0.5) * size * 0.02;
    const p1y = lerp(rootY, v1[5], tt) + (rand() - 0.5) * size * 0.02;
    const p2x = lerp(rootX, v2[4], tt) + (rand() - 0.5) * size * 0.02;
    const p2y = lerp(rootY, v2[5], tt) + (rand() - 0.5) * size * 0.02;
    ctxD.strokeStyle = 'rgba(0, 245, 212, 0.55)'; ctxD.lineWidth = size * 0.0018;
    ctxD.beginPath(); ctxD.moveTo(p1x, p1y); ctxD.lineTo(p2x, p2y); ctxD.stroke();
    ctxE.strokeStyle = 'rgba(0, 229, 255, 0.50)'; ctxE.lineWidth = size * 0.003;
    ctxE.beginPath(); ctxE.moveTo(p1x, p1y); ctxE.lineTo(p2x, p2y); ctxE.stroke();
  }

  // Ocelli / eyespot patterns (padrões)
  const ocelli = [
    { x: 0.70, y: 0.14, r: 0.034 }, { x: 0.86, y: 0.24, r: 0.038 },
    { x: 0.94, y: 0.42, r: 0.036 }, { x: 0.92, y: 0.60, r: 0.032 },
    { x: 0.86, y: 0.76, r: 0.028 }, { x: 0.76, y: 0.88, r: 0.024 },
  ];
  ocelli.forEach(o => {
    const x = o.x * size, y = o.y * size, r = o.r * size;
    ctxD.beginPath(); ctxD.arc(x, y, r * 1.25, 0, Math.PI * 2); ctxD.fillStyle = 'rgba(255, 183, 3, 0.40)'; ctxD.fill();
    ctxD.beginPath(); ctxD.arc(x, y, r, 0, Math.PI * 2); ctxD.fillStyle = '#060913'; ctxD.fill();
    ctxD.beginPath(); ctxD.arc(x, y, r * 0.66, 0, Math.PI * 2); ctxD.fillStyle = '#00b4d8'; ctxD.fill();
    ctxD.beginPath(); ctxD.arc(x, y, r * 0.42, 0, Math.PI * 2); ctxD.fillStyle = '#7209b7'; ctxD.fill();
    ctxD.beginPath(); ctxD.arc(x, y, r * 0.22, 0, Math.PI * 2); ctxD.fillStyle = '#ffffff'; ctxD.fill();
    const eg = ctxE.createRadialGradient(x, y, 0, x, y, r * 1.3);
    eg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    eg.addColorStop(0.25, 'rgba(0,245,212,0.95)');
    eg.addColorStop(0.55, 'rgba(247,37,133,0.70)');
    eg.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctxE.beginPath(); ctxE.arc(x, y, r * 1.3, 0, Math.PI * 2); ctxE.fillStyle = eg; ctxE.fill();
    ctxB.beginPath(); ctxB.arc(x, y, r, 0, Math.PI * 2); ctxB.fillStyle = 'rgba(255,255,255,0.35)'; ctxB.fill();
  });

  // Marginal luminous pearls
  for (let i = 0; i < 22; i++) {
    const s = i / 21;
    const px = size * (0.44 + s * 0.52);
    const py = size * (0.05 + (1 - s) * 0.04 + Math.sin(s * Math.PI) * 0.86);
    const pr = (size / 1024) * (5 + Math.sin(s * Math.PI * 5) * 2.5);
    ctxD.beginPath(); ctxD.arc(px, py, pr, 0, Math.PI * 2); ctxD.fillStyle = 'rgba(245,255,255,0.95)'; ctxD.fill();
    ctxE.beginPath(); ctxE.arc(px, py, pr * 1.6, 0, Math.PI * 2); ctxE.fillStyle = 'rgba(0,255,230,0.80)'; ctxE.fill();
  }

  return {
    diffuse: canvasTexture(THREE, d.canvas, { colorSpace: THREE.SRGBColorSpace }),
    emissive: canvasTexture(THREE, e.canvas, { colorSpace: THREE.SRGBColorSpace }),
    thickness: canvasTexture(THREE, t.canvas, { colorSpace: THREE.NoColorSpace }),
    bump: canvasTexture(THREE, b.canvas, { colorSpace: THREE.NoColorSpace }),
  };
}

function generateSkinTextures(THREE, seed = 1337) {
  const rand = mulberry32((seed ^ 0x51f2b4d) >>> 0);
  const size = 512;
  const mapC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
  if (!mapC || !bumpC || !roughC) {
    return {
      map: dataTextureFallback(THREE, 16, () => [208, 160, 122, 255], THREE.SRGBColorSpace),
      bump: dataTextureFallback(THREE, 16, () => [128, 128, 128, 255], THREE.NoColorSpace),
      roughness: dataTextureFallback(THREE, 16, () => [140, 140, 140, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: m } = mapC, { ctx: b } = bumpC, { ctx: r } = roughC;
  // Base skin albedo with warm variation
  const g = m.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#e1b892'); g.addColorStop(0.5, '#d6a77d'); g.addColorStop(1, '#c99671');
  m.fillStyle = g; m.fillRect(0, 0, size, size);
  b.fillStyle = '#808080'; b.fillRect(0, 0, size, size);
  r.fillStyle = '#969696'; r.fillRect(0, 0, size, size);

  for (let i = 0; i < 18000; i++) {
    const x = rand() * size, y = rand() * size;
    const n = (rand() - 0.5);
    const rr = Math.floor(clamp(214 + n * 18, 170, 235));
    const gg = Math.floor(clamp(167 + n * 14, 120, 200));
    const bb = Math.floor(clamp(125 + n * 12, 90, 170));
    const a = 0.03 + rand() * 0.05;
    m.fillStyle = `rgba(${rr},${gg},${bb},${a})`;
    m.fillRect(x, y, 1.2, 1.2);
    if (i % 3 === 0) {
      const bv = rand() > 0.5 ? 150 : 106;
      b.fillStyle = `rgba(${bv},${bv},${bv},${0.05 + rand() * 0.06})`;
      b.fillRect(x, y, 1.5, 1.5);
    }
    if (i % 4 === 0) {
      const rv = Math.floor(130 + rand() * 50);
      r.fillStyle = `rgba(${rv},${rv},${rv},${0.08})`;
      r.fillRect(x, y, 2, 2);
    }
  }
  // Subtle freckles/blemish variation
  for (let i = 0; i < 220; i++) {
    const x = rand() * size, y = rand() * size, rad = 1 + rand() * 3;
    m.beginPath(); m.arc(x, y, rad, 0, Math.PI * 2);
    m.fillStyle = `rgba(150, 95, 70, ${0.03 + rand() * 0.05})`; m.fill();
  }
  return {
    map: canvasTexture(THREE, mapC.canvas, { repeat: [2, 2], colorSpace: THREE.SRGBColorSpace }),
    bump: canvasTexture(THREE, bumpC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace }),
    roughness: canvasTexture(THREE, roughC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace }),
  };
}

function generateClothWeaveTextures(THREE, seed = 1337, opts = {}) {
  const rand = mulberry32((seed ^ (opts.salt || 0x7c3a1f)) >>> 0);
  const size = 512;
  const mapC = makeCanvas(size), bumpC = makeCanvas(size), roughC = makeCanvas(size);
  const base = opts.base || [60, 90, 120];
  if (!mapC || !bumpC || !roughC) {
    return {
      map: dataTextureFallback(THREE, 16, () => [base[0], base[1], base[2], 255], THREE.SRGBColorSpace),
      bump: dataTextureFallback(THREE, 16, () => [128, 128, 128, 255], THREE.NoColorSpace),
      roughness: dataTextureFallback(THREE, 16, () => [210, 210, 210, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: m } = mapC, { ctx: b } = bumpC, { ctx: r } = roughC;
  m.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; m.fillRect(0, 0, size, size);
  b.fillStyle = '#808080'; b.fillRect(0, 0, size, size);
  r.fillStyle = '#d4d4d4'; r.fillRect(0, 0, size, size);
  const step = opts.step || 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step + y / step) % 2 === 0);
      const dv = alt ? 10 : -8;
      const jitter = (rand() - 0.5) * 6;
      const rr = clamp(base[0] + dv + jitter, 0, 255);
      const gg = clamp(base[1] + dv + jitter * 0.8, 0, 255);
      const bb = clamp(base[2] + dv + jitter * 0.6, 0, 255);
      m.fillStyle = `rgb(${rr | 0},${gg | 0},${bb | 0})`;
      m.fillRect(x, y, step, step);
      const bv = alt ? 150 : 106;
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x + 1, y + 1, step - 2, step - 2);
      const rv = alt ? 205 : 225;
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x, y, step, step);
    }
  }
  // subtle fibers/noise
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size, y = rand() * size;
    const a = 0.04 + rand() * 0.06;
    m.fillStyle = `rgba(255,255,255,${a * 0.25})`; m.fillRect(x, y, 1, 2);
    b.fillStyle = rand() > 0.5 ? `rgba(180,180,180,${a})` : `rgba(80,80,80,${a})`;
    b.fillRect(x, y, 1, 1);
  }
  const rep = opts.repeat || [4, 4];
  return {
    map: canvasTexture(THREE, mapC.canvas, { repeat: rep, colorSpace: THREE.SRGBColorSpace }),
    bump: canvasTexture(THREE, bumpC.canvas, { repeat: rep, colorSpace: THREE.NoColorSpace }),
    roughness: canvasTexture(THREE, roughC.canvas, { repeat: rep, colorSpace: THREE.NoColorSpace }),
  };
}

function generateIrisTexture(THREE, seed = 1337, irisColor = '#3a6b54') {
  const rand = mulberry32((seed ^ 0x19e3779b) >>> 0);
  const size = 256;
  const c = makeCanvas(size);
  if (!c) return dataTextureFallback(THREE, 16, () => [58, 107, 84, 255], THREE.SRGBColorSpace);
  const { ctx } = c;
  const cx = size / 2, cy = size / 2, rad = size * 0.48;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
  const rg = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
  rg.addColorStop(0.0, '#1c2b24');
  rg.addColorStop(0.35, irisColor);
  rg.addColorStop(0.85, '#6fa58a');
  rg.addColorStop(1.0, '#21352b');
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fillStyle = rg; ctx.fill();
  // radial fibers
  for (let i = 0; i < 420; i++) {
    const ang = rand() * Math.PI * 2;
    const r1 = rad * (0.18 + rand() * 0.1);
    const r2 = rad * (0.65 + rand() * 0.3);
    const x1 = cx + Math.cos(ang) * r1, y1 = cy + Math.sin(ang) * r1;
    const x2 = cx + Math.cos(ang + (rand() - 0.5) * 0.12) * r2;
    const y2 = cy + Math.sin(ang + (rand() - 0.5) * 0.12) * r2;
    ctx.strokeStyle = `rgba(${rand() > 0.5 ? 230 : 40}, ${rand() > 0.5 ? 255 : 70}, ${rand() > 0.5 ? 230 : 60}, ${0.06 + rand() * 0.12})`;
    ctx.lineWidth = 0.6 + rand() * 1.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  // limbal ring
  ctx.beginPath(); ctx.arc(cx, cy, rad * 0.98, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(20,30,25,0.55)'; ctx.lineWidth = size * 0.03; ctx.stroke();
  return canvasTexture(THREE, c.canvas, { wrap: THREE.ClampToEdgeWrapping, colorSpace: THREE.SRGBColorSpace });
}

function generateMetalTextures(THREE, seed = 1337) {
  const rand = mulberry32((seed ^ 0x85ebca6b) >>> 0);
  const size = 512;
  const roughC = makeCanvas(size), bumpC = makeCanvas(size);
  if (!roughC || !bumpC) {
    return {
      roughness: dataTextureFallback(THREE, 16, () => [80, 80, 80, 255], THREE.NoColorSpace),
      bump: dataTextureFallback(THREE, 16, () => [128, 128, 128, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: r } = roughC, { ctx: b } = bumpC;
  r.fillStyle = '#646464'; r.fillRect(0, 0, size, size);
  b.fillStyle = '#808080'; b.fillRect(0, 0, size, size);
  // brushed/scratched look
  for (let i = 0; i < 900; i++) {
    const y = rand() * size;
    const len = size * (0.2 + rand() * 0.8);
    const x = rand() * (size - len);
    const alpha = 0.04 + rand() * 0.08;
    const rv = rand() > 0.5 ? 90 : 55;
    r.strokeStyle = `rgba(${rv},${rv},${rv},${alpha})`;
    r.lineWidth = 0.5 + rand() * 1.5;
    r.beginPath(); r.moveTo(x, y + (rand() - 0.5) * 2); r.lineTo(x + len, y + (rand() - 0.5) * 2); r.stroke();
    const bv = rand() > 0.5 ? 170 : 90;
    b.strokeStyle = `rgba(${bv},${bv},${bv},${alpha})`;
    b.lineWidth = r.lineWidth;
    b.beginPath(); b.moveTo(x, y); b.lineTo(x + len, y); b.stroke();
  }
  for (let i = 0; i < 4000; i++) {
    const x = rand() * size, y = rand() * size;
    const rv = Math.floor(50 + rand() * 90);
    r.fillStyle = `rgba(${rv},${rv},${rv},0.08)`; r.fillRect(x, y, 1, 1);
    const bv = rand() > 0.5 ? 150 : 110;
    b.fillStyle = `rgba(${bv},${bv},${bv},0.08)`; b.fillRect(x, y, 1, 1);
  }
  return {
    roughness: canvasTexture(THREE, roughC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace }),
    bump: canvasTexture(THREE, bumpC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace }),
  };
}

export function createHumanMaterials(THREE, options = {}) {
  const seed = (options.seed ?? 1337) >>> 0;

  // Procedural textures (deterministic)
  const butterflyTex = generateButterflyWingTextures(THREE, seed, 1024);
  const skinTex = generateSkinTextures(THREE, seed);
  const clothPrimaryTex = generateClothWeaveTextures(THREE, seed, { salt: 0x101, base: [52, 82, 120], repeat: [5, 5], step: 8 });
  const clothSecondaryTex = generateClothWeaveTextures(THREE, seed, { salt: 0x202, base: [210, 214, 220], repeat: [4, 4], step: 10 });
  const clothAccentTex = generateClothWeaveTextures(THREE, seed, { salt: 0x303, base: [18, 30, 40], repeat: [3, 3], step: 7 });
  const shoeTex = generateClothWeaveTextures(THREE, seed, { salt: 0x404, base: [28, 32, 38], repeat: [3, 3], step: 12 });
  const irisTex = generateIrisTexture(THREE, seed, '#3d6f55');
  const metalTex = generateMetalTextures(THREE, seed);

  // Skin (realistic stylized PBR)
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: skinTex.map,
    bumpMap: skinTex.bump,
    bumpScale: 0.018,
    roughness: 0.55,
    roughnessMap: skinTex.roughness,
    metalness: 0.0,
    sheen: 0.25,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0xffd7c2),
    clearcoat: 0.05,
    clearcoatRoughness: 0.6,
  });

  // Hair
  const hair = new THREE.MeshPhysicalMaterial({
    color: 0x241712,
    roughness: 0.72,
    metalness: 0.05,
    bumpMap: skinTex.bump, // subtle fiber breakup
    bumpScale: 0.01,
    sheen: 0.35,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0x3b2a22),
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
  });

  // Eyes
  const eyeWhite = new THREE.MeshPhysicalMaterial({
    color: 0xf6f6f2,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.08,
    ior: 1.4,
  });
  const eyeIris = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: irisTex,
    roughness: 0.22,
    metalness: 0.0,
    emissive: new THREE.Color(0x102018),
    emissiveIntensity: 0.12,
    clearcoat: 0.35,
    clearcoatRoughness: 0.12,
  });
  const eyePupil = new THREE.MeshStandardMaterial({
    color: 0x050505,
    roughness: 0.35,
    metalness: 0.0,
  });
  const lip = new THREE.MeshPhysicalMaterial({
    color: 0xb46866,
    roughness: 0.38,
    metalness: 0.0,
    sheen: 0.4,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xff9a9a),
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
  });

  // Clothes
  const clothPrimary = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothPrimaryTex.map,
    bumpMap: clothPrimaryTex.bump,
    bumpScale: 0.03,
    roughness: 0.9,
    roughnessMap: clothPrimaryTex.roughness,
    metalness: 0.02,
  });
  const clothSecondary = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothSecondaryTex.map,
    bumpMap: clothSecondaryTex.bump,
    bumpScale: 0.025,
    roughness: 0.95,
    roughnessMap: clothSecondaryTex.roughness,
    metalness: 0.0,
  });

  // Butterfly-accent fabric: cloth base + butterfly pattern overlay/emissive
  const clothAccent = new THREE.MeshPhysicalMaterial({
    color: 0xdffcff,
    map: clothAccentTex.map,
    bumpMap: clothAccentTex.bump,
    bumpScale: 0.02,
    roughness: 0.55,
    metalness: 0.05,
    emissiveMap: butterflyTex.emissive,
    emissive: new THREE.Color(0x6fffe8),
    emissiveIntensity: 0.35,
    clearcoat: 0.15,
    clearcoatRoughness: 0.4,
  });
  // Layer butterfly pattern as a second visual cue via emissive; keep deterministic
  if (clothAccent.emissiveMap) clothAccent.emissiveMap.repeat.set(1.5, 1.5);

  const shoe = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: shoeTex.map,
    bumpMap: shoeTex.bump,
    bumpScale: 0.02,
    roughness: 0.72,
    roughnessMap: shoeTex.roughness,
    metalness: 0.03,
  });

  const metal = new THREE.MeshStandardMaterial({
    color: 0xb7c3cf,
    roughness: 0.28,
    roughnessMap: metalTex.roughness,
    metalness: 0.95,
    bumpMap: metalTex.bump,
    bumpScale: 0.012,
    envMapIntensity: 1.0,
  });

  // Primary butterfly iridescent material (veias/escamas/padrões, animated)
  const butterflyIridescent = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: butterflyTex.diffuse,
    emissiveMap: butterflyTex.emissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.6,
    bumpMap: butterflyTex.bump,
    bumpScale: 0.015,
    roughness: 0.26,
    metalness: 0.12,
    iridescence: 1.0,
    iridescenceIOR: 1.56,
    iridescenceThicknessRange: [120, 480],
    iridescenceThicknessMap: butterflyTex.thickness,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    transmission: 0.08,
    ior: 1.5,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xa8f0ff),
    side: THREE.DoubleSide,
    transparent: true,
  });

  const state = {
    baseButterflyEmissive: 1.6,
    baseThickness: [120, 480],
    baseClothAccentEmissive: 0.35,
  };

  return {
    skin,
    hair,
    eyeWhite,
    eyeIris,
    eyePupil,
    lip,
    clothPrimary,
    clothSecondary,
    clothAccent,
    shoe,
    metal,
    butterflyIridescent,
    update(time = 0) {
      // Deterministic dual-frequency pulse + thin-film spectral shift (butterfly)
      const pulse1 = Math.sin(time * 2.2);
      const pulse2 = Math.sin(time * 0.73 + 1.2);
      const pulse3 = Math.sin(time * 4.8) * 0.08;
      const breath = 0.78 + 0.38 * (pulse1 * 0.65 + pulse2 * 0.35) + pulse3;
      if (butterflyIridescent) {
        butterflyIridescent.emissiveIntensity = state.baseButterflyEmissive * Math.max(0.2, breath);
        if (butterflyIridescent.iridescenceThicknessRange) {
          const shift = Math.sin(time * 0.85) * 28;
          butterflyIridescent.iridescenceThicknessRange[0] = state.baseThickness[0] + shift;
          butterflyIridescent.iridescenceThicknessRange[1] = state.baseThickness[1] + shift * 1.5;
        }
      }
      // Subtle animated butterfly accent on clothing (deterministic)
      if (clothAccent) {
        clothAccent.emissiveIntensity = state.baseClothAccentEmissive * (0.85 + 0.25 * Math.sin(time * 1.35 + 0.6));
      }
    },
  };
}
