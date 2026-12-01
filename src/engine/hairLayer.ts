import { clamp, lerp, smoothstep } from './deform';
import type {
  ActionType,
  FacePoly,
  HairColorId,
  HairLayerState,
  HairStyleId,
  MeshShell,
  Vertex3D,
} from './types';

export const DEFAULT_HAIR_LAYER: HairLayerState = {
  enabled: true,
  style: 'afro',
  color: 'castanho',
  volume: 0.45,
  motion: 0.3, // Restrained, natural movement only when needed
};

export interface HairPalette {
  label: string;
  swatch: string;
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  spec: [number, number, number];
  tie: [number, number, number];
  roughness: number;
}

export const HAIR_PALETTES: Record<HairColorId, HairPalette> = {
  castanho: {
    label: 'Castanho Espresso',
    swatch: '#4c2f23',
    lit: [158, 102, 72],
    mid: [96, 58, 42],
    shd: [54, 31, 25],
    deep: [26, 15, 16],
    spec: [248, 206, 170],
    tie: [194, 86, 94],
    roughness: 0.52,
  },
  preto: {
    label: 'Preto Azulado',
    swatch: '#1f283d',
    lit: [96, 114, 154],
    mid: [48, 58, 82],
    shd: [25, 30, 46],
    deep: [12, 14, 24],
    spec: [182, 212, 252],
    tie: [56, 172, 190],
    roughness: 0.46,
  },
  ruivo: {
    label: 'Ruivo Cobre',
    swatch: '#b84926',
    lit: [248, 138, 86],
    mid: [188, 78, 42],
    shd: [122, 42, 26],
    deep: [64, 20, 16],
    spec: [255, 222, 176],
    tie: [46, 114, 110],
    roughness: 0.5,
  },
  loiro: {
    label: 'Loiro Mel',
    swatch: '#d8aa5e',
    lit: [254, 232, 172],
    mid: [218, 172, 98],
    shd: [156, 112, 58],
    deep: [96, 66, 36],
    spec: [255, 252, 232],
    tie: [168, 74, 88],
    roughness: 0.48,
  },
  azul: {
    label: 'Azul Zaun',
    swatch: '#2474ab',
    lit: [116, 216, 252],
    mid: [48, 134, 188],
    shd: [26, 74, 120],
    deep: [12, 38, 72],
    spec: [198, 248, 255],
    tie: [232, 92, 142],
    roughness: 0.48,
  },
  platinado: {
    label: 'Platinado Prata',
    swatch: '#d6dde9',
    lit: [250, 252, 255],
    mid: [208, 216, 232],
    shd: [146, 156, 180],
    deep: [88, 96, 120],
    spec: [255, 255, 255],
    tie: [78, 88, 112],
    roughness: 0.46,
  },
};

export interface HairShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** Painted atlas UVs: u = across chosen brush-card strip, v = root (0) to tip (1) */
  uvs: Float32Array;
  /** Per-vertex painted shade/AO (0.55..1.12) */
  vShade: Float32Array;
  /** Per-vertex painted halo highlight ribbon weight (0..1) */
  vHalo: Float32Array;
  /** Per-vertex accessory tag: 0 = hair, 1 = hair tie / scrunchy */
  vTieTag: Uint8Array;
  /** Per-vertex shader card type: 0 = painted scalp base, 1 = brush card, 2 = hair tie, 3 = afro spray core, 4 = afro curly puff card */
  vCardType: Uint8Array;
  /** Projected 2D screen coords for 2D Salvo renderer */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  topologyVersion: number;

  // Local head-space rest geometry & subtle motion weights
  _styleSig: string;
  _restX: Float32Array;
  _restY: Float32Array;
  _restZ: Float32Array;
  /** 0 = locked rigid on skull/roots, 0..1 = restrained sway weight toward free tips */
  _swayW: Float32Array;
  /** Phase offset per card so tips never sway like a rigid helmet */
  _swayPhase: Float32Array;
  /** Zone tag: 0 = scalp/bangs, 1 = side framing wisps, 2 = back sheet / ponytail */
  _zone: Uint8Array;

  // Cached skull landmark indices on parent bodyShell for exact rigid head tracking
  _parentShell: MeshShell | null;
  _anchorIdx: [number, number, number, number, number]; // top, front, back, left(+X), right(-X)
  _anchorCenterRest: [number, number, number];
  _anchorSpanRest: number;

  // Lightweight damped spring state for smooth head-turn lag
  _prevHeadYaw: number;
  _lagYaw: number;
  _lagVel: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CardSpec {
  pts: Vec3[];
  widthRoot: number;
  widthMid: number;
  widthTip: number;
  /** Gentle cup arch across the ribbon width (kept thin so it never reads as clay!) */
  cup?: number;
  segs: number;
  /** Which of the 4 painted brush-card strips in the 512x512 atlas (0..3) */
  strip: 0 | 1 | 2 | 3;
  /** Slight twist along card length in radians */
  twist?: number;
  /** Ambient shade multiplier (0.78 for inner sheets, 1.0 for outer painted cards) */
  layerShade?: number;
  /** Sway mobility multiplier (0..1) */
  swayScale?: number;
  /** Phase offset for subtle organic differentiation */
  phase?: number;
  /** Zone: 0 = bangs/crown, 1 = side framing, 2 = back/ponytail */
  zone?: number;
  /** Optional custom outward reference center */
  refCenter?: Vec3;
  /** Flip strip U horizontally for natural asymmetric variety */
  flipU?: boolean;
}

function evalCatmullRom(pts: Vec3[], t: number): Vec3 {
  const n = pts.length;
  if (n === 0) return { x: 0, y: 0, z: 0 };
  if (n === 1) return { ...pts[0] };
  const clamped = clamp(t, 0, 1);
  const f = clamped * (n - 1);
  const i1 = Math.min(n - 2, Math.floor(f));
  const u = f - i1;

  const p0 = pts[Math.max(0, i1 - 1)];
  const p1 = pts[i1];
  const p2 = pts[Math.min(n - 1, i1 + 1)];
  const p3 = pts[Math.min(n - 1, i1 + 2)];

  const u2 = u * u;
  const u3 = u2 * u;

  const evalAxis = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * u +
      (2 * a - 5 * b + 4 * c - d) * u2 +
      (-a + 3 * b - 3 * c + d) * u3);

  return {
    x: evalAxis(p0.x, p1.x, p2.x, p3.x),
    y: evalAxis(p0.y, p1.y, p2.y, p3.y),
    z: evalAxis(p0.z, p1.z, p2.z, p3.z),
  };
}

function vSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vNorm(a: Vec3): Vec3 {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

/**
 * Snug painted scalp dome around skull center (0, 143, -6) matching female_base_1650v.
 * Kept close to the cranium so it reads like painted hair mass rather than a thick helmet.
 */
function evalScalpSurface(theta: number, phi: number, volScale: number): Vec3 {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);

  const frontMask = smoothstep(1.35, 0.0, absT);
  const earMask = Math.exp(-Math.pow((absT - 1.52) / 0.36, 2));
  const backMask = smoothstep(1.55, 2.75, absT);

  // Smooth natural hairline: forehead ~y=152, wraps cleanly down around temples/ears & low nape
  const maxPolar =
    Math.PI * (0.465 * frontMask + 0.595 * (1 - frontMask) + 0.235 * backMask - 0.03 * earMask);
  const polar = phi * maxPolar;

  const sinP = Math.sin(polar);
  const cosP = Math.cos(polar);

  // Smooth, naturally rounded crown (fuller upper temples, lower apex -> zero egg/cone top!)
  const pad = 1.9 + volScale * 1.6;
  const upperFullness = Math.sin(clamp(phi * Math.PI, 0, Math.PI));
  const rx = 31.4 + pad * (0.7 + 0.3 * sinP) + upperFullness * 2.2;
  const ry = 38.8 + pad * 0.72;
  const rzFront = 36.8 + pad * 0.42;
  const rzBack = 39.4 + pad * 0.92 + upperFullness * 1.4;

  // Delicate off-center crown part
  const partDist = Math.abs(sinT * sinP * rx - 5.2);
  const partGroove = Math.exp(-Math.pow(partDist / 4.2, 2)) * smoothstep(0.5, 0.08, phi) * 0.65;

  const x = sinT * sinP * rx;
  const y = 143.2 + cosP * (ry - partGroove);
  const z = -6.0 + cosT * sinP * (cosT >= 0 ? rzFront : rzBack);
  return { x, y, z };
}

