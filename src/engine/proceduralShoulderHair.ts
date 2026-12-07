import type { ProceduralHeadResult, ProceduralHeadParams } from './proceduralHeadEngine';

/**
 * Procedural Shoulder-Length Wig Engine ("Peruca Curta na Altura dos Ombros")
 *
 * Built as a true multi-strand sculpted 3D wig (NEVER a single helmet/curtain sheet,
 * ZERO spheres, ZERO round tubes — 100% diagonal-diamond / losango triangulation):
 *   - Layer 1: Conformal Scalp Glue Cap ("touca colada") that projects directly onto
 *              the live procedural cranium so it glues cleanly onto any head shape.
 *   - Layer 2: 9 Sculpted Tapered Forehead Bangs (separated layered locks with pointed tips,
 *              framing brows and parting cleanly between eyes).
 *   - Layer 3: 6 Face-Framing Side Locks curving along cheekbones, jaw, and clavicles.
 *   - Layer 4: 10 Inner Nape Under-Locks filling depth behind the neck (zero hollow cave).
 *   - Layer 5: 14 Outer Shoulder-Length Bob Canopy Locks with natural C/S curve and tapered
 *              shoulder-height tips.
 *   - Layer 6: 4 Delicate Crown & Flyaway Accent Locks.
 *
 * 3-State Adaptive Hair System:
 *   1. Estado 1 — Sem Chapéu (hatPress = 0.0):
 *      Full natural crown volume + gentle secondary sway on free tips and bangs.
 *   2. Estado 2 — Com Chapéu (hatPress = 1.0):
 *      Upper crown above the witch hat brim compresses cleanly onto the scalp glue cap
 *      with upper motion locked (zero hat clipping), shifting sway to visible lower locks.
 *   3. Estado 3 — Transição "Desamassando" (hatPress: 1.0 -> 0.0 spring):
 *      Underdamped spring-damper physics bounces the crown back up with an elastic fluff
 *      and ripples down each individual strand before settling.
 */

export type ProceduralHairColorId = 'astral' | 'castanho' | 'platina' | 'ruivo' | 'onix' | 'espresso';
export type ProceduralHairStyleId = 'shoulder' | 'urbanBob';

export interface ProceduralHairPalette {
  id: ProceduralHairColorId;
  label: string;
  swatch: string;
  rootRgb: [number, number, number];
  midRgb: [number, number, number];
  tipRgb: [number, number, number];
  highlightRgb: [number, number, number];
  shadowRgb: [number, number, number];
}

export const PROCEDURAL_HAIR_PALETTES: Record<ProceduralHairColorId, ProceduralHairPalette> = {
  astral: {
    id: 'astral',
    label: 'Lavanda Astral',
    swatch: '#9b7ede',
    rootRgb: [62, 42, 108],
    midRgb: [142, 112, 212],
    tipRgb: [218, 192, 250],
    highlightRgb: [248, 236, 255],
    shadowRgb: [38, 24, 72],
  },
  castanho: {
    id: 'castanho',
    label: 'Castanho Cobre',
    swatch: '#7c4732',
    rootRgb: [42, 22, 16],
    midRgb: [118, 66, 44],
    tipRgb: [176, 108, 74],
    highlightRgb: [228, 164, 122],
    shadowRgb: [26, 13, 9],
  },
  platina: {
    id: 'platina',
    label: 'Platina Lunar',
    swatch: '#e2e8f0',
    rootRgb: [120, 132, 156],
    midRgb: [212, 220, 236],
    tipRgb: [246, 248, 254],
    highlightRgb: [255, 255, 255],
    shadowRgb: [82, 92, 116],
  },
  ruivo: {
    id: 'ruivo',
    label: 'Ruivo Âmbar',
    swatch: '#d9532f',
    rootRgb: [94, 26, 16],
    midRgb: [200, 74, 38],
    tipRgb: [244, 138, 76],
    highlightRgb: [255, 202, 142],
    shadowRgb: [60, 15, 11],
  },
  onix: {
    id: 'onix',
    label: 'Ônix Noturno',
    swatch: '#27273a',
    rootRgb: [18, 18, 28],
    midRgb: [44, 44, 68],
    tipRgb: [82, 80, 118],
    highlightRgb: [138, 134, 184],
    shadowRgb: [10, 10, 16],
  },
  espresso: {
    id: 'espresso',
    label: 'Carvão Urbano',
    swatch: '#302c2e',
    rootRgb: [22, 20, 22],
    midRgb: [52, 48, 50],
    tipRgb: [86, 80, 82],
    highlightRgb: [148, 140, 144],
    shadowRgb: [12, 11, 13],
  },
};

export interface ProceduralHairState {
  enabled: boolean;
  color: ProceduralHairColorId;
  motionAmount: number; // 0..1 gentle breathing/sway intensity
  style?: ProceduralHairStyleId;
}

export const DEFAULT_PROCEDURAL_HAIR_STATE: ProceduralHairState = {
  enabled: true,
  color: 'astral',
  motionAmount: 0.65,
  style: 'shoulder',
};

// Scalp glue cap dimensions (lightweight conformal dome)
const CAP_COLS = 24;
const CAP_ROWS = 6;

// Individual sculpted lock dimensions (3 cross-section verts = crisp beveled chevron ridge ^)
const STRAND_CROSS = 3;
const STRAND_SEGS = 9; // 10 lengthwise rings per strand (~1,816 total tris across all 43 locks!)

interface StrandSpec {
  id: string;
  layer: 'bang' | 'side' | 'innerBack' | 'outerBack' | 'accent';
  /** Azimuth around head: 0 = center front (+Z), +PI/2 = left (+X), PI = center back (-Z), -PI/2 = right (-X) */
  rootAngle: number;
  /** End azimuth shift (allows bangs to sweep sideways and side locks to curve forward along jaw) */
  tipAngleShift: number;
  /** Starting polar distance from crown apex (0 = parting line, 0.35 = upper forehead/temple) */
  rootPolar: number;
  /** Target Y height of the sharp tapered tip */
  tipY: number;
  /** Base width of the sculpted lock at mid-body */
  width: number;
  /** Ridge thickness of the chevron cross-section */
  thickness: number;
  /** Extra radial lift above skull surface in State 1 (full volume) */
  volumeLift: number;
  /** Outward/inward curl at the tip (+ flips outward over shoulder, - curls inward toward chin/neck) */
  tipCurlOut: number;
  /** Forward/backward sweep at the tip */
  tipSweepZ: number;
  /** Mid-strand S-wave bend */
  midWave: number;
  /** Darker tint for inner under-layer strands */
  depthShade: number;
  /** Phase offset for organic asynchronous motion */
  phase: number;
  /** Motion responsiveness multiplier */
  mobility: number;
}

