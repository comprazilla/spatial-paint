import type {
  HeadZone,
  ProceduralHeadParams,
  ProceduralHeadResult,
} from './proceduralHeadEngine';

/**
 * 100% Procedural 3D Anime Facial Finish Generator
 *
 * Builds crisp, surface-hugging 3D geometric anime finishing features anchored
 * directly to the live landmarks of the procedural head mesh:
 *  - Upper eyelashes with variable anime line weight + winged flick + outer lash tufts
 *  - Upper eyelid crease (delicate double-eyelid fold)
 *  - Lower lash line + delicate outer accent ticks
 *  - Sculpted tapered 3D anime eyebrows
 *  - Crisp anime smile mouth line + delicate lower-lip shadow accent
 *  - Subtle under-nose anime accent
 *  - Smooth anime porcelain skin vertex tint + soft cheek blush + lip tint
 *
 * Works identically in BOTH Three.js WebGL AND the Node.js PNG Audit Rasterizer
 * so every visual edit is inspected from Front, 3/4, and Side Profile.
 */

export type AnimeFeaturePartId =
  | 'upperLash'
  | 'eyelidCrease'
  | 'lowerLash'
  | 'eyebrow'
  | 'mouthLine'
  | 'lowerLipAccent'
  | 'noseAccent';

export interface AnimeFeatureMesh {
  id: AnimeFeaturePartId;
  color: [number, number, number]; // 0..255 sRGB
  opacity: number;
  positions: Float32Array; // flat x,y,z triples (3 verts per tri)
  normals: Float32Array; // flat nx,ny,nz triples
}

export interface AnimeFaceFinishBundle {
  parts: AnimeFeatureMesh[];
  eyeCenterL: [number, number, number];
  eyeRadiusXYZ: [number, number, number];
}

type Vec3 = [number, number, number];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function mirrorX(p: Vec3): Vec3 {
  return [-p[0], p[1], p[2]];
}

/**
 * Smooth Catmull-Rom 3D spline evaluation with clamped endpoints.
 */
function sampleCatmullRom(ctrl: Vec3[], samplesPerSeg: number): Vec3[] {
  if (ctrl.length < 2) return ctrl.slice();
  const out: Vec3[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(n - 1, i + 2)];
    const steps = i === n - 2 ? samplesPerSeg : samplesPerSeg;
    const endK = i === n - 2 ? steps : steps - 1;
    for (let k = 0; k <= endK; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      const z =
        0.5 *
        (2 * p1[2] +
          (-p0[2] + p2[2]) * t +
          (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
          (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3);
      out.push([x, y, z]);
    }
  }
  return out;
}

class FeatureSoupBuilder {
  pos: number[] = [];
  nrm: number[] = [];

  addTri(a: Vec3, b: Vec3, c: Vec3, customNormal?: Vec3): void {
    const e1 = sub3(b, a);
    const e2 = sub3(c, a);
    const n = customNormal ? norm3(customNormal) : norm3(cross3(e1, e2));
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.nrm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
  }

  addQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, mirror = false): void {
    this.addTri(a, b, c);
    this.addTri(a, c, d);
    if (mirror) {
      const ma = mirrorX(a);
      const mb = mirrorX(b);
      const mc = mirrorX(c);
      const md = mirrorX(d);
      this.addTri(mc, mb, ma);
      this.addTri(md, mc, ma);
    }
  }

  /**
   * Builds a smooth surface-hugging 3D tapered anime ribbon along `pts`,
   * lifted outward by `outLift` along the local facial normal and expanded
   * laterally by `widthUp` / `widthDown` perpendicular to tangent & face normal.
   */
  addRibbon(
    pts: Vec3[],
    widthFn: (t: number) => [number, number],
    outLiftFn: (t: number) => number,
    mirror = true,
    normalCenter: Vec3 = [0, -2, 10]
  ): void {
    if (pts.length < 2) return;
    const n = pts.length;
    const upperPts: Vec3[] = [];
    const lowerPts: Vec3[] = [];

    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      const tang = norm3(sub3(next, prev));

      // Outward facial surface normal estimated smoothly from head core
      const outDir = norm3([
        (p[0] - normalCenter[0]) * 0.72,
        (p[1] - normalCenter[1]) * 0.25,
        Math.max(6, p[2] - normalCenter[2]),
      ]);

      // Binormal perpendicular to curve & face normal (points upward along face surface)
      let bi = norm3(cross3(outDir, tang));
      // Keep ribbon orientation consistent (upward = +Y)
      if (bi[1] < 0) bi = scale3(bi, -1);

      const lift = outLiftFn(t);
      const [wUp, wDn] = widthFn(t);
      const lifted = add3(p, scale3(outDir, lift));

      upperPts.push(add3(lifted, scale3(bi, wUp)));
      lowerPts.push(add3(lifted, scale3(bi, -wDn)));
    }

    for (let i = 0; i < n - 1; i++) {
      // Winding check: lower[i] -> lower[i+1] (right) x (upper[i] - lower[i]) (up) = +Z outward!
      this.addQuad(lowerPts[i], lowerPts[i + 1], upperPts[i + 1], upperPts[i], mirror);
    }
  }

  /**
   * Adds a sharp sculpted triangular lash spike (flick) anchored at `baseA..baseB`
   * sweeping cleanly out to `tip`.
   */
  addLashSpike(baseA: Vec3, baseB: Vec3, tip: Vec3, mirror = true): void {
    this.addTri(baseA, baseB, tip);
    if (mirror) {
      this.addTri(mirrorX(tip), mirrorX(baseB), mirrorX(baseA));
    }
  }

  finish(id: AnimeFeaturePartId, color: [number, number, number], opacity = 1): AnimeFeatureMesh {
    return {
      id,
      color,
      opacity,
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
    };
  }
}