interface MeshBuilder {
  rx: number[];
  ry: number[];
  rz: number[];
  uvs: number[];
  shade: number[];
  halo: number[];
  tieTag: number[];
  cardType: number[];
  swayW: number[];
  swayPhase: number[];
  zone: number[];
  faces: FacePoly[];
}

function addScalpCap(mb: MeshBuilder, volScale: number, style: HairStyleId) {
  const nU = 32;
  const nV = 12;
  const baseIdx = mb.rx.length;

  // Top crown apex vertex
  const topPt = evalScalpSurface(0, 0, volScale);
  mb.rx.push(topPt.x);
  mb.ry.push(topPt.y);
  mb.rz.push(topPt.z);
  mb.uvs.push(0.5, 0.0);
  mb.shade.push(0.8);
  mb.halo.push(0.06);
  mb.tieTag.push(0);
  mb.cardType.push(0);
  mb.swayW.push(0);
  mb.swayPhase.push(0);
  mb.zone.push(0);

  for (let v = 1; v <= nV; v++) {
    const phi = v / nV;
    for (let u = 0; u < nU; u++) {
      const theta = (u / nU) * Math.PI * 2;
      const pt = evalScalpSurface(theta, phi, volScale);
      if (style === 'rabo' && Math.cos(theta) < 0.25) {
        pt.x *= lerp(1.0, 0.97, smoothstep(0.15, 0.85, phi));
      }
      mb.rx.push(pt.x);
      mb.ry.push(pt.y);
      mb.rz.push(pt.z);
      // U wraps cleanly around skull for radial brushstroke lines; V goes 0 (crown) -> 1 (hairline)
      mb.uvs.push(u / nU, phi);

      const rootDark = lerp(0.82, 0.98, smoothstep(0.0, 0.42, phi));
      const napeDark = Math.cos(theta) < -0.2 ? lerp(1.0, 0.82, smoothstep(0.55, 1.0, phi)) : 1.0;
      mb.shade.push(rootDark * napeDark);
      // Painterly crown halo band sits cleanly across the upper dome
      mb.halo.push(Math.exp(-Math.pow((phi - 0.34) / 0.14, 2)) * 0.95);
      mb.tieTag.push(0);
      mb.cardType.push(0);
      mb.swayW.push(0);
      mb.swayPhase.push(0);
      mb.zone.push(0);
    }
  }

  for (let u = 0; u < nU; u++) {
    const uNext = (u + 1) % nU;
    mb.faces.push({
      v: [baseIdx, baseIdx + 1 + u, baseIdx + 1 + uNext],
      block: 'hair_cap',
    });
  }

  for (let v = 1; v < nV; v++) {
    const row0 = baseIdx + 1 + (v - 1) * nU;
    const row1 = baseIdx + 1 + v * nU;
    for (let u = 0; u < nU; u++) {
      const uNext = (u + 1) % nU;
      const a = row0 + u;
      const b = row0 + uNext;
      const c = row1 + uNext;
      const d = row1 + u;
      mb.faces.push({ v: [a, d, c], block: 'hair_cap' });
      mb.faces.push({ v: [a, c, b], block: 'hair_cap' });
    }
  }
}

/**
 * Adds a thin, gently-arched painterly Hair Card (3-column ribbon sheet, zero clay tube bulk).
 * Silhouette tapering and fine separated tips come from the 512x512 painted alpha-brush atlas!
 */
function addPaintedCard(mb: MeshBuilder, spec: CardSpec, volScale: number) {
  const segs = Math.max(4, spec.segs);
  const cols = 3; // Left edge, slight-arch center, right edge
  const colPos = [-1.0, 0.0, 1.0];
  const colArch = [0.0, 1.0, 0.0];
  const colShade = [0.94, 1.03, 0.94];

  const stripBaseU = spec.strip * 0.25;
  const uPad = 0.004;
  const u0 = stripBaseU + uPad;
  const u1 = stripBaseU + 0.25 - uPad;

  const baseIdx = mb.rx.length;
  const layerShade = spec.layerShade ?? 1.0;
  const swayScale = spec.swayScale ?? 0.65;
  const phase = spec.phase ?? 0;
  const zone = spec.zone ?? 2;
  const twist = spec.twist ?? 0;
  const cup = (spec.cup ?? 1.1) * (0.8 + volScale * 0.45);
  const widthVol = 0.88 + volScale * 0.24;

  const refC = spec.refCenter ?? { x: 0, y: 138, z: -8 };

  let prevSide: Vec3 | null = null;

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const p = evalCatmullRom(spec.pts, t);
    const pPrev = evalCatmullRom(spec.pts, Math.max(0, t - 0.02));
    const pNext = evalCatmullRom(spec.pts, Math.min(1, t + 0.02));
    const tang = vNorm(vSub(pNext, pPrev));

    // Outward normal away from skull/neck spine
    const refY = Math.min(refC.y, Math.max(40, p.y));
    let out = vSub(p, { x: refC.x, y: refY, z: refC.z });
    if (Math.hypot(out.x, out.y, out.z) < 1.5) {
      out = { x: 0, y: 0.2, z: -1 };
    }
    const dotTO = tang.x * out.x + tang.y * out.y + tang.z * out.z;
    out = vNorm({
      x: out.x - tang.x * dotTO,
      y: out.y - tang.y * dotTO,
      z: out.z - tang.z * dotTO,
    });

    let side = vNorm(vCross(out, tang));
    if (prevSide && side.x * prevSide.x + side.y * prevSide.y + side.z * prevSide.z < 0) {
      side = { x: -side.x, y: -side.y, z: -side.z };
    }
    prevSide = side;

    out = vNorm(vCross(tang, side));

    if (Math.abs(twist) > 0.001) {
      const ang = twist * t;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nSide = {
        x: side.x * ca + out.x * sa,
        y: side.y * ca + out.y * sa,
        z: side.z * ca + out.z * sa,
      };
      const nOut = {
        x: out.x * ca - side.x * sa,
        y: out.y * ca - side.y * sa,
        z: out.z * ca - side.z * sa,
      };
      side = nSide;
      out = nOut;
    }

    // Keep card geometry gently tapered — the alpha brush texture creates the ultra-sharp wispy tips!
    let halfW: number;
    if (t < 0.45) {
      halfW = lerp(spec.widthRoot, spec.widthMid, smoothstep(0, 0.45, t));
    } else {
      halfW = lerp(spec.widthMid, spec.widthTip, smoothstep(0.45, 1.0, t));
    }
    halfW *= widthVol;

    const archH = cup * (1.0 - t * 0.55);

    // Painted value gradient along the sheet: matches crown brightness cleanly, luminous mid, subtle tip depth
    const lenShade =
      lerp(0.94, 1.04, smoothstep(0.0, 0.26, t)) * lerp(1.0, 0.9, smoothstep(0.68, 1.0, t));
    const haloW = Math.exp(-Math.pow((t - 0.24) / 0.14, 2)) * (zone === 0 ? 0.9 : 0.72);
    const sw = Math.pow(smoothstep(0.18, 1.0, t), 1.65) * swayScale;

    for (let c = 0; c < cols; c++) {
      const cw = colPos[c] * halfW;
      const co = colArch[c] * archH;

      mb.rx.push(p.x + side.x * cw + out.x * co);
      mb.ry.push(p.y + side.y * cw + out.y * co);
      mb.rz.push(p.z + side.z * cw + out.z * co);

      const uFrac = spec.flipU ? 1.0 - c / (cols - 1) : c / (cols - 1);
      mb.uvs.push(lerp(u0, u1, uFrac), t);
      mb.shade.push(clamp(lenShade * colShade[c] * layerShade, 0.58, 1.12));
      mb.halo.push(haloW * (c === 1 ? 1.0 : 0.72));
      mb.tieTag.push(0);
      mb.cardType.push(1);
      mb.swayW.push(sw);
      mb.swayPhase.push(phase);
      mb.zone.push(zone);
    }
  }

  for (let s = 0; s < segs; s++) {
    const r0 = baseIdx + s * cols;
    const r1 = baseIdx + (s + 1) * cols;
    for (let c = 0; c < cols - 1; c++) {
      const a = r0 + c;
      const b = r0 + c + 1;
      const cc = r1 + c + 1;
      const d = r1 + c;
      mb.faces.push({ v: [a, d, cc], block: 'hair_card' });
      mb.faces.push({ v: [a, cc, b], block: 'hair_card' });
    }
  }
}

/**
 * Adds a sleek painted fabric scrunchy / hair tie ring for the Ponytail hairstyle.
 */