function buildStrandCatalog(): StrandSpec[] {
  const list: StrandSpec[] = [];

  // === LAYER 2: 9 SCULPTED FOREHEAD BANGS (individual tapered locks, zero flat bar!) ===
  // Center wispy split bang (curves softly right between brows, eyes 100% unobstructed)
  list.push({
    id: 'bang_center_wisp',
    layer: 'bang',
    rootAngle: -0.04,
    tipAngleShift: 0.06,
    rootPolar: 0.10,
    tipY: 2.0,
    width: 6.4,
    thickness: 1.15,
    volumeLift: 3.4,
    tipCurlOut: -1.6,
    tipSweepZ: 3.6,
    midWave: 0.7,
    depthShade: 0.0,
    phase: 0.4,
    mobility: 0.95,
  });

  // Inner brow bangs (Left & Right, asymmetric slight stagger for organic look)
  list.push(
    {
      id: 'bang_inner_L',
      layer: 'bang',
      rootAngle: 0.17,
      tipAngleShift: 0.05,
      rootPolar: 0.09,
      tipY: 4.5,
      width: 8.6,
      thickness: 1.25,
      volumeLift: 3.6,
      tipCurlOut: -1.4,
      tipSweepZ: 3.9,
      midWave: 0.6,
      depthShade: 0.02,
      phase: 1.1,
      mobility: 0.85,
    },
    {
      id: 'bang_inner_R',
      layer: 'bang',
      rootAngle: -0.20,
      tipAngleShift: -0.05,
      rootPolar: 0.09,
      tipY: 3.8,
      width: 8.8,
      thickness: 1.25,
      volumeLift: 3.6,
      tipCurlOut: -1.4,
      tipSweepZ: 3.9,
      midWave: -0.5,
      depthShade: 0.02,
      phase: 1.9,
      mobility: 0.85,
    }
  );

  // Outer brow sweeping curtain bangs (framing upper corners of eyes cleanly)
  list.push(
    {
      id: 'bang_outer_L',
      layer: 'bang',
      rootAngle: 0.38,
      tipAngleShift: 0.12,
      rootPolar: 0.08,
      tipY: -1.0,
      width: 9.8,
      thickness: 1.35,
      volumeLift: 3.9,
      tipCurlOut: -0.8,
      tipSweepZ: 3.2,
      midWave: 0.9,
      depthShade: 0.04,
      phase: 2.5,
      mobility: 0.9,
    },
    {
      id: 'bang_outer_R',
      layer: 'bang',
      rootAngle: -0.40,
      tipAngleShift: -0.12,
      rootPolar: 0.08,
      tipY: -1.8,
      width: 9.8,
      thickness: 1.35,
      volumeLift: 3.9,
      tipCurlOut: -0.8,
      tipSweepZ: 3.2,
      midWave: -0.9,
      depthShade: 0.04,
      phase: 3.2,
      mobility: 0.9,
    }
  );

  // Temple bridging locks (softly connecting forehead bangs into side locks)
  list.push(
    {
      id: 'bang_temple_L',
      layer: 'bang',
      rootAngle: 0.60,
      tipAngleShift: 0.10,
      rootPolar: 0.08,
      tipY: -15.0,
      width: 10.2,
      thickness: 1.5,
      volumeLift: 4.1,
      tipCurlOut: -1.5,
      tipSweepZ: 2.2,
      midWave: 0.7,
      depthShade: 0.05,
      phase: 3.8,
      mobility: 0.95,
    },
    {
      id: 'bang_temple_R',
      layer: 'bang',
      rootAngle: -0.60,
      tipAngleShift: -0.10,
      rootPolar: 0.08,
      tipY: -16.0,
      width: 10.2,
      thickness: 1.5,
      volumeLift: 4.1,
      tipCurlOut: -1.5,
      tipSweepZ: 2.2,
      midWave: -0.7,
      depthShade: 0.05,
      phase: 4.4,
      mobility: 0.95,
    }
  );

  // Two delicate overlapping front layer bangs (adds true multi-layered depth over forehead)
  list.push(
    {
      id: 'bang_over_L',
      layer: 'bang',
      rootAngle: 0.27,
      tipAngleShift: 0.07,
      rootPolar: 0.11,
      tipY: 7.5,
      width: 5.8,
      thickness: 1.05,
      volumeLift: 4.6,
      tipCurlOut: -0.6,
      tipSweepZ: 4.4,
      midWave: 0.7,
      depthShade: -0.05,
      phase: 5.1,
      mobility: 1.05,
    },
    {
      id: 'bang_over_R',
      layer: 'bang',
      rootAngle: -0.12,
      tipAngleShift: -0.06,
      rootPolar: 0.11,
      tipY: 6.8,
      width: 5.4,
      thickness: 1.05,
      volumeLift: 4.5,
      tipCurlOut: -0.6,
      tipSweepZ: 4.3,
      midWave: -0.6,
      depthShade: -0.05,
      phase: 5.8,
      mobility: 1.05,
    }
  );

  // === LAYER 3: 6 FACE-FRAMING SIDE LOCKS (curving along cheekbones, jaw & front shoulders) ===
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? 'L' : 'R';
    // Cheekbone hugger (curves gently inward toward chin!)
    list.push({
      id: `side_cheek_${tag}`,
      layer: 'side',
      rootAngle: side * 0.82,
      tipAngleShift: -side * 0.16,
      rootPolar: 0.08,
      tipY: -35.0,
      width: 9.8,
      thickness: 1.65,
      volumeLift: 4.4,
      tipCurlOut: -4.2, // C-curl hugging the jawline!
      tipSweepZ: 6.2,
      midWave: side * 1.3,
      depthShade: 0.04,
      phase: side > 0 ? 1.3 : 4.1,
      mobility: 1.15,
    });
    // Mid-jaw to collarbone lock
    list.push({
      id: `side_jaw_${tag}`,
      layer: 'side',
      rootAngle: side * 1.06,
      tipAngleShift: -side * 0.10,
      rootPolar: 0.07,
      tipY: -53.0,
      width: 11.6,
      thickness: 1.9,
      volumeLift: 4.8,
      tipCurlOut: -2.0,
      tipSweepZ: 4.8,
      midWave: side * 1.6,
      depthShade: 0.05,
      phase: side > 0 ? 2.2 : 5.0,
      mobility: 1.1,
    });
    // Outer temple to shoulder lock (flips gently over shoulder collar!)
    list.push({
      id: `side_shoulder_${tag}`,
      layer: 'side',
      rootAngle: side * 1.32,
      tipAngleShift: side * 0.04,
      rootPolar: 0.06,
      tipY: -61.0,
      width: 12.6,
      thickness: 2.1,
      volumeLift: 5.2,
      tipCurlOut: 3.2, // natural shoulder flip!
      tipSweepZ: 1.5,
      midWave: side * 1.4,
      depthShade: 0.06,
      phase: side > 0 ? 3.1 : 5.9,
      mobility: 1.05,
    });
  }

  // === LAYER 4: 10 INNER NAPE UNDER-LOCKS (eliminates hollow dark cave behind neck!) ===
  const innerCount = 10;
  for (let i = 0; i < innerCount; i++) {
    const t = i / (innerCount - 1); // 0..1 spanning right behind ear -> back center -> left behind ear
    const ang = lerp(1.52, Math.PI * 2 - 1.52, t);
    const normAng = ang > Math.PI ? ang - Math.PI * 2 : ang;
    const isCenterBack = Math.abs(Math.abs(normAng) - Math.PI) < 0.6;
    list.push({
      id: `inner_back_${i}`,
      layer: 'innerBack',
      rootAngle: normAng,
      tipAngleShift: Math.sin(i * 1.7) * 0.05,
      rootPolar: 0.22,
      tipY: -53.0 - (isCenterBack ? 5.0 : 1.5) - (i % 2) * 3.0,
      width: 13.8,
      thickness: 1.8,
      volumeLift: 2.2, // sits tucked underneath outer bob layer
      tipCurlOut: -1.5, // hugs closer to neck/trapezius
      tipSweepZ: -2.0,
      midWave: Math.sin(i * 2.1) * 1.1,
      depthShade: 0.34, // deeper interior shadow shading
      phase: i * 0.72,
      mobility: 0.65,
    });
  }

  // === LAYER 5: 14 OUTER SHOULDER-LENGTH BOB CANOPY LOCKS ===
  const outerCount = 14;
  for (let i = 0; i < outerCount; i++) {
    const t = i / (outerCount - 1);
    const ang = lerp(1.48, Math.PI * 2 - 1.48, t);
    const normAng = ang > Math.PI ? ang - Math.PI * 2 : ang;
    const distFromCenterBack = Math.abs(Math.abs(normAng) - Math.PI) / Math.PI; // 0 at center back
    const stagger = (i % 3 === 0 ? -4.2 : i % 3 === 1 ? 1.8 : -1.5);
    const curlFlip = i % 2 === 0 ? 4.4 : 1.8; // alternating playful shoulder-level flip & curl

    list.push({
      id: `outer_back_${i}`,
      layer: 'outerBack',
      rootAngle: normAng,
      tipAngleShift: Math.cos(i * 1.9) * 0.06,
      rootPolar: 0.06,
      tipY: -62.0 + distFromCenterBack * 5.0 + stagger, // right at shoulder height!
      width: 13.2 + (i % 2) * 1.8,
      thickness: 2.2,
      volumeLift: 5.0 + (1 - distFromCenterBack) * 1.4,
      tipCurlOut: curlFlip,
      tipSweepZ: -3.2 - (1 - distFromCenterBack) * 2.5,
      midWave: Math.sin(i * 1.65) * 1.6,
      depthShade: (i % 2) * 0.06,
      phase: i * 0.64 + 0.5,
      mobility: 1.0 + (i % 2) * 0.15,
    });
  }

  // === LAYER 6: 4 DELICATE CROWN & FLYAWAY ACCENT LOCKS (break silhouette & bounce on un-crumple!) ===
  list.push(
    {
      id: 'accent_crown_L',
      layer: 'accent',
      rootAngle: 1.15,
      tipAngleShift: 0.14,
      rootPolar: 0.04,
      tipY: -44.0,
      width: 6.4,
      thickness: 2.1,
      volumeLift: 7.4,
      tipCurlOut: 4.5,
      tipSweepZ: 0.5,
      midWave: 2.2,
      depthShade: -0.06,
      phase: 0.8,
      mobility: 1.35,
    },
    {
      id: 'accent_crown_R',
      layer: 'accent',
      rootAngle: -1.18,
      tipAngleShift: -0.14,
      rootPolar: 0.04,
      tipY: -46.0,
      width: 6.2,
      thickness: 2.1,
      volumeLift: 7.4,
      tipCurlOut: 4.2,
      tipSweepZ: 0.2,
      midWave: -2.2,
      depthShade: -0.06,
      phase: 2.7,
      mobility: 1.35,
    },
    {
      id: 'accent_back_L',
      layer: 'accent',
      rootAngle: 2.35,
      tipAngleShift: 0.10,
      rootPolar: 0.05,
      tipY: -54.0,
      width: 6.8,
      thickness: 2.2,
      volumeLift: 7.8,
      tipCurlOut: 6.2,
      tipSweepZ: -5.0,
      midWave: 2.4,
      depthShade: -0.05,
      phase: 4.1,
      mobility: 1.3,
    },
    {
      id: 'accent_back_R',
      layer: 'accent',
      rootAngle: -2.40,
      tipAngleShift: -0.10,
      rootPolar: 0.05,
      tipY: -52.0,
      width: 6.6,
      thickness: 2.2,
      volumeLift: 7.8,
      tipCurlOut: 5.8,
      tipSweepZ: -4.8,
      midWave: -2.4,
      depthShade: -0.05,
      phase: 5.3,
      mobility: 1.3,
    }
  );

  return list;
}