/**
 * Generates all finished 3D anime facial elements locked to the procedural head mesh.
 */
export function buildAnimeFaceFinish(
  head: ProceduralHeadResult,
  params: ProceduralHeadParams
): AnimeFaceFinishBundle {
  const lm = head.landmarks;
  const lashScale = lerp(0.55, 1.25, params.lashIntensity);
  const parts: AnimeFeatureMesh[] = [];

  // -------------------------------------------------------------------------
  // 1. UPPER EYELASH RIBBON + WINGED ANIME EYELINER + OUTER LASH TUFTS
  // -------------------------------------------------------------------------
  if (head.audit.step >= 2) {
    const upperLashBuilder = new FeatureSoupBuilder();
    const ei = lm.eyeInnerL;
    const eo = lm.eyeOuterL;

    // Upper eyelid rim runs from inner canthus (0) -> upper-inner (7) -> arch (6) -> upper-outer (5) -> outer canthus (4)
    const pInner = ei[0];
    const pUpIn = ei[7];
    const pUpMid = ei[6];
    const pUpOut = ei[5];
    const pOuter = ei[4];

    // Winged anime lash tail sweeping gracefully upward & slightly back at the outer corner
    const pWingMid: Vec3 = [
      pOuter[0] + 1.65 * lashScale,
      pOuter[1] + 0.65 + params.eyeTilt * 0.65,
      pOuter[2] - 0.55,
    ];
    const pWingTip: Vec3 = [
      pOuter[0] + 3.25 * lashScale,
      pOuter[1] + 1.85 + params.eyeTilt * 1.15,
      pOuter[2] - 1.45,
    ];

    const upperCtrl: Vec3[] = [pInner, pUpIn, pUpMid, pUpOut, pOuter, pWingMid, pWingTip];
    const upperPts = sampleCatmullRom(upperCtrl, 5);

    upperLashBuilder.addRibbon(
      upperPts,
      (t) => {
        // Plush anime upper eyeliner: delicate inner tip -> bold arched upper lash -> crisp wing
        const arch = Math.sin(Math.min(1, t * 1.10) * Math.PI);
        const outerBoost = t > 0.35 && t < 0.80 ? 1.18 : 1.0;
        const wingTaper = t > 0.74 ? Math.max(0.06, 1 - (t - 0.74) / 0.26) : 1;
        const wUp = (0.30 + 1.08 * Math.pow(arch, 0.68)) * outerBoost * lashScale * wingTaper;
        const wDn = (0.22 + 0.62 * Math.pow(arch, 0.72)) * lashScale * wingTaper;
        return [wUp, wDn];
      },
      (t) => 0.44 + 0.30 * Math.sin(t * Math.PI),
      true,
      [0, -3, 10]
    );

    // 3 crisp sculpted outer anime lash tufts fanning gracefully off the outer upper lid!
    const lashTufts: Array<{ idxFrac: number; dx: number; dy: number; dz: number }> = [
      { idxFrac: 0.56, dx: 1.15, dy: 1.95, dz: 0.32 },
      { idxFrac: 0.69, dx: 2.15, dy: 2.15, dz: -0.25 },
      { idxFrac: 0.81, dx: 2.75, dy: 1.65, dz: -0.88 },
    ];
    for (const tf of lashTufts) {
      const idx = Math.min(upperPts.length - 3, Math.max(1, Math.round(tf.idxFrac * (upperPts.length - 1))));
      const pA = add3(upperPts[idx], [0, 0.28, 0.52]);
      const pB = add3(upperPts[Math.min(upperPts.length - 1, idx + 2)], [0, 0.16, 0.48]);
      const mid = lerp3(pA, pB, 0.5);
      const tip: Vec3 = [
        mid[0] + tf.dx * lashScale,
        mid[1] + tf.dy * lashScale,
        mid[2] + tf.dz * lashScale + 0.32,
      ];
      upperLashBuilder.addLashSpike(pA, pB, tip, true);
    }

    parts.push(upperLashBuilder.finish('upperLash', [26, 15, 38], 1));

    // -----------------------------------------------------------------------
    // 2. UPPER EYELID CREASE (DELICATE DOUBLE-EYELID LINE — ANIME SIGNATURE!)
    // -----------------------------------------------------------------------
    const creaseBuilder = new FeatureSoupBuilder();
    const creaseCtrl: Vec3[] = [
      lerp3(ei[7], eo[7], 0.28),
      lerp3(ei[6], eo[6], 0.28),
      lerp3(ei[5], eo[5], 0.28),
      add3(lerp3(ei[4], eo[4], 0.25), [0.2, 1.4, 0.32]),
    ];
    const creasePts = sampleCatmullRom(creaseCtrl, 4);
    creaseBuilder.addRibbon(
      creasePts,
      (t) => {
        const w = (0.07 + 0.15 * Math.sin(t * Math.PI)) * lerp(0.8, 1.15, params.lashIntensity);
        return [w, w];
      },
      () => 0.40,
      true,
      [0, -2, 10]
    );
    parts.push(creaseBuilder.finish('eyelidCrease', [124, 78, 86], 0.78));

    // -----------------------------------------------------------------------
    // 3. LOWER EYELASH LINE + 2 DELICATE ANIME LOWER LASH TICKS
    // -----------------------------------------------------------------------
    const lowerLashBuilder = new FeatureSoupBuilder();
    const lowerCtrl: Vec3[] = [
      lerp3(ei[1], ei[2], 0.30),
      ei[2],
      ei[3],
      ei[4],
    ];
    const lowerPts = sampleCatmullRom(lowerCtrl, 4);
    lowerLashBuilder.addRibbon(
      lowerPts,
      (t) => {
        const w = (0.10 + 0.26 * Math.pow(t, 0.82)) * lashScale;
        return [w * 0.60, w * 0.85];
      },
      () => 0.38,
      true,
      [0, -3, 10]
    );

    const loIdx1 = Math.max(1, Math.round(lowerPts.length * 0.60));
    const loIdx2 = Math.max(1, Math.round(lowerPts.length * 0.80));
    for (const [li, dx, dy] of [
      [loIdx1, 0.65, -1.08],
      [loIdx2, 1.08, -0.88],
    ] as Array<[number, number, number]>) {
      const pA = add3(lowerPts[li], [0, -0.05, 0.44]);
      const pB = add3(lowerPts[Math.min(lowerPts.length - 1, li + 1)], [0, -0.05, 0.42]);
      const mid = lerp3(pA, pB, 0.5);
      const tip: Vec3 = [mid[0] + dx * lashScale, mid[1] + dy * lashScale, mid[2] - 0.10];
      lowerLashBuilder.addLashSpike(pB, pA, tip, true);
    }
    parts.push(lowerLashBuilder.finish('lowerLash', [52, 32, 62], 0.92));

    // -----------------------------------------------------------------------
    // 4. SCULPTED 3D ANIME EYEBROWS (SERENE, GENTLE ANIME ARCH — CLEAN CREASE GAP)
    // -----------------------------------------------------------------------
    const browBuilder = new FeatureSoupBuilder();
    const browTilt = params.browAngle * 1.45;
    const b0 = add3(lerp3(ei[7], eo[7], 0.62), [-0.55, -0.45 + browTilt * 0.85, 0.48]); // inner brow head
    const b1 = add3(lerp3(ei[6], eo[6], 0.62), [-0.2, -0.20 + browTilt * 0.20, 0.48]);  // gentle brow crest
    const b2 = add3(lerp3(ei[5], eo[5], 0.64), [0.35, -0.25 - browTilt * 0.45, 0.42]);  // outer brow slope
    const b3 = add3(lerp3(ei[5], eo[5], 0.76), [2.15, -1.60 - browTilt * 0.75, -0.62]); // delicate tapered tail

    const browPts = sampleCatmullRom([b0, b1, b2, b3], 5);
    browBuilder.addRibbon(
      browPts,
      (t) => {
        const headRound = Math.min(1, t / 0.14);
        const tailTaper = Math.pow(Math.max(0.08, 1 - t * 0.92), 0.75);
        const halfW = 0.12 + 0.48 * headRound * tailTaper;
        return [halfW * 1.05, halfW * 0.95];
      },
      (t) => 0.48 + 0.12 * Math.sin(t * Math.PI),
      true,
      [0, 4, 8]
    );
    parts.push(browBuilder.finish('eyebrow', [64, 38, 92], 0.94));
  }

  // -------------------------------------------------------------------------
  // 5. FINISHED ANIME MOUTH LINE + DELICATE LOWER-LIP SHADOW ACCENT
  // -------------------------------------------------------------------------
  if (head.audit.step >= 4) {
    const mouthBuilder = new FeatureSoupBuilder();
    const ms = lm.mouthSeamL;
    const ml = lm.mouthLowerL;

    const mMid: Vec3 = [0, ms[0][1] - 0.18, ms[0][2] + 0.58];
    const mSideL: Vec3 = [ms[1][0] * 0.92, ms[1][1] - 0.04, ms[1][2] + 0.68];
    const mCornerL: Vec3 = [ms[2][0] * 0.94, ms[2][1] + 0.28, ms[2][2] + 0.54];

    const fullMouthCtrl: Vec3[] = [
      mirrorX(mCornerL),
      mirrorX(mSideL),
      mMid,
      mSideL,
      mCornerL,
    ];
    const mouthPts = sampleCatmullRom(fullMouthCtrl, 5);
    mouthBuilder.addRibbon(
      mouthPts,
      (t) => {
        const edgeFade = Math.sin(t * Math.PI);
        const centerDip = 0.74 + 0.26 * Math.abs(Math.cos(t * Math.PI));
        const w = 0.09 + 0.24 * Math.pow(edgeFade, 0.55) * centerDip;
        return [w * 0.95, w * 1.05];
      },
      () => 0.36,
      false,
      [0, -18, 12]
    );
    parts.push(mouthBuilder.finish('mouthLine', [86, 34, 52], 0.96));

    // Delicate anime lower-lip shadow accent right below the lower lip center
    const lowerLipBuilder = new FeatureSoupBuilder();
    const llMid: Vec3 = [0, ml[0][1] - 0.35, ml[0][2] + 0.30];
    const llSideL: Vec3 = [1.95, ml[1][1] - 0.18, ml[1][2] + 0.22];
    const llPts = sampleCatmullRom([mirrorX(llSideL), llMid, llSideL], 4);
    lowerLipBuilder.addRibbon(
      llPts,
      (t) => {
        const w = 0.05 + 0.24 * Math.sin(t * Math.PI);
        return [w * 0.85, w * 1.15];
      },
      () => 0.30,
      false,
      [0, -20, 12]
    );
    parts.push(lowerLipBuilder.finish('lowerLipAccent', [208, 122, 130], 0.64));
  }

  // -------------------------------------------------------------------------
  // 6. TINY PETITE ANIME NOSE SHADOW ACCENT
  // -------------------------------------------------------------------------
  if (head.audit.step >= 3) {
    const noseBuilder = new FeatureSoupBuilder();
    const nt = lm.noseTip;
    const sn = lm.subnasale;
    const nCtr = lerp3(nt, sn, 0.34);
    const nPts = sampleCatmullRom(
      [
        [-0.90, nCtr[1] + 0.14, nCtr[2] + 0.12],
        [0, nCtr[1] - 0.12, nCtr[2] + 0.34],
        [0.90, nCtr[1] + 0.14, nCtr[2] + 0.12],
      ],
      3
    );
    noseBuilder.addRibbon(
      nPts,
      (t) => {
        const w = 0.05 + 0.17 * Math.sin(t * Math.PI);
        return [w, w];
      },
      () => 0.28,
      false,
      [0, -10, 14]
    );
    parts.push(noseBuilder.finish('noseAccent', [190, 126, 118], 0.56));
  }

  // Snug anime eyeball placement cleanly seated behind the 3D eyelid opening (zero outer poke-through!)
  const [ex, ey] = head.eyeCenterL;
  const [erx, ery] = head.eyeRadiusXY;
  const innerZ = lm.eyeInnerL[2][2];
  const outerZ = lm.eyeInnerL[4][2];
  const eyeScaleX = erx * 1.07;
  const eyeScaleY = ery * 1.09;
  const eyeScaleZ = erx * 0.74;
  const eyeZ = lerp(outerZ, innerZ, 0.54) - eyeScaleZ * 0.72;

  return {
    parts,
    eyeCenterL: [ex * 0.985, ey + 0.16, eyeZ],
    eyeRadiusXYZ: [eyeScaleX, eyeScaleY, eyeScaleZ],
  };
}