function addHairTie(mb: MeshBuilder, center: Vec3, radius: number, tubeR: number) {
  const nU = 18;
  const nV = 8;
  const baseIdx = mb.rx.length;

  const tilt = -0.35;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);

  for (let u = 0; u < nU; u++) {
    const a = (u / nU) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let v = 0; v < nV; v++) {
      const b = (v / nV) * Math.PI * 2;
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      const rr = radius + tubeR * cb;
      const lx = rr * ca;
      const ly = rr * sa;
      const lz = tubeR * sb;

      const wy = ly * ct - lz * st;
      const wz = ly * st + lz * ct;

      mb.rx.push(center.x + lx);
      mb.ry.push(center.y + wy);
      mb.rz.push(center.z + wz);
      mb.uvs.push(u / nU, v / nV);
      mb.shade.push(0.95 + 0.1 * cb);
      mb.halo.push(0.08);
      mb.tieTag.push(1);
      mb.cardType.push(2);
      mb.swayW.push(0);
      mb.swayPhase.push(0);
      mb.zone.push(0);
    }
  }

  for (let u = 0; u < nU; u++) {
    const uNext = (u + 1) % nU;
    for (let v = 0; v < nV; v++) {
      const vNext = (v + 1) % nV;
      const a = baseIdx + u * nV + v;
      const b = baseIdx + uNext * nV + v;
      const c = baseIdx + uNext * nV + vNext;
      const d = baseIdx + u * nV + vNext;
      mb.faces.push({ v: [a, b, c], block: 'hair_tie' });
      mb.faces.push({ v: [a, c, d], block: 'hair_tie' });
    }
  }
}

/**
 * Airy hand-painted curtain bangs & flattering side cheek-framing sweeps.
 * Keeps face, eyes & eyebrows 100% open and clear so the 2D painted face shines!
 */
function addPaintedBangs(mb: MeshBuilder, style: HairStyleId, vol: number) {
  const isPony = style === 'rabo';
  const sideDrop = style === 'curto' ? 98 : style === 'longo' ? 62 : style === 'rabo' ? 104 : 84;
  const bangLift = vol * 1.4;

  // Main flattering diagonal curtain bang sweeping from off-center part (+6) gracefully over forehead & left temple
  addPaintedCard(
    mb,
    {
      pts: [
        { x: 6.2, y: 180.4 + bangLift, z: 3.5 },
        { x: -1.8, y: 168.5 + bangLift * 0.5, z: 25.5 },
        { x: -13.0, y: 153.2, z: 33.0 },
        { x: -24.5, y: 139.0, z: 26.8 },
      ],
      widthRoot: 8.6,
      widthMid: 12.2,
      widthTip: 9.2,
      cup: 1.2,
      segs: 8,
      strip: 2,
      twist: 0.14,
      layerShade: 1.04,
      swayScale: 0.12,
      phase: 0.3,
      zone: 0,
    },
    vol
  );

  // Secondary left temple sweep blending seamlessly into the rounded crown & side curtain
  addPaintedCard(
    mb,
    {
      pts: [
        { x: 2.5, y: 179.4 + bangLift, z: -0.5 },
        { x: -14.0, y: 168.0 + bangLift * 0.5, z: 18.5 },
        { x: -27.5, y: 152.0, z: 21.5 },
        { x: -32.2, y: 132.5, z: 14.5 },
      ],
      widthRoot: 8.8,
      widthMid: 11.8,
      widthTip: 9.0,
      cup: 1.2,
      segs: 8,
      strip: 1,
      flipU: true,
      twist: 0.2,
      layerShade: 1.01,
      swayScale: 0.18,
      phase: 0.9,
      zone: 0,
    },
    vol
  );

  // Right-sweeping curtain bang from part (+6) gracefully over right brow edge & temple (+30)
  addPaintedCard(
    mb,
    {
      pts: [
        { x: 6.5, y: 180.2 + bangLift, z: 4.0 },
        { x: 16.5, y: 168.0 + bangLift * 0.5, z: 22.8 },
        { x: 26.8, y: 152.2, z: 24.0 },
        { x: 31.8, y: 133.5, z: 15.5 },
      ],
      widthRoot: 8.6,
      widthMid: 12.0,
      widthTip: 9.0,
      cup: 1.2,
      segs: 8,
      strip: 2,
      twist: -0.2,
      layerShade: 1.03,
      swayScale: 0.18,
      phase: 1.5,
      zone: 0,
    },
    vol
  );

  // Soft wispy center-forehead bang (covers upper hairline cleanly, stops gracefully above eyebrows at y=144.5)
  if (!isPony) {
    addPaintedCard(
      mb,
      {
        pts: [
          { x: 5.5, y: 178.5 + bangLift * 0.5, z: 9.0 },
          { x: 3.0, y: 165.8, z: 28.8 },
          { x: -1.8, y: 153.2, z: 34.4 },
          { x: -7.5, y: 144.8, z: 33.6 },
        ],
        widthRoot: 6.8,
        widthMid: 9.2,
        widthTip: 6.8,
        cup: 0.9,
        segs: 7,
        strip: 2,
        flipU: true,
        layerShade: 1.02,
        swayScale: 0.1,
        phase: 2.1,
        zone: 0,
      },
      vol
    );
  }

  // Flattering cheek-framing painted sweeps (strictly outside cheeks |x| >= 29..34)
  for (const sgn of [-1, 1]) {
    const xOut = 32.0 + vol * 2.4;
    const tipX = style === 'curto' ? 24.5 : isPony ? 25.5 : 30.5 + vol * 2.0;
    const tipZ = style === 'curto' ? 9.5 : isPony ? 11.5 : 10.5;
    addPaintedCard(
      mb,
      {
        pts: [
          { x: sgn * (15.5 + vol * 1.2), y: 174.0 + bangLift * 0.5, z: 6.5 },
          { x: sgn * xOut, y: 151.0, z: 11.5 },
          { x: sgn * (xOut + 1.2), y: lerp(144, sideDrop, 0.52), z: 11.8 },
          { x: sgn * tipX, y: sideDrop, z: tipZ },
        ],
        widthRoot: 7.4,
        widthMid: 10.4,
        widthTip: 8.2,
        cup: 1.2,
        segs: 9,
        strip: isPony ? 3 : 2,
        flipU: sgn > 0,
        twist: sgn * -0.18,
        layerShade: 1.0,
        swayScale: isPony ? 0.42 : 0.52,
        phase: sgn > 0 ? 0.6 : 2.5,
        zone: 1,
      },
      vol
    );

    if (!isPony) {
      // Lush side-layer behind cheek lock framing the jaw & shoulders
      addPaintedCard(
        mb,
        {
          pts: [
            { x: sgn * 22.0, y: 169.0, z: -1.0 },
            { x: sgn * (34.2 + vol * 2.6), y: 141.0, z: 2.0 },
            { x: sgn * (35.8 + vol * 3.0), y: lerp(138, sideDrop - 14, 0.55), z: 1.5 },
            {
              x: sgn * (style === 'curto' ? 26.2 : 34.0 + vol * 2.6),
              y: sideDrop - (style === 'curto' ? 4 : 18),
              z: style === 'curto' ? 0.5 : 2.5,
            },
          ],
          widthRoot: 8.6,
          widthMid: 12.2,
          widthTip: 9.8,
          cup: 1.2,
          segs: 10,
          strip: 1,
          flipU: sgn < 0,
          twist: sgn * -0.14,
          layerShade: 0.96,
          swayScale: 0.62,
          phase: sgn > 0 ? 1.2 : 3.1,
          zone: 1,
        },
        vol
      );
    }
  }
}

/**
 * Wide, layered hand-painted curtain sheets for 'curto' (Chanel), 'medio', and 'longo'.
 * CRITICAL: theta spans ONLY from right temple (+0.42*PI) around the BACK (PI) to left temple (+1.58*PI)
 * so the character's face (theta = 0) stays 100% open and framed cleanly!
 */