const STRAND_CATALOG = buildStrandCatalog();

export interface ProceduralHairContext {
  vertCount: number;
  triCount: number;
  strandCount: number;
  pos: Float32Array;
  restFullPos: Float32Array;
  restHatPos: Float32Array;
  norms: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  wireIndices: Uint32Array;
  // Per-vertex animation metadata (zero allocations at 60fps):
  hatCompressW: Float32Array;
  freeMotionW: Float32Array;
  hatMotionW: Float32Array;
  lockPhase: Float32Array;
  vertT: Float32Array; // 0 = root, 1 = tip
  // Spring-damper state for State 3 ("desamassando" when taking off the hat):
  hatPress: number; // 0 = no hat (full crown), 1 = hat on (pressed crown)
  hatPressVel: number;
  unfluffTimer: number;
  lastHatActive: boolean;
  simTime: number;
  normsDirty: boolean;
  movingVerts: Uint16Array;
  movingVertCount: number;
  // Reusable flat skull sample array [x0, y0, z0, ...]
  skullSamplesFlat: number[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Allocates the unified multi-strand wig BufferGeometry buffers and builds
 * 100% diagonal-diamond (losango) triangle + wireframe indices for:
 *   - Conformal scalp glue cap
 *   - All 43 sculpted 3D hair locks (each with beveled 5-pt roof cross-section & tapered point)
 */
export function createProceduralHairContext(hatInitiallyActive = true): ProceduralHairContext {
  const capVerts = CAP_COLS * CAP_ROWS;
  const vertsPerStrand = (STRAND_SEGS + 1) * STRAND_CROSS;
  const vertCount = capVerts + STRAND_CATALOG.length * vertsPerStrand;

  const idxList: number[] = [];
  const wireList: number[] = [];
  const uvs = new Float32Array(vertCount * 2);

  // 1. Scalp Glue Cap topology (closed ring around cranium, alternating diagonal diamonds)
  for (let r = 0; r < CAP_ROWS; r++) {
    const v = r / (CAP_ROWS - 1);
    for (let c = 0; c < CAP_COLS; c++) {
      const idx = r * CAP_COLS + c;
      uvs[idx * 2] = c / CAP_COLS;
      uvs[idx * 2 + 1] = v;
    }
  }
  for (let r = 0; r < CAP_ROWS - 1; r++) {
    for (let c = 0; c < CAP_COLS; c++) {
      const cn = (c + 1) % CAP_COLS;
      const a = r * CAP_COLS + c;
      const b = r * CAP_COLS + cn;
      const d = (r + 1) * CAP_COLS + c;
      const e = (r + 1) * CAP_COLS + cn;

      if ((r + c) % 2 === 0) {
        idxList.push(a, d, e, a, e, b);
        wireList.push(a, e);
      } else {
        idxList.push(a, d, b, b, d, e);
        wireList.push(b, d);
      }
      wireList.push(a, b, a, d);
      if (r === CAP_ROWS - 2) wireList.push(d, e);
    }
  }

  // 2. Sculpted Strand topologies (5-pt chevron roof cross-section, alternating diagonal diamonds)
  for (let s = 0; s < STRAND_CATALOG.length; s++) {
    const baseV = capVerts + s * vertsPerStrand;
    for (let r = 0; r <= STRAND_SEGS; r++) {
      const v = r / STRAND_SEGS;
      for (let k = 0; k < STRAND_CROSS; k++) {
        const idx = baseV + r * STRAND_CROSS + k;
        uvs[idx * 2] = k / (STRAND_CROSS - 1);
        uvs[idx * 2 + 1] = v;
      }
    }
    for (let r = 0; r < STRAND_SEGS; r++) {
      for (let k = 0; k < STRAND_CROSS - 1; k++) {
        const a = baseV + r * STRAND_CROSS + k;
        const b = baseV + r * STRAND_CROSS + (k + 1);
        const d = baseV + (r + 1) * STRAND_CROSS + k;
        const e = baseV + (r + 1) * STRAND_CROSS + (k + 1);

        // Outward-facing winding (a -> e -> d, a -> b -> e) with alternating diagonal diamonds
        if ((r + k) % 2 === 0) {
          idxList.push(a, e, d, a, b, e);
          wireList.push(a, e);
        } else {
          idxList.push(a, b, d, b, e, d);
          wireList.push(b, d);
        }
        wireList.push(a, b, a, d);
        if (k === STRAND_CROSS - 2) wireList.push(b, e);
        if (r === STRAND_SEGS - 1) wireList.push(d, e);
      }
    }
  }

  return {
    vertCount,
    triCount: idxList.length / 3,
    strandCount: STRAND_CATALOG.length,
    pos: new Float32Array(vertCount * 3),
    restFullPos: new Float32Array(vertCount * 3),
    restHatPos: new Float32Array(vertCount * 3),
    norms: new Float32Array(vertCount * 3),
    colors: new Float32Array(vertCount * 3),
    uvs,
    indices: new Uint32Array(idxList),
    wireIndices: new Uint32Array(wireList),
    hatCompressW: new Float32Array(vertCount),
    freeMotionW: new Float32Array(vertCount),
    hatMotionW: new Float32Array(vertCount),
    lockPhase: new Float32Array(vertCount),
    vertT: new Float32Array(vertCount),
    hatPress: hatInitiallyActive ? 1.0 : 0.0,
    hatPressVel: 0.0,
    unfluffTimer: 0.0,
    lastHatActive: hatInitiallyActive,
    simTime: 0.0,
    normsDirty: true,
    movingVerts: new Uint16Array(vertCount),
    movingVertCount: 0,
    skullSamplesFlat: [],
  };
}

export function recomputeHairNormals(ctx: ProceduralHairContext): void {
  const { pos, norms, indices, vertCount } = ctx;
  norms.fill(0);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const bx = pos[ib] - ax, by = pos[ib + 1] - ay, bz = pos[ib + 2] - az;
    const cx = pos[ic] - ax, cy = pos[ic + 1] - ay, cz = pos[ic + 2] - az;

    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;

    norms[ia] += nx; norms[ia + 1] += ny; norms[ia + 2] += nz;
    norms[ib] += nx; norms[ib + 1] += ny; norms[ib + 2] += nz;
    norms[ic] += nx; norms[ic + 1] += ny; norms[ic + 2] += nz;
  }

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3;
    const l = Math.hypot(norms[i3], norms[i3 + 1], norms[i3 + 2]) || 1;
    norms[i3] /= l;
    norms[i3 + 1] /= l;
    norms[i3 + 2] /= l;
  }
}

