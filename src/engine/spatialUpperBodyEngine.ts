/**
 * Spatial Upper Body, Articulated Arms & 5-Finger Hand Engine (Step 7)
 * =====================================================================
 * Continues the remeshed flat-triangle neck seam seamlessly through:
 *  - Clavicles, trapezius, functional glenohumeral shoulders (lat expansion + clavicle compression)
 *  - Sculpted anatomical female torso: independently separated adjustable breasts
 *    (starting at true lateral chest height), tapering feminine hourglass waist,
 *    and broad economical triangles on the back/less-visible zones
 *  - Curved articulated upper arms, elbow joint-break rings (olecranon + cubital fold),
 *    visibly shorter curved forearms with progressive pronation/supination twist
 *  - Sculpted 5-finger hands with knuckle cores ("miolos") for clean fist & Joinha (thumbs-up)
 *    articulation AND explicit U-shaped concave nail cavities with recessed curved nail plates.
 *
 * ZERO primitive cylinders/spheres/cones/stacked-rings shortcuts.
 * 100% unsmoothed flat-shaded triangles preserving visible facet artistry.
 */

import {
  buildSpatialLowerBodyGeometry,
  type LegSkeletonMeta,
} from './spatialLowerBodyBuilder';

export type { LegSkeletonMeta };

export type BodyVec3 = [number, number, number];

export type SpatialBodyPresetId = 'apose' | 'raise' | 'joinha' | 'fist' | 'stride';

export interface SpatialBodyPoseState {
  preset: SpatialBodyPresetId | 'custom';
  /** 0 = relaxed A-pose, 1 = arms raised overhead (lat expansion + clavicle compression) */
  armRaise: number;
  /** 0 = relaxed slight curve, 1 = ~120° elbow flexion */
  elbowFlex: number;
  /** -1..+1 forearm pronation/supination distributed progressively from elbow to wrist */
  forearmTwist: number;
  /** 0 = open relaxed hand, 1 = 4-finger curl around knuckle cores */
  fingerCurl: number;
  /** -1 = tucked fist thumb, 0 = relaxed, +1 = proud upright Joinha thumb */
  thumbPose: number;
  /** 0..1 proportional separated bust morph (default 0.48) */
  bustSize: number;
  /** 0..1 feminine hourglass waist morph (default 0.55) */
  waistTaper: number;
  /** 0..1 proportional feminine hip morph — scales front/back AND lateral width together (default 0.52) */
  hipSize: number;
  /** 0..1 lifted glute fullness following lumbar S-curve (default 0.56) */
  gluteLift: number;
  /** 0..1 symmetric or lead-leg knee flexion */
  kneeFlex: number;
  /** -1..+1 natural feminine stride (alternates hip flexion & knee bend) */
  legStride: number;
  /** 'both' = symmetric, 'R' = right-arm gesture (Joinha) while left arm relaxes */
  activeArm: 'both' | 'R';
}

export const DEFAULT_SPATIAL_BODY_POSE: SpatialBodyPoseState = {
  preset: 'apose',
  armRaise: 0.0,
  elbowFlex: 0.06,
  forearmTwist: 0.0,
  fingerCurl: 0.12,
  thumbPose: 0.08,
  bustSize: 0.48,
  waistTaper: 0.55,
  hipSize: 0.52,
  gluteLift: 0.56,
  kneeFlex: 0.0,
  legStride: 0.0,
  activeArm: 'both',
};

export const SPATIAL_BODY_PRESETS: Record<
  SpatialBodyPresetId,
  Omit<SpatialBodyPoseState, 'preset' | 'bustSize' | 'waistTaper' | 'hipSize' | 'gluteLift'>
> = {
  apose: {
    armRaise: 0.0,
    elbowFlex: 0.05,
    forearmTwist: 0.0,
    fingerCurl: 0.12,
    thumbPose: 0.08,
    kneeFlex: 0.0,
    legStride: 0.0,
    activeArm: 'both',
  },
  raise: {
    armRaise: 0.92,
    elbowFlex: 0.14,
    forearmTwist: 0.1,
    fingerCurl: 0.16,
    thumbPose: 0.12,
    kneeFlex: 0.04,
    legStride: 0.0,
    activeArm: 'both',
  },
  joinha: {
    armRaise: 0.12,
    elbowFlex: 0.88,
    forearmTwist: 0.28,
    fingerCurl: 0.96,
    thumbPose: 1.0,
    kneeFlex: 0.04,
    legStride: 0.08,
    activeArm: 'R',
  },
  fist: {
    armRaise: 0.1,
    elbowFlex: 0.58,
    forearmTwist: 0.22,
    fingerCurl: 1.0,
    thumbPose: -0.92,
    kneeFlex: 0.12,
    legStride: 0.0,
    activeArm: 'both',
  },
  stride: {
    armRaise: 0.06,
    elbowFlex: 0.24,
    forearmTwist: 0.05,
    fingerCurl: 0.2,
    thumbPose: 0.1,
    kneeFlex: 0.34,
    legStride: 0.68,
    activeArm: 'both',
  },
};

export interface NeckSeamHalfRing {
  throatBase: BodyVec3;
  scmBot: BodyVec3;
  neckBase: BodyVec3;
  neckBackBaseSide: BodyVec3;
  neckBackBaseMid: BodyVec3;
}

export interface FingerJointPivots {
  /** MCP (or CMC for thumb) pivot in rest world space */
  p0: BodyVec3;
  /** PIP (or MCP for thumb) pivot in rest world space */
  p1: BodyVec3;
  /** DIP (or IP for thumb) pivot in rest world space */
  p2: BodyVec3;
  /** Local flexion curl axis (unit vector: curling positive wraps fingertip toward palm!) */
  curlAxis: BodyVec3;
  /** Thumb opposition/lift axis (used for thumb abduction/Joinha lift) */
  splayAxis: BodyVec3;
}

export interface ArmSkeletonMeta {
  side: 1 | -1;
  shoulderPivot: BodyVec3;
  elbowPivot: BodyVec3;
  wristPivot: BodyVec3;
  /** Unit axis along curved forearm (elbow -> wrist) for progressive pronation/supination twist */
  forearmAxis: BodyVec3;
  /** Unit axis for natural anterior elbow flexion */
  elbowAxis: BodyVec3;
  /** Unit axis for lateral arm raise (abduction) */
  raiseAxis: BodyVec3;
  /** Unit axis for forward arm reach (flexion, used in Joinha) */
  reachAxis: BodyVec3;
  /** 5 fingers: 0=Thumb, 1=Index, 2=Middle, 3=Ring, 4=Pinky */
  fingers: FingerJointPivots[];
}

export interface SpatialBodyRigMeta {
  armR: ArmSkeletonMeta;
  armL: ArmSkeletonMeta;
  legR: LegSkeletonMeta;
  legL: LegSkeletonMeta;
  /** Independent breast morph centers (cleanly separated across sternum!) */
  bustCenterR: BodyVec3;
  bustCenterL: BodyVec3;
  waistCenter: BodyVec3;
  hipCenter: BodyVec3;
  gluteCenterR: BodyVec3;
  gluteCenterL: BodyVec3;
  /** Per-vertex deformation buffers (length = triCount * 3) */
  bodyZone: Uint8Array; // 0=head/neck, 1=torso/pelvis, 2=arm/forearm, 3=hand/palm, 4..8=finger 0..4, 9=leg, 10=foot
  bodySide: Int8Array; // -1, 0, +1
  bustW: Float32Array;
  waistW: Float32Array;
  hipW: Float32Array;
  gluteW: Float32Array;
  legHipW: Float32Array;
  legKneeW: Float32Array;
  legAnkleW: Float32Array;
  legToeW: Float32Array;
  clavCompressW: Float32Array;
  latExpandW: Float32Array;
  shoulderW: Float32Array;
  elbowW: Float32Array;
  forearmT: Float32Array; // 0 at elbow -> 1 at wrist & hand (progressive twist!)
  fingerMcpW: Float32Array;
  fingerPipW: Float32Array;
  fingerDipW: Float32Array;
  /** Fast list of triangle indices belonging to full body / arms / hands / legs / feet */
  bodyTriIndices: Uint32Array;
  /** Compact welded-node graph for zero-GC elastic shoulder/axilla skin relaxation */
  elasticNodeCount: number;
  elasticVertToNode: Int32Array; // length = vCount, -1 if not in elastic shoulder/axilla band
  elasticNodeWeight: Float32Array; // length = elasticNodeCount (0 at boundary, peaks in shoulder/axilla fold)
  elasticNodeSide: Int8Array; // length = elasticNodeCount (-1 or +1)
  elasticNodeNbrOffsets: Uint32Array; // CSR offsets (length = elasticNodeCount + 1)
  elasticNodeNbrs: Uint32Array; // CSR neighbor node indices
  /** Reusable zero-GC scratch arrays for elastic relaxation */
  elasticPosX: Float32Array;
  elasticPosY: Float32Array;
  elasticPosZ: Float32Array;
  elasticTmpX: Float32Array;
  elasticTmpY: Float32Array;
  elasticTmpZ: Float32Array;
}

/** Vertex paint + anatomical tag emitted by full-body builder */
export interface UpperBodyTriInput {
  a: BodyVec3;
  b: BodyVec3;
  c: BodyVec3;
  hex: string;
  rgb: [number, number, number];
  /** 7 = torso/shoulders/arms/pelvis/legs (remeshed smoothly), 8 = sculpted hands & U-nails, 9 = sculpted feet & 5 toes */
  part: 7 | 8 | 9;
  sideSign: -1 | 0 | 1;
  isNail?: boolean;
  isJointCrease?: boolean;
  isHemCap?: boolean;
  /** Explicit finger index (0..4) for hand/finger triangles so rig baking is exact even when curled */
  fingerId?: number;
  /** Explicit normalized parameter along finger (0=base..1=tip) for knuckle-core weights */
  fingerU?: [number, number, number];
}

export interface UpperBodySkinPalette {
  lit: [number, number, number];
  base: [number, number, number];
  warm: [number, number, number];
  shadow: [number, number, number];
  deepShadow: [number, number, number];
  knuckleRosy: [number, number, number];
  nailPlate: [number, number, number];
  nailHighlight: [number, number, number];
  nailCuticle: [number, number, number];
  hemCap: [number, number, number];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function sub3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale3(a: BodyVec3, s: number): BodyVec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function cross3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: BodyVec3, b: BodyVec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(a: BodyVec3): BodyVec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function srgbHexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  const conv = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [conv(((n >> 16) & 255) / 255), conv(((n >> 8) & 255) / 255), conv((n & 255) / 255)];
}

export function createBodySkinPalette(neckBaseLinear?: [number, number, number]): UpperBodySkinPalette {
  const baseDefault = srgbHexToLinear('#e8c7b5');
  const base: [number, number, number] = neckBaseLinear
    ? [
        lerp(baseDefault[0], neckBaseLinear[0], 0.72),
        lerp(baseDefault[1], neckBaseLinear[1], 0.72),
        lerp(baseDefault[2], neckBaseLinear[2], 0.72),
      ]
    : baseDefault;
  const mul = (c: [number, number, number], kr: number, kg: number, kb: number): [number, number, number] => [
    clamp(c[0] * kr, 0, 1),
    clamp(c[1] * kg, 0, 1),
    clamp(c[2] * kb, 0, 1),
  ];
  return {
    lit: mul(base, 1.12, 1.11, 1.1),
    base,
    warm: mul(base, 0.92, 0.87, 0.84),
    shadow: mul(base, 0.79, 0.72, 0.69),
    deepShadow: mul(base, 0.64, 0.56, 0.54),
    knuckleRosy: mul(base, 0.95, 0.82, 0.80),
    nailPlate: srgbHexToLinear('#f3d9d2'),
    nailHighlight: srgbHexToLinear('#fdf2ef'),
    nailCuticle: mul(base, 0.68, 0.55, 0.53),
    hemCap: srgbHexToLinear('#2d3340'),
  };
}

/**
 * Evaluates anatomically rich flat-triangle shading for upper body skin & hands
 * (matches the portrait's warm painted flat-triangle style with zero seams at the neck!).
 */
export function shadeUpperBodyTriColor(
  a: BodyVec3,
  b: BodyVec3,
  c: BodyVec3,
  nx: number,
  ny: number,
  nz: number,
  pal: UpperBodySkinPalette,
  fallbackRgb: [number, number, number],
  part: number,
  isNail?: boolean,
  isHemCap?: boolean
): [number, number, number] {
  if (isHemCap) return pal.hemCap;
  if (isNail) {
    // Soft pearl-rose nail plate highlight facing up/front vs cuticle recess shadow
    const sheen = clamp(ny * 0.4 + nz * 0.6, 0, 1);
    return mixRgb(pal.nailPlate, pal.nailHighlight, sheen * 0.45);
  }
  const cx = (a[0] + b[0] + c[0]) / 3;
  const cy = (a[1] + b[1] + c[1]) / 3;
  const cz = (a[2] + b[2] + c[2]) / 3;
  const ax = Math.abs(cx);

  // Subtle warm directional studio key from upper-front-left (matching face portrait lighting!)
  const key = clamp(nx * -0.18 + ny * 0.42 + nz * 0.78, -1, 1);
  let col =
    key > 0.35
      ? mixRgb(pal.base, pal.lit, clamp((key - 0.35) / 0.6, 0, 1))
      : key > -0.1
        ? mixRgb(pal.warm, pal.base, clamp((key + 0.1) / 0.45, 0, 1))
        : mixRgb(pal.shadow, pal.warm, clamp((key + 0.75) / 0.65, 0, 1));

  if (part === 7) {
    // Anatomical shading cues on torso & arms (soft painterly form without harsh noise!)
    // 1. Clavicle hollow & suprasternal notch
    if (cy > -128 && cy < -96 && ax < 62 && cz > 10) {
      const clavDip = Math.exp(-Math.pow((cy + 109) / 8, 2)) * clamp(1 - ax / 68, 0, 1);
      if (ny < 0.25) col = mixRgb(col, pal.shadow, clavDip * 0.38);
      else col = mixRgb(col, pal.lit, clavDip * 0.28);
    }
    // 2. Separated cleavage valley along sternum + soft inframammary underbust crease + lateral breast contour!
    if (cy < -138 && cy > -218 && cz > 14) {
      const sternumValley = Math.exp(-Math.pow(ax / 16, 2)) * Math.exp(-Math.pow((cy + 178) / 26, 2));
      col = mixRgb(col, pal.shadow, sternumValley * 0.56);
      const underBust =
        Math.exp(-Math.pow((cy + 199) / 10.5, 2)) *
        smoothstep(12, 24, ax) *
        (1 - smoothstep(58, 72, ax));
      const underFactor = clamp((0.35 - ny) / 0.75, 0, 1);
      col = mixRgb(col, pal.deepShadow, underBust * underFactor * 0.68);
      // Lateral outer breast contour shading so front view reads with full 3D rounded spheres
      const outerBreastContour =
        Math.exp(-Math.pow((ax - 62) / 12, 2)) *
        Math.exp(-Math.pow((cy + 178) / 22, 2));
      col = mixRgb(col, pal.warm, outerBreastContour * 0.42);
      // Subtle highlight on upper breast slope
      const upperBustLit =
        Math.exp(-Math.pow((cy + 160) / 18, 2)) *
        smoothstep(18, 34, ax) *
        (1 - smoothstep(54, 68, ax)) *
        clamp(ny * 0.5 + nz * 0.5, 0, 1);
      col = mixRgb(col, pal.lit, upperBustLit * 0.36);
    }
    // 2B. Soft abdominal linea alba, navel & waist-flank contour so front torso has rich feminine 3D definition
    if (cy <= -208 && cy > -330 && cz > -5) {
      const flankShade =
        smoothstep(34, 58, ax) *
        Math.exp(-Math.pow((cy + 266) / 38, 2));
      col = mixRgb(col, pal.warm, flankShade * 0.45);
      const navelShadow =
        Math.exp(-Math.pow(ax / 6.5, 2)) *
        Math.exp(-Math.pow((cy + 272) / 6.5, 2));
      col = mixRgb(col, pal.shadow, navelShadow * 0.46);
    }
    // 3. Armpit / axilla recess shadow
    if (cy < -126 && cy > -168 && ax > 62 && ax < 96) {
      const axilla = Math.exp(-Math.pow((cy + 151) / 14, 2)) * Math.exp(-Math.pow((ax - 78) / 14, 2));
      col = mixRgb(col, pal.deepShadow, axilla * 0.36);
    }
    // 4. Posterior spinal furrow & lumbar hollow -> subtle natal cleft shadow!
    if (cz < -34 && ax < 16 && cy < -118 && cy > -400) {
      const spine = Math.exp(-Math.pow(ax / 11, 2));
      const cleftBoost = cy < -305 ? 0.30 : 0.34;
      col = mixRgb(col, pal.shadow, spine * cleftBoost);
    }
    // 5. Lifted glute dome highlight + crisp infragluteal fold underside shadow!
    if (cy < -300 && cy > -414 && cz < -30 && ax < 78) {
      const upperGlute =
        Math.exp(-Math.pow((cy + 332) / 24, 2)) *
        smoothstep(10, 26, ax) *
        (1 - smoothstep(56, 76, ax)) *
        clamp(ny * 0.55 - nz * 0.45, 0, 1);
      col = mixRgb(col, pal.lit, upperGlute * 0.28);
      const infraCrease =
        Math.exp(-Math.pow((cy + 392) / 11, 2)) *
        smoothstep(8, 22, ax) *
        (1 - smoothstep(54, 72, ax));
      if (ny < 0.08) {
        col = mixRgb(col, pal.deepShadow, infraCrease * 0.52);
      }
    }
    // 6. Anterior knee patella highlight & popliteal hollow behind knee!
    if (cy < -395 && cy > -845 && ax < 96) {
      const patellaLit =
        Math.exp(-Math.pow((cy + 616) / 20, 2)) *
        Math.exp(-Math.pow((ax - 36) / 16, 2)) *
        clamp(nz, 0, 1);
      col = mixRgb(col, pal.lit, patellaLit * 0.26);
      if (cz < -10) {
        const popliteal =
          Math.exp(-Math.pow((cy + 618) / 18, 2)) *
          Math.exp(-Math.pow((ax - 36) / 18, 2));
        col = mixRgb(col, pal.shadow, popliteal * 0.34);
      }
    }
    // 7. Smooth transition to neck base (blend slightly toward pal.base near Y > -106)
    if (cy > -110) {
      const neckFade = smoothstep(-110, -94, cy);
      col = mixRgb(col, pal.base, neckFade * 0.35);
    }
  } else if (part === 8 || part === 9) {
    // Hands, fingers, feet & 5 toes: preserve explicit cuticle / crease / sole cues while blending warm rosy highlights!
    return mixRgb(fallbackRgb, col, 0.55);
  }

  return col;
}