function addPaintedCurtain(mb: MeshBuilder, style: 'curto' | 'medio' | 'longo', vol: number) {
  const tipYBase = style === 'curto' ? 94 : style === 'medio' ? 54 : 6;
  const segs = style === 'longo' ? 13 : style === 'medio' ? 10 : 8;
  const volOut = vol * 4.0;

  // Tier A: Seamless inner painted curtain sheets (strip 0 = broad cohesive painted sheet)
  // Angles sweep from +0.44*PI (right temple) through PI (back center) to +1.56*PI (left temple)
  const nInner = 11;
  for (let i = 0; i < nInner; i++) {
    const frac = i / (nInner - 1);
    const theta = lerp(0.44, 1.56, frac) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta); // <= ~0.18 at temples, -1.0 at dead back!
    const distFromBack = Math.abs(theta - Math.PI) / Math.PI; // 0 at back, 0.56 at temples
    const backFactor = smoothstep(0.62, 0.0, distFromBack);

    const rootPt = evalScalpSurface(theta, 0.14, vol);
    const midR = 34.0 + volOut * 0.78;
    const midX = sinT * midR;
    const midZ = -6.5 + cosT * (37.0 + volOut * 0.8);

    const tipR =
      style === 'curto'
        ? 26.8 + volOut * 0.5
        : style === 'medio'
        ? 36.2 + volOut * 1.0
        : 38.4 + volOut * 1.15;

    const tipX = sinT * tipR;
    const tipZ =
      -10.0 +
      cosT * (style === 'curto' ? 28.0 : style === 'medio' ? 32.5 : 34.5) -
      backFactor * (style === 'curto' ? 2.5 : 7.0);
    // Gentle curved U-hem: slightly longer at center back, tapering smoothly toward temples
    const tipY = tipYBase + (1.0 - backFactor) * (style === 'curto' ? 8 : 14);

    const pts: Vec3[] = [
      { x: rootPt.x * 0.96, y: rootPt.y - 0.8, z: rootPt.z * 0.96 },
      { x: midX, y: 132, z: midZ },
    ];
    if (style === 'longo') {
      pts.push({
        x: lerp(midX, tipX, 0.45),
        y: 84,
        z: lerp(midZ, tipZ, 0.45) - backFactor * 3.2,
      });
      pts.push({
        x: lerp(midX, tipX, 0.78) + sinT * 1.4,
        y: 42,
        z: lerp(midZ, tipZ, 0.78) - backFactor * 2.6,
      });
    } else if (style === 'medio') {
      pts.push({
        x: lerp(midX, tipX, 0.56),
        y: 90,
        z: lerp(midZ, tipZ, 0.56) - backFactor * 2.8,
      });
    }
    pts.push({ x: tipX, y: tipY, z: tipZ });

    addPaintedCard(
      mb,
      {
        pts,
        widthRoot: 13.0,
        widthMid: 17.5,
        widthTip: style === 'curto' ? 14.0 : 16.0,
        cup: 1.1,
        segs,
        strip: 0,
        flipU: i % 2 === 1,
        layerShade: 0.88,
        swayScale: style === 'curto' ? 0.35 : style === 'medio' ? 0.62 : 0.85,
        phase: i * 0.55,
        zone: 2,
      },
      vol
    );
  }

  // Tier B: Layered outer painted lock cards (strip 1 = bold sculpted painterly brushstrokes)
  // Angles sweep from +0.39*PI around BACK (PI) to +1.61*PI
  const nOuter = 13;
  for (let i = 0; i < nOuter; i++) {
    const frac = i / (nOuter - 1);
    const theta = lerp(0.39, 1.61, frac) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const distFromBack = Math.abs(theta - Math.PI) / Math.PI;
    const backFactor = smoothstep(0.64, 0.0, distFromBack);

    const rootPt = evalScalpSurface(theta, 0.08, vol);
    const upperPt = evalScalpSurface(theta, 0.38, vol);
    const flare = 2.0 + volOut * 0.85;
    const shoulderX = sinT * (35.0 + flare);
    const shoulderZ = -6.0 + cosT * (39.2 + flare);

    const lengthJitter = Math.sin(i * 2.15 + 0.4) * (style === 'curto' ? 3.2 : 5.5);
    const tipY = tipYBase - 4 + lengthJitter + (1.0 - backFactor) * (style === 'curto' ? 9 : 16);

    const tipR =
      style === 'curto'
        ? 27.5 + volOut * 0.6
        : style === 'medio'
        ? 37.0 + volOut * 1.05
        : 39.2 + volOut * 1.2;
    const tipX = sinT * tipR + Math.cos(i * 1.8) * 1.4;
    const tipZ =
      -10.0 +
      cosT * (style === 'curto' ? 29.0 : style === 'medio' ? 33.5 : 35.8) -
      backFactor * (style === 'curto' ? 2.8 : 8.5);

    const pts: Vec3[] = [
      { x: rootPt.x * 0.97, y: rootPt.y - 0.4, z: rootPt.z * 0.97 },
      { x: upperPt.x + sinT * 2.2, y: upperPt.y + 0.8, z: upperPt.z + cosT * 2.2 },
      { x: shoulderX, y: 132, z: shoulderZ },
    ];
    if (style === 'longo') {
      const wave = Math.sin(i * 1.6) * 2.2;
      pts.push({
        x: lerp(shoulderX, tipX, 0.44) + wave,
        y: 88,
        z: lerp(shoulderZ, tipZ, 0.44) - backFactor * 3.5,
      });
      pts.push({
        x: lerp(shoulderX, tipX, 0.76) - wave * 0.6,
        y: 44,
        z: lerp(shoulderZ, tipZ, 0.76) - backFactor * 2.8,
      });
    } else if (style === 'medio') {
      pts.push({
        x: lerp(shoulderX, tipX, 0.55) + sinT * 1.2,
        y: 92,
        z: lerp(shoulderZ, tipZ, 0.55) - backFactor * 3.0,
      });
    }
    pts.push({ x: tipX, y: tipY, z: tipZ });

    addPaintedCard(
      mb,
      {
        pts,
        widthRoot: 9.8,
        widthMid: 14.0,
        widthTip: style === 'curto' ? 11.4 : 12.8,
        cup: 1.2,
        segs,
        strip: 1,
        flipU: i % 2 === 0,
        twist: sinT * -0.08,
        layerShade: 1.0,
        swayScale: style === 'curto' ? 0.4 : style === 'medio' ? 0.72 : 0.94,
        phase: i * 0.72 + 0.4,
        zone: 2,
      },
      vol
    );
  }

  // Tier C: Expressive outer painted accent wisps ONLY along outer side/back silhouette
  const wispAngles = [0.46, 0.66, 0.88, 1.12, 1.34, 1.54];
  for (let i = 0; i < wispAngles.length; i++) {
    const theta = wispAngles[i] * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const distFromBack = Math.abs(theta - Math.PI) / Math.PI;
    const backFactor = smoothstep(0.62, 0.0, distFromBack);

    const rootPt = evalScalpSurface(theta, 0.16, vol);
    const flare = 4.2 + volOut * 1.15;
    const midX = sinT * (37.2 + flare);
    const midZ = -6.0 + cosT * (40.2 + flare);

    const tipY = tipYBase - 5 + (i % 2 === 0 ? 8 : -2) + (1 - backFactor) * 14;
    const tipR =
      style === 'curto'
        ? 30.8 + volOut * 0.7
        : style === 'medio'
        ? 41.8 + volOut * 1.25
        : 44.0 + volOut * 1.4;
    const tipX = sinT * tipR;
    const tipZ = -10.0 + cosT * (style === 'curto' ? 30.5 : 36.5) - backFactor * 9.0;

    addPaintedCard(
      mb,
      {
        pts: [
          { x: rootPt.x, y: rootPt.y + 0.8, z: rootPt.z },
          { x: midX, y: 130, z: midZ },
          { x: lerp(midX, tipX, 0.6), y: lerp(128, tipY, 0.58), z: lerp(midZ, tipZ, 0.6) - 1.8 },
          { x: tipX, y: tipY, z: tipZ },
        ],
        widthRoot: 6.2,
        widthMid: 8.6,
        widthTip: 7.4,
        cup: 0.75,
        segs: 9,
        strip: 3,
        flipU: i % 2 === 1,
        layerShade: 1.04,
        swayScale: style === 'curto' ? 0.5 : 0.96,
        phase: i * 1.1 + 0.8,
        zone: 2,
      },
      vol
    );
  }
}

/**
 * Painted high ponytail: sleek brushed crown + fabric hair tie + layered flowing painted ribbon cards.
 */