/**
 * Triggers the State 3 elastic "desamassando" spring bounce manually (e.g. from the Workbench preview button).
 */
export function triggerHairUnfluffBounce(ctx: ProceduralHairContext): void {
  ctx.hatPress = 1.0;
  ctx.lastHatActive = false;
  ctx.unfluffTimer = 1.25;
  ctx.hatPressVel = -4.2;
}

/**
 * Rebuilds State 1 (Full Wig Crown) and State 2 (Hat-Pressed Crown) rest geometries,
 * automatically gluing the scalp cap and every strand root directly onto the live skull surface!
 */
export function buildProceduralShoulderHairRest(
  ctx: ProceduralHairContext,
  headData: ProceduralHeadResult,
  params: ProceduralHeadParams,
  hairState: ProceduralHairState
): void {
  const verts = headData.rawMesh.verts;
  const faces = headData.rawMesh.faces;
  const triZones = headData.triZones;

  let crownY = 40.4;
  let headMinX = -24, headMaxX = 24;
  let headMinZ = -28, headMaxZ = 24;
  let shoulderY = -56.0, shCnt = 0;

  const skullFlat = ctx.skullSamplesFlat;
  skullFlat.length = 0;

  for (let fi = 0; fi < faces.length; fi++) {
    const z = triZones[fi];
    const f = faces[fi].v;
    if (z === 'cranium' || z === 'cheekJaw') {
      for (const vi of f) {
        const v = verts[vi];
        if (z === 'cranium') {
          if (v.y > crownY) crownY = v.y;
          if (v.x < headMinX) headMinX = v.x;
          if (v.x > headMaxX) headMaxX = v.x;
          if (v.z < headMinZ) headMinZ = v.z;
          if (v.z > headMaxZ) headMaxZ = v.z;
        }
        if (v.y >= -26) {
          skullFlat.push(v.x, v.y, v.z);
        }
      }
    } else if (z === 'shoulder') {
      for (const vi of f) {
        if (Math.abs(verts[vi].x) < 38) {
          shoulderY += verts[vi].y;
          shCnt++;
        }
      }
    }
  }
  if (shCnt > 0) shoulderY /= shCnt;

  const skullHalfW = Math.max(22.0, (headMaxX - headMinX) * 0.5);
  const skullCenterZ = (headMinZ + headMaxZ) * 0.5;
  const skullHalfD = Math.max(24.5, (headMaxZ - headMinZ) * 0.5);
  const shScale = lerp(0.88, 1.16, params.shoulderWidth);
  const shoulderDeltaY = shoulderY - (-56.0);

  // Spherical head center used to project & glue the wig onto the live skull surface
  const headOriginY = 10.0;
  const headOriginZ = skullCenterZ + 0.5;

  const querySkullSurfaceRadius = (ux: number, uy: number, uz: number, fallbackR: number): number => {
    let bestR = fallbackR;
    let found = false;
    for (let s = 0; s < skullFlat.length; s += 3) {
      const sx = skullFlat[s];
      const sy = skullFlat[s + 1] - headOriginY;
      const sz = skullFlat[s + 2] - headOriginZ;
      const sr = Math.hypot(sx, sy, sz);
      if (sr < 1e-3) continue;
      const dot = (sx * ux + sy * uy + sz * uz) / sr;
      if (dot > 0.88) {
        if (!found || sr > bestR) {
          bestR = sr;
          found = true;
        }
      }
    }
    return bestR;
  };

  // Helper: converts a point to its hat-compressed version when above the witch hat brim line
  const computeHatPressedPoint = (
    xFull: number,
    yFull: number,
    zFull: number,
    cosT: number,
    out: [number, number, number]
  ): number => {
    // Witch hat brim sits around Y = 25.5 (front) to Y = 20.0 (back)
    const hatBrimY = lerp(19.5, 25.5, (cosT + 1) * 0.5);
    const pressW = smoothstep(hatBrimY - 5.5, hatBrimY + 7.5, yFull);

    if (pressW <= 0.005) {
      out[0] = xFull;
      out[1] = yFull;
      out[2] = zFull;
      return 0;
    }

    const dx = xFull;
    const dy = yFull - headOriginY;
    const dz = zFull - headOriginZ;
    const r = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / r, uy = dy / r, uz = dz / r;

    // Hug skull glue surface tightly (+1.1u) so hair stays 100% inside the witch hat crown without clipping skull
    const skullR = querySkullSurfaceRadius(ux, uy, uz, r * 0.82);
    const targetR = Math.min(r, skullR + 1.15);
    const finalR = lerp(r, targetR, pressW * 0.94);

    out[0] = ux * finalR;
    out[1] = headOriginY + uy * finalR;
    out[2] = headOriginZ + uz * finalR;
    return pressW;
  };

  const pal = PROCEDURAL_HAIR_PALETTES[hairState.color] || PROCEDURAL_HAIR_PALETTES.astral;
  const {
    restFullPos,
    restHatPos,
    colors,
    hatCompressW,
    freeMotionW,
    hatMotionW,
    lockPhase,
    vertT,
  } = ctx;

  const tmpHat: [number, number, number] = [0, 0, 0];

  // =========================================================================
  // 1. LAYER 1 — CONFORMAL SCALP GLUE CAP ("Touca Base Colada no Crânio")
  // =========================================================================
  for (let c = 0; c < CAP_COLS; c++) {
    const u = c / CAP_COLS;
    const theta = u * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta); // +1 front forehead, -1 back nape
    const absSin = Math.abs(sinT);

    // Anatomical hairline polar angle from crown apex:
    // - Forehead hairline tucks cleanly high behind bangs (~0.32 PI)
    // - Temples arch slightly lower (~0.48 PI)
    // - Behind ears & nape sweeps smoothly to cover occiput (~0.70 PI)
    const frontW = smoothstep(-0.1, 0.85, cosT);
    const backW = smoothstep(0.2, -0.7, cosT);
    const maxPolar = lerp(
      lerp(0.49 * Math.PI, 0.70 * Math.PI, backW),
      0.32 * Math.PI,
      frontW
    );

    for (let r = 0; r < CAP_ROWS; r++) {
      const idx = r * CAP_COLS + c;
      const i3 = idx * 3;
      const v = r / (CAP_ROWS - 1);
      const polar = Math.max(0.025, v * maxPolar);

      const ux = Math.sin(polar) * sinT;
      const uy = Math.cos(polar);
      const uz = Math.sin(polar) * cosT;

      const fallbackR = lerp(29.0, 26.5, absSin);
      const skullR = querySkullSurfaceRadius(ux, uy, uz, fallbackR);
      // Slight crown volume on State 1, hugging skull tightly (+0.95u) at hairline & in State 2
      const capPadFull = 1.05 + (1 - v) * 1.45;
      const rFull = skullR + capPadFull;

      const xFull = ux * rFull;
      const yFull = headOriginY + uy * rFull;
      const zFull = headOriginZ + uz * rFull;

      restFullPos[i3] = xFull;
      restFullPos[i3 + 1] = yFull;
      restFullPos[i3 + 2] = zFull;

      const pw = computeHatPressedPoint(xFull, yFull, zFull, cosT, tmpHat);
      restHatPos[i3] = tmpHat[0];
      restHatPos[i3 + 1] = tmpHat[1];
      restHatPos[i3 + 2] = tmpHat[2];

      ctx.pos[i3] = lerp(xFull, tmpHat[0], ctx.hatPress);
      ctx.pos[i3 + 1] = lerp(yFull, tmpHat[1], ctx.hatPress);
      ctx.pos[i3 + 2] = lerp(zFull, tmpHat[2], ctx.hatPress);

      hatCompressW[idx] = pw;
      freeMotionW[idx] = 0; // Scalp glue cap never drifts off the skull!
      hatMotionW[idx] = 0;
      lockPhase[idx] = u * Math.PI * 2;
      vertT[idx] = 0;

      // Deep root shading on the wig glue cap so parted hair has authentic root depth
      const shadeT = clamp(v * 0.45, 0, 1);
      colors[i3] = lerp(pal.rootRgb[0], pal.shadowRgb[0], shadeT) / 255;
      colors[i3 + 1] = lerp(pal.rootRgb[1], pal.shadowRgb[1], shadeT) / 255;
      colors[i3 + 2] = lerp(pal.rootRgb[2], pal.shadowRgb[2], shadeT) / 255;
    }
  }

  // =========================================================================
  // 2. LAYERS 2..6 — 43 INDIVIDUALLY SCULPTED 3D HAIR LOCKS
  // =========================================================================
  const capVerts = CAP_COLS * CAP_ROWS;
  const vertsPerStrand = (STRAND_SEGS + 1) * STRAND_CROSS;

  // Cross-section profile offsets across the 3 points (beveled chevron roof ^)
  const crossU = [-1.0, 0.0, 1.0];
  const crossDepth = [-0.24, 1.0, -0.24];
  const crossShade = [0.40, 0.0, 0.40]; // dark edges, bright center ridge!

  // Reusable spine buffers for current strand
  const spX = new Float32Array(STRAND_SEGS + 1);
  const spY = new Float32Array(STRAND_SEGS + 1);
  const spZ = new Float32Array(STRAND_SEGS + 1);
  const spCos = new Float32Array(STRAND_SEGS + 1);

  for (let s = 0; s < STRAND_CATALOG.length; s++) {
    const spec = STRAND_CATALOG[s];
    const baseV = capVerts + s * vertsPerStrand;

    // Slight natural off-center crown parting at x ≈ +2.5
    const partOriginX = spec.layer === 'bang' ? 2.2 : 0.0;
    const isUrbanBob = hairState.style === 'urbanBob';
    const sideSign = spec.rootAngle >= 0 ? 1 : -1;
    const effRootAngle =
      isUrbanBob && spec.layer === 'side'
        ? spec.rootAngle + sideSign * 0.24
        : isUrbanBob && spec.layer === 'bang'
        ? spec.rootAngle * 0.85 + 0.08
        : spec.rootAngle;
    const effTipShift =
      isUrbanBob && spec.layer === 'side'
        ? sideSign * 0.22 // tuck cleanly BEHIND sculpted ears instead of crossing cheeks
        : isUrbanBob && spec.layer === 'bang'
        ? spec.tipAngleShift + 0.14
        : spec.tipAngleShift;
    const effTipCurlOut =
      isUrbanBob && (spec.layer === 'outerBack' || spec.layer === 'side')
        ? -2.8 // soft chin-hugging inward bob curl matching reference turnaround
        : spec.tipCurlOut;
    const effTipSweepZ =
      isUrbanBob && spec.layer === 'side'
        ? -2.2 // keep side locks cleanly behind ear cavity
        : spec.tipSweepZ;
    const bobLift =
      isUrbanBob
        ? spec.layer === 'outerBack'
          ? 28.0
          : spec.layer === 'innerBack'
          ? 23.0
          : spec.layer === 'side'
          ? 14.0
          : spec.layer === 'bang'
          ? 9.5 // keep forehead bangs parted cleanly above eyebrows
          : 15.0
        : 0.0;
    const targetTipY =
      spec.layer === 'outerBack' || spec.layer === 'innerBack' || spec.layer === 'side'
        ? spec.tipY + shoulderDeltaY * 0.75 + bobLift
        : spec.tipY + bobLift;

    // Step A: Build the smooth organic 3D spine curve for this individual lock
    for (let r = 0; r <= STRAND_SEGS; r++) {
      const t = r / STRAND_SEGS; // 0 = root on crown, 1 = sharp tapered tip

      // Azimuth sweeps gracefully from rootAngle to tipAngle
      const theta = effRootAngle + effTipShift * Math.pow(t, 1.35);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      spCos[r] = cosT;

      // Polar progression over upper skull dome before cascading downward to tipY
      const isBang = spec.layer === 'bang';
      let px = 0;
      let py = 0;
      let pz = 0;

      if (isBang) {
        // SINGLE C-infinity smooth forehead bang arc from crown part to pointed brow tip (ZERO step/kink!)
        const bangPolar = lerp(spec.rootPolar * Math.PI, isUrbanBob ? 0.44 * Math.PI : 0.56 * Math.PI, Math.pow(t, 0.88));
        const ux = Math.sin(bangPolar) * sinT;
        const uy = Math.cos(bangPolar);
        const uz = Math.sin(bangPolar) * cosT;

        const approxR = lerp(skullHalfW, skullHalfD, Math.abs(cosT)) + 1.5;
        const skullR = querySkullSurfaceRadius(ux, uy, uz, approxR);
        const rootBlend = smoothstep(0.0, 0.22, t);
        const browArch = Math.sin(t * Math.PI) * effTipSweepZ * 0.85;
        const tipCurveIn = Math.pow(t, 2.2) * effTipCurlOut;
        const surfR = skullR + 1.15 + spec.volumeLift * rootBlend + browArch + tipCurveIn;

        const xArc = partOriginX * (1 - rootBlend) + ux * surfR + Math.sin(t * Math.PI) * spec.midWave;
        const yArc = headOriginY + uy * surfR;
        const zArc = headOriginZ + uz * surfR;

        // Smoothly pull lower half down toward exact targetTipY without any discontinuity
        const dropBlend = Math.pow(t, 1.55);
        px = xArc;
        py = lerp(yArc, targetTipY, dropBlend * 0.62);
        pz = zArc + Math.sin(t * Math.PI * 0.85) * 1.6;
      } else {
        const domeEndT = 0.40;
        const domeT = clamp(t / domeEndT, 0, 1);
        const hangT = clamp((t - domeEndT) / (1 - domeEndT), 0, 1);
        const maxDomePolar = 0.54 * Math.PI;
        const polar = lerp(spec.rootPolar * Math.PI, maxDomePolar, Math.pow(domeT, 0.92));

        const ux = Math.sin(polar) * sinT;
        const uy = Math.cos(polar);
        const uz = Math.sin(polar) * cosT;

        const approxR = lerp(skullHalfW, skullHalfD, Math.abs(cosT)) + 1.5;
        const skullR = querySkullSurfaceRadius(ux, uy, uz, approxR);

        const rootBlend = smoothstep(0.0, 0.18, t);
        const domeSurfR = skullR + 1.05 + spec.volumeLift * rootBlend;

        const xDome = partOriginX * (1 - rootBlend) + ux * domeSurfR;
        const yDome = headOriginY + uy * domeSurfR;
        const zDome = headOriginZ + uz * domeSurfR;

        px = xDome;
        py = yDome;
        pz = zDome;

        if (hangT > 0) {
          py = lerp(yDome, targetTipY, Math.pow(hangT, 1.04));

          const baseHorizR = Math.hypot(xDome, zDome - headOriginZ);
          const shoulderPush =
            isUrbanBob
              ? Math.pow(hangT, 1.3) * 1.6 // chin-length bob flares gently around jaw, not out to shoulders
              : spec.layer === 'outerBack'
              ? Math.pow(hangT, 1.45) * (6.2 * shScale)
              : spec.layer === 'side'
              ? Math.pow(hangT, 1.5) * (2.2 * shScale)
              : 0;
          const neckHug =
            spec.layer === 'outerBack' || spec.layer === 'innerBack'
              ? -Math.sin(hangT * Math.PI) * 2.0
              : 0;
          const tipCurl = Math.pow(hangT, 1.85) * effTipCurlOut;
          const wave = Math.sin(hangT * Math.PI * 1.15) * spec.midWave;

          const targetHorizR = Math.max(12.0, baseHorizR + shoulderPush + neckHug + tipCurl);
          px = sinT * targetHorizR + cosT * wave;
          pz = headOriginZ + cosT * targetHorizR - sinT * wave + Math.pow(hangT, 1.35) * effTipSweepZ;
        }
      }

      // Final forehead/cheek safety push so no bang or cheek strand ever slices into skin
      if (py > -26.0) {
        const dxH = px;
        const dyH = py - headOriginY;
        const dzH = pz - headOriginZ;
        const rH = Math.hypot(dxH, dyH, dzH) || 1;
        const hux = dxH / rH, huy = dyH / rH, huz = dzH / rH;
        const minSkinR = querySkullSurfaceRadius(hux, huy, huz, 14.0) + (t < 0.1 ? 0.6 : 1.55);
        if (rH < minSkinR) {
          px = hux * minSkinR;
          py = headOriginY + huy * minSkinR;
          pz = headOriginZ + huz * minSkinR;
        }
      }

      spX[r] = px;
      spY[r] = py;
      spZ[r] = pz;
    }

    // Step B: Sweep the beveled 5-pt roof cross-section along the spine with smooth anime taper!
    for (let r = 0; r <= STRAND_SEGS; r++) {
      const t = r / STRAND_SEGS;
      const cx = spX[r];
      const cy = spY[r];
      const cz = spZ[r];

      // Tangent along strand
      const rPrev = Math.max(0, r - 1);
      const rNext = Math.min(STRAND_SEGS, r + 1);
      let tx = spX[rNext] - spX[rPrev];
      let ty = spY[rNext] - spY[rPrev];
      let tz = spZ[rNext] - spZ[rPrev];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      // Outward normal pointing away from head center/vertical axis
      let ox = cx;
      let oy = cy > -15 ? (cy - headOriginY) * 0.72 : 0.1;
      let oz = cz - headOriginZ;
      const oLen = Math.hypot(ox, oy, oz) || 1;
      ox /= oLen; oy /= oLen; oz /= oLen;

      // Side binormal = cross(tangent, outward)
      let bx = ty * oz - tz * oy;
      let by = tz * ox - tx * oz;
      let bz = tx * oy - ty * ox;
      const bLen = Math.hypot(bx, by, bz) || 1;
      bx /= bLen; by /= bLen; bz /= bLen;

      // Re-orthogonalize outward = cross(binormal, tangent)
      ox = by * tz - bz * ty;
      oy = bz * tx - bx * tz;
      oz = bx * ty - by * tx;
      const o2Len = Math.hypot(ox, oy, oz) || 1;
      ox /= o2Len; oy /= o2Len; oz /= o2Len;

      // Silky anime ribbon width & thickness taper:
      // - Smooth rise from crown root -> gentle full mid-ribbon -> seamless monotonic taper to fine point!
      const rootScale = lerp(0.55, 1.0, smoothstep(0.0, 0.20, t));
      const tipStart = spec.layer === 'bang' ? 0.34 : 0.48;
      const tipScale = t > tipStart ? Math.pow(1.0 - (t - tipStart) / (1.0 - tipStart), 0.72) : 1.0;
      const halfW = spec.width * 0.5 * rootScale * Math.max(0.03, tipScale);
      const thick = spec.thickness * lerp(0.35, 1.0, smoothstep(0.0, 0.20, t)) * Math.max(0.06, tipScale);

      // Motion weights for State 1 (Sem Chapéu) vs State 2 (Com Chapéu):
      const cosT = spCos[r];
      const hatBrimY = lerp(19.5, 25.5, (cosT + 1) * 0.5);
      // Below the brim, strands move freely in State 2; above the brim, pinned to 0 so zero hat clipping!
      const belowBrim = smoothstep(hatBrimY + 3.0, hatBrimY - 11.0, cy);
      const freeW = Math.pow(smoothstep(0.14, 1.0, t), 1.45) * spec.mobility;
      const hatW = belowBrim * Math.pow(smoothstep(0.25, 1.0, t), 1.25) * spec.mobility;

      for (let k = 0; k < STRAND_CROSS; k++) {
        const idx = baseV + r * STRAND_CROSS + k;
        const i3 = idx * 3;
        const uC = crossU[k];
        const dC = crossDepth[k];

        const vxFull = cx + bx * (uC * halfW) + ox * (dC * thick);
        const vyFull = cy + by * (uC * halfW) + oy * (dC * thick);
        const vzFull = cz + bz * (uC * halfW) + oz * (dC * thick);

        restFullPos[i3] = vxFull;
        restFullPos[i3 + 1] = vyFull;
        restFullPos[i3 + 2] = vzFull;

        const pw = computeHatPressedPoint(vxFull, vyFull, vzFull, cosT, tmpHat);
        // Subtle outward flare right under the hat brim where hair emerges cleanly
        const brimPuff = Math.exp(-Math.pow((cy - (hatBrimY - 5.0)) / 9.0, 2)) * 1.4 * (1 - pw);
        restHatPos[i3] = tmpHat[0] + ox * brimPuff;
        restHatPos[i3 + 1] = tmpHat[1];
        restHatPos[i3 + 2] = tmpHat[2] + oz * brimPuff;

        ctx.pos[i3] = lerp(vxFull, restHatPos[i3], ctx.hatPress);
        ctx.pos[i3 + 1] = lerp(vyFull, restHatPos[i3 + 1], ctx.hatPress);
        ctx.pos[i3 + 2] = lerp(vzFull, restHatPos[i3 + 2], ctx.hatPress);

        hatCompressW[idx] = pw;
        freeMotionW[idx] = freeW;
        hatMotionW[idx] = hatW;
        lockPhase[idx] = spec.phase + t * 1.4;
        vertT[idx] = t;

        // Painterly anime vertex shading:
        // - Deep root at crown -> rich midtone -> airy bright tips
        // - Crisp "angel ring" specular halo across upper-mid locks on the raised spine ridge
        // - Darker valley edges (`crossShade`) so EVERY lock pops out clearly from its neighbor!
        const rootDark = smoothstep(0.26, 0.0, t);
        const tipBright = smoothstep(0.58, 1.0, t);
        const ridgeCenter = 1.0 - Math.abs(uC); // 1 at spine crest, 0 at lock edges
        const angelRing =
          Math.exp(-Math.pow((cy - (20.0 + cosT * 4.0)) / 10.5, 2)) *
          (0.35 + 0.65 * ridgeCenter) *
          (spec.layer === 'innerBack' ? 0.15 : 0.72);
        const edgeOcclusion = clamp(crossShade[k] + spec.depthShade, 0, 0.72);

        let rCol = lerp(pal.midRgb[0], pal.rootRgb[0], rootDark);
        let gCol = lerp(pal.midRgb[1], pal.rootRgb[1], rootDark);
        let bCol = lerp(pal.midRgb[2], pal.rootRgb[2], rootDark);

        rCol = lerp(rCol, pal.tipRgb[0], tipBright * 0.62);
        gCol = lerp(gCol, pal.tipRgb[1], tipBright * 0.62);
        bCol = lerp(bCol, pal.tipRgb[2], tipBright * 0.62);

        rCol = lerp(rCol, pal.shadowRgb[0], edgeOcclusion);
        gCol = lerp(gCol, pal.shadowRgb[1], edgeOcclusion);
        bCol = lerp(bCol, pal.shadowRgb[2], edgeOcclusion);

        rCol = lerp(rCol, pal.highlightRgb[0], angelRing);
        gCol = lerp(gCol, pal.highlightRgb[1], angelRing);
        bCol = lerp(bCol, pal.highlightRgb[2], angelRing);

        colors[i3] = clamp(rCol / 255, 0, 1);
        colors[i3 + 1] = clamp(gCol / 255, 0, 1);
        colors[i3 + 2] = clamp(bCol / 255, 0, 1);
      }
    }
  }

  // Build compact list of vertices that actually move during secondary sway (skips crown & scalp cap!)
  let mvCnt = 0;
  for (let i = 0; i < ctx.vertCount; i++) {
    if (freeMotionW[i] > 0.002 || hatMotionW[i] > 0.002) {
      ctx.movingVerts[mvCnt++] = i;
    }
  }
  ctx.movingVertCount = mvCnt;

  recomputeHairNormals(ctx);
  ctx.normsDirty = true;
}