/**
 * Helper to emit properly wound flat triangles (outward normal verified against hint).
 */
function createBodyTriCollector(pal: UpperBodySkinPalette) {
  const tris: UpperBodyTriInput[] = [];

  const emitTri = (
    a: BodyVec3,
    b: BodyVec3,
    c: BodyVec3,
    rgb: [number, number, number],
    hex: string,
    part: 7 | 8 | 9,
    sideSign: -1 | 0 | 1,
    outHint?: BodyVec3,
    extra?: Partial<UpperBodyTriInput>
  ) => {
    let va = a;
    let vb = b;
    let vc = c;
    const e1 = sub3(vb, va);
    const e2 = sub3(vc, va);
    const n = cross3(e1, e2);
    if (Math.hypot(n[0], n[1], n[2]) < 1e-5) return;
    if (outHint && dot3(n, outHint) < 0) {
      vb = c;
      vc = b;
    }
    tris.push({
      a: [va[0], va[1], va[2]],
      b: [vb[0], vb[1], vb[2]],
      c: [vc[0], vc[1], vc[2]],
      hex,
      rgb,
      part,
      sideSign,
      ...extra,
    });
  };

  const emitQuad = (
    a: BodyVec3,
    b: BodyVec3,
    c: BodyVec3,
    d: BodyVec3,
    rgb: [number, number, number],
    hex: string,
    part: 7 | 8 | 9,
    sideSign: -1 | 0 | 1,
    diagAC = true,
    outHint?: BodyVec3,
    extra?: Partial<UpperBodyTriInput>
  ) => {
    if (diagAC) {
      emitTri(a, b, c, rgb, hex, part, sideSign, outHint, extra);
      emitTri(a, c, d, rgb, hex, part, sideSign, outHint, extra);
    } else {
      emitTri(a, b, d, rgb, hex, part, sideSign, outHint, extra);
      emitTri(b, c, d, rgb, hex, part, sideSign, outHint, extra);
    }
  };

  return { tris, emitTri, emitQuad, pal };
}

/**
 * Builds ONE sculpted 5-finger hand welded directly to `wristRing` (8 vertices around the oval wrist),
 * complete with:
 *  - Sculpted palm (dorsal metacarpal arch, concave volar palm, thenar & hypothenar pads)
 *  - 5 anatomical fingers (opposable Thumb + Index, Middle, Ring, Pinky)
 *  - Dedicated 3-ring knuckle cores ("miolos") at MCP, PIP, DIP for unbroken curling & Joinha!
 *  - Explicit U-shaped concave nail cavities + recessed curved nail plates on all 5 fingertips!
 */