function addPaintedPonytail(mb: MeshBuilder, vol: number) {
  const tieCenter: Vec3 = { x: 0, y: 156.5 + vol * 1.4, z: -43.0 - vol * 1.2 };
  addHairTie(mb, tieCenter, 6.2 + vol * 0.8, 2.3);

  const tailRef: Vec3 = { x: 0, y: 138, z: -56 };

  // Layered flowing painted cards arching gracefully out of the tie
  const buildFan = (
    count: number,
    ringR: number,
    shade: number,
    strip: 0 | 1 | 3,
    widthScale: number,
    lenExtra: number
  ) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (strip === 1 ? 0.28 : 0);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const flare = 1.0 + vol * 0.32;

      const p0: Vec3 = {
        x: tieCenter.x + ca * ringR * 0.6,
        y: tieCenter.y + sa * ringR * 0.6,
        z: tieCenter.z - 1.0,
      };
      const p1: Vec3 = {
        x: tieCenter.x + ca * (10.5 + ringR) * flare,
        y: tieCenter.y + 4.5 + sa * 6.5 * flare,
        z: tieCenter.z - 15.0 - vol * 2.5,
      };
      const p2: Vec3 = {
        x: tieCenter.x + ca * (14.5 + ringR) * flare,
        y: 118 + sa * 5.0,
        z: tieCenter.z - 22.5 - vol * 3.0 + sa * 3.5,
      };
      const p3: Vec3 = {
        x: tieCenter.x + ca * (11.8 + ringR * 0.8) * flare,
        y: 74 + sa * 6.5 - lenExtra * 0.45,
        z: tieCenter.z - 23.0 + sa * 4.5,
      };
      const p4: Vec3 = {
        x: tieCenter.x + ca * (8.5 + ringR * 0.6) * flare,
        y: 36 + sa * 9.0 - lenExtra,
        z: tieCenter.z - 21.0 + sa * 6.0,
      };

      addPaintedCard(
        mb,
        {
          pts: [p0, p1, p2, p3, p4],
          widthRoot: 6.2 * widthScale,
          widthMid: 11.4 * widthScale,
          widthTip: 9.2 * widthScale,
          cup: 1.0,
          segs: 12,
          strip,
          flipU: i % 2 === 1,
          twist: ca * 0.16,
          layerShade: shade,
          swayScale: 0.92,
          phase: i * 0.78 + ringR * 0.3,
          zone: 2,
          refCenter: tailRef,
        },
        vol
      );
    }
  };

  buildFan(7, 2.2, 0.84, 0, 1.05, 0);
  buildFan(9, 4.4, 1.0, 1, 0.92, 6);
  buildFan(5, 5.2, 1.05, 3, 0.72, 10);
}

/**
 * Exact anatomical skull-hugging scalp surface for the Afro root base & hairline.
 * Measured directly against female_base_1650v (crown y=180, forehead y=154.5,
 * temples/sideburns down to y=134 in front of ears, arching behind ears to nape y=109).
 */
function evalAfroSkullBase(theta: number, phi: number): Vec3 {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);

  // Anatomical hairline profile around the entire head:
  //   front forehead (absT 0..0.55): clean open arch at y~156.5 (well above eyebrows at y~148)
  //   upper temple (absT 0.55..0.95): curves naturally behind eyebrow tail at y~147..142
  //   sideburn (absT ~1.18): dips snugly ONLY right in front of the ear (y~135) — zero bald temple!
  //   ear arch (absT ~1.58): curves snugly over/behind the ear
  //   back/nape (absT 1.9..PI): tucks cleanly down to nape y~116
  const frontMask = smoothstep(1.05, 0.20, absT);
  const sideburnDip = Math.exp(-Math.pow((absT - 1.18) / 0.22, 2));
  const earNotch = Math.exp(-Math.pow((absT - 1.56) / 0.22, 2));
  const backMask = smoothstep(1.70, 2.75, absT);

  const maxPolar =
    Math.PI *
    (0.382 * frontMask +
      0.525 * (1 - frontMask) +
      0.068 * sideburnDip -
      0.032 * earNotch +
      0.205 * backMask);
  const polar = phi * maxPolar;

  const sinP = Math.sin(polar);
  const cosP = Math.cos(polar);

  // Tightly seated ~1.1 units outside the actual skull mesh (zero bald temples, zero poke-through)
  const rx = 29.2 + Math.sin(phi * Math.PI) * 0.9;
  const ry = 37.6;
  const rzFront = 35.4;
  const rzBack = 37.8;

  // At lower nape/sideburn (phi > 0.72), hug the tapering lower skull & neck tightly
  const lowerTaper = smoothstep(0.68, 1.0, phi);
  const sideNeckPinch = 1.0 - lowerTaper * (0.05 + 0.14 * backMask);

  return {
    x: sinT * sinP * rx * sideNeckPinch,
    y: 143.6 + cosP * ry,
    z: -5.8 + cosT * sinP * (cosT >= 0 ? rzFront : rzBack * (1.0 - lowerTaper * 0.12 * backMask)),
  };
}

/**
 * Evaluates a point on the rooted 4C Afro volume growing DIRECTLY OUT OF the skull base.
 * - At phi = 1.0 (forehead, temples, sideburns, behind ears, nape): growth = 0.0 (100% rooted to skin!)
 * - Calibrated 80% smaller volume range:
 *     vol = 0%   -> tight close-cropped curly afro (+3.5..+4.5 units)
 *     vol = 50%  -> balanced natural everyday rounded afro (+10..+12 units)
 *     vol = 100% -> big full rounded afro "grande" (+18..+21 units, matching previous 0%!)
 */
function evalAfroCloud(theta: number, phi: number, vol: number): Vec3 {
  const basePt = evalAfroSkullBase(theta, phi);
  const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);

  const frontMask = smoothstep(1.10, 0.0, absT);
  const sideMask = Math.exp(-Math.pow((absT - 1.48) / 0.68, 2));
  const backMask = smoothstep(1.45, 2.75, absT);

  // Outward growth direction from skull center (0, 142, -6)
  const out = vNorm({
    x: basePt.x,
    y: (basePt.y - 139.0) * 1.06,
    z: basePt.z + 6.0,
  });

  // 100% rooted at hairline (phi = 1.0 -> 0 growth), smoothly swelling outward into a rounded afro cloud!
  const rootRamp = Math.pow(smoothstep(1.0, 0.64, phi), 0.76);
  const crownFull = 0.88 + 0.16 * smoothstep(0.55, 0.0, phi);

  // Subtle organic curly puff lobes (no geometric sphere look)
  const cloudLobe =
    1.0 +
    0.052 * Math.sin(theta * 3.0 + phi * 2.8) +
    0.040 * Math.cos(theta * 5.0 - phi * 4.2) +
    0.030 * Math.sin(theta * 7.0 + phi * 5.4);

  // 80% reduced, carefully calibrated volume: 0% tight afro .. 50% natural .. 100% big full afro
  const maxGrow = lerp(3.8, 21.0, vol);
  // Keep forehead puff slightly neater than crown/sides/back so eyes & face proportions shine
  const zoneMult =
    (1.0 - 0.30 * frontMask) * (1.0 + 0.15 * sideMask + 0.12 * backMask) * crownFull;
  const grow = maxGrow * rootRamp * zoneMult * cloudLobe;

  return {
    x: basePt.x + out.x * grow,
    y: basePt.y + out.y * grow + rootRamp * lerp(0.9, 3.8, vol),
    z: basePt.z + out.z * grow,
  };
}

/**
 * Adds a 3x3 cupped curly-brush / spray-stipple puff card mapped to one quadrant (0..3)
 * of the 512x512 Painted Afro Brush Atlas.
 */