/**
 * Steps the 3-State Wig Animation at 60 FPS (zero heap allocations):
 *   - State 1 (Sem Chapéu): gentle localized sway on bangs, face-framing tips & shoulder locks
 *   - State 2 (Com Chapéu): crown stays compressed & still under the hat while visible lower locks sway
 *   - State 3 (Desamassando): elastic spring overshoot + strand shake ripple when hat is removed!
 */
export function stepProceduralShoulderHair(
  ctx: ProceduralHairContext,
  dt: number,
  hatActive: boolean,
  hairState: ProceduralHairState
): boolean {
  if (!hairState.enabled) return false;

  const clampedDt = Math.min(dt, 0.05);
  ctx.simTime += clampedDt;

  if (hatActive !== ctx.lastHatActive) {
    ctx.lastHatActive = hatActive;
    if (!hatActive) {
      // Hat removed -> trigger State 3 "Desamassando" elastic spring bounce!
      ctx.unfluffTimer = 1.25;
      ctx.hatPressVel = -4.2;
    } else {
      // Hat placed -> smooth compression into State 2
      ctx.unfluffTimer = 0.55;
      ctx.hatPressVel = 2.8;
    }
  }

  const targetPress = hatActive ? 1.0 : 0.0;
  const stiffness = hatActive ? 98.0 : 66.0;
  const damping = hatActive ? 14.5 : 6.4;
  const force = (targetPress - ctx.hatPress) * stiffness - ctx.hatPressVel * damping;
  ctx.hatPressVel += force * clampedDt;
  ctx.hatPress += ctx.hatPressVel * clampedDt;

  if (ctx.unfluffTimer > 0) {
    ctx.unfluffTimer = Math.max(0, ctx.unfluffTimer - clampedDt);
  }

  const springActive =
    Math.abs(ctx.hatPress - targetPress) > 0.0015 ||
    Math.abs(ctx.hatPressVel) > 0.004 ||
    ctx.unfluffTimer > 0;

  if (!springActive) {
    ctx.hatPress = targetPress;
    ctx.hatPressVel = 0;
  }

  const motionAmt = clamp(hairState.motionAmount, 0, 1);
  if (!springActive && motionAmt <= 0.005) {
    ctx.normsDirty = false;
    return false;
  }

  const pressClamped = clamp(ctx.hatPress, -0.26, 1.06);
  const effectivePress = clamp(pressClamped, 0, 1);
  const unfluffOvershoot = Math.max(0, -pressClamped);
  const unfluffWave =
    ctx.unfluffTimer > 0
      ? Math.sin(ctx.unfluffTimer * 19.0) * Math.min(1, ctx.unfluffTimer * 1.35) * 0.52
      : 0;

  const {
    vertCount,
    pos,
    restFullPos,
    restHatPos,
    hatCompressW,
    freeMotionW,
    hatMotionW,
    lockPhase,
    vertT,
    simTime,
    movingVerts,
    movingVertCount,
  } = ctx;

  if (!springActive) {
    // FAST PATH (steady State 1 or State 2): ONLY update the lower swaying tip vertices, skip normal rebuild!
    const baseSrc = effectivePress > 0.5 ? restHatPos : restFullPos;
    const motionArr = effectivePress > 0.5 ? hatMotionW : freeMotionW;
    for (let m = 0; m < movingVertCount; m++) {
      const idx = movingVerts[m];
      const mW = motionArr[idx] * motionAmt;
      const i3 = idx * 3;
      const bx = baseSrc[i3];
      const by = baseSrc[i3 + 1];
      const bz = baseSrc[i3 + 2];
      if (mW <= 1e-4) {
        pos[i3] = bx;
        pos[i3 + 1] = by;
        pos[i3 + 2] = bz;
        continue;
      }
      const ph = lockPhase[idx];
      const t = vertT[idx];
      const swayX = (Math.sin(simTime * 2.15 + ph) * 0.92 + Math.cos(simTime * 3.5 + ph * 1.25) * 0.38) * mW;
      const liftY = (Math.sin(simTime * 1.85 + ph * 0.7) * 0.55 + Math.cos(simTime * 2.9 - t * 2.2) * 0.28) * mW;
      const swayZ = (Math.cos(simTime * 2.3 + ph * 0.85) * 0.96 + Math.sin(simTime * 3.6 - ph * 0.5) * 0.34) * mW;
      const radialOut = Math.max(0, Math.sin(simTime * 1.9 + ph * 0.5)) * 0.65 * mW;
      const radLen = Math.hypot(bx, bz) || 1;

      pos[i3] = bx + swayX + (bx / radLen) * radialOut;
      pos[i3 + 1] = by + liftY;
      pos[i3 + 2] = bz + swayZ + (bz / radLen) * radialOut;
    }
    ctx.normsDirty = false;
    return true;
  }

  // TRANSITION PATH (State 1 <-> State 2 <-> State 3 "Desamassando"): full blend + normal recompute
  for (let idx = 0; idx < vertCount; idx++) {
    const i3 = idx * 3;
    const fx = restFullPos[i3];
    const fy = restFullPos[i3 + 1];
    const fz = restFullPos[i3 + 2];

    const hx = restHatPos[i3];
    const hy = restHatPos[i3 + 1];
    const hz = restHatPos[i3 + 2];

    let bx = lerp(fx, hx, effectivePress);
    let by = lerp(fy, hy, effectivePress);
    let bz = lerp(fz, hz, effectivePress);

    const t = vertT[idx];

    if (unfluffOvershoot > 0 || Math.abs(unfluffWave) > 1e-4) {
      const compW = hatCompressW[idx];
      const tipW = smoothstep(0.18, 1.0, t);
      const dx = fx - hx;
      const dy = fy - hy;
      const dz = fz - hz;
      const ripple = Math.sin(simTime * 16.5 - t * 4.4 + lockPhase[idx] * 0.6) * unfluffWave;

      bx += dx * unfluffOvershoot * 1.25 + (bx >= 0 ? 1 : -1) * ripple * 2.8 * tipW;
      by += dy * unfluffOvershoot * 1.35 + Math.abs(ripple) * 1.6 * compW;
      bz += dz * unfluffOvershoot * 1.20 + ripple * 2.0 * tipW;
    }

    const mW = lerp(freeMotionW[idx], hatMotionW[idx], effectivePress) * motionAmt;
    if (mW > 1e-4) {
      const ph = lockPhase[idx];
      const swayX = (Math.sin(simTime * 2.15 + ph) * 0.92 + Math.cos(simTime * 3.5 + ph * 1.25) * 0.38) * mW;
      const liftY = (Math.sin(simTime * 1.85 + ph * 0.7) * 0.55 + Math.cos(simTime * 2.9 - t * 2.2) * 0.28) * mW;
      const swayZ = (Math.cos(simTime * 2.3 + ph * 0.85) * 0.96 + Math.sin(simTime * 3.6 - ph * 0.5) * 0.34) * mW;
      const radialOut = Math.max(0, Math.sin(simTime * 1.9 + ph * 0.5)) * 0.65 * mW;
      const radLen = Math.hypot(bx, bz) || 1;

      bx += swayX + (bx / radLen) * radialOut;
      by += liftY;
      bz += swayZ + (bz / radLen) * radialOut;
    }

    pos[i3] = bx;
    pos[i3 + 1] = by;
    pos[i3 + 2] = bz;
  }

  recomputeHairNormals(ctx);
  ctx.normsDirty = true;
  return true;
}