/**
 * Computes finished anime porcelain-peach skin vertex color with soft cheek blush,
 * delicate rosy lip vermilion tint, and seamless inner-eyelid sclera blend.
 * Returns normalized 0..1 RGB.
 */
export function computeAnimeSkinVertexColor(
  x: number,
  y: number,
  z: number,
  zone: HeadZone,
  head: ProceduralHeadResult,
  blushStrength: number
): [number, number, number] {
  // Base luminous anime porcelain-peach skin (matches Maga Astral warm ivory-peach)
  let r = 0.992;
  let g = 0.892;
  let b = 0.844;

  if (zone === 'eyeCavity') {
    // Seamless soft warm sclera-waterline blend (no dark gray ring around the eyeball!)
    return [0.955, 0.895, 0.890];
  }

  const ax = Math.abs(x);
  const lm = head.landmarks;

  // 1. Soft rosy anime cheek blush (Maga Astral signature!)
  if (blushStrength > 0.01 && z > 8) {
    const bx = lm.cheekBlushL[0];
    const by = lm.cheekBlushL[1] + 0.8;
    const bz = lm.cheekBlushL[2];
    const dx = (ax - bx) / 9.8;
    const dy = (y - by) / 6.0;
    const dz = (z - bz) / 11.5;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < 1.35) {
      const w = Math.pow(Math.max(0, 1 - d2 / 1.35), 1.45) * 0.66 * blushStrength;
      r = lerp(r, 1.0, w);
      g = lerp(g, 0.62, w);
      b = lerp(b, 0.67, w);
    }
  }

  // 2. Delicate warm-rose lip tint right on the mouth vermilion zone
  if (zone === 'mouthLoop' && z > 24.0) {
    const my = lm.mouthSeamL[0][1];
    const mw = Math.max(4.6, lm.mouthSeamL[2][0] + 0.8);
    const dx = ax / mw;
    const dy = (y - my) / 2.4;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1.0) {
      const w = Math.pow(Math.max(0, 1 - d2), 1.25) * (0.36 + 0.28 * blushStrength);
      r = lerp(r, 0.97, w);
      g = lerp(g, 0.56, w);
      b = lerp(b, 0.62, w);
    }
  }

  // 3. Tiny subtle warm blush on nose tip
  if (zone === 'nose' && blushStrength > 0.05) {
    const nt = lm.noseTip;
    const d = Math.hypot(ax - nt[0], y - nt[1], z - nt[2]);
    if (d < 4.8) {
      const w = Math.pow(1 - d / 4.8, 1.7) * 0.24 * blushStrength;
      r = lerp(r, 0.99, w);
      g = lerp(g, 0.70, w);
      b = lerp(b, 0.70, w);
    }
  }

  // 4. Gentle warm shadow gradient on upper neck under chin (smooth, zero hard edge!)
  if (y < -28 && y > -42 && z > -14) {
    const chinShade = Math.max(0, Math.min(1, (y + 42) / 12)) * 0.065;
    r *= 1 - chinShade * 0.32;
    g *= 1 - chinShade * 0.82;
    b *= 1 - chinShade * 0.62;
  }

  // 5. Subtle warm anatomical skin shading across upper torso (continuous spatial falloffs, zero seams!)
  if (y <= -48) {
    // Soft suprasternal notch & collarbone hollow warmth
    if (y > -66 && z > 0) {
      const notchD = Math.hypot(ax / 7.5, (y + 57.5) / 5.5);
      if (notchD < 1.0) {
        const w = Math.pow(1 - notchD, 1.5) * 0.055;
        r *= 1 - w * 0.25;
        g *= 1 - w * 0.78;
        b *= 1 - w * 0.58;
      }
    }
    // Delicate warm peach blush at shoulder caps & upper chest
    if (blushStrength > 0.05 && y > -86 && ax > 28 && ax < 46) {
      const shD = Math.hypot((ax - 38) / 10, (y + 68) / 14);
      if (shD < 1.0) {
        const w = Math.pow(1 - shD, 1.5) * 0.14 * blushStrength;
        r = lerp(r, 1.0, w);
        g = lerp(g, 0.78, w);
        b = lerp(b, 0.78, w);
      }
    }
    // Subtle sternum cleavage valley & underbust crease warmth
    if (z > 10 && y < -78 && y > -115) {
      const sternD = Math.hypot(ax / 5.5, (y + 92) / 14);
      if (sternD < 1.0) {
        const w = Math.pow(1 - sternD, 1.6) * 0.055;
        r *= 1 - w * 0.20;
        g *= 1 - w * 0.75;
        b *= 1 - w * 0.58;
      }
      const underD = Math.hypot((ax - 16.5) / 12, (y + 107.5) / 5.0);
      if (underD < 1.0) {
        const w = Math.pow(1 - underD, 1.6) * 0.065;
        r *= 1 - w * 0.22;
        g *= 1 - w * 0.78;
        b *= 1 - w * 0.62;
      }
    }
    // Subtle spinal furrow warmth on the back
    if (z < -14 && y < -66 && y > -188) {
      const spD = ax / 5.2;
      if (spD < 1.0) {
        const w = Math.pow(1 - spD, 1.6) * 0.05;
        r *= 1 - w * 0.22;
        g *= 1 - w * 0.72;
        b *= 1 - w * 0.55;
      }
    }
    // Delicate anime knee rosy tint (classic stylized anime touch!)
    if (blushStrength > 0.05 && z > 0 && y < -286 && y > -328) {
      const knD = Math.hypot((ax - 18.2) / 9.5, (y + 306) / 14.0);
      if (knD < 1.0) {
        const w = Math.pow(1 - knD, 1.5) * 0.16 * blushStrength;
        r = lerp(r, 1.0, w);
        g = lerp(g, 0.76, w);
        b = lerp(b, 0.78, w);
      }
    }
  }

  return [r, g, b];
}