function addAfroPuffCard(
  mb: MeshBuilder,
  center: Vec3,
  outDir: Vec3,
  radius: number,
  cup: number,
  quadrant: 0 | 1 | 2 | 3,
  rollAngle: number,
  tiltAngle: number,
  shade: number,
  halo: number,
  swayW: number,
  phase: number,
  flipU: boolean
) {
  const n = vNorm(outDir);
  const upRef: Vec3 = Math.abs(n.y) < 0.92 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const t1 = vNorm(vCross(upRef, n));
  const t2 = vNorm(vCross(n, t1));

  const cr = Math.cos(rollAngle);
  const sr = Math.sin(rollAngle);
  const uAxis: Vec3 = {
    x: t1.x * cr + t2.x * sr,
    y: t1.y * cr + t2.y * sr,
    z: t1.z * cr + t2.z * sr,
  };
  let vAxis: Vec3 = {
    x: t2.x * cr - t1.x * sr,
    y: t2.y * cr - t1.y * sr,
    z: t2.z * cr - t1.z * sr,
  };

  let cardN = n;
  if (Math.abs(tiltAngle) > 0.001) {
    const ct = Math.cos(tiltAngle);
    const st = Math.sin(tiltAngle);
    const tiltedV: Vec3 = {
      x: vAxis.x * ct + n.x * st,
      y: vAxis.y * ct + n.y * st,
      z: vAxis.z * ct + n.z * st,
    };
    const tiltedN: Vec3 = {
      x: n.x * ct - vAxis.x * st,
      y: n.y * ct - vAxis.y * st,
      z: n.z * ct - vAxis.z * st,
    };
    vAxis = tiltedV;
    cardN = tiltedN;
  }

  const qCol = quadrant % 2;
  const qRow = Math.floor(quadrant / 2);
  const pad = 0.006;
  const uMin = qCol * 0.5 + pad;
  const uMax = qCol * 0.5 + 0.5 - pad;
  const vMin = qRow * 0.5 + pad;
  const vMax = qRow * 0.5 + 0.5 - pad;

  const baseIdx = mb.rx.length;
  const grid = [-1, 0, 1];

  for (let iy = 0; iy < 3; iy++) {
    const gy = grid[iy];
    for (let ix = 0; ix < 3; ix++) {
      const gx = grid[ix];
      const r2 = gx * gx + gy * gy;
      const domeLift = (1.0 - r2 * 0.45) * cup;

      mb.rx.push(center.x + uAxis.x * gx * radius + vAxis.x * gy * radius + cardN.x * domeLift);
      mb.ry.push(center.y + uAxis.y * gx * radius + vAxis.y * gy * radius + cardN.y * domeLift);
      mb.rz.push(center.z + uAxis.z * gx * radius + vAxis.z * gy * radius + cardN.z * domeLift);

      const uf = flipU ? 1.0 - ix * 0.5 : ix * 0.5;
      const vf = iy * 0.5;
      mb.uvs.push(lerp(uMin, uMax, uf), lerp(vMin, vMax, vf));

      const edgeShade = r2 === 0 ? 1.04 : r2 === 1 ? 0.99 : 0.93;
      mb.shade.push(clamp(shade * edgeShade, 0.62, 1.12));
      mb.halo.push(halo * (r2 === 0 ? 1.0 : 0.78));
      mb.tieTag.push(0);
      mb.cardType.push(4);
      mb.swayW.push(swayW * (0.75 + 0.25 * Math.min(1, r2)));
      mb.swayPhase.push(phase);
      mb.zone.push(2);
    }
  }

  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const a = baseIdx + iy * 3 + ix;
      const b = a + 1;
      const c = a + 4;
      const d = a + 3;
      mb.faces.push({ v: [a, d, c], block: 'hair_afro_puff' });
      mb.faces.push({ v: [a, c, b], block: 'hair_afro_puff' });
    }
  }
}

/**
 * Builds a rooted, proportionate, hand-painted curly/coily Afro ("crespo enrolado com pincel/spray"):
 *   1. Seamless UV-welded Rooted Afro Core growing directly out of her skull/temples/sideburns/nape (vCardType = 3)
 *      — ZERO hollow floating gap and ZERO forehead UV seam!
 *   2. Tightly scaled curly-brush & spray-stipple puff cards (vCardType = 4) hugging the silhouette
 *   3. Delicate coiled baby-hair & temple/sideburn root curls blending hair seamlessly into the skin
 */
function addPaintedAfro(mb: MeshBuilder, vol: number) {
  const nU = 40;
  const nV = 18;
  const ringStride = nU + 1; // Duplicate seam column u=nU (uv.x=1.0) -> ZERO vertical forehead UV stripe!
  const baseIdx = mb.rx.length;

  // 1. Rooted Afro Cloud Core (vCardType = 3) with seam tucked neatly at the back (theta = PI)
  for (let v = 0; v <= nV; v++) {
    const phi = v / nV;
    for (let u = 0; u <= nU; u++) {
      const uFrac = u / nU;
      // theta = PI at u=0 and u=nU (back center); theta = 2*PI (0) at u=0.5 (front forehead center!)
      const theta = Math.PI + uFrac * Math.PI * 2;
      const pt = evalAfroCloud(theta, phi, vol);
      mb.rx.push(pt.x);
      mb.ry.push(pt.y);
      mb.rz.push(pt.z);
      mb.uvs.push(uFrac, phi);

      // Subtle rooted depth right along the hairline & nape so hair looks genuinely rooted in the scalp
      const cosT = Math.cos(theta);
      const napeAO = cosT < -0.15 ? lerp(1.0, 0.82, smoothstep(0.55, 1.0, phi)) : 1.0;
      const rootAO = lerp(1.0, 0.78, smoothstep(0.84, 1.0, phi));
      mb.shade.push(napeAO * rootAO);
      mb.halo.push(Math.exp(-Math.pow((phi - 0.30) / 0.24, 2)) * 0.72);
      mb.tieTag.push(0);
      mb.cardType.push(3);
      // Hairline stays 100% locked to skull (sway = 0); outer puff has subtle elastic bounce on motion
      mb.swayW.push(Math.pow(1.0 - smoothstep(0.62, 1.0, phi), 1.5) * (0.10 + vol * 0.14));
      mb.swayPhase.push(theta * 1.3);
      mb.zone.push(2);
    }
  }

  for (let v = 0; v < nV; v++) {
    const row0 = baseIdx + v * ringStride;
    const row1 = baseIdx + (v + 1) * ringStride;
    for (let u = 0; u < nU; u++) {
      const a = row0 + u;
      const b = row0 + u + 1;
      const c = row1 + u + 1;
      const d = row1 + u;
      if (v === 0) {
        // Fan triangles from apex without degenerate zero-area quads
        mb.faces.push({ v: [a, d, c], block: 'hair_afro_core' });
      } else {
        mb.faces.push({ v: [a, d, c], block: 'hair_afro_core' });
        mb.faces.push({ v: [a, c, b], block: 'hair_afro_core' });
      }
    }
  }

  const skullCenter: Vec3 = { x: 0, y: 143.5, z: -6.0 };
  // Proportionate curl card size: small crisp tight coils at 0%, fuller bouncy coils at 100%
  const cardScale = lerp(0.46, 0.96, vol);

  const hash01 = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  // 2. Dense Rooted Curly-Brush & Spray Puff Clusters across the entire afro surface (~92 cards)
  const nSurfPuffs = 92;
  const goldenAngle = 2.39996323;
  for (let i = 0; i < nSurfPuffs; i++) {
    const f = (i + 0.5) / nSurfPuffs;
    const phi = lerp(0.04, 0.88, Math.pow(f, 0.66));
    const theta = (i * goldenAngle) % (Math.PI * 2);
    const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);

    // Keep immediate forehead & brow hairline clean for dedicated fine baby-hair coils
    if (absT < 0.92 && phi > 0.76) continue;

    const pt = evalAfroCloud(theta, phi, vol);
    const out = vNorm(vSub(pt, skullCenter));
    const lift = (0.35 + hash01(i * 3.1) * 1.15) * cardScale;
    const center: Vec3 = {
      x: pt.x + out.x * lift,
      y: pt.y + out.y * lift,
      z: pt.z + out.z * lift,
    };

    const cardR = (9.0 + hash01(i * 5.7) * 3.5) * cardScale;
    const quad = (i % 3) as 0 | 1 | 2;
    const roll = hash01(i * 7.3) * Math.PI * 2;
    const tilt = (hash01(i * 11.1) - 0.5) * 0.32;
    const shade =
      lerp(0.92, 1.08, hash01(i * 2.9)) * (phi > 0.72 && Math.cos(theta) < -0.1 ? 0.88 : 1.0);
    const halo = Math.exp(-Math.pow((phi - 0.30) / 0.24, 2)) * 0.80;
    const sw = (1.0 - smoothstep(0.68, 0.94, phi)) * (0.14 + vol * 0.22);

    addAfroPuffCard(
      mb,
      center,
      out,
      cardR,
      1.8 * cardScale + 0.6,
      quad,
      roll,
      tilt,
      shade,
      halo,
      sw,
      i * 0.63,
      i % 2 === 1
    );
  }

  // 3. Softly-Angled Outer Curly Spray Fringe Cards (~38 cards hugging the perimeter for fuzzy coily edges!)
  const nRimFins = 38;
  for (let i = 0; i < nRimFins; i++) {
    const f = (i + 0.35) / nRimFins;
    const phi = lerp(0.10, 0.84, f);
    const theta = (i * goldenAngle * 1.37 + 0.8) % (Math.PI * 2);
    const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);
    if (absT < 0.88 && phi > 0.70) continue;

    const pt = evalAfroCloud(theta, phi, vol);
    const out = vNorm(vSub(pt, skullCenter));
    const lift = (0.30 + hash01(i * 9.1 + 40) * 0.95) * cardScale;
    const center: Vec3 = {
      x: pt.x + out.x * lift,
      y: pt.y + out.y * lift,
      z: pt.z + out.z * lift,
    };

    const cardR = (7.6 + hash01(i * 4.3 + 19) * 2.8) * cardScale;
    const quad = (i % 3 === 0 ? 3 : i % 3) as 0 | 1 | 2 | 3;
    const roll = hash01(i * 6.7 + 12) * Math.PI * 2;
    const tilt = (i % 2 === 0 ? 1 : -1) * lerp(0.36, 0.58, hash01(i * 8.3));
    const shade = lerp(0.93, 1.07, hash01(i * 3.7 + 7));
    const halo = Math.exp(-Math.pow((phi - 0.32) / 0.25, 2)) * 0.75;
    const sw = (1.0 - smoothstep(0.70, 0.94, phi)) * (0.16 + vol * 0.24);

    addAfroPuffCard(
      mb,
      center,
      out,
      cardR,
      1.5 * cardScale + 0.5,
      quad,
      roll,
      tilt,
      shade,
      halo,
      sw,
      i * 0.91 + 1.4,
      i % 2 === 0
    );
  }

  // 4. Fine Rooted Forehead, Temple & Sideburn Coily Baby-Hairs (glues hairline organically to her skin!)
  const hairlineAngles = [
    -0.46, -0.36, -0.26, -0.16, -0.06, 0.06, 0.16, 0.26, 0.36, 0.46, -0.39, 0.39,
  ];
  for (let i = 0; i < hairlineAngles.length; i++) {
    const theta = hairlineAngles[i] * Math.PI;
    const isSideburn = Math.abs(hairlineAngles[i]) > 0.34;
    const phi = isSideburn ? 0.93 : 0.91;
    const pt = evalAfroCloud(theta, phi, vol);
    const out = vNorm(vSub(pt, skullCenter));

    const center: Vec3 = {
      x: pt.x + out.x * 0.55,
      y: pt.y + (isSideburn ? 0.4 : 1.4),
      z: pt.z + out.z * 0.55,
    };

    addAfroPuffCard(
      mb,
      center,
      out,
      isSideburn ? 4.4 * (0.72 + vol * 0.32) : 3.8 * (0.72 + vol * 0.32),
      0.7,
      3, // Airy curly baby-hair & spray-mist quadrant
      hash01(i * 13.7) * Math.PI * 2,
      0.08,
      0.92, // Grounded slightly darker root value at hairline
      0.32,
      0.02,
      i * 1.1,
      i % 2 === 1
    );
  }
}