function buildSculptedHand(
  side: 1 | -1,
  wristRing: BodyVec3[], // 8 pts: 0=dorsalMid, 1=dorsalRad, 2=radial(thumb), 3=palmarRad, 4=palmarMid, 5=palmarUln, 6=ulnar(pinky), 7=dorsalUln
  wristCenter: BodyVec3,
  forearmAxis: BodyVec3, // unit vector pointing from elbow -> wrist (distal)
  col: ReturnType<typeof createBodyTriCollector>,
  pal: UpperBodySkinPalette
): FingerJointPivots[] {
  // Local orthonormal hand frame:
  //  - dirDown: distal direction along palm (elbow -> wrist -> fingertips)
  //  - dirPalm: inward palmar normal (pointing toward body midline & slightly anterior)
  //  - dirThumb: radial direction pointing anteriorly (+Z) in natural A-pose (palms face inward toward thighs!)
  const dirDown = norm3(forearmAxis);
  const rawThumb: BodyVec3 = [0, -0.08, 1.0]; // thumb faces forward (+Z) in natural anatomical A-pose!
  const dirPalm = norm3(
    side === 1 ? cross3(rawThumb, dirDown) : cross3(dirDown, rawThumb)
  );
  // Make sure dirPalm points medially (-sgn in X) so palm naturally faces the body!
  const palmDir: BodyVec3 = dirPalm[0] * side > 0 ? scale3(dirPalm, -1) : dirPalm;
  // Ensure thumbDir ALWAYS points anteriorly (+Z) in A-pose (matches wristRing[2] = +Z -> 100% untwisted wrist + upright Joinha thumb!)
  const rawThumbOrtho = norm3(
    side === 1 ? cross3(palmDir, dirDown) : cross3(dirDown, palmDir)
  );
  const thumbDir: BodyVec3 = rawThumbOrtho[2] < 0 ? scale3(rawThumbOrtho, -1) : rawThumbOrtho;
  const dorsalDir = scale3(palmDir, -1);

  const hp = (dDown: number, dThumb: number, dPalm: number): BodyVec3 => [
    wristCenter[0] + dirDown[0] * dDown + thumbDir[0] * dThumb + palmDir[0] * dPalm,
    wristCenter[1] + dirDown[1] * dDown + thumbDir[1] * dThumb + palmDir[1] * dPalm,
    wristCenter[2] + dirDown[2] * dDown + thumbDir[2] * dThumb + palmDir[2] * dPalm,
  ];

  // Sculpted 12-vertex oval palm cross-section helper (fine even triangles matching wrist & fingers — ZERO giant palm flats!)
  // Order: 0=dorsalMid, 1=dorsalRadIn, 2=dorsalRadOut, 3=radialEdge, 4=palmarRadOut, 5=palmarRadIn,
  //        6=palmarMid, 7=palmarUlnIn, 8=palmarUlnOut, 9=ulnarEdge, 10=dorsalUlnOut, 11=dorsalUlnIn
  const makePalmRing12 = (
    dDown: number,
    wRad: number,
    wUln: number,
    tDorsal: number,
    tPalmMid: number,
    thenarBulge: number,
    hypoBulge: number
  ): BodyVec3[] => {
    const midOff = (wRad - wUln) * 0.06;
    return [
      hp(dDown, midOff, -tDorsal), // 0 dorsal mid
      hp(dDown, lerp(midOff, wRad, 0.48), -tDorsal * 0.94), // 1 dorsal rad inner
      hp(dDown, lerp(midOff, wRad, 0.84), -tDorsal * 0.68), // 2 dorsal rad outer
      hp(dDown, wRad, -tDorsal * 0.08 + thenarBulge * 0.16), // 3 radial edge (thumb side)
      hp(dDown, lerp(midOff, wRad, 0.82), tPalmMid * 0.72 + thenarBulge * 0.85), // 4 palmar rad outer
      hp(dDown, lerp(midOff, wRad, 0.44), tPalmMid + thenarBulge * 0.95), // 5 palmar rad inner (thenar pad)
      hp(dDown, midOff, tPalmMid), // 6 palmar mid (concave hollow)
      hp(dDown, lerp(midOff, -wUln, 0.46), tPalmMid + hypoBulge * 0.85), // 7 palmar uln inner
      hp(dDown, lerp(midOff, -wUln, 0.84), tPalmMid * 0.72 + hypoBulge * 0.75), // 8 palmar uln outer (hypothenar)
      hp(dDown, -wUln, -tDorsal * 0.06 + hypoBulge * 0.18), // 9 ulnar edge (pinky side)
      hp(dDown, lerp(midOff, -wUln, 0.84), -tDorsal * 0.68), // 10 dorsal uln outer
      hp(dDown, lerp(midOff, -wUln, 0.48), -tDorsal * 0.94), // 11 dorsal uln inner
    ];
  };

  // 5 smoothly contoured 12-vertex palm stations (compact dainty female palm!)
  const palmR1 = makePalmRing12(8.5, 15.2, 13.2, 7.4, 5.6, 4.2, 2.3);
  const palmR2 = makePalmRing12(17.5, 17.8, 15.0, 6.9, 5.0, 5.0, 2.8);
  const palmR3 = makePalmRing12(26.5, 18.6, 16.0, 6.2, 4.7, 3.8, 2.4);
  const palmR4 = makePalmRing12(34.5, 17.8, 15.8, 5.2, 4.4, 1.8, 1.5);
  const palmR5 = makePalmRing12(41.2, 16.8, 15.2, 4.3, 4.1, 0.5, 0.5);

  // Step A: Watertight 8-to-12 carpal bridge (wristRing[0..7] -> palmR1[0..11], ZERO T-junctions!)
  const cMid0 = hp(4.5, 0, 0);
  const emitCarpalQuad = (a: BodyVec3, b: BodyVec3, c: BodyVec3, d: BodyVec3, isPalmar: boolean, diag: boolean) => {
    const m = scale3(add3(add3(a, b), add3(c, d)), 0.25);
    col.emitQuad(a, b, c, d, isPalmar ? pal.warm : pal.base, '#e8c7b5', 8, side, diag, norm3(sub3(m, cMid0)));
  };
  const emitCarpalTri = (a: BodyVec3, b: BodyVec3, c: BodyVec3, isPalmar: boolean) => {
    const m = scale3(add3(add3(a, b), c), 1 / 3);
    col.emitTri(a, b, c, isPalmar ? pal.warm : pal.base, '#e8c7b5', 8, side, norm3(sub3(m, cMid0)));
  };
  emitCarpalQuad(wristRing[0], wristRing[1], palmR1[1], palmR1[0], false, true);
  emitCarpalTri(wristRing[1], palmR1[2], palmR1[1], false);
  emitCarpalQuad(wristRing[1], wristRing[2], palmR1[3], palmR1[2], false, false);
  emitCarpalQuad(wristRing[2], wristRing[3], palmR1[4], palmR1[3], true, true);
  emitCarpalTri(wristRing[3], palmR1[5], palmR1[4], true);
  emitCarpalQuad(wristRing[3], wristRing[4], palmR1[6], palmR1[5], true, false);
  emitCarpalQuad(wristRing[4], wristRing[5], palmR1[7], palmR1[6], true, true);
  emitCarpalTri(wristRing[5], palmR1[8], palmR1[7], true);
  emitCarpalQuad(wristRing[5], wristRing[6], palmR1[9], palmR1[8], false, false);
  emitCarpalQuad(wristRing[6], wristRing[7], palmR1[10], palmR1[9], false, true);
  emitCarpalTri(wristRing[7], palmR1[11], palmR1[10], false);
  emitCarpalQuad(wristRing[7], wristRing[0], palmR1[0], palmR1[11], false, false);

  // Step B: Stitch palmR1 -> palmR2 -> palmR3 -> palmR4 -> palmR5 leaving ONLY the exact 8-edge radial Thumb Portal open!
  // Open portal sits at r = 0..1 (R1->R2->R3), i = 2..3 (dorsal-radial -> radial -> palmar-radial) so Thumb & Thenar Web weld 100% seamlessly!
  const palmRings = [palmR1, palmR2, palmR3, palmR4, palmR5];
  const palmRingDowns = [8.5, 17.5, 26.5, 34.5, 41.2];
  for (let r = 0; r < palmRings.length - 1; r++) {
    const cur = palmRings[r];
    const nxt = palmRings[r + 1];
    const dMid = (palmRingDowns[r] + palmRingDowns[r + 1]) * 0.5;
    for (let i = 0; i < 12; i++) {
      // Leave exact 8-vertex oval Thumb Portal open on radial palm wall (r=0,1 & i=2,3)!
      if ((r === 0 || r === 1) && (i === 2 || i === 3)) continue;
      const ni = (i + 1) % 12;
      const midPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
      const ringCenter = hp(dMid, 0, 0);
      const outH = norm3(sub3(midPt, ringCenter));
      const isPalmar = i >= 4 && i <= 8;
      col.emitQuad(
        cur[i],
        cur[ni],
        nxt[ni],
        nxt[i],
        isPalmar ? pal.warm : pal.base,
        '#e8c7b5',
        8,
        side,
        (r + i) % 2 === 0,
        outH
      );
    }
  }

  // Exact 8-vertex closed loop around the open radial Thumb Portal on the palm wall!
  const thumbPortal8: BodyVec3[] = [
    palmR1[2], // 0 proximal dorsal-radial
    palmR2[2], // 1 mid dorsal-radial
    palmR3[2], // 2 distal dorsal-radial (thumb-index web dorsal arch!)
    palmR3[3], // 3 distal radial web apex!
    palmR3[4], // 4 distal palmar-radial web!
    palmR2[4], // 5 mid palmar thenar
    palmR1[4], // 6 proximal palmar thenar
    palmR1[3], // 7 proximal radial wrist-thumb edge
  ];

  // ---- Step C: Flush Rounded Knuckle Arcade (5-column dorsal & palmar rails seamlessly tapered from 12-vert palmR5 -> ZERO ledges or side tabs!) ----
  const colT = [16.2, 8.3, 0.2, -7.7, -14.5]; // matches compact palmR5 width flush with outer fingers!
  const colDown = [44.0, 45.5, 46.0, 44.4, 41.8]; // smooth natural metacarpal curve!
  const colArchDorsal = [-3.0, -3.8, -3.9, -3.6, -2.8];
  const colArchPalmar = [3.0, 3.7, 3.8, 3.5, 2.8];

  const knDorsal: BodyVec3[] = [];
  const knPalmar: BodyVec3[] = [];
  for (let c = 0; c < 5; c++) {
    knDorsal.push(hp(colDown[c], colT[c], colArchDorsal[c]));
    knPalmar.push(hp(colDown[c], colT[c], colArchPalmar[c]));
  }
  // Stitch palmR5's 7 dorsal & 7 palmar vertices cleanly to knDorsal[0..4] / knPalmar[0..4] (100% watertight, flush rounded edges!)
  const d5 = [palmR5[3], palmR5[2], palmR5[1], palmR5[0], palmR5[11], palmR5[10], palmR5[9]];
  const m5 = [palmR5[3], palmR5[4], palmR5[5], palmR5[6], palmR5[7], palmR5[8], palmR5[9]];

  // Dorsal taper & metacarpal arch (6 edges of palmR5 -> 4 edges of knDorsal)
  col.emitTri(d5[0], d5[1], knDorsal[0], pal.base, '#e8c7b5', 8, side, dorsalDir);
  for (let c = 0; c < 4; c++) {
    col.emitQuad(
      d5[c + 1],
      d5[c + 2],
      knDorsal[c + 1],
      knDorsal[c],
      pal.knuckleRosy,
      '#e3b7a4',
      8,
      side,
      c % 2 === 0,
      dorsalDir
    );
  }
  col.emitTri(d5[5], d5[6], knDorsal[4], pal.base, '#e8c7b5', 8, side, dorsalDir);

  // Palmar taper & distal crease pads (6 edges of palmR5 -> 4 edges of knPalmar)
  col.emitTri(m5[1], m5[0], knPalmar[0], pal.warm, '#d9af9a', 8, side, palmDir);
  for (let c = 0; c < 4; c++) {
    col.emitQuad(
      m5[c + 2],
      m5[c + 1],
      knPalmar[c],
      knPalmar[c + 1],
      pal.warm,
      '#d9af9a',
      8,
      side,
      c % 2 === 1,
      palmDir
    );
  }
  col.emitTri(m5[6], m5[5], knPalmar[4], pal.warm, '#d9af9a', 8, side, palmDir);

  // Close radial index outer edge & ulnar pinky outer edge seamlessly!
  col.emitTri(palmR5[3], knDorsal[0], knPalmar[0], pal.base, '#e8c7b5', 8, side, thumbDir);
  col.emitTri(palmR5[9], knPalmar[4], knDorsal[4], pal.base, '#e8c7b5', 8, side, scale3(thumbDir, -1));

  // Interdigital web valley points between adjacent fingers
  const webPts: BodyVec3[] = [];
  for (let c = 0; c < 5; c++) {
    webPts.push(
      hp(colDown[c] + (c === 0 || c === 4 ? 0.3 : 1.5), colT[c], (colArchDorsal[c] + colArchPalmar[c]) * 0.5)
    );
  }

  // Helper to build ONE full articulated finger with:
  //  - 3-ring knuckle cores ("miolos") at MCP, PIP, DIP (clean bends, zero broken mesh!)
  //  - U-shaped rounded concave nail cavity + recessed curved nail plate on the dorsal distal phalanx!
  const buildFinger = (opts: {
    fingerId: number;
    baseCenter: BodyVec3;
    baseSocket6?: BodyVec3[]; // optional 6-pt loop welded to palm arcade!
    fAxis: BodyVec3; // unit distal direction
    fDorsal: BodyVec3; // unit dorsal normal (out of back of finger/nail)
    fSide: BodyVec3; // unit radial/width axis
    totalLen: number;
    baseRx: number; // half-width
    baseRz: number; // half-thickness (dorsal-palmar)
    isThumb: boolean;
  }): FingerJointPivots => {
    const { fingerId, baseCenter, baseSocket6, fAxis, fDorsal, fSide, totalLen, baseRx, baseRz, isThumb } =
      opts;
    const fPalmar = scale3(fDorsal, -1);

    // Anatomical phalanx ratios:
    //  - 4 fingers: MCP(0.0) -> PIP(0.45) -> DIP(0.75) -> Tip(1.0)
    //  - Thumb:     CMC(0.0) -> MCP(0.42) -> IP(0.72)  -> Tip(1.0)
    const uJoint1 = isThumb ? 0.42 : 0.46;
    const uJoint2 = isThumb ? 0.72 : 0.76;

    const ptOnFinger = (u: number, xLocal: number, zDorsal: number): BodyVec3 => {
      // Gentle organic resting finger curvature (natural slight palmar curve — NOT rigid straight sticks!)
      const naturalArc = -Math.pow(u, 1.8) * (isThumb ? 2.4 : 4.2);
      const dist = u * totalLen;
      return [
        baseCenter[0] + fAxis[0] * dist + fSide[0] * xLocal + fDorsal[0] * (zDorsal + naturalArc),
        baseCenter[1] + fAxis[1] * dist + fSide[1] * xLocal + fDorsal[1] * (zDorsal + naturalArc),
        baseCenter[2] + fAxis[2] * dist + fSide[2] * xLocal + fDorsal[2] * (zDorsal + naturalArc),
      ];
    };

    // Palmar-offset joint pivots ("miolos") so curling wraps dorsal skin over knuckle cleanly!
    const pivot0 = ptOnFinger(0.02, 0, -baseRz * 0.25);
    const pivot1 = ptOnFinger(uJoint1, 0, -baseRz * 0.28);
    const pivot2 = ptOnFinger(uJoint2, 0, -baseRz * 0.22);

    // Ring stations with EXPLICIT 3-ring knuckle-core breaks around Joint 1 & Joint 2!
    // Each station: [u, rxScale, rzScale, dorsalKnuckleBoost, palmarCreaseRecess, isKnuckleCore]
    const stations: Array<[number, number, number, number, number, boolean]> = [
      [0.03, 1.0, 1.0, 0.25, 0.0, true], // 0: MCP base socket
      [0.09, 0.96, 0.95, 0.15, -0.1, true], // 1: post-MCP knuckle-core wrap ring!
      [0.22, 0.93, 0.91, 0.0, 0.0, false], // 2: proximal phalanx mid
      [uJoint1 - 0.06, 0.91, 0.89, 0.25, -0.35, true], // 3: pre-PIP fold
      [uJoint1, 0.95, 0.92, 0.85, -0.65, true], // 4: PIP KNUCKLE CORE ("miolo"!)
      [uJoint1 + 0.06, 0.88, 0.86, 0.25, -0.35, true], // 5: post-PIP fold
      [(uJoint1 + uJoint2) * 0.5, 0.83, 0.82, 0.0, 0.0, false], // 6: middle phalanx
      [uJoint2 - 0.05, 0.8, 0.78, 0.2, -0.25, true], // 7: pre-DIP fold
      [uJoint2, 0.82, 0.8, 0.65, -0.45, true], // 8: DIP KNUCKLE CORE ("miolo"!)
      [uJoint2 + 0.05, 0.76, 0.74, 0.15, -0.15, true], // 9: post-DIP / proximal to nail U-cavity!
    ];

    // 6-vertex rounded anatomical finger cross-section (0=dorsalL, 1=dorsalR, 2=sideR, 3=palmarR, 4=palmarL, 5=sideL)
    const makeFingerRing6 = (
      u: number,
      rxS: number,
      rzS: number,
      kBoost: number,
      pRecess: number
    ): BodyVec3[] => {
      const rx = baseRx * rxS;
      const rz = baseRz * rzS;
      return [
        ptOnFinger(u, -rx * 0.58, rz * 0.92 + kBoost), // 0 dorsal-left (aligns cleanly with U-nail left fold!)
        ptOnFinger(u, rx * 0.58, rz * 0.92 + kBoost), // 1 dorsal-right (aligns cleanly with U-nail right fold!)
        ptOnFinger(u, rx, rz * 0.05), // 2 right lateral wall
        ptOnFinger(u, rx * 0.56, -rz * 0.95 - pRecess), // 3 palmar-right pad
        ptOnFinger(u, -rx * 0.56, -rz * 0.95 - pRecess), // 4 palmar-left pad
        ptOnFinger(u, -rx, rz * 0.05), // 5 left lateral wall
      ];
    };

    const rings: BodyVec3[][] = [];
    const ringUs: number[] = [];
    for (let s = 0; s < stations.length; s++) {
      const [u, rxS, rzS, kB, pR] = stations[s];
      if (s === 0 && baseSocket6) {
        rings.push(baseSocket6);
      } else {
        rings.push(makeFingerRing6(u, rxS, rzS, kB, pR));
      }
      ringUs.push(u);
    }

    // Stitch finger shaft & knuckle-core rings
    for (let s = 0; s < rings.length - 1; s++) {
      const cur = rings[s];
      const nxt = rings[s + 1];
      const u0 = ringUs[s];
      const u1 = ringUs[s + 1];
      const isKnuckleBand = stations[s][5] || stations[s + 1][5];
      const centerMid = ptOnFinger((u0 + u1) * 0.5, 0, 0);
      for (let i = 0; i < 6; i++) {
        const ni = (i + 1) % 6;
        const midPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
        const outH = norm3(sub3(midPt, centerMid));
        const isDorsal = i === 0;
        const isPalmar = i === 3;
        const triCol =
          isKnuckleBand && isDorsal
            ? pal.knuckleRosy
            : isKnuckleBand && isPalmar
              ? pal.shadow
              : isPalmar
                ? pal.warm
                : pal.base;
        const dAC = (s + i) % 2 === 0;
        if (dAC) {
          col.emitTri(cur[i], cur[ni], nxt[ni], triCol, '#e8c7b5', 8, side, outH, {
            fingerId,
            fingerU: [u0, u0, u1],
          });
          col.emitTri(cur[i], nxt[ni], nxt[i], triCol, '#e8c7b5', 8, side, outH, {
            fingerId,
            fingerU: [u0, u1, u1],
          });
        } else {
          col.emitTri(cur[i], cur[ni], nxt[i], triCol, '#e8c7b5', 8, side, outH, {
            fingerId,
            fingerU: [u0, u0, u1],
          });
          col.emitTri(cur[ni], nxt[ni], nxt[i], triCol, '#e8c7b5', 8, side, outH, {
            fingerId,
            fingerU: [u0, u1, u1],
          });
        }
      }
    }

    // ---- DISTAL PHALANX WITH EXPLICIT U-SHAPED CONCAVE NAIL CAVITY + RECESSED CURVED NAIL PLATE ----
    // Starts cleanly from ring[8] (`uStart = uJoint2 + 0.05`) -> tip (`u = 1.0`)!
    const lastRing = rings[rings.length - 1];
    const uStart = ringUs[ringUs.length - 1];
    const uNailMid = lerp(uStart, 1.0, 0.52);
    const uNailTip = lerp(uStart, 1.0, 0.86);
    const uTipApex = 1.0;

    const rxMid = baseRx * 0.72;
    const rzMid = baseRz * 0.7;
    const rxTip = baseRx * 0.55;
    const rzTip = baseRz * 0.52;

    // Outer fingertip skin around nail mid & nail tip (side walls + rounded fleshy fingertip pad!)
    const midDL = ptOnFinger(uNailMid, -rxMid * 0.62, rzMid * 0.94); // left nail fold ridge
    const midDR = ptOnFinger(uNailMid, rxMid * 0.62, rzMid * 0.94); // right nail fold ridge
    const midSR = ptOnFinger(uNailMid, rxMid * 0.98, rzMid * 0.04);
    const midPR = ptOnFinger(uNailMid, rxMid * 0.52, -rzMid * 0.96);
    const midPL = ptOnFinger(uNailMid, -rxMid * 0.52, -rzMid * 0.96);
    const midSL = ptOnFinger(uNailMid, -rxMid * 0.98, rzMid * 0.04);

    const tipDL = ptOnFinger(uNailTip, -rxTip * 0.62, rzTip * 0.92);
    const tipDR = ptOnFinger(uNailTip, rxTip * 0.62, rzTip * 0.92);
    const tipSR = ptOnFinger(uNailTip, rxTip * 0.96, rzTip * 0.04);
    const tipPR = ptOnFinger(uNailTip, rxTip * 0.48, -rzTip * 0.92);
    const tipPL = ptOnFinger(uNailTip, -rxTip * 0.48, -rzTip * 0.92);
    const tipSL = ptOnFinger(uNailTip, -rxTip * 0.96, rzTip * 0.04);

    // Rounded fingertip front dome (hyponychium + pad apex!)
    const tipNailFront = ptOnFinger(lerp(uNailTip, uTipApex, 0.55), 0, rzTip * 0.58);
    const tipPadApex = ptOnFinger(uTipApex, 0, -rzTip * 0.14);

    // Stitch lateral & palmar distal phalanx skin (segments 1..5 of ring -> mid -> tip -> apex!)
    const distMid = [midDL, midDR, midSR, midPR, midPL, midSL];
    const distTip = [tipDL, tipDR, tipSR, tipPR, tipPL, tipSL];
    for (let i = 1; i < 6; i++) {
      const ni = (i + 1) % 6;
      const isPalmar = i === 3;
      const cA = isPalmar ? pal.warm : pal.base;
      const outM = norm3(sub3(scale3(add3(lastRing[i], distMid[ni]), 0.5), ptOnFinger(uNailMid, 0, 0)));
      col.emitTri(lastRing[i], lastRing[ni], distMid[ni], cA, '#e8c7b5', 8, side, outM, {
        fingerId,
        fingerU: [uStart, uStart, uNailMid],
      });
      col.emitTri(lastRing[i], distMid[ni], distMid[i], cA, '#e8c7b5', 8, side, outM, {
        fingerId,
        fingerU: [uStart, uNailMid, uNailMid],
      });
      const outT = norm3(sub3(scale3(add3(distMid[i], distTip[ni]), 0.5), ptOnFinger(uNailTip, 0, 0)));
      col.emitTri(distMid[i], distMid[ni], distTip[ni], cA, '#e8c7b5', 8, side, outT, {
        fingerId,
        fingerU: [uNailMid, uNailMid, uNailTip],
      });
      col.emitTri(distMid[i], distTip[ni], distTip[i], cA, '#e8c7b5', 8, side, outT, {
        fingerId,
        fingerU: [uNailMid, uNailTip, uNailTip],
      });
    }
    // Close rounded fleshy fingertip cap (tipSL -> tipPL -> tipPR -> tipSR -> tipDR/tipDL -> tipPadApex)
    col.emitTri(tipSL, tipPL, tipPadApex, pal.warm, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipPL, tipPR, tipPadApex, pal.warm, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipPR, tipSR, tipPadApex, pal.warm, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipSR, tipDR, tipPadApex, pal.base, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipDL, tipSL, tipPadApex, pal.base, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipDR, tipNailFront, tipPadApex, pal.base, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(tipNailFront, tipDL, tipPadApex, pal.base, '#e8c7b5', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });

    // === U-SHAPED ROUNDED CONCAVE NAIL CAVITY ("cavidade para unhas arredonadas como a letra U") ===
    // 5-point curved U-arc forming the proximal eponychium (cuticle fold) smoothly curving from
    // midDL (left fold) back toward uStart (rounded U bottom) and around to midDR (right fold)!
    const uCuticleApex = lerp(uStart, uNailMid, 0.16);
    const uCuticleShoulder = lerp(uStart, uNailMid, 0.44);
    const uRimL = lastRing[0];
    const uRimR = lastRing[1];
    // Raised skin cuticle rim (outer lip of the U-cavity)
    const cutRimL = ptOnFinger(uCuticleShoulder, -rxMid * 0.54, rzMid * 0.96);
    const cutRimC = ptOnFinger(uCuticleApex, 0, rzMid * 1.0);
    const cutRimR = ptOnFinger(uCuticleShoulder, rxMid * 0.54, rzMid * 0.96);

    // Recessed concave U-bed floor (-0.95 units BELOW the dorsal skin folds -> true 3D cavity, zero z-fighting!)
    const bedDepth = isThumb ? 1.05 : 0.85;
    const bedCutL = ptOnFinger(uCuticleShoulder + 0.02, -rxMid * 0.48, rzMid * 0.92 - bedDepth);
    const bedCutC = ptOnFinger(uCuticleApex + 0.03, 0, rzMid * 0.96 - bedDepth);
    const bedCutR = ptOnFinger(uCuticleShoulder + 0.02, rxMid * 0.48, rzMid * 0.92 - bedDepth);
    const bedMidL = ptOnFinger(uNailMid, -rxMid * 0.52, rzMid * 0.9 - bedDepth * 0.82);
    const bedMidC = ptOnFinger(uNailMid, 0, rzMid * 1.02 - bedDepth * 0.42); // subtle transverse nail arch!
    const bedMidR = ptOnFinger(uNailMid, rxMid * 0.52, rzMid * 0.9 - bedDepth * 0.82);
    const bedTipL = ptOnFinger(uNailTip, -rxTip * 0.52, rzTip * 0.9 - bedDepth * 0.45);
    const bedTipC = ptOnFinger(uNailTip, 0, rzTip * 1.04 - bedDepth * 0.18);
    const bedTipR = ptOnFinger(uNailTip, rxTip * 0.52, rzTip * 0.9 - bedDepth * 0.45);
    const bedFreeEdge = ptOnFinger(lerp(uNailTip, uTipApex, 0.52), 0, rzTip * 0.72);

    // 1) Skin dorsal hood bridging lastRing[0..1] smoothly to the curved U cuticle rim!
    col.emitTri(uRimL, cutRimC, cutRimL, pal.base, '#e8c7b5', 8, side, fDorsal, {
      fingerId,
      fingerU: [uStart, uCuticleApex, uCuticleShoulder],
    });
    col.emitTri(uRimL, uRimR, cutRimC, pal.base, '#e8c7b5', 8, side, fDorsal, {
      fingerId,
      fingerU: [uStart, uStart, uCuticleApex],
    });
    col.emitTri(uRimR, cutRimR, cutRimC, pal.base, '#e8c7b5', 8, side, fDorsal, {
      fingerId,
      fingerU: [uStart, uCuticleShoulder, uCuticleApex],
    });
    col.emitTri(uRimL, cutRimL, midDL, pal.base, '#e8c7b5', 8, side, fDorsal, {
      fingerId,
      fingerU: [uStart, uCuticleShoulder, uNailMid],
    });
    col.emitTri(uRimR, midDR, cutRimR, pal.base, '#e8c7b5', 8, side, fDorsal, {
      fingerId,
      fingerU: [uStart, uNailMid, uCuticleShoulder],
    });

    // 2) Concave U-cavity recessed perimeter walls (cuticle + left/right lateral nail folds -> unmistakably U-shaped!)
    const rimU: BodyVec3[] = [tipDL, midDL, cutRimL, cutRimC, cutRimR, midDR, tipDR];
    const bedU: BodyVec3[] = [bedTipL, bedMidL, bedCutL, bedCutC, bedCutR, bedMidR, bedTipR];
    const rimUs = [uNailTip, uNailMid, uCuticleShoulder, uCuticleApex, uCuticleShoulder, uNailMid, uNailTip];
    for (let k = 0; k < rimU.length - 1; k++) {
      col.emitTri(rimU[k], rimU[k + 1], bedU[k + 1], pal.nailCuticle, '#b88a7a', 8, side, fDorsal, {
        fingerId,
        fingerU: [rimUs[k], rimUs[k + 1], rimUs[k + 1]],
      });
      col.emitTri(rimU[k], bedU[k + 1], bedU[k], pal.nailCuticle, '#b88a7a', 8, side, fDorsal, {
        fingerId,
        fingerU: [rimUs[k], rimUs[k + 1], rimUs[k]],
      });
    }

    // 3) Curved faceted nail plate seated cleanly INSIDE the U-shaped cavity!
    col.emitTri(bedCutC, bedCutL, bedMidL, pal.nailPlate, '#f3d9d2', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uCuticleApex, uCuticleShoulder, uNailMid],
    });
    col.emitTri(bedCutC, bedMidL, bedMidC, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uCuticleApex, uNailMid, uNailMid],
    });
    col.emitTri(bedCutC, bedMidC, bedMidR, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uCuticleApex, uNailMid, uNailMid],
    });
    col.emitTri(bedCutC, bedMidR, bedCutR, pal.nailPlate, '#f3d9d2', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uCuticleApex, uNailMid, uCuticleShoulder],
    });
    col.emitTri(bedMidL, bedTipL, bedTipC, pal.nailPlate, '#f3d9d2', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailMid, uNailTip, uNailTip],
    });
    col.emitTri(bedMidL, bedTipC, bedMidC, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailMid, uNailTip, uNailMid],
    });
    col.emitTri(bedMidC, bedTipC, bedMidR, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailMid, uNailTip, uNailMid],
    });
    col.emitTri(bedMidR, bedTipC, bedTipR, pal.nailPlate, '#f3d9d2', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailMid, uNailTip, uNailTip],
    });
    // Rounded free nail tip edge joining cleanly to tipNailFront!
    col.emitTri(bedTipL, tipDL, bedFreeEdge, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailTip, uNailTip, uTipApex],
    });
    col.emitTri(bedTipL, bedFreeEdge, bedTipC, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailTip, uTipApex, uNailTip],
    });
    col.emitTri(bedTipC, bedFreeEdge, bedTipR, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailTip, uTipApex, uNailTip],
    });
    col.emitTri(bedTipR, bedFreeEdge, tipDR, pal.nailHighlight, '#fdf2ef', 8, side, fDorsal, {
      isNail: true,
      fingerId,
      fingerU: [uNailTip, uTipApex, uNailTip],
    });
    col.emitTri(tipDL, tipNailFront, bedFreeEdge, pal.nailCuticle, '#b88a7a', 8, side, fAxis, {
      fingerId,
      fingerU: [uNailTip, uTipApex, uTipApex],
    });
    col.emitTri(bedFreeEdge, tipNailFront, tipDR, pal.nailCuticle, '#b88a7a', 8, side, fAxis, {
      fingerId,
      fingerU: [uTipApex, uTipApex, uNailTip],
    });

    // Flexion curl axis: positive angle curls fAxis toward fPalmar!
    const curlAxis = norm3(cross3(fAxis, fPalmar));
    const splayAxis = norm3(fDorsal);
    return { p0: pivot0, p1: pivot1, p2: pivot2, curlAxis, splayAxis };
  };

  // ---- 1. Build 4 Fingers (compact dainty feminine lengths — NEVER oversized!) ----
  const fingerSpecs = [
    { id: 1, colIdx: 0, len: 35.0, rx: 4.0, rz: 3.9, splayRad: 0.035 }, // Index
    { id: 2, colIdx: 1, len: 38.8, rx: 4.2, rz: 4.1, splayRad: 0.005 }, // Middle (longest!)
    { id: 3, colIdx: 2, len: 35.6, rx: 3.9, rz: 3.8, splayRad: -0.025 }, // Ring
    { id: 4, colIdx: 3, len: 28.8, rx: 3.5, rz: 3.4, splayRad: -0.055 }, // Pinky
  ];

  const fingerPivots: FingerJointPivots[] = new Array(5);

  for (const fs of fingerSpecs) {
    const c = fs.colIdx;
    const dL = knDorsal[c];
    const dR = knDorsal[c + 1];
    const wL = webPts[c];
    const wR = webPts[c + 1];
    const pL = knPalmar[c];
    const pR = knPalmar[c + 1];

    const fCenter = hp(
      (colDown[c] + colDown[c + 1]) * 0.5 + 1.0,
      (colT[c] + colT[c + 1]) * 0.5,
      (colArchDorsal[c] + colArchPalmar[c]) * 0.5
    );
    const fAxis = norm3(add3(dirDown, scale3(thumbDir, fs.splayRad)));
    const fSide = norm3(cross3(dorsalDir, fAxis));
    // Ensure fSide aligns STRICTLY from col c (radial) -> col c+1 (ulnar) so ring[0] matches dL & ring[1] matches dR!
    const sideDir = dot3(fSide, sub3(dR, dL)) >= 0 ? fSide : scale3(fSide, -1);

    // Advance & gently round dorsal/palmar socket corners along finger axis so MCP knuckle slopes seamlessly (ZERO lip or step!)
    const mcpStep = c === 0 || c === 3 ? 1.8 : 2.3;
    const insetAndAdvance = (corner: BodyVec3, midOther: BodyVec3, frac: number, isDorsalSide: boolean): BodyVec3 => {
      const ix = lerp(corner[0], midOther[0], frac);
      const iy = lerp(corner[1], midOther[1], frac);
      const iz = lerp(corner[2], midOther[2], frac);
      // Softly round dorsal/palmar height inward by 0.25mm + step distally by mcpStep so knuckle domes into proximal phalanx!
      const roundDir = isDorsalSide ? palmDir : dorsalDir;
      return [
        ix + dirDown[0] * mcpStep + roundDir[0] * 0.25,
        iy + dirDown[1] * mcpStep + roundDir[1] * 0.25,
        iz + dirDown[2] * mcpStep + roundDir[2] * 0.25,
      ];
    };
    const sockDL = insetAndAdvance(dL, dR, 0.14, true);
    const sockDR = insetAndAdvance(dR, dL, 0.14, true);
    const sockPL = insetAndAdvance(pL, pR, 0.14, false);
    const sockPR = insetAndAdvance(pR, pL, 0.14, false);

    // Bridge knuckle arcade edges cleanly into the rounded MCP socket (100% watertight, smooth rounded knuckles!)
    // Emit with graduated fingerU (0 at arcade -> 0.03 at socket) so MCP flexion wraps seamlessly with ZERO slivers!
    col.emitTri(dL, dR, sockDR, pal.knuckleRosy, '#e3b7a4', 8, side, dorsalDir, {
      fingerId: fs.id,
      fingerU: [0, 0, 0.03],
    });
    col.emitTri(dL, sockDR, sockDL, pal.knuckleRosy, '#e3b7a4', 8, side, dorsalDir, {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    col.emitTri(pR, pL, sockPL, pal.warm, '#d9af9a', 8, side, palmDir, {
      fingerId: fs.id,
      fingerU: [0, 0, 0.03],
    });
    col.emitTri(pR, sockPL, sockPR, pal.warm, '#d9af9a', 8, side, palmDir, {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    // Smooth lateral web triangles connecting dL/pL -> wL -> sockDL/sockPL
    col.emitTri(dL, sockDL, wL, pal.base, '#e8c7b5', 8, side, thumbDir, {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    col.emitTri(pL, wL, sockPL, pal.warm, '#d9af9a', 8, side, thumbDir, {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    col.emitTri(dR, wR, sockDR, pal.base, '#e8c7b5', 8, side, scale3(thumbDir, -1), {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    col.emitTri(pR, sockPR, wR, pal.warm, '#d9af9a', 8, side, scale3(thumbDir, -1), {
      fingerId: fs.id,
      fingerU: [0, 0.03, 0.03],
    });
    // Close outer lateral cap on radial index (c=0) & ulnar pinky (c=3)
    if (c === 0) {
      col.emitTri(dL, wL, pL, pal.base, '#e8c7b5', 8, side, thumbDir, {
        fingerId: fs.id,
        fingerU: [0, 0.03, 0],
      });
    }
    if (c === 3) {
      col.emitTri(dR, pR, wR, pal.base, '#e8c7b5', 8, side, scale3(thumbDir, -1), {
        fingerId: fs.id,
        fingerU: [0, 0, 0.03],
      });
    }

    const baseSocket6: BodyVec3[] = [sockDL, sockDR, wR, sockPR, sockPL, wL];
    fingerPivots[fs.id] = buildFinger({
      fingerId: fs.id,
      baseCenter: fCenter,
      baseSocket6,
      fAxis,
      fDorsal: dorsalDir,
      fSide: sideDir,
      totalLen: fs.len,
      baseRx: fs.rx,
      baseRz: fs.rz,
      isThumb: false,
    });
  }

  // ---- 2. Build Opposable Thumb (fingerId = 0) SEATED SNUGLY BESIDE PALM & INDEX FINGER! ----
  // Seated 7.8mm closer to the radial palm edge & angled naturally (~24° instead of 48° sticking out!)
  const thumbBaseCenter = hp(20.5, 17.6, 3.0);
  const thumbAxis = norm3(
    add3(add3(scale3(dirDown, 0.86), scale3(thumbDir, 0.44)), scale3(palmDir, 0.24))
  );
  const thumbDorsalRaw = norm3(add3(scale3(dorsalDir, 0.72), scale3(thumbDir, 0.68)));
  const thumbDorsal = norm3(sub3(thumbDorsalRaw, scale3(thumbAxis, dot3(thumbDorsalRaw, thumbAxis))));
  const thumbSide = norm3(cross3(thumbDorsal, thumbAxis));

  const tBaseRx = 4.7;
  const tBaseRz = 4.5;
  const thumbSocket6: BodyVec3[] = [
    add3(thumbBaseCenter, add3(scale3(thumbSide, -tBaseRx * 0.58), scale3(thumbDorsal, tBaseRz * 0.92))), // 0 dorsal-left
    add3(thumbBaseCenter, add3(scale3(thumbSide, tBaseRx * 0.58), scale3(thumbDorsal, tBaseRz * 0.92))), // 1 dorsal-right
    add3(thumbBaseCenter, scale3(thumbSide, tBaseRx)), // 2 side-right
    add3(thumbBaseCenter, add3(scale3(thumbSide, tBaseRx * 0.56), scale3(thumbDorsal, -tBaseRz * 0.95))), // 3 palmar-right
    add3(thumbBaseCenter, add3(scale3(thumbSide, -tBaseRx * 0.56), scale3(thumbDorsal, -tBaseRz * 0.95))), // 4 palmar-left
    add3(thumbBaseCenter, scale3(thumbSide, -tBaseRx)), // 5 side-left
  ];

  // Bridge the 8-vertex palm Thumb Portal seamlessly -> intermediate fleshy Thenar/Web Cuff (8 verts) -> 6-vertex thumbSocket6!
  // Compute angularly aligned portal ordering around thumbAxis so ZERO twist or crossed triangles ever happen!
  let pCx = 0, pCy = 0, pCz = 0;
  for (let i = 0; i < 8; i++) {
    pCx += thumbPortal8[i][0]; pCy += thumbPortal8[i][1]; pCz += thumbPortal8[i][2];
  }
  const portalCenter: BodyVec3 = [pCx / 8, pCy / 8, pCz / 8];
  const angleInThumbFrame = (pt: BodyVec3, origin: BodyVec3): number => {
    const d = sub3(pt, origin);
    return Math.atan2(dot3(d, thumbSide), dot3(d, thumbDorsal));
  };
  const sockAngles = thumbSocket6.map((p) => angleInThumbFrame(p, thumbBaseCenter));
  // Ensure portal loop winds in the SAME angular direction as thumbSocket6!
  const pAnglesRaw = thumbPortal8.map((p) => angleInThumbFrame(p, portalCenter));
  const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  let sWind = 0;
  for (let i = 0; i < 6; i++) sWind += angDiff(sockAngles[i], sockAngles[(i + 1) % 6]);
  let pWind = 0;
  for (let i = 0; i < 8; i++) pWind += angDiff(pAnglesRaw[i], pAnglesRaw[(i + 1) % 8]);
  const portalOrdered = pWind * sWind < 0 ? [...thumbPortal8].reverse() : [...thumbPortal8];
  // Rotate portalOrdered so index 0 is closest in angle to thumbSocket6[0]!
  let bestStart = 0;
  let bestErr = 1e9;
  for (let st = 0; st < 8; st++) {
    const err = Math.abs(angDiff(angleInThumbFrame(portalOrdered[st], portalCenter), sockAngles[0]));
    if (err < bestErr) {
      bestErr = err;
      bestStart = st;
    }
  }
  const tp8: BodyVec3[] = [];
  for (let i = 0; i < 8; i++) tp8.push(portalOrdered[(bestStart + i) % 8]);

  // Intermediate fleshy Thenar/Web Cuff ring (8 verts, curved smoothly 50% between palm portal & thumb base!)
  const midCuffCenter = scale3(add3(portalCenter, thumbBaseCenter), 0.52);
  const cuff8: BodyVec3[] = [];
  for (let i = 0; i < 8; i++) {
    const sIdx = Math.min(5, Math.round((i / 8) * 6) % 6);
    const pt = scale3(add3(tp8[i], thumbSocket6[sIdx]), 0.5);
    // Gentle fleshy outward contour so thenar web stays plump & organic!
    const radOut = norm3(sub3(pt, midCuffCenter));
    cuff8.push(add3(pt, scale3(radOut, 0.85)));
  }

  // Stitch tp8 (palm portal) -> cuff8 (8-to-8 watertight!)
  for (let i = 0; i < 8; i++) {
    const ni = (i + 1) % 8;
    const mPt = scale3(add3(add3(tp8[i], tp8[ni]), add3(cuff8[i], cuff8[ni])), 0.25);
    const outH = norm3(sub3(mPt, portalCenter));
    col.emitTri(tp8[i], tp8[ni], cuff8[ni], pal.base, '#e8c7b5', 8, side, outH, {
      fingerId: 0,
      fingerU: [0, 0, 0.015],
    });
    col.emitTri(tp8[i], cuff8[ni], cuff8[i], pal.base, '#e8c7b5', 8, side, outH, {
      fingerId: 0,
      fingerU: [0, 0.015, 0.015],
    });
  }

  // Stitch cuff8 (8 verts) -> thumbSocket6 (6 verts) watertightly with 2 clean merge triangles!
  // Map: cuff[0]->s[0], cuff[1]->s[1], cuff[2]->s[1], cuff[3]->s[2], cuff[4]->s[3], cuff[5]->s[4], cuff[6]->s[4], cuff[7]->s[5]
  const emitCuffQ = (c0: number, c1: number, s0: number, s1: number) => {
    const mPt = scale3(add3(add3(cuff8[c0], cuff8[c1]), add3(thumbSocket6[s0], thumbSocket6[s1])), 0.25);
    const outH = norm3(sub3(mPt, midCuffCenter));
    col.emitTri(cuff8[c0], cuff8[c1], thumbSocket6[s1], pal.base, '#e8c7b5', 8, side, outH, {
      fingerId: 0,
      fingerU: [0.015, 0.015, 0.03],
    });
    col.emitTri(cuff8[c0], thumbSocket6[s1], thumbSocket6[s0], pal.base, '#e8c7b5', 8, side, outH, {
      fingerId: 0,
      fingerU: [0.015, 0.03, 0.03],
    });
  };
  const emitCuffT = (c0: number, c1: number, s0: number) => {
    const mPt = scale3(add3(add3(cuff8[c0], cuff8[c1]), thumbSocket6[s0]), 1 / 3);
    const outH = norm3(sub3(mPt, midCuffCenter));
    col.emitTri(cuff8[c0], cuff8[c1], thumbSocket6[s0], pal.base, '#e8c7b5', 8, side, outH, {
      fingerId: 0,
      fingerU: [0.015, 0.015, 0.03],
    });
  };
  emitCuffQ(0, 1, 0, 1);
  emitCuffT(1, 2, 1);
  emitCuffQ(2, 3, 1, 2);
  emitCuffQ(3, 4, 2, 3);
  emitCuffQ(4, 5, 3, 4);
  emitCuffT(5, 6, 4);
  emitCuffQ(6, 7, 4, 5);
  emitCuffQ(7, 0, 5, 0);

  fingerPivots[0] = buildFinger({
    fingerId: 0,
    baseCenter: thumbBaseCenter,
    baseSocket6: thumbSocket6,
    fAxis: thumbAxis,
    fDorsal: thumbDorsal,
    fSide: thumbSide,
    totalLen: 30.5,
    baseRx: tBaseRx,
    baseRz: tBaseRz,
    isThumb: true,
  });

  return fingerPivots;
}

export interface BuiltUpperBodyGeometry {
  tris: UpperBodyTriInput[];
  armR: ArmSkeletonMeta;
  armL: ArmSkeletonMeta;
  legR: LegSkeletonMeta;
  legL: LegSkeletonMeta;
  bustCenterR: BodyVec3;
  bustCenterL: BodyVec3;
  waistCenter: BodyVec3;
  hipCenter: BodyVec3;
  gluteCenterR: BodyVec3;
  gluteCenterL: BodyVec3;
}

/**
 * Constructs the complete watertight upper body continuing DIRECTLY from the head's neck bottom ring:
 *  - Neck-to-clavicle/trapezius transition
 *  - Sculpted curved female torso (separated breasts at true lateral height, hourglass waist, closed iliac base)
 *  - Functional glenohumeral shoulder portals (seamless watertight deltoid/pec/axilla/lat topology!)
 *  - Curved upper arms + 3-ring elbow joint breaks + visibly shorter curved forearms (progressive twist!)
 *  - Sculpted 5-finger hands with knuckle cores ("miolos") & U-shaped concave nail cavities.
 */
export function buildSpatialUpperBodyGeometry(
  neckR: NeckSeamHalfRing,
  neckL: NeckSeamHalfRing,
  pal: UpperBodySkinPalette
): BuiltUpperBodyGeometry {
  const col = createBodyTriCollector(pal);

  // ==================== 1. SCULPTED FEMALE TORSO STATIONS (CURVED S-SPINE, ROUNDED TEARDROP SEPARATED BREASTS, HOURGLASS WAIST) ====================
  // 8 angular columns per side (c=0 front midline X=0 -> c=7 back spine midline X=0)
  // 10 anatomical vertical rows (including smooth 4-station teardrop breast curve R2 -> R2b -> R3 -> R3b -> R4!)
  const makeTorsoRows = (sgn: 1 | -1): BodyVec3[][] => {
    const p = (x: number, y: number, z: number): BodyVec3 => [x === 0 ? 0 : sgn * x, y, z];
    return [
      // R0: Clavicle / Trapezius Girdle (natural downward feminine trapezius slope & rolled-back posture!)
      [
        p(0, -108, 25), // 0 suprasternal notch (slopes gracefully out from slender throatBase!)
        p(25, -109, 23), // 1 medial clavicle ridge
        p(53, -112, 10), // 2 mid clavicle sweeping outward & back
        p(79, -116, -7), // 3 lateral clavicle / anterior deltoid (drawn back!)
        p(98, -119, -26), // 4 acromion shoulder top (sloped naturally, rolled back & proportional!)
        p(81, -115, -43), // 5 posterior trapezius / scapular spine
        p(42, -109, -43), // 6 upper back trapezius
        p(0, -106, -38), // 7 C7/T1 spine midline (continues cervical curve smoothly into upper back!)
      ],
      // R1: Upper Chest & Rolled-Back Glenohumeral Socket (proud thoracic extension, clean convex shoulder portal!)
      [
        p(0, -128, 37), // 0 upper sternum
        p(24, -129, 39), // 1 upper medial pec
        p(48, -130, 41), // 2 upper breast slope start
        p(74, -131, 4), // 3 anterior shoulder / pec-deltoid fold (PORTAL FRONT-TOP — convex around shoulderPivot!)
        p(98, -132, -24), // 4 mid-deltoid outer socket (open portal, rolled back!)
        p(77, -131, -48), // 5 posterior deltoid fold (PORTAL BACK-TOP!)
        p(42, -129, -50), // 6 upper scapula back
        p(0, -128, -45), // 7 upper thoracic spine (smooth curve from neck into back!)
      ],
      // R2: Axilla / Armpit Fold + Natural Upper Breast Dome
      [
        p(0, -150, 44), // 0 mid-upper sternum
        p(21, -151, 55), // 1 inner breast upper curve (clean separation!)
        p(47, -150, 62), // 2 upper breast rounded curve
        p(72, -151, 5), // 3 anterior axilla fold (PORTAL FRONT-BOT — flush with arm socket!)
        p(78, -153, -19), // 4 armpit / axilla floor (PORTAL BOTTOM, rolled back with shoulder!)
        p(72, -153, -47), // 5 dorsal latissimus fold (PORTAL BACK-BOT!)
        p(41, -152, -51), // 6 broad scapula back
        p(0, -151, -45), // 7 thoracic spine furrow
      ],
      // R2b (Row 3): Mid-Upper Bust Fullness (natural rounded feminine dome -> NEVER pointy or over-inflated!)
      [
        p(0, -167, 45), // 0 sternum cleavage valley
        p(21, -167, 65), // 1 medial upper fullness
        p(47, -168, 76), // 2 rounded upper-mid breast dome
        p(71, -168, 53), // 3 lateral upper fullness
        p(76, -170, 2), // 4 lateral ribcage
        p(68, -170, -36), // 5 upper latissimus flank
        p(39, -169, -47), // 6 mid-upper back
        p(0, -169, -41), // 7 thoracic spine
      ],
      // R3 (Row 4): Bust Lower-Apex Fullness (proportional rounded projection!)
      [
        p(0, -182, 44), // 0 sternum valley (clean separation!)
        p(21, -182, 66), // 1 medial lower fullness
        p(46, -183, 77), // 2 natural rounded breast apex!
        p(70, -183, 54), // 3 lateral lower fullness
        p(74, -185, 6), // 4 lateral ribcage
        p(66, -185, -32), // 5 latissimus flank
        p(36, -184, -43), // 6 broad mid-back
        p(0, -184, -37), // 7 mid-back spine furrow
      ],
      // R3b (Row 5): Lower Breast Curve Tucking Gently into Crease
      [
        p(0, -194, 41), // 0 lower sternum
        p(20, -194, 57), // 1 lower medial round curve
        p(45, -195, 68), // 2 rounded lower breast underside!
        p(66, -195, 43), // 3 lower lateral curve
        p(71, -197, 1), // 4 ribs
        p(63, -197, -30), // 5 lower lat
        p(33, -196, -40), // 6 back
        p(0, -196, -34), // 7 spine
      ],
      // R4 (Row 6): Inframammary Underbust Crease & Ribcage Taper
      [
        p(0, -205, 38), // 0 xiphoid sternum
        p(20, -205, 45), // 1 underbust medial
        p(44, -205, 48), // 2 inframammary crease center!
        p(64, -206, 28), // 3 underbust lateral
        p(68, -207, -4), // 4 lateral ribs
        p(60, -207, -31), // 5 lower latissimus
        p(31, -207, -39), // 6 lower thoracic back
        p(0, -207, -33), // 7 lower thoracic spine
      ],
      // R5 (Row 7): Upper Oblique / Feminine Rib Taper & Lumbar Lordosis Arch!
      [
        p(0, -236, 33),
        p(22, -236, 32),
        p(44, -236, 25),
        p(60, -236, 5),
        p(63, -236, -14),
        p(55, -236, -32),
        p(28, -236, -37),
        p(0, -236, -32), // graceful lumbar lordosis curve!
      ],
      // R6 (Row 8): Natural Feminine Waist (Smooth Hourglass Taper — zero sharp horizontal pinch!)
      [
        p(0, -268, 28), // 0 sleek belly midline
        p(22, -268, 26), // 1 anterior abdominal oblique
        p(43, -268, 17), // 2 front-lateral waist
        p(57, -268, 0), // 3 narrowest waist front-flank
        p(60, -268, -17), // 4 narrowest waist side!
        p(52, -268, -36), // 5 lumbar flank
        p(26, -268, -43), // 6 lumbar paraspinal
        p(0, -268, -39), // 7 lumbar spine hollow (curves smoothly into lifted sacrum/glutes!)
      ],
    ];
  };

  const rowsR = makeTorsoRows(1);
  const rowsL = makeTorsoRows(-1);
  const bustCenterR: BodyVec3 = [46, -174, 58];
  const bustCenterL: BodyVec3 = [-46, -174, 58];
  const waistCenter: BodyVec3 = [0, -268, -6];

  let armR!: ArmSkeletonMeta;
  let armL!: ArmSkeletonMeta;

  for (const side of [1, -1] as const) {
    const rows = side === 1 ? rowsR : rowsL;
    const neck = side === 1 ? neckR : neckL;

    // 1A. Stitch neck bottom seam ring -> Torso Row 0 (Clavicles/Trapezius) 100% WATERTIGHTLY!
    // Neck half-ring (5 pts): throatBase -> scmBot -> neckBase -> neckBackBaseSide -> neckBackBaseMid
    // Torso Row 0 (8 pts):   [0]        -> [1]    -> [2],[3],[4],[5] -> [6]        -> [7]
    const n0 = neck.throatBase;
    const n1 = neck.scmBot;
    const n2 = neck.neckBase;
    const n3 = neck.neckBackBaseSide;
    const n4 = neck.neckBackBaseMid;
    const r0 = rows[0];

    col.emitQuad(n0, n1, r0[1], r0[0], pal.base, '#e8c7b5', 7, side, true, [0, 0.3, 0.95]);
    col.emitQuad(n1, n2, r0[2], r0[1], pal.lit, '#f2d8c8', 7, side, false, [side * 0.3, 0.5, 0.8]);
    // Smooth trapezius/shoulder fan from lateral neckBase -> clavicle/acromion/posterior trap!
    col.emitTri(n2, r0[3], r0[2], pal.lit, '#f2d8c8', 7, side, [side * 0.5, 0.75, 0.4]);
    col.emitTri(n2, r0[4], r0[3], pal.lit, '#f2d8c8', 7, side, [side * 0.65, 0.75, 0.05]);
    col.emitTri(n2, r0[5], r0[4], pal.base, '#e8c7b5', 7, side, [side * 0.6, 0.7, -0.4]);
    col.emitQuad(n2, n3, r0[6], r0[5], pal.warm, '#ddb49e', 7, side, true, [side * 0.45, 0.5, -0.75]);
    col.emitQuad(n3, n4, r0[7], r0[6], pal.shadow, '#c99a84', 7, side, false, [side * 0.15, 0.4, -0.9]);

    // 1B. Stitch Torso Rows 0..7 leaving ONLY the exact 6-edge oval Shoulder Portal open at (R0[4], R1[3], R2[3], R2[4], R2[5], R1[5])!
    for (let r = 0; r < rows.length - 1; r++) {
      for (let c = 0; c < 7; c++) {
        // Leave exact anatomical shoulder socket open on rows 0..1, cols 3..4 so the arm welds watertightly!
        if ((r === 0 || r === 1) && (c === 3 || c === 4)) continue;

        const a = rows[r][c];
        const b = rows[r][c + 1];
        const cc = rows[r + 1][c + 1];
        const d = rows[r + 1][c];
        const centerY = (a[1] + d[1]) * 0.5;
        const midPt = scale3(add3(add3(a, b), add3(cc, d)), 0.25);
        const outH = norm3(sub3(midPt, [0, centerY, -10]));
        const isBack = c >= 5;
        const triRgb = isBack ? pal.warm : pal.base;
        col.emitQuad(a, b, cc, d, triRgb, '#e8c7b5', 7, side, (r + c) % 2 === 0, outH);
      }
    }

    // Close clean corner bridges around the 6-vertex shoulder socket:
    // Portal perimeter vertices (in order around glenohumeral joint):
    //   pTop = rows[0][4] (acromion)
    //   pAntTop = rows[0][3] (lateral clavicle / ant deltoid)
    //   pAntMid = rows[1][3] (pec-deltoid crease)
    //   pAxFront = rows[2][3] (anterior axilla wall)
    //   pAxBot = rows[2][4] (armpit floor)
    //   pAxBack = rows[2][5] (posterior axilla / lat fold)
    //   pPostMid = rows[1][5] (posterior deltoid)
    //   pPostTop = rows[0][5] (scapular spine / posterior trap)
    // Look! That is an EXACT 8-VERTEX CLOSED LOOP on the torso side wall with ZERO loose edges!!
    const shoulderPortal8: BodyVec3[] = [
      rows[0][4], // 0: Top (acromion)
      rows[0][3], // 1: Front-Top (clavicle/ant-delt)
      rows[1][3], // 2: Front (pec fold)
      rows[2][3], // 3: Front-Bottom (ant axilla)
      rows[2][4], // 4: Bottom (armpit floor)
      rows[2][5], // 5: Back-Bottom (lat fold)
      rows[1][5], // 6: Back (post-delt)
      rows[0][5], // 7: Back-Top (trap/scapula)
    ];

    // (Lower body continues seamlessly & watertightly from waist Row R6 below — zero hem cap!)

    // ==================== 2. CURVED ARTICULATED ARM, ELBOW BREAK & SHORTER CURVED FOREARM ====================
    // Anatomically proportional to Head Height:
    //  - Shoulder pivot: [sgn * 83, -130, -21] (centered cleanly inside the convex glenohumeral portal -> ZERO inverted axilla!)
    //  - Upper arm L = 153 (elbow sits right at waist height Y = -275, drawn back at Z = -32!)
    //  - Forearm L = 127 (0.83x upper arm -> VISIBLY SHORTER + anatomical brachioradialis curve!)
    const shoulderPivot: BodyVec3 = [side * 83, -130, -21];
    const elbowPivot: BodyVec3 = [side * 132, -275, -32];
    const wristPivot: BodyVec3 = [side * 160, -395, -8];

    const upperDir = norm3(sub3(elbowPivot, shoulderPivot));
    const forearmDir = norm3(sub3(wristPivot, elbowPivot));

    // Helper: builds an anatomically contoured 8-vertex cross-section along the arm/forearm
    // Vertex index matches shoulderPortal8 order:
    //  0=lateral/outer(deltoid/dorsal-radial), 1=ant-outer, 2=anterior(biceps/front), 3=ant-inner,
    //  4=medial/inner(axilla/ulnar-inner), 5=post-inner, 6=posterior(triceps/olecranon), 7=post-outer
    const buildArmRing8 = (
      center: BodyVec3,
      axis: BodyVec3,
      rOuter: number,
      rInner: number,
      rAnt: number,
      rPost: number,
      olecranonBoost = 0,
      cubitalRecess = 0
    ): BodyVec3[] => {
      const upRef: BodyVec3 = [0, 0, 1];
      const vOutRaw = cross3(upRef, axis);
      const vOut = norm3(vOutRaw[0] * side >= 0 ? vOutRaw : scale3(vOutRaw, -1));
      const vAntRaw = cross3(axis, vOut);
      const vAnt = norm3(vAntRaw[2] >= 0 ? vAntRaw : scale3(vAntRaw, -1));

      const ringPt = (aRad: number): BodyVec3 => {
        const cA = Math.cos(aRad); // +1 = outer, -1 = inner
        const sA = Math.sin(aRad); // +1 = anterior, -1 = posterior
        const radLat = cA >= 0 ? rOuter : rInner;
        const radAP = sA >= 0 ? rAnt : rPost;
        const dLat = cA * radLat;
        let dAP = sA * radAP;
        if (sA < -0.7) dAP -= olecranonBoost * Math.abs(sA);
        if (sA > 0.7) dAP -= cubitalRecess * sA;
        return [
          center[0] + vOut[0] * dLat + vAnt[0] * dAP,
          center[1] + vOut[1] * dLat + vAnt[1] * dAP,
          center[2] + vOut[2] * dLat + vAnt[2] * dAP,
        ];
      };

      const pts: BodyVec3[] = [];
      for (let i = 0; i < 8; i++) {
        pts.push(ringPt((i * Math.PI) / 4));
      }
      return pts;
    };

    // Sculpted curved limb centerline stations (organic soft feminine musculature — ZERO straight pipe repetition!)
    const uPt = (t: number, curveLat = 0, curveAnt = 0): BodyVec3 => [
      lerp(shoulderPivot[0], elbowPivot[0], t) + side * curveLat,
      lerp(shoulderPivot[1], elbowPivot[1], t),
      lerp(shoulderPivot[2], elbowPivot[2], t) + curveAnt,
    ];
    const fPt = (u: number, curveLat = 0, curveAnt = 0): BodyVec3 => [
      lerp(elbowPivot[0], wristPivot[0], u) + side * curveLat,
      lerp(elbowPivot[1], wristPivot[1], u),
      lerp(elbowPivot[2], wristPivot[2], u) + curveAnt,
    ];

    const armRings: BodyVec3[][] = [
      // 0: Exact Torso Shoulder Portal (welds 100% watertightly!)
      shoulderPortal8,
      // 1: Deltoid Cap Ring 1 (sleek feminine deltoid dome — centered cleanly outward from shoulderPortal8!)
      buildArmRing8(uPt(0.14, 3.2, 0.5), upperDir, 22.0, 20.0, 22.0, 21.6),
      // 2: Deltoid Insertion / Axilla Clear Ring 2
      buildArmRing8(uPt(0.28, 2.2, 1.0), upperDir, 20.8, 19.4, 21.2, 20.8),
      // 3: Mid Upper Arm (soft feminine biceps/triceps fullness!)
      buildArmRing8(uPt(0.52, 1.4, 2.0), upperDir, 20.4, 18.8, 21.2, 20.6),
      // 4: Distal Upper Arm Supracondylar Taper
      buildArmRing8(uPt(0.79, 0.2, 0.8), upperDir, 18.6, 17.4, 18.8, 18.6),
      // 5: Pre-Elbow Joint Break Ring ("ponto de quebrar a repetição")
      buildArmRing8(uPt(0.92, 0.0, 0.0), upperDir, 18.2, 17.2, 17.8, 18.4, 0.7, 0.6),
      // 6: ELBOW JOINT CORE (subtle anatomical olecranon + soft cubital fold!)
      buildArmRing8(elbowPivot, norm3(add3(upperDir, forearmDir)), 18.4, 17.4, 17.0, 19.0, 1.5, 1.2),
      // 7: Post-Elbow / Proximal Forearm Joint Break
      buildArmRing8(fPt(0.10, 1.8, 1.5), forearmDir, 19.2, 17.0, 18.0, 17.6, 0.5, 0.4),
      // 8: Proximal Forearm Brachioradialis Muscle Curve (widest graceful forearm swell!)
      buildArmRing8(fPt(0.25, 4.2, 3.2), forearmDir, 20.2, 16.4, 18.4, 17.2),
      // 9: Mid Forearm Curved Taper (progressive twist zone — fuller smooth feminine volume!)
      buildArmRing8(fPt(0.50, 2.8, 2.2), forearmDir, 17.6, 15.2, 16.0, 15.4),
      // 10: Distal Forearm Smooth Taper (never pinched!)
      buildArmRing8(fPt(0.76, 1.2, 1.0), forearmDir, 14.2, 12.6, 13.4, 12.8),
      // 11: Pre-Wrist Styloid Break Ring
      buildArmRing8(fPt(0.92, 0.4, 0.4), forearmDir, 11.4, 10.6, 12.6, 11.8),
      // 12: Slender Anatomical Oval Wrist (welds 1-to-1 watertightly into Sculpted Hand!)
      buildArmRing8(wristPivot, forearmDir, 9.4, 8.8, 13.4, 12.4),
    ];

    const armRingCenters: BodyVec3[] = [
      [side * 79, -133, -22],
      uPt(0.14, 3.2, 0.5),
      uPt(0.28, 2.2, 1.0),
      uPt(0.52, 1.4, 2.0),
      uPt(0.79, 0.2, 0.8),
      uPt(0.92, 0.0, 0.0),
      elbowPivot,
      fPt(0.10, 1.8, 1.5),
      fPt(0.25, 4.2, 3.2),
      fPt(0.50, 2.8, 2.2),
      fPt(0.76, 1.2, 1.0),
      fPt(0.92, 0.4, 0.4),
      wristPivot,
    ];

    // Stitch all arm & curved forearm rings watertightly!
    for (let r = 0; r < armRings.length - 1; r++) {
      const cur = armRings[r];
      const nxt = armRings[r + 1];
      const cMid = scale3(add3(armRingCenters[r], armRingCenters[r + 1]), 0.5);
      for (let i = 0; i < 8; i++) {
        const ni = (i + 1) % 8;
        const mPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
        const outH = norm3(sub3(mPt, cMid));
        const isInner = i >= 3 && i <= 5;
        col.emitQuad(
          cur[i],
          cur[ni],
          nxt[ni],
          nxt[i],
          isInner ? pal.warm : pal.base,
          '#e8c7b5',
          7,
          side,
          (r + i) % 2 === 0,
          outH
        );
      }
    }

    // ==================== 3. SCULPTED 5-FINGER HAND + KNUCKLE CORES + U-NAIL CAVITIES ====================
    const wristRing = armRings[armRings.length - 1];
    const fingers = buildSculptedHand(side, wristRing, wristPivot, forearmDir, col, pal);

    // Kinematic axes for natural human shoulder/elbow/forearm motion:
    //  - raiseAxis: abducts arm laterally overhead (R: +Z raises +X arm UP in +Y; L: -Z raises -X arm UP in +Y!)
    //  - reachAxis: swings upper arm forward (+Z) and slightly medially in front of chest for Joinha!
    //  - elbowAxis: bends forearm smoothly forward (+Z) & upward (+Y) right in front of the chest!
    const raiseAxis: BodyVec3 = [0, 0, side];
    const reachAxis = norm3([-0.96, 0.08 * side, -0.24 * side]);
    const elbowAxis = norm3([-0.94, 0.14 * side, -0.30 * side]);

    const armMeta: ArmSkeletonMeta = {
      side,
      shoulderPivot,
      elbowPivot,
      wristPivot,
      forearmAxis: forearmDir,
      elbowAxis,
      raiseAxis,
      reachAxis,
      fingers,
    };
    if (side === 1) armR = armMeta;
    else armL = armMeta;
  }

  // ==================== 4. COMPLETE LOWER BODY: ROUNDED HIPS, LIFTED GLUTES, LEGS & 5-TOE FEET ====================
  const waistRowR = rowsR[rowsR.length - 1];
  const waistRowL = rowsL[rowsL.length - 1];
  const lowerBody = buildSpatialLowerBodyGeometry(waistRowR, waistRowL, col, pal);

  return {
    tris: col.tris,
    armR,
    armL,
    legR: lowerBody.legR,
    legL: lowerBody.legL,
    bustCenterR,
    bustCenterL,
    waistCenter,
    hipCenter: lowerBody.hipCenter,
    gluteCenterR: lowerBody.gluteCenterR,
    gluteCenterL: lowerBody.gluteCenterL,
  };
}

/**
 * Adaptive target edge length for Full Body (`part 7`) inside the Botsch-Kobbelt Remesher:
 *  - SPENDS triangles where feminine curvature & joint articulation matter:
 *      neck/clavicle, separated breasts, shoulder/axilla, elbow/forearm/wrist,
 *      rounded hips & lifted glute S-curve, infragluteal fold, knees, sculpted calves & slim ankles!
 *  - SAVES triangles aggressively on broad/less-seen areas:
 *      broad upper/mid back (`25.5`), mid-thigh broad shaft (`14.2`).
 */
export function evalUpperBodyTargetEdgeLen(p: BodyVec3, densityScale: number): number {
  const x = p[0];
  const y = p[1];
  const z = p[2];
  const ax = Math.abs(x);

  // ---- LOWER BODY ZONES (y < -280 && ax < 96 — strictly pelvis, glutes & legs, separate from forearms!) ----
  if (y < -280 && ax < 96) {
    // Slim ankle & malleoli transition (meets pinned 8-vert ankle seam cleanly!)
    if (y < -792) return 7.4 * densityScale;
    // Sculpted feminine calf (fuller gastrocnemius curve -> smooth curved silhouette!)
    if (y < -645) return 9.4 * densityScale;
    // 3-ring anatomical knee joint break (patella + popliteal hollow -> clean bend!)
    if (y < -582) return 8.6 * densityScale;
    // Full anatomical tapering thigh shaft (crisp sculpted finish -> never shrinks or flattens!)
    if (y < -412) return 10.8 * densityScale;
    // Rounded feminine hips, lifted glutes & smooth infragluteal transition (uniform density -> ZERO crushed band!)
    return (z < -24 ? 10.6 : 11.4) * densityScale;
  }

  // Smooth lumbar-to-glute back transition (y in -280..-220, z < -20): graduates smoothly from 24 -> 11.5 (zero horizontal step!)
  if (ax < 74 && z < -20 && y < -220 && y >= -280) {
    const tLumbar = clamp((-220 - y) / 60, 0, 1);
    return lerp(23.5, 11.5, tLumbar) * densityScale;
  }
  // Broad upper/mid BACK (`z < -24` on upper torso): LARGE economical triangles ("muito maior nas costas"!)
  if (ax < 72 && z < -24 && y < -118 && y >= -220) {
    return 24.5 * densityScale;
  }
  // Postero-lateral flank / ribs transition
  if (ax < 76 && z < -12 && y < -172 && y >= -280) {
    return 17.5 * densityScale;
  }
  // Neck-to-clavicle transition (matches neck remesh cleanly!)
  if (y >= -124 && ax < 80) {
    return (z > 0 ? 9.4 : 14.0) * densityScale;
  }
  // Separated breasts & inframammary underbust crease (smooth sculpted feminine contour!)
  if (ax < 74 && y < -126 && y > -216 && z > 12) {
    return 10.2 * densityScale;
  }
  // Shoulder cap & axilla elastic joint zone (finer fold finish -> elastic stretch without creases!)
  if (ax >= 66 && ax <= 126 && y > -176 && y < -100) {
    return 7.4 * densityScale;
  }
  // Elbow joint break zone (olecranon + cubital fold)
  if (ax > 110 && ax < 164 && y > -306 && y < -250) {
    return 6.8 * densityScale;
  }
  // Wrist joint transition zone (meets 12-vert sculpted palm cleanly!)
  if (ax > 144 && y < -368) {
    return 5.6 * densityScale;
  }
  // Curved shorter forearm (fine smooth finish -> zero pinch during pronation/supination twist!)
  if (ax > 122 && y <= -296) {
    return 6.6 * densityScale;
  }
  // Upper-arm shaft (fine smooth organic contour — prevents circumferential collapse!)
  if (ax > 98 && y <= -172 && y >= -254) {
    return 8.4 * densityScale;
  }
  // Feminine waist curve & front abdomen
  if (ax < 74 && y <= -216) {
    return (z > 4 ? 14.0 : 20.5) * densityScale;
  }

  return 14.5 * densityScale;
}

/**
 * Bakes per-vertex anatomical full-body deformation weights (shoulders, progressive forearm twist,
 * 5 fingers, separated bust, hourglass waist, proportional hips, lifted glutes, and articulated legs/feet)
 * so 60 FPS real-time poses run with ZERO per-frame allocations!
 */
export function bakeSpatialBodyRigMeta(
  restPos: Float32Array,
  triPart: Uint8Array,
  triSideSign: Int8Array,
  triCount: number,
  armR: ArmSkeletonMeta,
  armL: ArmSkeletonMeta,
  legR: LegSkeletonMeta,
  legL: LegSkeletonMeta,
  bustCenterR: BodyVec3,
  bustCenterL: BodyVec3,
  waistCenter: BodyVec3,
  hipCenter: BodyVec3,
  gluteCenterR: BodyVec3,
  gluteCenterL: BodyVec3,
  triFingerId?: Int8Array,
  vertFingerU?: Float32Array
): SpatialBodyRigMeta {
  const vCount = triCount * 3;
  const bodyZone = new Uint8Array(vCount);
  const bodySide = new Int8Array(vCount);
  const bustW = new Float32Array(vCount);
  const waistW = new Float32Array(vCount);
  const hipW = new Float32Array(vCount);
  const gluteW = new Float32Array(vCount);
  const legHipW = new Float32Array(vCount);
  const legKneeW = new Float32Array(vCount);
  const legAnkleW = new Float32Array(vCount);
  const legToeW = new Float32Array(vCount);
  const clavCompressW = new Float32Array(vCount);
  const latExpandW = new Float32Array(vCount);
  const shoulderW = new Float32Array(vCount);
  const elbowW = new Float32Array(vCount);
  const forearmT = new Float32Array(vCount);
  const fingerMcpW = new Float32Array(vCount);
  const fingerPipW = new Float32Array(vCount);
  const fingerDipW = new Float32Array(vCount);
  const bodyTriList: number[] = [];

  for (let ti = 0; ti < triCount; ti++) {
    const part = triPart[ti];
    if (part !== 7 && part !== 8 && part !== 9 && part !== 4) continue;
    let triActive = part === 7 || part === 8 || part === 9;

    const fId = triFingerId ? triFingerId[ti] : -1;
    const vBase = ti * 3;

    for (let k = 0; k < 3; k++) {
      const vi = vBase + k;
      const p3 = vi * 3;
      const x = restPos[p3];
      const y = restPos[p3 + 1];
      const z = restPos[p3 + 2];
      const ax = Math.abs(x);
      const sgn: -1 | 0 | 1 =
        x > 1.2 ? 1 : x < -1.2 ? -1 : (triSideSign[vi] as -1 | 0 | 1);
      bodySide[vi] = sgn;

      // Neck lower transition participates gently in clavicle compression when arms raise!
      if (part === 4) {
        if (y < -86 && ax > 16) {
          const cw = smoothstep(-86, -104, y) * smoothstep(16, 40, ax) * 0.45;
          if (cw > 0.01) {
            clavCompressW[vi] = cw;
            bodyZone[vi] = 1;
            triActive = true;
          }
        }
        continue;
      }

      // Sculpted 5-Toe Foot (`part === 9`): 100% follows hip, knee, and ankle of its leg + 3D toe flexion at MTP ball joint!
      if (part === 9) {
        bodyZone[vi] = 10;
        legHipW[vi] = 1.0;
        legKneeW[vi] = 1.0;
        legAnkleW[vi] = 1.0;
        const leg = sgn >= 0 ? legR : legL;
        const fdx = leg.toePivot[0] - leg.anklePivot[0];
        const fdz = leg.toePivot[2] - leg.anklePivot[2];
        const fLen = Math.hypot(fdx, fdz) || 1;
        const dToe = ((x - leg.toePivot[0]) * fdx + (z - leg.toePivot[2]) * fdz) / fLen;
        legToeW[vi] = clamp(smoothstep(-2.2, 4.2, dToe), 0, 1);
        continue;
      }

      const arm = sgn >= 0 ? armR : armL;
      const sh = arm.shoulderPivot;
      const el = arm.elbowPivot;
      const wr = arm.wristPivot;

      // Project onto upper arm bone (shoulder -> elbow) and forearm bone (elbow -> wrist)
      const uVec = sub3(el, sh);
      const uLen2 = dot3(uVec, uVec) || 1;
      const uProj = dot3([x - sh[0], y - sh[1], z - sh[2]], uVec) / uLen2;

      const fVec = sub3(wr, el);
      const fLen2 = dot3(fVec, fVec) || 1;
      const fProj = dot3([x - el[0], y - el[1], z - el[2]], fVec) / fLen2;

      if (part === 8) {
        // Sculpted hand & 5 articulated fingers: 100% follows shoulder, elbow, and full forearm twist!
        shoulderW[vi] = 1.0;
        elbowW[vi] = 1.0;
        forearmT[vi] = 1.0;
        if (fId >= 0 && fId <= 4) {
          bodyZone[vi] = 4 + fId;
          const u = vertFingerU ? vertFingerU[vi] : 0;
          const isThumb = fId === 0;
          const uJ1 = isThumb ? 0.42 : 0.46;
          const uJ2 = isThumb ? 0.72 : 0.76;
          // Smooth knuckle-core ("miolo") transitions across MCP, PIP, DIP!
          fingerMcpW[vi] = smoothstep(0.0, 0.12, u);
          fingerPipW[vi] = smoothstep(uJ1 - 0.07, uJ1 + 0.07, u);
          fingerDipW[vi] = smoothstep(uJ2 - 0.06, uJ2 + 0.06, u);
        } else {
          bodyZone[vi] = 3; // palm
        }
        continue;
      }

      // part === 7 (torso + shoulders + arms + forearms + pelvis + lifted glutes + legs)
      // Strictly separate lower-body pelvis/hips/legs (ax <= 89) from upper-arms/elbows/forearms (ax >= 92)!
      const torsoArmSplitX =
        y < -260 ? 89.5 : y < -210 ? lerp(76.5, 89.5, smoothstep(-210, -260, y)) : 76.5;

      let sw = 0;
      if (y < -154 && ax <= torsoArmSplitX) {
        sw = 0;
      } else if (y < -178 && ax > 90.5) {
        // Every upper-arm, elbow & forearm vertex below the armpit (ax > 90.5) moves 100% with the shoulder!
        sw = 1.0;
      } else if (y < -154) {
        const armWallGate = smoothstep(torsoArmSplitX, torsoArmSplitX + 5.5, ax);
        const downArmRamp = smoothstep(0.04, 0.24, uProj);
        sw = clamp(Math.max(downArmRamp, armWallGate * smoothstep(0.01, 0.18, uProj)) * armWallGate, 0, 1);
      } else {
        // Smooth monotonic ramp from lateral clavicle (ax = 78) across acromion (ax = 98) to deltoid (ax = 101)
        const topFactor = smoothstep(-148, -112, y);
        const startX = lerp(74.0, 78.0, topFactor);
        const endX = lerp(105.0, 101.0, topFactor);
        sw = smoothstep(startX, endX, ax);
      }
      shoulderW[vi] = sw;

      if (sw > 0.02) {
        bodyZone[vi] = 2;
        const elBlend =
          fProj > -0.14
            ? smoothstep(-0.14, 0.12, fProj)
            : smoothstep(0.86, 1.05, uProj) * 0.5;
        elbowW[vi] = clamp(elBlend, 0, 1);
        if (fProj > 0.02 && ax > 96) {
          forearmT[vi] = smoothstep(0.04, 0.96, fProj);
        }
      } else if (y < -374 && ax <= 95) {
        // ---- LOWER BODY LEG RIG WEIGHTS (HIP -> 3-RING KNEE -> SLIM ANKLE!) ----
        bodyZone[vi] = 9;
        const crotchSafe = y > -404 ? smoothstep(4, 16, ax) : 1.0;
        legHipW[vi] = clamp(smoothstep(-374, -424, y) * crotchSafe, 0, 1);
        legKneeW[vi] = clamp(smoothstep(-592, -644, y), 0, 1);
        legAnkleW[vi] = clamp(smoothstep(-820, -844, y), 0, 1);
      } else {
        bodyZone[vi] = 1;
      }

      // === TORSO & PELVIS ANATOMICAL WEIGHTS (BUST, WAIST, PROPORTIONAL HIPS, LIFTED GLUTES, CLAVICLE, LATS) ===
      if (ax < 95 && sw < 0.02) {
        // 1. Independently Separated Bust Morph Weight
        const bc = sgn >= 0 ? bustCenterR : bustCenterL;
        if (sgn !== 0 && z > 20 && y < -128 && y > -210 && ax > 12 && ax < 74) {
          const dx = (x - bc[0]) / 31.0;
          const dy = (y - bc[1]) / 42.0;
          const d2 = dx * dx + dy * dy;
          const sternumSep = smoothstep(12, 23, ax);
          const underCut = smoothstep(-209, -195, y);
          const upperFade = smoothstep(-128, -148, y);
          const frontFade = smoothstep(20, 40, z);
          const bw = Math.exp(-d2 * 1.18) * sternumSep * underCut * upperFade * frontFade;
          bustW[vi] = clamp(bw, 0, 1);
        }

        // 2. Feminine Hourglass Waist Taper Weight
        if (y < -206 && y > -318 && ax < 76) {
          const wy = Math.exp(-Math.pow((y - waistCenter[1]) / 32.0, 2));
          waistW[vi] = clamp(wy * smoothstep(6, 26, ax), 0, 1);
        }

        // 3. Proportional Feminine Hip Morph Weight (expands/contracts BOTH front/back AND lateral width smoothly into upper thighs!)
        if (y < -274 && y > -510 && ax < 98) {
          const hy =
            y >= hipCenter[1]
              ? Math.exp(-Math.pow((y - hipCenter[1]) / 46.0, 2))
              : Math.exp(-Math.pow((y - hipCenter[1]) / 82.0, 2));
          const waistFade = smoothstep(-274, -304, y);
          const thighFade = 1 - smoothstep(-445, -508, y);
          hipW[vi] = clamp(hy * waistFade * thighFade, 0, 1);
        }

        // 4. Cohesive Lifted Glute Fullness Weight (carries midline vinco outward ~74% with glutes -> NEVER "2 morros"!)
        if (y < -282 && y > -418 && z < -18 && ax < 86) {
          const gc = sgn >= 0 ? gluteCenterR : gluteCenterL;
          const dx = (Math.max(ax, 14) - Math.abs(gc[0])) / 38.0;
          const dy = (y - gc[1]) / 38.0;
          const d2 = dx * dx + dy * dy;
          const cleftCohesion = 0.74 + 0.26 * smoothstep(0, 22, ax);
          const backFade = smoothstep(-18, -44, z);
          const infraCut = smoothstep(-416, -392, y);
          gluteW[vi] = clamp(Math.exp(-d2 * 0.88) * cleftCohesion * backFade * infraCut, 0, 1);
        }

        // 5. Clavicle Compression Weight
        if (y > -140 && y < -96 && ax > 20 && ax < 96) {
          const cyW = Math.exp(-Math.pow((y + 114) / 18.0, 2));
          const cxW = smoothstep(20, 52, ax) * (1 - smoothstep(74, 96, ax));
          clavCompressW[vi] = clamp(cyW * cxW, 0, 1);
        }

        // 6. Latissimus Dorsi Expansion Weight
        if (y < -148 && y > -246 && ax > 24 && ax < 78 && z < 4) {
          const lyW = Math.exp(-Math.pow((y + 186) / 40.0, 2));
          const lxW = smoothstep(24, 54, ax) * (1 - smoothstep(66, 78, ax));
          const lzW = smoothstep(4, -24, z);
          latExpandW[vi] = clamp(lyW * lxW * lzW, 0, 1);
        }
      }
    }

    if (triActive) bodyTriList.push(ti);
  }

  // ---- PRECOMPUTE COMPACT WELDED-NODE ELASTIC RELAXATION GRAPH FOR SHOULDER / AXILLA ZONE (ZERO PER-FRAME GC!) ----
  // Welds triangle corners in the shoulder/axilla zone (part 7, |X| in 56..132, Y in -200..-98) so 4 fast
  // elastic spring passes stretch/compress the shoulder skin organically when raising or reaching the arms!
  const elasticVertToNode = new Int32Array(vCount).fill(-1);
  const posKeyToNode = new Map<string, number>();
  const nodeWeightArr: number[] = [];
  const nodeSideArr: number[] = [];
  const nodeNbrSets: Set<number>[] = [];

  const getOrMakeElasticNode = (vi: number): number => {
    const p3 = vi * 3;
    const x = restPos[p3];
    const y = restPos[p3 + 1];
    const z = restPos[p3 + 2];
    const ax = Math.abs(x);
    if (ax < 34 || ax > 138 || y < -202 || y > -90) return -1;
    const key = `${Math.round(x * 20)}_${Math.round(y * 20)}_${Math.round(z * 20)}`;
    let nid = posKeyToNode.get(key);
    if (nid === undefined) {
      nid = nodeWeightArr.length;
      posKeyToNode.set(key, nid);
      const sw = shoulderW[vi];
      // Covers full trapezius/clavicle -> deltoid -> axilla transition so top & bottom skin glide elastically!
      const foldBand = Math.sin(clamp(sw, 0, 1) * Math.PI);
      const spatialEnv =
        smoothstep(36, 54, ax) *
        (1 - smoothstep(108, 134, ax)) *
        smoothstep(-196, -162, y) *
        (1 - smoothstep(-98, -90, y));
      const w = clamp(Math.max(foldBand, spatialEnv * 0.88) * spatialEnv, 0, 1);
      nodeWeightArr.push(w);
      nodeSideArr.push(x >= 0 ? 1 : -1);
      nodeNbrSets.push(new Set<number>());
    }
    return nid;
  };

  for (let idx = 0; idx < bodyTriList.length; idx++) {
    const ti = bodyTriList[idx];
    if (triPart[ti] !== 7) continue;
    const v0 = ti * 3;
    const n0 = getOrMakeElasticNode(v0);
    const n1 = getOrMakeElasticNode(v0 + 1);
    const n2 = getOrMakeElasticNode(v0 + 2);
    if (n0 >= 0) elasticVertToNode[v0] = n0;
    if (n1 >= 0) elasticVertToNode[v0 + 1] = n1;
    if (n2 >= 0) elasticVertToNode[v0 + 2] = n2;
    if (n0 >= 0 && n1 >= 0 && n0 !== n1) {
      nodeNbrSets[n0].add(n1);
      nodeNbrSets[n1].add(n0);
    }
    if (n1 >= 0 && n2 >= 0 && n1 !== n2) {
      nodeNbrSets[n1].add(n2);
      nodeNbrSets[n2].add(n1);
    }
    if (n2 >= 0 && n0 >= 0 && n2 !== n0) {
      nodeNbrSets[n2].add(n0);
      nodeNbrSets[n0].add(n2);
    }
  }

  const elasticNodeCount = nodeWeightArr.length;
  const elasticNodeWeight = new Float32Array(nodeWeightArr);
  const elasticNodeSide = new Int8Array(nodeSideArr);
  const elasticNodeNbrOffsets = new Uint32Array(elasticNodeCount + 1);
  let totalNbrs = 0;
  for (let i = 0; i < elasticNodeCount; i++) {
    elasticNodeNbrOffsets[i] = totalNbrs;
    totalNbrs += nodeNbrSets[i].size;
  }
  elasticNodeNbrOffsets[elasticNodeCount] = totalNbrs;
  const elasticNodeNbrs = new Uint32Array(totalNbrs);
  let cursor = 0;
  for (let i = 0; i < elasticNodeCount; i++) {
    nodeNbrSets[i].forEach((nb) => {
      elasticNodeNbrs[cursor++] = nb;
    });
  }

  return {
    armR,
    armL,
    legR,
    legL,
    bustCenterR,
    bustCenterL,
    waistCenter,
    hipCenter,
    gluteCenterR,
    gluteCenterL,
    bodyZone,
    bodySide,
    bustW,
    waistW,
    hipW,
    gluteW,
    legHipW,
    legKneeW,
    legAnkleW,
    legToeW,
    clavCompressW,
    latExpandW,
    shoulderW,
    elbowW,
    forearmT,
    fingerMcpW,
    fingerPipW,
    fingerDipW,
    bodyTriIndices: new Uint32Array(bodyTriList),
    elasticNodeCount,
    elasticVertToNode,
    elasticNodeWeight,
    elasticNodeSide,
    elasticNodeNbrOffsets,
    elasticNodeNbrs,
    elasticPosX: new Float32Array(elasticNodeCount),
    elasticPosY: new Float32Array(elasticNodeCount),
    elasticPosZ: new Float32Array(elasticNodeCount),
    elasticTmpX: new Float32Array(elasticNodeCount),
    elasticTmpY: new Float32Array(elasticNodeCount),
    elasticTmpZ: new Float32Array(elasticNodeCount),
  };
}

/** Rodrigues rotation of point (x,y,z) around pivot + unit axis (zero heap allocations!) */
let _rx = 0;
let _ry = 0;
let _rz = 0;
function rotatePointAroundAxis(
  x: number,
  y: number,
  z: number,
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  angleRad: number
): void {
  const vx = x - px;
  const vy = y - py;
  const vz = z - pz;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const oneMC = 1 - c;
  const dot = vx * ax + vy * ay + vz * az;
  const cx = ay * vz - az * vy;
  const cy = az * vx - ax * vz;
  const cz = ax * vy - ay * vx;
  _rx = px + vx * c + cx * s + ax * dot * oneMC;
  _ry = py + vy * c + cy * s + ay * dot * oneMC;
  _rz = pz + vz * c + cz * s + az * dot * oneMC;
}

/**
 * Zero-allocation 60 FPS upper-body, shoulder, progressive forearm-twist, separated-bust,
 * waist-taper & 5-finger knuckle-core deformation (recomputes strictly FLAT normals!).
 */
export function applySpatialBodyAndHandPose(
  restPos: Float32Array,
  livePos: Float32Array,
  liveNorm: Float32Array,
  wireLive: Float32Array,
  rig: SpatialBodyRigMeta,
  pose: SpatialBodyPoseState
): void {
  const {
    armR,
    armL,
    legR,
    legL,
    bustCenterR,
    bustCenterL,
    hipCenter,
    gluteCenterR,
    gluteCenterL,
    bodyZone,
    bodySide,
    bustW,
    waistW,
    hipW,
    gluteW,
    legHipW,
    legKneeW,
    legAnkleW,
    legToeW,
    clavCompressW,
    latExpandW,
    shoulderW,
    elbowW,
    forearmT,
    fingerMcpW,
    fingerPipW,
    fingerDipW,
    bodyTriIndices,
  } = rig;

  const bustDelta = (clamp(pose.bustSize, 0, 1) - 0.48) * 2.0; // -0.96 .. +1.04
  const waistDelta = (clamp(pose.waistTaper, 0, 1) - 0.55) * 2.0; // -1.1 .. +0.9
  const hipDelta = (clamp(pose.hipSize ?? 0.52, 0, 1) - 0.52) * 2.0; // -1.04 .. +0.96
  const gluteDelta = (clamp(pose.gluteLift ?? 0.56, 0, 1) - 0.56) * 2.0; // -1.12 .. +0.88
  const kneeFlexPose = clamp(pose.kneeFlex ?? 0, 0, 1);
  const legStridePose = clamp(pose.legStride ?? 0, -1, 1);

  // Per-side effective pose (allows single-arm Joinha on right arm while left arm stays relaxed!)
  const getSideParams = (sgn: number) => {
    if (pose.activeArm === 'R' && sgn < 0) {
      return {
        armRaise: 0.0,
        armReach: 0.0,
        elbowFlex: 0.06,
        forearmTwist: 0.0,
        fingerCurl: 0.14,
        thumbPose: 0.08,
      };
    }
    const isJoinha = pose.preset === 'joinha' || (pose.thumbPose > 0.65 && pose.fingerCurl > 0.75);
    return {
      armRaise: clamp(pose.armRaise, 0, 1),
      armReach: isJoinha ? 0.52 : pose.armRaise * 0.1,
      elbowFlex: clamp(pose.elbowFlex, 0, 1),
      forearmTwist: clamp(pose.forearmTwist, -1, 1),
      fingerCurl: clamp(pose.fingerCurl, 0, 1),
      thumbPose: clamp(pose.thumbPose, -1, 1),
    };
  };

  const pR = getSideParams(1);
  const pL = getSideParams(-1);

  for (let idx = 0; idx < bodyTriIndices.length; idx++) {
    const ti = bodyTriIndices[idx];
    const vBase = ti * 3;

    for (let k = 0; k < 3; k++) {
      const vi = vBase + k;
      const p3 = vi * 3;
      let x = restPos[p3];
      let y = restPos[p3 + 1];
      let z = restPos[p3 + 2];

      const sgn = bodySide[vi];
      const sp = sgn >= 0 ? pR : pL;
      const arm = sgn >= 0 ? armR : armL;
      const leg = sgn >= 0 ? legR : legL;
      const zone = bodyZone[vi];

      // ---- 1. SEPARATED PROPORTIONAL ROUNDED TEARDROP BUST MORPH (clean sternum separation!) ----
      const bw = bustW[vi];
      if (bw > 0.001 && Math.abs(bustDelta) > 0.001) {
        const bc = sgn >= 0 ? bustCenterR : bustCenterL;
        const dx = x - bc[0];
        const dy = y - bc[1];
        const dz = Math.max(0, z - bc[2]);
        const scaleAmt = bustDelta * bw;
        x += dx * scaleAmt * 0.22 + sgn * bw * bustDelta * 2.4;
        y += dy * scaleAmt * 0.16 - bw * Math.max(0, bustDelta) * 4.2;
        z += (dz * 0.28 + 11.5) * scaleAmt;
      }

      // ---- 2. FEMININE HOURGLASS WAIST TAPER MORPH ----
      const ww = waistW[vi];
      if (ww > 0.001 && Math.abs(waistDelta) > 0.001) {
        const narrow = 1.0 - waistDelta * ww * 0.16;
        x *= narrow;
        z = lerp(z, -4 + (z + 4) * (1.0 - waistDelta * ww * 0.09), ww);
      }

      // ---- 2B. PROPORTIONAL FEMININE HIP MORPH (SCALES BOTH LATERAL WIDTH & FRONT-TO-BACK DEPTH TOGETHER!) ----
      const hw = hipW[vi];
      if (hw > 0.001 && Math.abs(hipDelta) > 0.001) {
        const latScale = 1.0 + hipDelta * hw * 0.17;
        const apScale = 1.0 + hipDelta * hw * 0.14;
        x *= latScale;
        z = hipCenter[2] + (z - hipCenter[2]) * apScale;
      }

      // ---- 2C. LIFTED SCULPTED GLUTES MORPH (COHESIVE PEACH CONTOUR WITH SHALLOW VINCO — ZERO "2 MORROS"!) ----
      const gw = gluteW[vi];
      if (gw > 0.001 && Math.abs(gluteDelta) > 0.001) {
        const gc = sgn >= 0 ? gluteCenterR : gluteCenterL;
        const dx = x - gc[0];
        const dy = y - gc[1];
        const amt = gluteDelta * gw;
        const latGate = smoothstep(0, 18, Math.abs(x));
        x += (dx * amt * 0.12 + sgn * amt * 1.6) * latGate;
        // Lifted "empinada" upward & rearward curve (midline vinco moves outward together!)
        y += dy * amt * 0.1 + amt * 5.0;
        z -= amt * 12.5;
      }

      // ---- 2D. ARTICULATED LEGS & 3D WALKING TOE PUSH-OFF (HIP STRIDE, 3-RING KNEE, ANKLE & MTP TOES!) ----
      const lhw = legHipW[vi];
      const lkw = legKneeW[vi];
      const law = legAnkleW[vi];
      const ltw = legToeW[vi];
      if ((lhw > 0.001 || lkw > 0.001 || law > 0.001 || ltw > 0.001) && (kneeFlexPose > 0.001 || Math.abs(legStridePose) > 0.001)) {
        // Right leg steps forward when legStride > 0; left leg trails behind in push-off!
        const sideStride = sgn >= 0 ? legStridePose : -legStridePose;
        const hipRad = sideStride * 0.44 + (sideStride > 0 ? kneeFlexPose * 0.28 : 0);
        const kneeRad = clamp(kneeFlexPose * 0.92 + (sideStride < 0 ? -sideStride * 0.42 : sideStride * 0.18), 0, 1.35);
        const ankleRad = (kneeRad - hipRad) * 0.42;
        // 3D Toe MTP flexion: trailing push-off foot bends toes UPWARD (+42° dorsiflexion) as heel lifts; leading swing foot lifts toes gently!
        const toeRad =
          sideStride < 0
            ? -sideStride * 0.72 + kneeFlexPose * 0.35
            : sideStride * 0.26 + kneeFlexPose * 0.28;

        if (ltw > 0.001 && Math.abs(toeRad) > 0.001) {
          rotatePointAroundAxis(
            x, y, z,
            leg.toePivot[0], leg.toePivot[1], leg.toePivot[2],
            leg.toeAxis[0], leg.toeAxis[1], leg.toeAxis[2],
            toeRad * ltw
          );
          x = _rx; y = _ry; z = _rz;
        }
        if (law > 0.001 && Math.abs(ankleRad) > 0.001) {
          rotatePointAroundAxis(
            x, y, z,
            leg.anklePivot[0], leg.anklePivot[1], leg.anklePivot[2],
            leg.ankleAxis[0], leg.ankleAxis[1], leg.ankleAxis[2],
            ankleRad * law
          );
          x = _rx; y = _ry; z = _rz;
        }
        if (lkw > 0.001 && kneeRad > 0.001) {
          rotatePointAroundAxis(
            x, y, z,
            leg.kneePivot[0], leg.kneePivot[1], leg.kneePivot[2],
            leg.kneeFlexAxis[0], leg.kneeFlexAxis[1], leg.kneeFlexAxis[2],
            kneeRad * lkw
          );
          x = _rx; y = _ry; z = _rz;
        }
        if (lhw > 0.001 && Math.abs(hipRad) > 0.001) {
          rotatePointAroundAxis(
            x, y, z,
            leg.hipPivot[0], leg.hipPivot[1], leg.hipPivot[2],
            leg.hipFlexAxis[0], leg.hipFlexAxis[1], leg.hipFlexAxis[2],
            hipRad * lhw
          );
          x = _rx; y = _ry; z = _rz;
        }
      }

      // ---- 3. 5-FINGER KNUCKLE-CORE CURLING & THUMB JOINHA ARTICULATION (in rest hand space!) ----
      if (zone >= 4 && zone <= 8) {
        const fIdx = zone - 4;
        const fp = arm.fingers[fIdx];
        if (fp) {
          const mcp = fingerMcpW[vi];
          const pip = fingerPipW[vi];
          const dip = fingerDipW[vi];
          if (fIdx === 0) {
            // Opposable Thumb: +1 = proud upright Joinha thumb, -1 = wrapped across closed fist!
            const tp = sp.thumbPose;
            if (tp < 0) {
              const tuck = -tp;
              if (dip > 0.001) {
                rotatePointAroundAxis(x, y, z, fp.p2[0], fp.p2[1], fp.p2[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], dip * tuck * 0.92);
                x = _rx; y = _ry; z = _rz;
              }
              if (pip > 0.001) {
                rotatePointAroundAxis(x, y, z, fp.p1[0], fp.p1[1], fp.p1[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], pip * tuck * 0.85);
                x = _rx; y = _ry; z = _rz;
              }
              if (mcp > 0.001) {
                rotatePointAroundAxis(x, y, z, fp.p0[0], fp.p0[1], fp.p0[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], mcp * tuck * 0.45);
                x = _rx; y = _ry; z = _rz;
              }
            } else if (tp > 0.01) {
              // Proud upright Joinha thumb extension + radial abduction cleanly above curled fist!
              if (mcp > 0.001) {
                rotatePointAroundAxis(x, y, z, fp.p0[0], fp.p0[1], fp.p0[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], -mcp * tp * 0.56);
                x = _rx; y = _ry; z = _rz;
                rotatePointAroundAxis(x, y, z, fp.p0[0], fp.p0[1], fp.p0[2], fp.splayAxis[0], fp.splayAxis[1], fp.splayAxis[2], mcp * tp * 0.34 * sgn);
                x = _rx; y = _ry; z = _rz;
              }
              if (dip > 0.001) {
                rotatePointAroundAxis(x, y, z, fp.p2[0], fp.p2[1], fp.p2[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], -dip * tp * 0.22);
                x = _rx; y = _ry; z = _rz;
              }
            }
          } else {
            // 4 Fingers (Index, Middle, Ring, Pinky) curling smoothly around DIP -> PIP -> MCP knuckle cores!
            const cascade = 1.0 + (fIdx - 1) * 0.04;
            const cAmt = clamp(sp.fingerCurl * cascade, 0, 1.08);
            if (dip > 0.001 && cAmt > 0.001) {
              rotatePointAroundAxis(x, y, z, fp.p2[0], fp.p2[1], fp.p2[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], dip * cAmt * 1.08);
              x = _rx; y = _ry; z = _rz;
            }
            if (pip > 0.001 && cAmt > 0.001) {
              rotatePointAroundAxis(x, y, z, fp.p1[0], fp.p1[1], fp.p1[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], pip * cAmt * 1.52);
              x = _rx; y = _ry; z = _rz;
            }
            if (mcp > 0.001 && cAmt > 0.001) {
              rotatePointAroundAxis(x, y, z, fp.p0[0], fp.p0[1], fp.p0[2], fp.curlAxis[0], fp.curlAxis[1], fp.curlAxis[2], mcp * cAmt * 1.38);
              x = _rx; y = _ry; z = _rz;
            }
          }
        }
      }

      // ---- 4. PROGRESSIVE FOREARM PRONATION / SUPINATION TWIST (ZERO TWIST PINCH!) ----
      const ft = forearmT[vi];
      if (ft > 0.001 && Math.abs(sp.forearmTwist) > 0.001) {
        const twistRad = sp.forearmTwist * ft * 1.48 * sgn;
        rotatePointAroundAxis(
          x, y, z,
          arm.elbowPivot[0], arm.elbowPivot[1], arm.elbowPivot[2],
          arm.forearmAxis[0], arm.forearmAxis[1], arm.forearmAxis[2],
          twistRad
        );
        x = _rx; y = _ry; z = _rz;
      }

      // ---- 5. ELBOW FLEXION (around olecranon/cubital hinge axis) ----
      const ew = elbowW[vi];
      if (ew > 0.001 && sp.elbowFlex > 0.001) {
        const flexRad = sp.elbowFlex * ew * 1.98;
        rotatePointAroundAxis(
          x, y, z,
          arm.elbowPivot[0], arm.elbowPivot[1], arm.elbowPivot[2],
          arm.elbowAxis[0], arm.elbowAxis[1], arm.elbowAxis[2],
          flexRad
        );
        x = _rx; y = _ry; z = _rz;
      }

      // ---- 6. TWO-STAGE FUNCTIONAL SHOULDER (MONOTONIC 2:1 SCAPULOHUMERAL RHYTHM -> ZERO STEP, ZERO DIVOT!) ----
      // Stage 6A: Glenohumeral rotation (~79° max) around humeral head pivot [sgn*83, -130, -21].
      // Compresses only the lever above the pivot on the proximal deltoid so superior skin never folds back into a valley!
      const sw = shoulderW[vi];
      const effLift = Math.max(sp.armRaise, sp.armReach * 0.35);
      if (sw > 0.001 && (sp.armRaise > 0.001 || sp.armReach > 0.001)) {
        const rx0 = Math.abs(restPos[p3]);
        const ry0 = restPos[p3 + 1];
        let axRot = x;
        let ayRot = y;
        let azRot = z;
        if (sp.armRaise > 0.001) {
          const dyAbove = ayRot - arm.shoulderPivot[1];
          if (dyAbove > 0.0 && rx0 < 110.0) {
            const capFactor = (1.0 - smoothstep(86.0, 110.0, rx0)) * smoothstep(-132.0, -114.0, ry0);
            ayRot -= dyAbove * sp.armRaise * 0.52 * capFactor;
          }
          const raiseRad = sp.armRaise * 1.38; // ~79° glenohumeral + ~22° scapular elevation = ~101° smooth natural raise!
          rotatePointAroundAxis(
            axRot, ayRot, azRot,
            arm.shoulderPivot[0], arm.shoulderPivot[1], arm.shoulderPivot[2],
            arm.raiseAxis[0], arm.raiseAxis[1], arm.raiseAxis[2],
            raiseRad
          );
          axRot = _rx; ayRot = _ry; azRot = _rz;
        }
        if (sp.armReach > 0.001) {
          const reachRad = sp.armReach * 0.92;
          rotatePointAroundAxis(
            axRot, ayRot, azRot,
            arm.shoulderPivot[0], arm.shoulderPivot[1], arm.shoulderPivot[2],
            arm.reachAxis[0], arm.reachAxis[1], arm.reachAxis[2],
            reachRad
          );
          axRot = _rx; ayRot = _ry; azRot = _rz;
        }
        x = lerp(x, axRot, sw);
        y = lerp(y, ayRot, sw);
        z = lerp(z, azRot, sw);

        // Smooth lower axilla volume preservation (strictly below pivot, NEVER subtracting from top deltoid crest!)
        if (sp.armRaise > 0.001 && sw > 0.02 && sw < 0.98 && ry0 < -136) {
          const band = Math.sin(sw * Math.PI);
          const inflate = band * sp.armRaise * 4.2 * smoothstep(-136, -152, ry0);
          x += sgn * inflate * 0.55;
          y += inflate * 0.75;
        }
      }

      // Stage 6B: Sternoclavicular / Scapulohumeral Girdle Elevation (~22° unified upward rotation of clavicle + acromion + arm!)
      if (sp.armRaise > 0.001 && sgn !== 0) {
        const rx0 = Math.abs(restPos[p3]);
        const ry0 = restPos[p3 + 1];
        const girdleW = Math.max(sw, smoothstep(14, 72, rx0) * smoothstep(-225, -115, ry0));
        if (girdleW > 0.001) {
          const scAngle = sp.armRaise * girdleW * 0.38; // ~22° authentic scapulohumeral elevation!
          rotatePointAroundAxis(
            x, y, z,
            sgn * 16, -112, 0,
            0, 0, sgn,
            scAngle
          );
          x = _rx; y = _ry; z = _rz;
        }
      }

      // Stage 6C: Anatomical Clavicle Compression + Broad Latissimus Dorsi Expansion ("expande a dorsal e comprimi perto da clavicula")
      const cw = clavCompressW[vi];
      if (cw > 0.001 && effLift > 0.001) {
        y += cw * effLift * 5.0;
        x -= sgn * cw * effLift * 2.0;
        z += cw * effLift * 1.4;
      }
      const lw = latExpandW[vi];
      if (lw > 0.001 && effLift > 0.001) {
        x += sgn * lw * effLift * 10.0;
        y += lw * effLift * 9.0;
        z -= lw * effLift * 2.5;
      }

      livePos[p3] = x;
      livePos[p3 + 1] = y;
      livePos[p3 + 2] = z;

      const en = rig.elasticVertToNode[vi];
      if (en >= 0) {
        rig.elasticPosX[en] = x;
        rig.elasticPosY[en] = y;
        rig.elasticPosZ[en] = z;
      }
    }
  }

  // ---- 7. ZERO-GC ELASTIC SHOULDER & AXILLA RELAXATION PASSES (4 FAST ITERATIONS!) ----
  // Physically relaxes compressed deltoid/clavicle skin & stretched armpit skin into a silky-smooth curve
  // whenever either arm raises or reaches (0.04ms/frame, 100% watertight across welded nodes!)
  const maxLiftR = Math.max(pR.armRaise, pR.armReach * 0.5);
  const maxLiftL = Math.max(pL.armRaise, pL.armReach * 0.5);
  if ((maxLiftR > 0.02 || maxLiftL > 0.02) && rig.elasticNodeCount > 0) {
    const {
      elasticNodeCount,
      elasticNodeWeight,
      elasticNodeSide,
      elasticNodeNbrOffsets,
      elasticNodeNbrs,
      elasticPosX,
      elasticPosY,
      elasticPosZ,
      elasticTmpX,
      elasticTmpY,
      elasticTmpZ,
      elasticVertToNode,
    } = rig;

    for (let pass = 0; pass < 8; pass++) {
      for (let i = 0; i < elasticNodeCount; i++) {
        const lift = elasticNodeSide[i] >= 0 ? maxLiftR : maxLiftL;
        const w = elasticNodeWeight[i] * lift;
        const start = elasticNodeNbrOffsets[i];
        const end = elasticNodeNbrOffsets[i + 1];
        const cnt = end - start;
        if (w < 0.01 || cnt < 2) {
          elasticTmpX[i] = elasticPosX[i];
          elasticTmpY[i] = elasticPosY[i];
          elasticTmpZ[i] = elasticPosZ[i];
          continue;
        }
        let sx = 0, sy = 0, sz = 0;
        for (let k = start; k < end; k++) {
          const nb = elasticNodeNbrs[k];
          sx += elasticPosX[nb];
          sy += elasticPosY[nb];
          sz += elasticPosZ[nb];
        }
        const inv = 1 / cnt;
        const alpha = clamp(w * 0.62, 0, 0.62);
        elasticTmpX[i] = elasticPosX[i] + (sx * inv - elasticPosX[i]) * alpha;
        elasticTmpY[i] = elasticPosY[i] + (sy * inv - elasticPosY[i]) * alpha;
        elasticTmpZ[i] = elasticPosZ[i] + (sz * inv - elasticPosZ[i]) * alpha;
      }
      elasticPosX.set(elasticTmpX);
      elasticPosY.set(elasticTmpY);
      elasticPosZ.set(elasticTmpZ);
    }

    // Scatter relaxed welded positions back into livePos (100% watertight!)
    for (let idx = 0; idx < bodyTriIndices.length; idx++) {
      const vBase = bodyTriIndices[idx] * 3;
      for (let k = 0; k < 3; k++) {
        const vi = vBase + k;
        const en = elasticVertToNode[vi];
        if (en >= 0) {
          const p3 = vi * 3;
          livePos[p3] = elasticPosX[en];
          livePos[p3 + 1] = elasticPosY[en];
          livePos[p3 + 2] = elasticPosZ[en];
        }
      }
    }
  }

  // ---- 8. RECOMPUTE STRICTLY FLAT PER-TRIANGLE NORMALS + LIVE WIREFRAME EDGES ----
  for (let idx = 0; idx < bodyTriIndices.length; idx++) {
    const ti = bodyTriIndices[idx];
    const b = ti * 9;
    const ax = livePos[b], ay = livePos[b + 1], az = livePos[b + 2];
    const bx = livePos[b + 3], by = livePos[b + 4], bz = livePos[b + 5];
    const cx = livePos[b + 6], cy = livePos[b + 7], cz = livePos[b + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    liveNorm[b] = nx; liveNorm[b + 1] = ny; liveNorm[b + 2] = nz;
    liveNorm[b + 3] = nx; liveNorm[b + 4] = ny; liveNorm[b + 5] = nz;
    liveNorm[b + 6] = nx; liveNorm[b + 7] = ny; liveNorm[b + 8] = nz;

    const wb = ti * 18;
    wireLive[wb] = ax; wireLive[wb + 1] = ay; wireLive[wb + 2] = az;
    wireLive[wb + 3] = bx; wireLive[wb + 4] = by; wireLive[wb + 5] = bz;
    wireLive[wb + 6] = bx; wireLive[wb + 7] = by; wireLive[wb + 8] = bz;
    wireLive[wb + 9] = cx; wireLive[wb + 10] = cy; wireLive[wb + 11] = cz;
    wireLive[wb + 12] = cx; wireLive[wb + 13] = cy; wireLive[wb + 14] = cz;
    wireLive[wb + 15] = ax; wireLive[wb + 16] = ay; wireLive[wb + 17] = az;
  }
}
