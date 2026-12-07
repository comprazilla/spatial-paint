import * as THREE from 'three';

// Deterministic PRNG (mulberry32) shared across the pure procedural engine.
export function mulberry32(seed = 1337): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) return { canvas: c, ctx };
  }
  return null;
}

function canvasTexture(
  canvas: HTMLCanvasElement,
  opts: {
    wrap?: THREE.Wrapping;
    repeat?: [number, number];
    colorSpace?: THREE.ColorSpace;
    anisotropy?: number;
  } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = opts.wrap ?? THREE.RepeatWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.colorSpace = opts.colorSpace !== undefined ? opts.colorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

function dataTextureFallback(
  size: number,
  rgbaFn: (x: number, y: number, i: number) => [number, number, number, number],
  colorSpace: THREE.ColorSpace
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const [r, g, b, a] = rgbaFn(x, y, i);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  return tex;
}

function strokeVein(ctx: CanvasRenderingContext2D, pts: number[], width: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  ctx.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function generateButterflyWingTextures(seed = 1337, size = 512, anisotropy = 4) {
  const rand = mulberry32((seed ^ 0xa53c9e1) >>> 0);
  const d = makeCanvas(size);
  const e = makeCanvas(size);
  const t = makeCanvas(size);
  const b = makeCanvas(size);
  if (!d || !e || !t || !b) {
    const s = 64;
    return {
      diffuse: dataTextureFallback(s, (x, y) => [0, 140 + ((x + y) % 40), 220, 255], THREE.SRGBColorSpace),
      emissive: dataTextureFallback(s, (x) => (x % 9 === 0 ? [0, 245, 212, 255] : [0, 0, 0, 255]), THREE.SRGBColorSpace),
      thickness: dataTextureFallback(s, () => [150, 150, 150, 255], THREE.NoColorSpace),
      bump: dataTextureFallback(s, () => [128, 128, 128, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: ctxD } = d;
  const { ctx: ctxE } = e;
  const { ctx: ctxT } = t;
  const { ctx: ctxB } = b;

  const bg = ctxD.createLinearGradient(0, size, size, 0);
  bg.addColorStop(0.0, '#030816');
  bg.addColorStop(0.22, '#062046');
  bg.addColorStop(0.45, '#004b8d');
  bg.addColorStop(0.65, '#0090d8');
  bg.addColorStop(0.84, '#00d4c8');
  bg.addColorStop(0.95, '#8ef0ff');
  bg.addColorStop(1.0, '#1a0630');
  ctxD.fillStyle = bg;
  ctxD.fillRect(0, 0, size, size);

  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, size, size);
  ctxT.fillStyle = '#748494';
  ctxT.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  const rootX = size * 0.12;
  const rootY = size * 0.88;
  const majorVeins = [
    [size * 0.15, size * 0.5, size * 0.25, size * 0.18, size * 0.46, size * 0.04],
    [size * 0.2, size * 0.52, size * 0.35, size * 0.22, size * 0.66, size * 0.06],
    [size * 0.25, size * 0.55, size * 0.42, size * 0.28, size * 0.82, size * 0.11],
    [size * 0.3, size * 0.58, size * 0.5, size * 0.35, size * 0.94, size * 0.22],
    [size * 0.35, size * 0.62, size * 0.58, size * 0.45, size * 0.98, size * 0.36],
    [size * 0.38, size * 0.68, size * 0.65, size * 0.56, size * 0.95, size * 0.54],
    [size * 0.36, size * 0.74, size * 0.68, size * 0.68, size * 0.9, size * 0.7],
    [size * 0.32, size * 0.78, size * 0.62, size * 0.78, size * 0.82, size * 0.84],
  ];
  majorVeins.forEach((v, idx) => {
    const mag = idx % 3 === 1;
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.012, 'rgba(8, 20, 36, 0.80)');
    strokeVein(ctxD, [rootX, rootY, ...v], size * 0.0032, mag ? 'rgba(247, 37, 133, 0.92)' : 'rgba(0, 245, 212, 0.92)');
    strokeVein(ctxE, [rootX, rootY, ...v], size * 0.012, mag ? 'rgba(247, 37, 133, 0.35)' : 'rgba(0, 229, 255, 0.45)');
    strokeVein(ctxE, [rootX, rootY, ...v], size * 0.003, 'rgba(245, 255, 255, 1.0)');
    strokeVein(ctxB, [rootX, rootY, ...v], size * 0.008, 'rgba(235, 235, 235, 0.55)');
    strokeVein(ctxT, [rootX, rootY, ...v], size * 0.01, 'rgba(30, 30, 30, 0.50)');
  });

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const col = rand() > 0.3 ? '0, 220, 255' : '200, 90, 255';
    ctxD.fillStyle = `rgba(${col}, ${0.1 + rand() * 0.22})`;
    ctxD.fillRect(x, y, 4, 2);
  }

  for (const o of [
    { x: 0.72, y: 0.2, r: 0.04 },
    { x: 0.86, y: 0.42, r: 0.042 },
    { x: 0.84, y: 0.68, r: 0.036 },
  ]) {
    const x = o.x * size;
    const y = o.y * size;
    const r = o.r * size;
    ctxD.beginPath();
    ctxD.arc(x, y, r, 0, Math.PI * 2);
    ctxD.fillStyle = '#060913';
    ctxD.fill();
    ctxD.beginPath();
    ctxD.arc(x, y, r * 0.62, 0, Math.PI * 2);
    ctxD.fillStyle = '#00b4d8';
    ctxD.fill();
    ctxD.beginPath();
    ctxD.arc(x, y, r * 0.26, 0, Math.PI * 2);
    ctxD.fillStyle = '#ffffff';
    ctxD.fill();
    const eg = ctxE.createRadialGradient(x, y, 0, x, y, r * 1.3);
    eg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    eg.addColorStop(0.4, 'rgba(0,245,212,0.85)');
    eg.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctxE.beginPath();
    ctxE.arc(x, y, r * 1.3, 0, Math.PI * 2);
    ctxE.fillStyle = eg;
    ctxE.fill();
  }

  return {
    diffuse: canvasTexture(d.canvas, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    emissive: canvasTexture(e.canvas, { colorSpace: THREE.SRGBColorSpace, anisotropy }),
    thickness: canvasTexture(t.canvas, { colorSpace: THREE.NoColorSpace, anisotropy }),
    bump: canvasTexture(b.canvas, { colorSpace: THREE.NoColorSpace, anisotropy }),
  };
}

function generateSkinTextures(seed = 1337, anisotropy = 4) {
  const rand = mulberry32((seed ^ 0x51f2b4d) >>> 0);
  const size = 256;
  const mapC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  const roughC = makeCanvas(size);
  if (!mapC || !bumpC || !roughC) {
    return {
      map: dataTextureFallback(16, () => [216, 172, 138, 255], THREE.SRGBColorSpace),
      bump: dataTextureFallback(16, () => [128, 128, 128, 255], THREE.NoColorSpace),
      roughness: dataTextureFallback(16, () => [140, 140, 140, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: m } = mapC;
  const { ctx: b } = bumpC;
  const { ctx: r } = roughC;
  const g = m.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#e5bfa0');
  g.addColorStop(0.5, '#dab08c');
  g.addColorStop(1, '#cea07c');
  m.fillStyle = g;
  m.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#9c9c9c';
  r.fillRect(0, 0, size, size);

  for (let i = 0; i < 4000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const n = rand() - 0.5;
    const rr = Math.floor(clamp(220 + n * 16, 175, 240));
    const gg = Math.floor(clamp(174 + n * 13, 125, 208));
    const bb = Math.floor(clamp(138 + n * 11, 95, 178));
    m.fillStyle = `rgba(${rr},${gg},${bb},${0.03 + rand() * 0.04})`;
    m.fillRect(x, y, 1.3, 1.3);
    if (i % 3 === 0) {
      const bv = rand() > 0.5 ? 148 : 108;
      b.fillStyle = `rgba(${bv},${bv},${bv},0.06)`;
      b.fillRect(x, y, 1.4, 1.4);
    }
  }
  return {
    map: canvasTexture(mapC.canvas, { repeat: [2, 2], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bump: canvasTexture(bumpC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace, anisotropy }),
    roughness: canvasTexture(roughC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace, anisotropy }),
  };
}

function generateClothWeaveTextures(
  seed = 1337,
  opts: { salt?: number; base?: [number, number, number]; repeat?: [number, number]; step?: number; anisotropy?: number } = {}
) {
  const rand = mulberry32((seed ^ (opts.salt || 0x7c3a1f)) >>> 0);
  const size = 256;
  const mapC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  const roughC = makeCanvas(size);
  const base = opts.base || [60, 90, 120];
  if (!mapC || !bumpC || !roughC) {
    return {
      map: dataTextureFallback(16, () => [base[0], base[1], base[2], 255], THREE.SRGBColorSpace),
      bump: dataTextureFallback(16, () => [128, 128, 128, 255], THREE.NoColorSpace),
      roughness: dataTextureFallback(16, () => [210, 210, 210, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: m } = mapC;
  const { ctx: b } = bumpC;
  const { ctx: r } = roughC;
  m.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  m.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  r.fillStyle = '#d4d4d4';
  r.fillRect(0, 0, size, size);
  const step = opts.step || 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = (x / step + y / step) % 2 === 0;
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
  const rep = opts.repeat || [4, 4];
  const aniso = opts.anisotropy ?? 4;
  return {
    map: canvasTexture(mapC.canvas, { repeat: rep, colorSpace: THREE.SRGBColorSpace, anisotropy: aniso }),
    bump: canvasTexture(bumpC.canvas, { repeat: rep, colorSpace: THREE.NoColorSpace, anisotropy: aniso }),
    roughness: canvasTexture(roughC.canvas, { repeat: rep, colorSpace: THREE.NoColorSpace, anisotropy: aniso }),
  };
}

function generateIrisTexture(seed = 1337, irisColor = '#3a6b54', anisotropy = 4) {
  const rand = mulberry32((seed ^ 0x19e3779b) >>> 0);
  const size = 256;
  const c = makeCanvas(size);
  if (!c) return dataTextureFallback(16, () => [58, 107, 84, 255], THREE.SRGBColorSpace);
  const { ctx } = c;
  const cx = size / 2;
  const cy = size / 2;
  const rad = size * 0.48;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const rg = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
  rg.addColorStop(0.0, '#14221b');
  rg.addColorStop(0.35, irisColor);
  rg.addColorStop(0.85, '#72b092');
  rg.addColorStop(1.0, '#1c2f26');
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = rg;
  ctx.fill();
  for (let i = 0; i < 320; i++) {
    const ang = rand() * Math.PI * 2;
    const r1 = rad * (0.2 + rand() * 0.1);
    const r2 = rad * (0.65 + rand() * 0.3);
    ctx.strokeStyle = `rgba(${rand() > 0.5 ? 230 : 40}, ${rand() > 0.5 ? 255 : 70}, ${rand() > 0.5 ? 230 : 60}, ${0.06 + rand() * 0.12})`;
    ctx.lineWidth = 0.6 + rand() * 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang + (rand() - 0.5) * 0.12) * r2, cy + Math.sin(ang + (rand() - 0.5) * 0.12) * r2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = '#070a09';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - rad * 0.26, cy - rad * 0.24, rad * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + rad * 0.22, cy + rad * 0.2, rad * 0.065, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 0.98, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(18,26,22,0.72)';
  ctx.lineWidth = size * 0.04;
  ctx.stroke();
  return canvasTexture(c.canvas, { wrap: THREE.ClampToEdgeWrapping, colorSpace: THREE.SRGBColorSpace, anisotropy });
}

function generateMetalTextures(seed = 1337, anisotropy = 4) {
  const rand = mulberry32((seed ^ 0x85ebca6b) >>> 0);
  const size = 128;
  const roughC = makeCanvas(size);
  const bumpC = makeCanvas(size);
  if (!roughC || !bumpC) {
    return {
      roughness: dataTextureFallback(16, () => [80, 80, 80, 255], THREE.NoColorSpace),
      bump: dataTextureFallback(16, () => [128, 128, 128, 255], THREE.NoColorSpace),
    };
  }
  const { ctx: r } = roughC;
  const { ctx: b } = bumpC;
  r.fillStyle = '#646464';
  r.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const y = rand() * size;
    const len = size * (0.2 + rand() * 0.8);
    const x = rand() * (size - len);
    const rv = rand() > 0.5 ? 90 : 55;
    r.strokeStyle = `rgba(${rv},${rv},${rv},0.08)`;
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(x + len, y);
    r.stroke();
    const bv = rand() > 0.5 ? 170 : 90;
    b.strokeStyle = `rgba(${bv},${bv},${bv},0.08)`;
    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x + len, y);
    b.stroke();
  }
  return {
    roughness: canvasTexture(roughC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace, anisotropy }),
    bump: canvasTexture(bumpC.canvas, { repeat: [2, 2], colorSpace: THREE.NoColorSpace, anisotropy }),
  };
}

export interface ProceduralHumanMaterials {
  skin: THREE.MeshPhysicalMaterial;
  hair: THREE.MeshPhysicalMaterial;
  eyeWhite: THREE.MeshPhysicalMaterial;
  eyeIris: THREE.MeshPhysicalMaterial;
  eyePupil: THREE.MeshStandardMaterial;
  lip: THREE.MeshPhysicalMaterial;
  mouthInterior: THREE.MeshStandardMaterial;
  clothPrimary: THREE.MeshStandardMaterial;
  clothSecondary: THREE.MeshStandardMaterial;
  clothAccent: THREE.MeshPhysicalMaterial;
  shoe: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  butterflyIridescent: THREE.MeshPhysicalMaterial;
  setWireframe: (enabled: boolean) => void;
  setSkinTint: (hex: number) => void;
  setHairTint: (hex: number) => void;
  setShirtTint: (hex: number) => void;
  update: (time: number) => void;
  dispose: () => void;
}

export function createProceduralHumanMaterials(
  options: { seed?: number; isSoftwareGl?: boolean; anisotropy?: number } = {}
): ProceduralHumanMaterials {
  const seed = (options.seed ?? 1337) >>> 0;
  const isSoftwareGl = !!options.isSoftwareGl;
  const anisotropy = options.anisotropy ?? 4;

  const butterflyTex = generateButterflyWingTextures(seed, 512, anisotropy);
  const skinTex = generateSkinTextures(seed, anisotropy);
  const clothPrimaryTex = generateClothWeaveTextures(seed, { salt: 0x101, base: [52, 82, 120], repeat: [5, 5], step: 8, anisotropy });
  const clothSecondaryTex = generateClothWeaveTextures(seed, { salt: 0x202, base: [214, 218, 224], repeat: [4, 4], step: 10, anisotropy });
  const clothAccentTex = generateClothWeaveTextures(seed, { salt: 0x303, base: [18, 30, 40], repeat: [3, 3], step: 7, anisotropy });
  const shoeTex = generateClothWeaveTextures(seed, { salt: 0x404, base: [28, 32, 38], repeat: [3, 3], step: 12, anisotropy });
  const irisTex = generateIrisTexture(seed, '#3d6f55', anisotropy);
  const metalTex = generateMetalTextures(seed, anisotropy);

  const textures: THREE.Texture[] = [
    butterflyTex.diffuse,
    butterflyTex.emissive,
    butterflyTex.thickness,
    butterflyTex.bump,
    skinTex.map,
    skinTex.bump,
    skinTex.roughness,
    clothPrimaryTex.map,
    clothPrimaryTex.bump,
    clothPrimaryTex.roughness,
    clothSecondaryTex.map,
    clothSecondaryTex.bump,
    clothSecondaryTex.roughness,
    clothAccentTex.map,
    clothAccentTex.bump,
    clothAccentTex.roughness,
    shoeTex.map,
    shoeTex.bump,
    shoeTex.roughness,
    irisTex,
    metalTex.roughness,
    metalTex.bump,
  ];

  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: skinTex.map,
    bumpMap: skinTex.bump,
    bumpScale: 0.012,
    roughness: 0.56,
    roughnessMap: skinTex.roughness,
    metalness: 0.0,
    sheen: 0.25,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(0xffd7c2),
    clearcoat: 0.04,
    clearcoatRoughness: 0.65,
  });

  const hair = new THREE.MeshPhysicalMaterial({
    color: 0x2a1b14,
    roughness: 0.65,
    metalness: 0.05,
    bumpMap: skinTex.bump,
    bumpScale: 0.008,
    sheen: 0.4,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color(0x52392c),
    clearcoat: 0.1,
    clearcoatRoughness: 0.45,
  });

  const eyeWhite = new THREE.MeshPhysicalMaterial({
    color: 0xf7f7f4,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.08,
    ior: 1.4,
  });

  const eyeIris = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: irisTex,
    roughness: 0.16,
    metalness: 0.0,
    emissive: new THREE.Color(0x102018),
    emissiveIntensity: 0.14,
    clearcoat: 0.55,
    clearcoatRoughness: 0.08,
  });

  const eyePupil = new THREE.MeshStandardMaterial({
    color: 0x050505,
    roughness: 0.35,
    metalness: 0.0,
  });

  const lip = new THREE.MeshPhysicalMaterial({
    color: 0xbd6e6b,
    roughness: 0.38,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xff9e9e),
    clearcoat: 0.12,
    clearcoatRoughness: 0.35,
  });

  const mouthInterior = new THREE.MeshStandardMaterial({
    color: 0x3b1218,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const clothPrimary = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothPrimaryTex.map,
    bumpMap: clothPrimaryTex.bump,
    bumpScale: 0.025,
    roughness: 0.88,
    roughnessMap: clothPrimaryTex.roughness,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const clothSecondary = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothSecondaryTex.map,
    bumpMap: clothSecondaryTex.bump,
    bumpScale: 0.02,
    roughness: 0.92,
    roughnessMap: clothSecondaryTex.roughness,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const clothAccent = new THREE.MeshPhysicalMaterial({
    color: 0xdffcff,
    map: clothAccentTex.map,
    bumpMap: clothAccentTex.bump,
    bumpScale: 0.02,
    roughness: 0.52,
    metalness: 0.08,
    emissiveMap: butterflyTex.emissive,
    emissive: new THREE.Color(0x6fffe8),
    emissiveIntensity: 0.32,
    clearcoat: 0.15,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
  });
  if (clothAccent.emissiveMap) clothAccent.emissiveMap.repeat.set(1.5, 1.5);

  const shoe = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: shoeTex.map,
    bumpMap: shoeTex.bump,
    bumpScale: 0.02,
    roughness: 0.68,
    roughnessMap: shoeTex.roughness,
    metalness: 0.04,
  });

  const metal = new THREE.MeshStandardMaterial({
    color: 0xb7c3cf,
    roughness: 0.25,
    roughnessMap: metalTex.roughness,
    metalness: 0.95,
    bumpMap: metalTex.bump,
    bumpScale: 0.012,
    envMapIntensity: 1.0,
  });

  const butterflyIridescent = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: butterflyTex.diffuse,
    emissiveMap: butterflyTex.emissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.3,
    bumpMap: butterflyTex.bump,
    bumpScale: 0.015,
    roughness: 0.26,
    metalness: 0.12,
    iridescence: 1.0,
    iridescenceIOR: 1.56,
    iridescenceThicknessMinimum: 120,
    iridescenceThicknessMaximum: 480,
    iridescenceThicknessMap: butterflyTex.thickness,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    transmission: isSoftwareGl ? 0.0 : 0.08,
    ior: 1.5,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xa8f0ff),
    side: THREE.DoubleSide,
    transparent: true,
  });

  const allMaterials: THREE.Material[] = [
    skin,
    hair,
    eyeWhite,
    eyeIris,
    eyePupil,
    lip,
    mouthInterior,
    clothPrimary,
    clothSecondary,
    clothAccent,
    shoe,
    metal,
    butterflyIridescent,
  ];

  const baseButterflyEmissive = 1.3;
  const baseThickness: [number, number] = [120, 480];
  const baseClothAccentEmissive = 0.32;

  return {
    skin,
    hair,
    eyeWhite,
    eyeIris,
    eyePupil,
    lip,
    mouthInterior,
    clothPrimary,
    clothSecondary,
    clothAccent,
    shoe,
    metal,
    butterflyIridescent,
    setWireframe(enabled: boolean) {
      for (let i = 0; i < allMaterials.length; i++) {
        (allMaterials[i] as THREE.MeshStandardMaterial).wireframe = enabled;
      }
    },
    setSkinTint(hex: number) {
      skin.color.setHex(hex);
    },
    setHairTint(hex: number) {
      hair.color.setHex(hex);
    },
    setShirtTint(hex: number) {
      clothPrimary.color.setHex(hex);
    },
    update(time = 0) {
      const pulse1 = Math.sin(time * 2.2);
      const pulse2 = Math.sin(time * 0.73 + 1.2);
      const pulse3 = Math.sin(time * 4.8) * 0.08;
      const breath = 0.78 + 0.38 * (pulse1 * 0.65 + pulse2 * 0.35) + pulse3;
      butterflyIridescent.emissiveIntensity = baseButterflyEmissive * Math.max(0.2, breath);
      const shift = Math.sin(time * 0.85) * 28;
      butterflyIridescent.iridescenceThicknessMinimum = baseThickness[0] + shift;
      butterflyIridescent.iridescenceThicknessMaximum = baseThickness[1] + shift * 1.5;
      clothAccent.emissiveIntensity = baseClothAccentEmissive * (0.85 + 0.25 * Math.sin(time * 1.35 + 0.6));
    },
    dispose() {
      for (const m of allMaterials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