export function createHairShell(): HairShell {
  return {
    verts: [],
    faces: [],
    vNorms: new Float32Array(0),
    fNorms: new Float32Array(0),
    fCenters: new Float32Array(0),
    uvs: new Float32Array(0),
    vShade: new Float32Array(0),
    vHalo: new Float32Array(0),
    vTieTag: new Uint8Array(0),
    vCardType: new Uint8Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    topologyVersion: 0,
    _styleSig: '',
    _restX: new Float32Array(0),
    _restY: new Float32Array(0),
    _restZ: new Float32Array(0),
    _swayW: new Float32Array(0),
    _swayPhase: new Float32Array(0),
    _zone: new Uint8Array(0),
    _parentShell: null,
    _anchorIdx: [0, 0, 0, 0, 0],
    _anchorCenterRest: [0, 162, -7],
    _anchorSpanRest: 52,
    _prevHeadYaw: 0,
    _lagYaw: 0,
    _lagVel: 0,
  };
}

function rebuildHairGeometry(hair: HairShell, style: HairStyleId, volume: number) {
  const mb: MeshBuilder = {
    rx: [],
    ry: [],
    rz: [],
    uvs: [],
    shade: [],
    halo: [],
    tieTag: [],
    cardType: [],
    swayW: [],
    swayPhase: [],
    zone: [],
    faces: [],
  };

  const vol = clamp(volume, 0, 1);
  if (style === 'afro') {
    addPaintedAfro(mb, vol);
  } else {
    addScalpCap(mb, vol, style);
    addPaintedBangs(mb, style, vol);
    if (style === 'rabo') {
      addPaintedPonytail(mb, vol);
    } else {
      addPaintedCurtain(mb, style, vol);
    }
  }

  const V = mb.rx.length;
  const F = mb.faces.length;

  hair.verts = Array.from({ length: V }, (_, i) => ({
    x: mb.rx[i],
    y: mb.ry[i],
    z: mb.rz[i],
    sym: Math.abs(mb.rx[i]) < 0.25,
  }));
  hair.faces = mb.faces;
  hair.vNorms = new Float32Array(V * 3);
  hair.fNorms = new Float32Array(F * 3);
  hair.fCenters = new Float32Array(F * 3);
  hair.uvs = new Float32Array(mb.uvs);
  hair.vShade = new Float32Array(mb.shade);
  hair.vHalo = new Float32Array(mb.halo);
  hair.vTieTag = new Uint8Array(mb.tieTag);
  hair.vCardType = new Uint8Array(mb.cardType);
  hair.px = new Float32Array(V);
  hair.py = new Float32Array(V);
  hair.pz = new Float32Array(V);

  hair._restX = new Float32Array(mb.rx);
  hair._restY = new Float32Array(mb.ry);
  hair._restZ = new Float32Array(mb.rz);
  hair._swayW = new Float32Array(mb.swayW);
  hair._swayPhase = new Float32Array(mb.swayPhase);
  hair._zone = new Uint8Array(mb.zone);
  hair.topologyVersion += 1;
}

/**
 * Locates 5 rigid non-facial skull landmark vertices on `bodyShell` (above eyebrows y > 146)
 * so hair tracks head scale, headYaw, breathing, walk, sit, jump & lie with 0.00mm drift.
 */
function ensureSkullAnchors(hair: HairShell, bodyShell: MeshShell) {
  if (hair._parentShell === bodyShell) return;
  hair._parentShell = bodyShell;

  const rx = bodyShell.restX;
  const ry = bodyShell.restY;
  const rz = bodyShell.restZ;
  const V = bodyShell.verts.length;

  const findNearest = (tx: number, ty: number, tz: number): number => {
    let best = 0;
    let bestD = 1e18;
    for (let i = 0; i < V; i++) {
      if (ry[i] < 146) continue;
      const dx = rx[i] - tx;
      const dy = ry[i] - ty;
      const dz = rz[i] - tz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const iTop = findNearest(0, 180, -7);
  const iFront = findNearest(0, 168, 22);
  const iBack = findNearest(0, 162, -37);
  const iLeft = findNearest(26, 162, -8);
  const iRight = findNearest(-26, 162, -8);

  hair._anchorIdx = [iTop, iFront, iBack, iLeft, iRight];
  hair._anchorCenterRest = [
    (rx[iTop] + rx[iFront] + rx[iBack] + rx[iLeft] + rx[iRight]) / 5,
    (ry[iTop] + ry[iFront] + ry[iBack] + ry[iLeft] + ry[iRight]) / 5,
    (rz[iTop] + rz[iFront] + rz[iBack] + rz[iLeft] + rz[iRight]) / 5,
  ];
  hair._anchorSpanRest =
    Math.hypot(rx[iLeft] - rx[iRight], ry[iLeft] - ry[iRight], rz[iLeft] - rz[iRight]) || 52;
}

/**
 * Updates live painted hair cards locked to the character's head,
 * using Unified Head-Dome Transferred Normals so the hair shades as ONE cohesive
 * hand-painted illustration rather than individual clay tubes.
 */
export function updateHairPose(
  hair: HairShell,
  bodyShell: MeshShell,
  action: ActionType,
  t: number,
  headYawDeg: number,
  hairState: HairLayerState
): void {
  if (!hairState.enabled) return;

  const style = hairState.style;
  const vol = clamp(hairState.volume, 0, 1);
  const styleSig = `${style}|${vol.toFixed(2)}`;
  if (hair._styleSig !== styleSig || hair.verts.length === 0) {
    rebuildHairGeometry(hair, style, vol);
    hair._styleSig = styleSig;
  }

  ensureSkullAnchors(hair, bodyShell);

  const bVerts = bodyShell.verts;
  const [iTop, iFront, iBack, iLeft, iRight] = hair._anchorIdx;
  const vTop = bVerts[iTop];
  const vFront = bVerts[iFront];
  const vBack = bVerts[iBack];
  const vLeft = bVerts[iLeft];
  const vRight = bVerts[iRight];

  const cLiveX = (vTop.x + vFront.x + vBack.x + vLeft.x + vRight.x) / 5;
  const cLiveY = (vTop.y + vFront.y + vBack.y + vLeft.y + vRight.y) / 5;
  const cLiveZ = (vTop.z + vFront.z + vBack.z + vLeft.z + vRight.z) / 5;

  // Orthonormal live skull basis (Right = +X, Up = +Y, Forward = +Z)
  let rX = vLeft.x - vRight.x;
  let rY = vLeft.y - vRight.y;
  let rZ = vLeft.z - vRight.z;
  const liveSpan = Math.hypot(rX, rY, rZ) || hair._anchorSpanRest;
  rX /= liveSpan;
  rY /= liveSpan;
  rZ /= liveSpan;

  let fX = vFront.x - vBack.x;
  let fY = vFront.y - vBack.y;
  let fZ = vFront.z - vBack.z;
  const fLen = Math.hypot(fX, fY, fZ) || 1;
  fX /= fLen;
  fY /= fLen;
  fZ /= fLen;

  let uX = fY * rZ - fZ * rY;
  let uY = fZ * rX - fX * rZ;
  let uZ = fX * rY - fY * rX;
  const uLen = Math.hypot(uX, uY, uZ) || 1;
  uX /= uLen;
  uY /= uLen;
  uZ /= uLen;

  fX = rY * uZ - rZ * uY;
  fY = rZ * uX - rX * uZ;
  fZ = rX * uY - rY * uX;

  const headScale = clamp(liveSpan / hair._anchorSpanRest, 0.72, 1.38);
  const [cRestX, cRestY, cRestZ] = hair._anchorCenterRest;

  // Restrained head-turn spring lag (decays cleanly to 0 when head stops turning)
  const dYaw = headYawDeg - hair._prevHeadYaw;
  hair._prevHeadYaw = headYawDeg;
  hair._lagVel = hair._lagVel * 0.78 - dYaw * 0.35 - hair._lagYaw * 0.16;
  hair._lagYaw = clamp(hair._lagYaw + hair._lagVel, -14, 14);
  if (Math.abs(hair._lagYaw) < 0.01 && Math.abs(hair._lagVel) < 0.01) {
    hair._lagYaw = 0;
    hair._lagVel = 0;
  }

  const motion = clamp(hairState.motion, 0, 1);
  // On IDLE: strictly zero wind/flapping! Only responds to head-turn inertia.
  const isIdle = action === 'idle';
  const walkBounceY = action === 'walk' ? Math.abs(Math.sin(t * 5.2)) * 3.6 * motion : 0;
  const walkSwayX = action === 'walk' ? Math.sin(t * 5.2 - 0.7) * 4.0 * motion : 0;
  const jumpLiftY = action === 'jump' ? Math.sin(t * 4.2 - 0.5) * 8.0 * motion : 0;
  const jumpFlareZ = action === 'jump' ? -Math.max(0, Math.sin(t * 4.2 - 0.3)) * 6.5 * motion : 0;
  const lieBackZ = action === 'lie' ? -6.0 * motion : 0;
  const turnLagX = hair._lagYaw * 0.52 * motion;

  const V = hair.verts.length;
  const rxArr = hair._restX;
  const ryArr = hair._restY;
  const rzArr = hair._restZ;
  const swayW = hair._swayW;
  const swayPhase = hair._swayPhase;
  const zoneArr = hair._zone;
  const outVerts = hair.verts;

  for (let i = 0; i < V; i++) {
    let lx = rxArr[i];
    let ly = ryArr[i];
    let lz = rzArr[i];

    const sw = swayW[i];
    if (sw > 0.002 && motion > 0.002) {
      const ph = swayPhase[i];
      const zTag = zoneArr[i];
      const rippleX = isIdle ? 0 : Math.sin(t * 4.4 + ph) * 1.3 * motion;
      const rippleZ = isIdle ? 0 : Math.cos(t * 3.8 + ph) * 1.0 * motion;
      const zGain = zTag === 0 ? 0.22 : zTag === 1 ? 0.62 : 1.0;

      lx += (walkSwayX + turnLagX + rippleX) * sw * zGain;
      ly += (walkBounceY + jumpLiftY) * sw * zGain;
      lz += (jumpFlareZ + lieBackZ + rippleZ) * sw * zGain;
    }

    // Gentle neck & upper-back clearance envelope for lower lengths
    if (ly < 96 && lz < -8 && Math.abs(lx) < 38) {
      const backDepth = smoothstep(96, 62, ly) * smoothstep(38, 12, Math.abs(lx));
      const minBackZ = -27.5 - backDepth * 5.0;
      if (lz > minBackZ) {
        lz = lerp(lz, minBackZ, backDepth * 0.85);
      }
    }

    const dx = (lx - cRestX) * headScale;
    const dy = (ly - cRestY) * headScale;
    const dz = (lz - cRestZ) * headScale;

    const vt = outVerts[i];
    vt.x = cLiveX + rX * dx + uX * dy + fX * dz;
    vt.y = cLiveY + rY * dx + uY * dy + fY * dz;
    vt.z = cLiveZ + rZ * dx + uZ * dy + fZ * dz;
  }

  // Step 1: Compute raw geometric face & vertex normals
  const faces = hair.faces;
  const F = faces.length;
  const vNorms = hair.vNorms;
  const fNorms = hair.fNorms;
  const fCenters = hair.fCenters;
  vNorms.fill(0);

  for (let fi = 0; fi < F; fi++) {
    const fv = faces[fi].v;
    const v0 = outVerts[fv[0]];
    const v1 = outVerts[fv[1]];
    const v2 = outVerts[fv[2]];

    const ux = v1.x - v0.x;
    const uy = v1.y - v0.y;
    const uz = v1.z - v0.z;
    const wx = v2.x - v0.x;
    const wy = v2.y - v0.y;
    const wz = v2.z - v0.z;

    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const f3 = fi * 3;
    fNorms[f3] = nx;
    fNorms[f3 + 1] = ny;
    fNorms[f3 + 2] = nz;
    fCenters[f3] = (v0.x + v1.x + v2.x) / 3;
    fCenters[f3 + 1] = (v0.y + v1.y + v2.y) / 3;
    fCenters[f3 + 2] = (v0.z + v1.z + v2.z) / 3;

    for (let k = 0; k < 3; k++) {
      const k3 = fv[k] * 3;
      vNorms[k3] += nx;
      vNorms[k3 + 1] += ny;
      vNorms[k3 + 2] += nz;
    }
  }

  // Step 2: UNIFIED HEAD-DOME NORMAL TRANSFER (Arcane / Spider-Verse / 2D Illustration technique!)
  // Replaces clay-like cylindrical strand normals with a smooth shared dome normal so the entire
  // hairstyle reads as ONE cohesive hand-painted graphic mass!
  const isAfro = style === 'afro';
  const domeOffY = ((isAfro ? 145.5 + vol * 2.5 : 142.0) - cRestY) * headScale;
  const domeOffZ = ((isAfro ? -8.5 - vol * 1.5 : -7.5) - cRestZ) * headScale;
  const domeCX = cLiveX + uX * domeOffY + fX * domeOffZ;
  const domeCY = cLiveY + uY * domeOffY + fY * domeOffZ;
  const domeCZ = cLiveZ + uZ * domeOffY + fZ * domeOffZ;
  const cardType = hair.vCardType;

  for (let i = 0; i < V; i++) {
    const i3 = i * 3;
    let gnx = vNorms[i3];
    let gny = vNorms[i3 + 1];
    let gnz = vNorms[i3 + 2];
    const gl = Math.hypot(gnx, gny, gnz) || 1;
    gnx /= gl;
    gny /= gl;
    gnz /= gl;

    if (cardType[i] === 2) {
      // Hair tie keeps crisp local normal
      vNorms[i3] = gnx;
      vNorms[i3 + 1] = gny;
      vNorms[i3 + 2] = gnz;
      continue;
    }

    const vt = outVerts[i];
    // For lengths hanging below skull, gently slide dome center downward along neck axis
    const downDrop = isAfro ? 0 : Math.max(0, domeCY - vt.y) * 0.72;
    let dnx = vt.x - domeCX;
    let dny = (vt.y - (domeCY - downDrop)) * (isAfro ? 0.96 : 0.85);
    let dnz = vt.z - domeCZ;
    const dl = Math.hypot(dnx, dny, dnz) || 1;
    dnx /= dl;
    dny /= dl;
    dnz /= dl;

    // For Afro puff cards (cardType 4), use 96% unified afro-cloud normal so tilted silhouette fins
    // NEVER flash dark or light abruptly — they shade as ONE lush painted spherical cloud!
    const domeBlend =
      cardType[i] === 4 ? 0.96 : cardType[i] === 3 ? 0.94 : cardType[i] === 0 ? 0.92 : 0.84;
    let fnx = dnx * domeBlend + gnx * (1 - domeBlend);
    let fny = dny * domeBlend + gny * (1 - domeBlend);
    let fnz = dnz * domeBlend + gnz * (1 - domeBlend);
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    vNorms[i3] = fnx / fl;
    vNorms[i3 + 1] = fny / fl;
    vNorms[i3 + 2] = fnz / fl;
  }
}
