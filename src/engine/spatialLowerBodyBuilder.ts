/**
 * SPATIAL LOWER BODY, PROPORTIONAL HIPS, LIFTED GLUTES, LEGS & 5-TOE FEET BUILDER
 * ---------------------------------------------------------------------------------
 * Continues seamlessly & watertightly from the narrowest feminine waist (`R6`, Y = -268)
 * down through:
 *  - Rounded feminine pelvis & proportional hips (never square/boxy!)
 *  - Lifted sculpted glutes following the natural lumbar lordosis S-curve + clean natal cleft
 *  - Watertight 10-vertex thigh portals (zero holes, zero T-junctions!)
 *  - Feminine thighs tapering smoothly down to 3-ring anatomical knees (patella + popliteal hollow)
 *  - Sculpted calves (gastrocnemius clearly fuller than ankles!) tapering into slim malleoli ankles
 *  - Watertight 8-vertex ankle-to-foot seams (`part = 9`) -> rounded heel, lifted medial plantar arch,
 *    sculpted instep, flush toe arcade & 5 individual 3D toes with recessed U-shaped toenails!
 *
 * 100% explicit flat-shaded triangles (ZERO spheres, ZERO cylinders, ZERO UV textures).
 */

import type { BodyVec3, UpperBodySkinPalette, UpperBodyTriInput } from './spatialUpperBodyEngine';

export interface LegSkeletonMeta {
  side: 1 | -1;
  hipPivot: BodyVec3;
  kneePivot: BodyVec3;
  anklePivot: BodyVec3;
  /** Metatarsophalangeal (ball-of-foot) pivot for 3D toe flexion/push-off when walking */
  toePivot: BodyVec3;
  /** Flexion axis: positive angle swings thigh forward (+Z) */
  hipFlexAxis: BodyVec3;
  /** Knee flexion axis: positive angle bends lower leg backward (-Z) */
  kneeFlexAxis: BodyVec3;
  /** Ankle dorsiflexion axis */
  ankleAxis: BodyVec3;
  /** Toe MTP dorsiflexion axis: positive angle bends toes upward during walking push-off */
  toeAxis: BodyVec3;
}

export interface LowerBodyCollector {
  emitTri: (
    a: BodyVec3,
    b: BodyVec3,
    c: BodyVec3,
    rgb: [number, number, number],
    hex: string,
    part: 7 | 8 | 9,
    sideSign: -1 | 0 | 1,
    outHint?: BodyVec3,
    meta?: Pick<UpperBodyTriInput, 'isNail' | 'isHemCap' | 'fingerId' | 'fingerU'>
  ) => void;
  emitQuad: (
    a: BodyVec3,
    b: BodyVec3,
    c: BodyVec3,
    d: BodyVec3,
    rgb: [number, number, number],
    hex: string,
    part: 7 | 8 | 9,
    sideSign: -1 | 0 | 1,
    diagAC?: boolean,
    outHint?: BodyVec3,
    meta?: Pick<UpperBodyTriInput, 'isNail' | 'isHemCap' | 'fingerId' | 'fingerU'>
  ) => void;
}

export interface BuiltLowerBodyResult {
  legR: LegSkeletonMeta;
  legL: LegSkeletonMeta;
  hipCenter: BodyVec3;
  gluteCenterR: BodyVec3;
  gluteCenterL: BodyVec3;
  floorY: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function add3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale3(a: BodyVec3, s: number): BodyVec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function dot3(a: BodyVec3, b: BodyVec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross3(a: BodyVec3, b: BodyVec3): BodyVec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function norm3(a: BodyVec3): BodyVec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * Builds ONE sculpted female foot (`part = 9`) welded 100% watertightly to the 8-vertex
 * ankle seam ring (`ankleRing8`: 0=front, 1=front-lat, 2=lat, 3=back-lat, 4=back, 5=back-med, 6=med, 7=front-med).
 * Includes:
 *  - Rounded anatomical heel (calcaneus) resting on Y_FLOOR = -884
 *  - Sculpted dorsal instep arch + lifted medial plantar arch (never a flat block!)
 *  - Flush rounded 6-column toe arcade (zero overhanging ledge!)
 *  - 5 individual 3D toes (Big Toe / Hallux -> Pinky) with recessed U-shaped toenail cavities!
 */
function buildSculptedFoot(
  side: 1 | -1,
  ankleRing8: BodyVec3[],
  anklePivot: BodyVec3,
  floorY: number,
  col: LowerBodyCollector,
  pal: UpperBodySkinPalette
): void {
  // Subtle natural feminine stance turnout (~7° outward) so feet look alive & graceful!
  const turnSin = 0.122;
  const turnCos = 0.9925;
  const fwdDir: BodyVec3 = [side * turnSin, 0, turnCos];
  // medDir points toward medial/big-toe side (toward X = 0), latDir points outward (toward pinky!)
  const medDir: BodyVec3 = [-side * turnCos, 0, turnSin];
  const latDir: BodyVec3 = scale3(medDir, -1);
  const upDir: BodyVec3 = [0, 1, 0];
  const downDir: BodyVec3 = [0, -1, 0];

  // Foot local coordinate helper:
  //  dFwd: distance forward along foot from anklePivot (heel = -26, ball = +72, big-toe tip = +104)
  //  dMed: medial offset (+ = toward big toe / inner arch, - = toward pinky / outer edge)
  //  hAboveFloor: height above floorY = -884 (0 = resting flat on ground!)
  const fp = (dFwd: number, dMed: number, hAboveFloor: number): BodyVec3 => [
    anklePivot[0] + fwdDir[0] * dFwd + medDir[0] * dMed,
    floorY + hAboveFloor,
    anklePivot[2] + fwdDir[2] * dFwd + medDir[2] * dMed,
  ];

  // ---- 1. SCULPTED 12-VERTEX MIDFOOT / INSTEP / FOREFOOT RINGS (part = 9) ----
  // Loop order (0..11) goes cleanly:
  //   0=med-mid, 1=dorsal-med, 2=dorsal-top, 3=dorsal-lat, 4=lat-mid,
  //   5=plantar-lat-outer, 6=plantar-lat-inner, 7=plantar-mid, 8=plantar-med-inner, 9=plantar-med-outer,
  //   (wait: let's use exact 10-vertex loop so top 5 = [0..4] match ankleRing8[6,7,0,1,2] and bottom 5 = [5..9] match heel bowl!)
  //   EVEN CLEANER — 10-VERTEX FOOT CROSS-SECTION:
  //    0: medial side wall (matches ankle[6])
  //    1: dorsal medial-inner (matches ankle[7])
  //    2: dorsal crest / instep peak (matches ankle[0])
  //    3: dorsal lateral-outer (matches ankle[1])
  //    4: lateral side wall (matches ankle[2])
  //    5: plantar lateral outer edge
  //    6: plantar lateral-mid sole
  //    7: plantar center sole
  //    8: plantar medial-mid sole (lifts into medial plantar arch!)
  //    9: plantar medial inner edge
  const makeFootRing10 = (
    dFwd: number,
    wMed: number,
    wLat: number,
    hTop: number,
    hSideMed: number,
    hSideLat: number,
    archLiftMed: number,
    archLiftCenter: number,
    archLiftLat: number
  ): BodyVec3[] => [
    fp(dFwd, wMed, hSideMed), // 0 medial side
    fp(dFwd, wMed * 0.56, lerp(hSideMed, hTop, 0.78)), // 1 dorsal medial
    fp(dFwd, wMed * 0.1, hTop), // 2 dorsal instep crest (slightly medial like real foot!)
    fp(dFwd, -wLat * 0.56, lerp(hSideLat, hTop, 0.72)), // 3 dorsal lateral
    fp(dFwd, -wLat, hSideLat), // 4 lateral side
    fp(dFwd, -wLat * 0.82, Math.max(1.2, archLiftLat * 1.18)), // 5 plantar lateral outer bevel
    fp(dFwd, -wLat * 0.36, archLiftLat), // 6 plantar lateral sole (arches in midfoot, grounded at ball!)
    fp(dFwd, 0.0, archLiftCenter), // 7 plantar mid arch
    fp(dFwd, wMed * 0.44, archLiftMed), // 8 plantar medial arch (pronounced feminine plantar arch!)
    fp(dFwd, wMed * 0.84, Math.max(1.6, archLiftMed * 1.05)), // 9 plantar medial inner arch bevel
  ];

  // 7 proportional, high-arched female foot stations (~100mm total foot length, pronounced dorsal instep + hollow plantar arch!)
  const footR0 = makeFootRing10(7.8, 13.0, 13.2, 35.0, 23.4, 20.6, 6.2, 3.2, 1.6); // anterior ankle collar
  const footR1 = makeFootRing10(17.5, 13.8, 14.0, 30.2, 19.2, 15.8, 11.2, 6.5, 3.4); // high curved dorsal instep bridge!
  const footR2 = makeFootRing10(27.8, 14.6, 14.8, 24.4, 15.4, 12.4, 12.2, 7.0, 3.6); // peak hollow plantar arch!
  const footR3 = makeFootRing10(38.2, 15.6, 15.6, 18.2, 11.4, 9.2, 7.6, 3.8, 1.6); // distal instep slope
  const footR4 = makeFootRing10(46.8, 16.5, 16.2, 13.0, 8.0, 6.8, 2.2, 0.6, 0.2); // proximal metatarsal neck
  const footR5 = makeFootRing10(52.8, 17.2, 16.5, 10.4, 6.2, 5.2, 0.4, 0.0, 0.0); // metatarsal ball (grounded tripod pad!)
  const footR6 = makeFootRing10(58.0, 16.5, 15.4, 8.6, 5.0, 4.2, 0.3, 0.0, 0.0); // flush pre-toe taper!

  // ---- 2. PROPORTIONAL ROUNDED ANATOMICAL HEEL (CALCANEUS) WITH SOFT ANKLE COLLAR ----
  const heelUpper: BodyVec3[] = [
    fp(-2.2, -12.4, 31.2), // 0 lat malleolus flare
    fp(-11.4, -9.5, 30.2), // 1 back-lat Achilles flare
    fp(-15.2, 0.0, 29.8), // 2 Achilles curve
    fp(-11.4, 9.5, 30.2), // 3 back-med Achilles flare
    fp(-2.2, 12.2, 31.2), // 4 med malleolus flare
  ];
  const heelMid: BodyVec3[] = [
    fp(-2.6, -13.0, 17.6), // 0 lat heel body
    fp(-14.6, -9.8, 17.0), // 1 back-lat rounded calcaneus
    fp(-19.5, 0.0, 16.6), // 2 rounded rear heel crest
    fp(-14.6, 9.8, 17.0), // 3 back-med rounded calcaneus
    fp(-2.6, 12.8, 17.6), // 4 med heel body
  ];
  const heelLow: BodyVec3[] = [
    fp(-1.8, -11.8, 5.2), // 0 lat heel bevel
    fp(-12.6, -8.4, 4.8), // 1 back-lat calcaneus bevel
    fp(-16.8, 0.0, 4.6), // 2 rounded lower heel dome!
    fp(-12.6, 8.4, 4.8), // 3 back-med calcaneus bevel
    fp(-1.8, 11.6, 5.2), // 4 med heel bevel
  ];
  const heelSole: BodyVec3[] = [
    fp(-1.4, -9.2, 0.2), // 0 lat sole
    fp(-9.8, -6.2, 0.0), // 1 back-lat sole
    fp(-12.8, 0.0, 0.0), // 2 rear heel sole (grounded on floorY!)
    fp(-9.8, 6.2, 0.0), // 3 back-med sole
    fp(-1.4, 9.0, 0.2), // 4 med sole
  ];
  const heelCenterSole = fp(-4.5, 0.0, 0.0);

  // 2A. Bridge front 4 ankle edges (6->7->0->1->2) -> footR0 dorsal top (0->1->2->3->4) 100% WATERTIGHT!
  const ankFront5 = [ankleRing8[6], ankleRing8[7], ankleRing8[0], ankleRing8[1], ankleRing8[2]];
  for (let i = 0; i < 4; i++) {
    col.emitQuad(
      ankFront5[i],
      ankFront5[i + 1],
      footR0[i + 1],
      footR0[i],
      pal.lit,
      '#f0d6c6',
      9,
      side,
      i % 2 === 0,
      norm3(add3(upDir, fwdDir))
    );
  }

  // 2B. Bridge back 4 ankle edges (2->3->4->5->6) -> heelUpper -> heelMid -> heelLow -> heelSole -> heelCenterSole!
  const ankBack5 = [ankleRing8[2], ankleRing8[3], ankleRing8[4], ankleRing8[5], ankleRing8[6]];
  const heelCenterRef = fp(-6.0, 0.0, 18.0);
  for (let i = 0; i < 4; i++) {
    const m0 = scale3(add3(add3(ankBack5[i], ankBack5[i + 1]), add3(heelUpper[i], heelUpper[i + 1])), 0.25);
    col.emitQuad(
      ankBack5[i],
      ankBack5[i + 1],
      heelUpper[i + 1],
      heelUpper[i],
      pal.warm,
      '#deb59f',
      9,
      side,
      i % 2 === 0,
      norm3(sub3(m0, heelCenterRef))
    );
    const m1 = scale3(add3(add3(heelUpper[i], heelUpper[i + 1]), add3(heelMid[i], heelMid[i + 1])), 0.25);
    col.emitQuad(
      heelUpper[i],
      heelUpper[i + 1],
      heelMid[i + 1],
      heelMid[i],
      pal.base,
      '#e8c7b5',
      9,
      side,
      i % 2 === 1,
      norm3(sub3(m1, heelCenterRef))
    );
    const m2 = scale3(add3(add3(heelMid[i], heelMid[i + 1]), add3(heelLow[i], heelLow[i + 1])), 0.25);
    col.emitQuad(
      heelMid[i],
      heelMid[i + 1],
      heelLow[i + 1],
      heelLow[i],
      pal.base,
      '#e8c7b5',
      9,
      side,
      i % 2 === 0,
      norm3(sub3(m2, heelCenterRef))
    );
    col.emitQuad(
      heelLow[i],
      heelLow[i + 1],
      heelSole[i + 1],
      heelSole[i],
      pal.warm,
      '#d9af9a',
      9,
      side,
      i % 2 === 1,
      norm3(add3(downDir, scale3(fwdDir, -0.5)))
    );
    col.emitTri(heelSole[i], heelSole[i + 1], heelCenterSole, pal.shadow, '#c99a84', 9, side, downDir);
  }

  // 2C. Close lateral & medial ankle-heel-midfoot seams (100% WATERTIGHT with ZERO gaps!)
  col.emitTri(ankleRing8[2], heelUpper[0], footR0[4], pal.base, '#e8c7b5', 9, side, latDir);
  col.emitTri(heelUpper[0], heelMid[0], footR0[4], pal.base, '#e8c7b5', 9, side, latDir);
  col.emitQuad(heelMid[0], heelLow[0], footR0[5], footR0[4], pal.base, '#e8c7b5', 9, side, true, latDir);
  col.emitQuad(heelLow[0], heelSole[0], footR0[6], footR0[5], pal.warm, '#d9af9a', 9, side, false, downDir);
  col.emitTri(ankleRing8[6], footR0[0], heelUpper[4], pal.base, '#e8c7b5', 9, side, medDir);
  col.emitTri(heelUpper[4], footR0[0], heelMid[4], pal.base, '#e8c7b5', 9, side, medDir);
  col.emitQuad(footR0[0], footR0[9], heelLow[4], heelMid[4], pal.base, '#e8c7b5', 9, side, true, medDir);
  col.emitQuad(footR0[9], footR0[8], heelSole[4], heelLow[4], pal.warm, '#d9af9a', 9, side, false, downDir);
  col.emitTri(heelSole[0], heelCenterSole, footR0[6], pal.shadow, '#c99a84', 9, side, downDir);
  col.emitTri(heelCenterSole, footR0[7], footR0[6], pal.shadow, '#c99a84', 9, side, downDir);
  col.emitTri(heelCenterSole, footR0[8], footR0[7], pal.shadow, '#c99a84', 9, side, downDir);
  col.emitTri(heelCenterSole, heelSole[4], footR0[8], pal.shadow, '#c99a84', 9, side, downDir);

  // ---- 3. STITCH 7 FOOT BODY RINGS (footR0 -> footR1 -> ... -> footR6) ----
  const footRings = [footR0, footR1, footR2, footR3, footR4, footR5, footR6];
  const footRingFwds = [7.8, 17.5, 27.8, 38.2, 46.8, 52.8, 58.0];
  const footRingHTops = [35.0, 30.2, 24.4, 18.2, 13.0, 10.4, 8.6];
  const footRingHBots = [1.4, 5.4, 7.0, 5.6, 2.2, 0.4, 0.35];
  for (let r = 0; r < footRings.length - 1; r++) {
    const cur = footRings[r];
    const nxt = footRings[r + 1];
    const fMid = (footRingFwds[r] + footRingFwds[r + 1]) * 0.5;
    const hMid = (footRingHTops[r] + footRingHTops[r + 1] + footRingHBots[r] + footRingHBots[r + 1]) * 0.25;
    const ringC = fp(fMid, 0.0, hMid);
    for (let i = 0; i < 10; i++) {
      const ni = (i + 1) % 10;
      const midPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
      const outH = norm3(sub3(midPt, ringC));
      const isSole = i >= 5 && i <= 8;
      const isDorsal = i <= 3;
      const cRgb = isSole ? pal.shadow : isDorsal ? pal.lit : pal.base;
      col.emitQuad(
        cur[i],
        cur[ni],
        nxt[ni],
        nxt[i],
        cRgb,
        '#e8c7b5',
        9,
        side,
        (r + i) % 2 === 0,
        outH
      );
    }
  }

  // ---- 4. FLUSH ROUNDED 6-COLUMN TOE ARCADE (stitching 10-vert footR6 -> 5 Individual Toes -> ZERO ledge!) ----
  const toeColMed = [16.2, 7.0, 0.9, -4.7, -10.0, -14.8];
  const toeColFwd = [62.8, 64.6, 64.0, 62.5, 60.8, 59.2]; // strictly ahead of footR6 (58.0) in a proportional forefoot arc!
  const toeColHTop = [7.8, 8.4, 7.6, 6.8, 6.0, 5.0];
  const toeColHBot = [0.4, 0.3, 0.3, 0.3, 0.4, 0.5];

  const toeDorsal: BodyVec3[] = [];
  const toePlantar: BodyVec3[] = [];
  const toeWeb: BodyVec3[] = [];
  for (let c = 0; c < 6; c++) {
    toeDorsal.push(fp(toeColFwd[c], toeColMed[c], toeColHTop[c]));
    toePlantar.push(fp(toeColFwd[c], toeColMed[c], toeColHBot[c]));
    toeWeb.push(
      fp(
        toeColFwd[c] + (c === 0 || c === 5 ? 0.15 : 0.85),
        toeColMed[c],
        (toeColHTop[c] + toeColHBot[c]) * 0.48
      )
    );
  }

  // Stitch footR6 dorsal [0,1,2,3,4] -> toeDorsal[0..5] 100% WATERTIGHT!
  col.emitQuad(footR6[0], footR6[1], toeDorsal[1], toeDorsal[0], pal.base, '#e8c7b5', 9, side, true, upDir);
  col.emitQuad(footR6[1], footR6[2], toeDorsal[2], toeDorsal[1], pal.lit, '#f0d6c6', 9, side, false, upDir);
  col.emitTri(footR6[2], toeDorsal[3], toeDorsal[2], pal.lit, '#f0d6c6', 9, side, upDir);
  col.emitQuad(footR6[2], footR6[3], toeDorsal[4], toeDorsal[3], pal.lit, '#f0d6c6', 9, side, true, upDir);
  col.emitQuad(footR6[3], footR6[4], toeDorsal[5], toeDorsal[4], pal.base, '#e8c7b5', 9, side, false, upDir);

  // Stitch footR6 plantar [9,8,7,6,5] -> toePlantar[0..5] 100% WATERTIGHT!
  col.emitQuad(footR6[8], footR6[9], toePlantar[0], toePlantar[1], pal.warm, '#d9af9a', 9, side, true, downDir);
  col.emitQuad(footR6[7], footR6[8], toePlantar[1], toePlantar[2], pal.warm, '#d9af9a', 9, side, false, downDir);
  col.emitTri(footR6[7], toePlantar[2], toePlantar[3], pal.warm, '#d9af9a', 9, side, downDir);
  col.emitQuad(footR6[6], footR6[7], toePlantar[3], toePlantar[4], pal.warm, '#d9af9a', 9, side, true, downDir);
  col.emitQuad(footR6[5], footR6[6], toePlantar[4], toePlantar[5], pal.warm, '#d9af9a', 9, side, false, downDir);

  // Close outer medial (big-toe edge) & outer lateral (pinky edge) footR6 -> toeArcade!
  col.emitQuad(footR6[9], footR6[0], toeDorsal[0], toePlantar[0], pal.base, '#e8c7b5', 9, side, true, medDir);
  col.emitQuad(footR6[4], footR6[5], toePlantar[5], toeDorsal[5], pal.base, '#e8c7b5', 9, side, false, latDir);

  // ---- 5. BUILD ALL 5 INDIVIDUAL 3D TOES (proportional female toes + natural phalanx arch + U-shaped toenails!) ----
  const toeSpecs = [
    { colIdx: 0, len: 17.2, rx: 4.5, rz: 3.9, splayMed: 0.012 }, // 0: Hallux / Big Toe (proportional & rounded!)
    { colIdx: 1, len: 15.0, rx: 2.9, rz: 3.0, splayMed: 0.0 }, // 1: 2nd Toe
    { colIdx: 2, len: 12.8, rx: 2.7, rz: 2.8, splayMed: -0.018 }, // 2: 3rd Toe
    { colIdx: 3, len: 10.6, rx: 2.4, rz: 2.6, splayMed: -0.04 }, // 3: 4th Toe
    { colIdx: 4, len: 8.4, rx: 2.1, rz: 2.3, splayMed: -0.065 }, // 4: 5th Pinky Toe
  ];

  for (const ts of toeSpecs) {
    const c = ts.colIdx;
    const dL = toeDorsal[c]; // medial side
    const dR = toeDorsal[c + 1]; // lateral side
    const pL = toePlantar[c];
    const pR = toePlantar[c + 1];
    const wL = toeWeb[c];
    const wR = toeWeb[c + 1];

    const tAxis = norm3(add3(fwdDir, scale3(medDir, ts.splayMed)));
    const tSideRaw = norm3(cross3(upDir, tAxis));
    const tSide = dot3(tSideRaw, sub3(dR, dL)) >= 0 ? tSideRaw : scale3(tSideRaw, -1);

    const toeBaseC: BodyVec3 = [
      (dL[0] + dR[0] + pL[0] + pR[0]) * 0.25,
      (dL[1] + dR[1] + pL[1] + pR[1]) * 0.25,
      (dL[2] + dR[2] + pL[2] + pR[2]) * 0.25,
    ];

    const stepM = c === 0 ? 1.2 : 0.95;
    const makeSock = (corner: BodyVec3, other: BodyVec3, isTop: boolean): BodyVec3 => [
      lerp(corner[0], other[0], 0.14) + tAxis[0] * stepM,
      lerp(corner[1], other[1], 0.14) + (isTop ? -0.15 : 0.1),
      lerp(corner[2], other[2], 0.14) + tAxis[2] * stepM,
    ];
    const sockDL = makeSock(dL, dR, true);
    const sockDR = makeSock(dR, dL, true);
    const sockPL = makeSock(pL, pR, false);
    const sockPR = makeSock(pR, pL, false);

    // Watertight MTP socket bridge
    col.emitTri(dL, dR, sockDR, pal.knuckleRosy, '#e3b7a4', 9, side, upDir);
    col.emitTri(dL, sockDR, sockDL, pal.knuckleRosy, '#e3b7a4', 9, side, upDir);
    col.emitTri(pR, pL, sockPL, pal.warm, '#d9af9a', 9, side, downDir);
    col.emitTri(pR, sockPL, sockPR, pal.warm, '#d9af9a', 9, side, downDir);
    col.emitTri(dL, sockDL, wL, pal.base, '#e8c7b5', 9, side, medDir);
    col.emitTri(pL, wL, sockPL, pal.warm, '#d9af9a', 9, side, medDir);
    col.emitTri(dR, wR, sockDR, pal.base, '#e8c7b5', 9, side, latDir);
    col.emitTri(pR, sockPR, wR, pal.warm, '#d9af9a', 9, side, latDir);
    if (c === 0) col.emitTri(dL, wL, pL, pal.base, '#e8c7b5', 9, side, medDir);
    if (c === 4) col.emitTri(dR, pR, wR, pal.base, '#e8c7b5', 9, side, latDir);

    // Helper on toe shaft (natural PIP knuckle rise + gentle tip descent to floorY!)
    const ptToe = (u: number, xLat: number, yLocal: number): BodyVec3 => {
      const dist = u * ts.len;
      const knuckleArc = Math.sin(u * Math.PI) * (c === 0 ? 0.55 : 0.7) - u * u * (c === 0 ? 0.7 : 0.95);
      const rawY = toeBaseC[1] + yLocal + knuckleArc;
      return [
        toeBaseC[0] + tAxis[0] * dist + tSide[0] * xLat,
        Math.max(floorY + 0.1, rawY),
        toeBaseC[2] + tAxis[2] * dist + tSide[2] * xLat,
      ];
    };

    const makeToeRing6 = (u: number, sX: number, sY: number): BodyVec3[] => {
      const rx = ts.rx * sX;
      const rz = ts.rz * sY;
      return [
        ptToe(u, -rx * 0.6, rz * 0.92), // 0 dorsal-med
        ptToe(u, rx * 0.6, rz * 0.92), // 1 dorsal-lat
        ptToe(u, rx, rz * 0.05), // 2 side-lat
        ptToe(u, rx * 0.56, -rz * 0.96), // 3 plantar-lat
        ptToe(u, -rx * 0.56, -rz * 0.96), // 4 plantar-med
        ptToe(u, -rx, rz * 0.05), // 5 side-med
      ];
    };

    const r0: BodyVec3[] = [sockDL, sockDR, wR, sockPR, sockPL, wL];
    const r1 = makeToeRing6(0.28, 0.94, 0.92); // proximal toe shaft
    const r2 = makeToeRing6(0.54, 0.92, 0.9); // pre-nail cuticle station
    const toeShaft = [r0, r1, r2];

    for (let s = 0; s < toeShaft.length - 1; s++) {
      const cur = toeShaft[s];
      const nxt = toeShaft[s + 1];
      const rMid = ptToe(s === 0 ? 0.16 : 0.42, 0, 0);
      for (let i = 0; i < 6; i++) {
        const ni = (i + 1) % 6;
        const mPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
        const outH = norm3(sub3(mPt, rMid));
        const triC = i === 0 ? pal.knuckleRosy : i === 3 ? pal.warm : pal.base;
        col.emitQuad(cur[i], cur[ni], nxt[ni], nxt[i], triC, '#e8c7b5', 9, side, (s + i) % 2 === 0, outH);
      }
    }

    // ---- DISTAL TOE PHALANX + EXPLICIT U-SHAPED CONCAVE TOENAIL CAVITY + CURVED NAIL PLATE ----
    const uCut = 0.6;
    const uMid = 0.76;
    const uTip = 0.91;
    const rxM = ts.rx * 0.86;
    const rzM = ts.rz * 0.84;
    const rxT = ts.rx * 0.66;
    const rzT = ts.rz * 0.68;

    const midDL = ptToe(uMid, -rxM * 0.64, rzM * 0.92);
    const midDR = ptToe(uMid, rxM * 0.64, rzM * 0.92);
    const midSR = ptToe(uMid, rxM * 0.98, rzM * 0.04);
    const midPR = ptToe(uMid, rxM * 0.54, -rzM * 0.96);
    const midPL = ptToe(uMid, -rxM * 0.54, -rzM * 0.96);
    const midSL = ptToe(uMid, -rxM * 0.98, rzM * 0.04);

    const tipDL = ptToe(uTip, -rxT * 0.64, rzT * 0.9);
    const tipDR = ptToe(uTip, rxT * 0.64, rzT * 0.9);
    const tipSR = ptToe(uTip, rxT * 0.96, rzT * 0.04);
    const tipPR = ptToe(uTip, rxT * 0.5, -rzT * 0.94);
    const tipPL = ptToe(uTip, -rxT * 0.5, -rzT * 0.94);
    const tipSL = ptToe(uTip, -rxT * 0.96, rzT * 0.04);

    const tipNailFront = ptToe(0.97, 0, rzT * 0.56);
    const tipPadApex = ptToe(1.0, 0, -rzT * 0.14);

    // Lateral & plantar distal skin (segments 1..5)
    const dMid = [midDL, midDR, midSR, midPR, midPL, midSL];
    const dTip = [tipDL, tipDR, tipSR, tipPR, tipPL, tipSL];
    for (let i = 1; i < 6; i++) {
      const ni = (i + 1) % 6;
      const cA = i === 3 ? pal.warm : pal.base;
      const outM = norm3(sub3(scale3(add3(r2[i], dMid[ni]), 0.5), ptToe(uMid, 0, 0)));
      col.emitQuad(r2[i], r2[ni], dMid[ni], dMid[i], cA, '#e8c7b5', 9, side, i % 2 === 0, outM);
      const outT = norm3(sub3(scale3(add3(dMid[i], dTip[ni]), 0.5), ptToe(uTip, 0, 0)));
      col.emitQuad(dMid[i], dMid[ni], dTip[ni], dTip[i], cA, '#e8c7b5', 9, side, i % 2 === 1, outT);
    }
    // Rounded fleshy toe pad cap
    col.emitTri(tipSL, tipPL, tipPadApex, pal.warm, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipPL, tipPR, tipPadApex, pal.warm, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipPR, tipSR, tipPadApex, pal.warm, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipSR, tipDR, tipPadApex, pal.base, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipDL, tipSL, tipPadApex, pal.base, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipDR, tipNailFront, tipPadApex, pal.base, '#e8c7b5', 9, side, tAxis);
    col.emitTri(tipNailFront, tipDL, tipPadApex, pal.base, '#e8c7b5', 9, side, tAxis);

    // U-shaped cuticle rim & recessed concave toenail bed!
    const cutRimL = ptToe(lerp(uCut, uMid, 0.45), -rxM * 0.56, rzM * 0.94);
    const cutRimC = ptToe(uCut, 0, rzM * 0.98);
    const cutRimR = ptToe(lerp(uCut, uMid, 0.45), rxM * 0.56, rzM * 0.94);

    const bedD = c === 0 ? 0.85 : 0.58;
    const bedCutL = ptToe(lerp(uCut, uMid, 0.48), -rxM * 0.5, rzM * 0.9 - bedD);
    const bedCutC = ptToe(uCut + 0.02, 0, rzM * 0.94 - bedD);
    const bedCutR = ptToe(lerp(uCut, uMid, 0.48), rxM * 0.5, rzM * 0.9 - bedD);
    const bedMidL = ptToe(uMid, -rxM * 0.54, rzM * 0.88 - bedD * 0.8);
    const bedMidC = ptToe(uMid, 0, rzM * 1.0 - bedD * 0.36);
    const bedMidR = ptToe(uMid, rxM * 0.54, rzM * 0.88 - bedD * 0.8);
    const bedTipL = ptToe(uTip, -rxT * 0.54, rzT * 0.88 - bedD * 0.42);
    const bedTipC = ptToe(uTip, 0, rzT * 1.02 - bedD * 0.16);
    const bedTipR = ptToe(uTip, rxT * 0.54, rzT * 0.88 - bedD * 0.42);
    const bedFreeEdge = ptToe(0.96, 0, rzT * 0.7);

    // Dorsal skin hood bridging r2[0..1] -> U-cuticle rim
    col.emitTri(r2[0], cutRimC, cutRimL, pal.base, '#e8c7b5', 9, side, upDir);
    col.emitTri(r2[0], r2[1], cutRimC, pal.base, '#e8c7b5', 9, side, upDir);
    col.emitTri(r2[1], cutRimR, cutRimC, pal.base, '#e8c7b5', 9, side, upDir);
    col.emitTri(r2[0], cutRimL, midDL, pal.base, '#e8c7b5', 9, side, upDir);
    col.emitTri(r2[1], midDR, cutRimR, pal.base, '#e8c7b5', 9, side, upDir);

    // Recessed U-cavity perimeter cuticle walls
    const rimU = [tipDL, midDL, cutRimL, cutRimC, cutRimR, midDR, tipDR];
    const bedU = [bedTipL, bedMidL, bedCutL, bedCutC, bedCutR, bedMidR, bedTipR];
    for (let k = 0; k < rimU.length - 1; k++) {
      col.emitTri(rimU[k], rimU[k + 1], bedU[k + 1], pal.nailCuticle, '#b88a7a', 9, side, upDir);
      col.emitTri(rimU[k], bedU[k + 1], bedU[k], pal.nailCuticle, '#b88a7a', 9, side, upDir);
    }

    // Recessed curved U-shaped pearl-pink toenail plate (`isNail: true`)!
    col.emitTri(bedCutL, bedCutC, bedMidC, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedCutL, bedMidC, bedMidL, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedCutC, bedCutR, bedMidR, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedCutC, bedMidR, bedMidC, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedMidL, bedMidC, bedTipC, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    col.emitTri(bedMidL, bedTipC, bedTipL, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedMidC, bedMidR, bedTipR, pal.nailPlate, '#f5dfd8', 9, side, upDir, { isNail: true });
    col.emitTri(bedMidC, bedTipR, bedTipC, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    // Free nail edge
    col.emitTri(tipDL, bedFreeEdge, bedTipL, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    col.emitTri(bedTipL, bedFreeEdge, bedTipC, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    col.emitTri(bedTipC, bedFreeEdge, bedTipR, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    col.emitTri(bedTipR, bedFreeEdge, tipDR, pal.nailHighlight, '#fdf2ef', 9, side, upDir, { isNail: true });
    col.emitTri(tipDL, tipNailFront, bedFreeEdge, pal.nailCuticle, '#b88a7a', 9, side, tAxis);
    col.emitTri(bedFreeEdge, tipNailFront, tipDR, pal.nailCuticle, '#b88a7a', 9, side, tAxis);
  }
}

/**
 * Builds the ENTIRE sculpted female lower body starting seamlessly & watertightly from
 * the narrowest waist row (`R6`, Y = -268) all the way down to both 5-toe feet on the floor (Y = -884)!
 */
export function buildSpatialLowerBodyGeometry(
  waistRowR: BodyVec3[],
  waistRowL: BodyVec3[],
  col: LowerBodyCollector,
  pal: UpperBodySkinPalette
): BuiltLowerBodyResult {
  const floorY = -884;
  const hipCenter: BodyVec3 = [0, -356, -16];
  const gluteCenterR: BodyVec3 = [34, -352, -68];
  const gluteCenterL: BodyVec3 = [-34, -352, -68];

  // Shared midline perineum / crotch saddle points on X = 0 (shared seamlessly by R and L thigh portals!)
  const crotchMid: BodyVec3 = [0, -400, -1];
  const crotchBack: BodyVec3 = [0, -398, -28];

  const makePelvisRows = (side: 1 | -1): BodyVec3[][] => {
    const p = (ax: number, y: number, z: number): BodyVec3 => [ax * side, y, z];
    const waistRow = side === 1 ? waistRowR : waistRowL;
    return [
      // Row 0 = Waist R6 (exact shared vertices from upper body -> 100% WATERTIGHT!)
      waistRow,
      // Row 1 (Y = -298): Upper Iliac Flare + Graceful Lumbar S-Curve + Shallow Sacral Cleft!
      [
        p(0, -298, 27), // 0 sleek feminine lower abdomen curve
        p(25, -298, 25), // 1 anterior iliac
        p(49, -298, 16), // 2 rounded front-lateral hip sweep
        p(67, -298, -2), // 3 lateral high hip (curved oval, never boxy!)
        p(72, -298, -22), // 4 iliac crest outer curve
        p(59, -298, -46), // 5 upper outer glute sweep (144°)
        p(31, -298, -55), // 6 lifted upper glute rise out of lumbar S-curve (180°)!
        p(0, -298, -50), // 7 shallow sacral dimple (pulled out -> zero canyon!)
      ],
      // Row 2 (Y = -330): Rounded Mid-Upper Hip + Proud Lifted Glute Shelf (shallow vinco -> NO "2 morros"!)
      [
        p(0, -330, 26), // 0 sleek soft lower belly / suprapubic curve
        p(26, -330, 25), // 1 anterior pelvis
        p(53, -330, 16), // 2 anterolateral rounded hip curve
        p(77, -330, -4), // 3 lateral hip fullness
        p(82, -330, -25), // 4 widest lateral hip sweep
        p(68, -330, -56), // 5 rounded outer glute cheek (144°)
        p(37, -330, -69), // 6 LIFTED UPPER GLUTE APEX (180°)!
        p(0, -330, -63), // 7 PULLED-OUT NATAL CLEFT VINCO (only 6mm shallow crease!)
      ],
      // Row 3 (Y = -360): Widest Feminine Hip Trochanter + Cohesive Rounded Glute Dome!
      [
        p(0, -360, 24), // 0 mons pubis gentle convex front
        p(25, -360, 24), // 1 anterior inguinal curve (324°)
        p(53, -360, 17), // 2 anterior-lateral trochanter sweep (0°)
        p(80, -360, -2), // 3 widest lateral hip curve (36°)
        p(86, -360, -24), // 4 widest outer trochanter peak (90°)!
        p(71, -360, -58), // 5 full outer-lower glute cheek (144°)
        p(40, -360, -72), // 6 MAIN LIFTED GLUTE CHEEK APEX (180°)!
        p(0, -360, -66), // 7 PULLED-OUT NATAL CLEFT VINCO (cohesive peach silhouette!)
      ],
      // Row 4 (Y = -389): Un-Crushed Column-Aligned Infragluteal Curve (c=5 is 144°, c=6 is 180° direct back glute -> ZERO lateral twist or Z-accordion!)
      [
        p(0, -389, 16), // 0 lower pubis curving smoothly to perineum
        p(20, -389, 22), // 1 (324° front-inner thigh root!)
        p(45, -389, 26), // 2 (0° direct front quadriceps root!)
        p(71, -389, 16), // 3 (36° front-outer thigh sweep!)
        p(83, -389, -3), // 4 (72° outer-front hip-to-thigh curve!)
        p(70, -389, -53), // 5 (144° back-outer lower glute cheek — directly below Row 3[5]!)
        p(43, -389, -63), // 6 (180° direct back lower glute curve — directly below Row 3[6]!)
        p(0, -389, -55), // 7 lower natal cleft pulled outward!
      ],
    ];
  };

  let legR!: LegSkeletonMeta;
  let legL!: LegSkeletonMeta;

  for (const side of [1, -1] as const) {
    const pRows = makePelvisRows(side);
    const hipOuterBack: BodyVec3 = [side * 80, -389, -28]; // 108° outer-back lateral hip-to-thigh split!

    // 1. Stitch Pelvis & Lifted Glute Rows (Waist R6 -> Iliac -> Upper Hip -> Widest Hip/Glutes -> Infragluteal Root)
    for (let r = 0; r < pRows.length - 1; r++) {
      for (let c = 0; c < 7; c++) {
        // On Row 3 -> Row 4 (r === 3), split lateral trochanter column c === 4 cleanly into (72° rEnd[4], 108° hipOuterBack, 144° rEnd[5])
        // so posterior glute columns c === 5 and c === 6 flow straight down with ZERO twist or crush!
        if (r === 3 && c === 4) {
          col.emitTri(
            pRows[3][4],
            hipOuterBack,
            pRows[4][4],
            pal.base,
            '#e8c7b5',
            7,
            side,
            [side * 0.95, -0.1, -0.22]
          );
          col.emitQuad(
            pRows[3][4],
            pRows[3][5],
            pRows[4][5],
            hipOuterBack,
            pal.warm,
            '#e8c7b5',
            7,
            side,
            true,
            [side * 0.84, -0.15, -0.52]
          );
          continue;
        }
        const a = pRows[r][c];
        const b = pRows[r][c + 1];
        const cc = pRows[r + 1][c + 1];
        const d = pRows[r + 1][c];
        const cy = (a[1] + d[1]) * 0.5;
        const midPt = scale3(add3(add3(a, b), add3(cc, d)), 0.25);
        const outH = norm3(sub3(midPt, [0, cy, -16]));
        const isBack = c >= 5;
        col.emitQuad(a, b, cc, d, isBack ? pal.warm : pal.base, '#e8c7b5', 7, side, (r + c) % 2 === 0, outH);
      }
    }

    // 2. Watertight Un-Crushed Pelvis-to-Leg Split (rEnd[5] = 144° and rEnd[6] = 180° connect directly into thighPortal10!)
    const rEnd = pRows[pRows.length - 1]; // Y = -389
    const gluteFoldMed: BodyVec3 = [side * 20, -393, -54]; // 216° back-inner glute fold (smoothly aligned in Z!)

    // Close anterior pubis triangle & posterior medial-cleft saddle triangles (100% watertight, zero Z-reversal!)
    col.emitTri(rEnd[0], rEnd[1], crotchMid, pal.warm, '#ddb49e', 7, side, [side * 0.1, -0.55, 0.82]);
    col.emitTri(rEnd[7], gluteFoldMed, rEnd[6], pal.warm, '#ddb49e', 7, side, [side * 0.15, -0.45, -0.88]);
    col.emitTri(rEnd[7], crotchBack, gluteFoldMed, pal.shadow, '#c99a84', 7, side, [side * 0.08, -0.68, -0.72]);

    // EXACT 10-VERTEX CLOSED THIGH PORTAL matching buildLegRing10's 10 azimuths (0°, 36°, 72°, 108°, 144°, 180°, 216°, 252°, 288°, 324°)!
    const thighPortal10: BodyVec3[] = [
      rEnd[2], // 0 (0° direct front)
      rEnd[3], // 1 (36° front-outer)
      rEnd[4], // 2 (72° outer-front)
      hipOuterBack, // 3 (108° outer-back)
      rEnd[5], // 4 (144° back-outer glute)
      rEnd[6], // 5 (180° direct back glute center — smooth un-crushed curve!)
      gluteFoldMed, // 6 (216° back-inner glute fold)
      crotchBack, // 7 (252° inner-back crotch saddle)
      crotchMid, // 8 (288° inner-front crotch saddle)
      rEnd[1], // 9 (324° front-inner groin)
    ];

    // ---- 3. FULL ANATOMICAL FEMININE LEG: SHAPELY THIGH -> 3-RING KNEE -> FULLER CALF -> SLIM ANKLE ----
    const buildLegRing10 = (
      cx: number,
      y: number,
      cz: number,
      rFront: number,
      rOut: number,
      rBack: number,
      rIn: number,
      patellaBoost = 0,
      poplitealRecess = 0,
      shinCrestBoost = 0
    ): BodyVec3[] => {
      const pts: BodyVec3[] = [];
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI * 2) / 10;
        const cF = Math.cos(ang); // +1 = front (+Z), -1 = back (-Z)
        const sO = Math.sin(ang); // +1 = outer (+X*side), -1 = inner (-X*side)
        let rAP = cF >= 0 ? rFront : rBack;
        const rLat = sO >= 0 ? rOut : rIn;
        if (cF > 0.78) rAP += patellaBoost * cF + shinCrestBoost * cF;
        if (cF < -0.78) rAP -= poplitealRecess * Math.abs(cF);
        // Superellipse roundness (1.06 on diagonals so thighs & calves stay lush, rounded & NEVER skinny/diamond!)
        const diagSoft = 1.0 + 0.06 * Math.abs(cF * sO);
        pts.push([
          cx + side * sO * rLat * diagSoft,
          y,
          cz + cF * rAP * diagSoft,
        ]);
      }
      return pts;
    };

    // True Voluptuous Feminine Anatomical Leg Stations (Y = -415 -> -824):
    // Collinear X/Z tibial-femoral alignment guarantees ZERO S-kink in 3/4 view while preserving full feminine curves!
    const legStationSpecs: Array<{
      cx: number;
      y: number;
      cz: number;
      rF: number;
      rO: number;
      rB: number;
      rI: number;
      pat?: number;
      pop?: number;
      shin?: number;
    }> = [
      // 0: Infragluteal transition / upper thigh root (smooth un-crushed continuation from Row 4!)
      { cx: side * 43.5, y: -415, cz: -13.0, rF: 40.0, rO: 39.5, rB: 41.5, rI: 39.0 },
      // 1: Upper-mid thigh fullness (shapely convex feminine outer & anterior quadriceps sweep!)
      { cx: side * 42.5, y: -450, cz: -11.2, rF: 39.5, rO: 38.5, rB: 39.5, rI: 37.5 },
      // 2: Mid thigh tapering cleanly inward & slimmer
      { cx: side * 40.8, y: -496, cz: -9.8, rF: 36.2, rO: 35.0, rB: 35.5, rI: 33.8 },
      // 3: Lower thigh narrowing gracefully toward knee (vastus medialis teardrop!)
      { cx: side * 38.8, y: -548, cz: -8.8, rF: 31.0, rO: 29.8, rB: 29.8, rI: 28.4 },
      // 4: Pre-knee suprapatellar (knee joint break ring 1!)
      { cx: side * 37.4, y: -590, cz: -8.4, rF: 26.2, rO: 25.4, rB: 24.8, rI: 24.4, pat: 0.8 },
      // 5: KNEE PATELLA CENTER (joint break ring 2 — rounded patella front + condyles + popliteal hollow!)
      { cx: side * 36.8, y: -618, cz: -8.2, rF: 24.8, rO: 24.4, rB: 23.2, rI: 23.6, pat: 1.4, pop: 1.8 },
      // 6: Post-knee tibial tuberosity (joint break ring 3 — aligned straight under knee in 3/4 view!)
      { cx: side * 36.4, y: -644, cz: -9.2, rF: 23.6, rO: 24.4, rB: 24.6, rI: 23.2, shin: 0.8 },
      // 7: Upper calf swell (high feminine gastrocnemius curve — straight anterior shin crest!)
      { cx: side * 36.2, y: -676, cz: -10.6, rF: 23.0, rO: 26.8, rB: 28.2, rI: 25.0, shin: 0.9 },
      // 8: PEAK CALF FULLNESS ("panturrilha maior que o tornozelo" — >2x wider than ankle, zero 3/4 S-kink!)
      { cx: side * 36.0, y: -708, cz: -11.5, rF: 22.0, rO: 27.4, rB: 29.4, rI: 25.4, shin: 0.8 },
      // 9: Mid-lower calf taper (soleus curve tapering gracefully into Achilles!)
      { cx: side * 35.6, y: -748, cz: -12.6, rF: 19.2, rO: 21.8, rB: 23.8, rI: 20.6, shin: 0.5 },
      // 10: Lower Achilles taper
      { cx: side * 35.2, y: -790, cz: -13.6, rF: 16.0, rO: 16.6, rB: 17.8, rI: 15.8 },
      // 11: SLIM ANATOMICAL ANKLE (clearly much slimmer than calf!)
      { cx: side * 35.0, y: -824, cz: -14.2, rF: 14.2, rO: 13.6, rB: 15.4, rI: 13.6 },
    ];

    const legRings10: BodyVec3[][] = [thighPortal10];
    const legCenters: BodyVec3[] = [[side * 46.0, -392, -14.5]];
    for (const st of legStationSpecs) {
      legRings10.push(
        buildLegRing10(st.cx, st.y, st.cz, st.rF, st.rO, st.rB, st.rI, st.pat ?? 0, st.pop ?? 0, st.shin ?? 0)
      );
      legCenters.push([st.cx, st.y, st.cz]);
    }

    // Stitch all 10-vertex leg rings (thighPortal10 -> thigh -> knee -> calf -> slim ankle!)
    for (let r = 0; r < legRings10.length - 1; r++) {
      const cur = legRings10[r];
      const nxt = legRings10[r + 1];
      const cMid = scale3(add3(legCenters[r], legCenters[r + 1]), 0.5);
      for (let i = 0; i < 10; i++) {
        const ni = (i + 1) % 10;
        const mPt = scale3(add3(add3(cur[i], cur[ni]), add3(nxt[i], nxt[ni])), 0.25);
        const outH = norm3(sub3(mPt, cMid));
        const isInnerBack = i >= 4 && i <= 8;
        col.emitQuad(
          cur[i],
          cur[ni],
          nxt[ni],
          nxt[i],
          isInnerBack ? pal.warm : pal.base,
          '#e8c7b5',
          7,
          side,
          (r + i) % 2 === 0,
          outH
        );
      }
    }

    // ---- 4. WATERTIGHT 10-TO-8 MALLEOLI ANKLE SEAM (`ankleRing8` -> pinned boundary for `part = 9` Foot!) ----
    const anklePivot: BodyVec3 = [side * 35.0, -842, -14.0];
    const turnSin = 0.122;
    const turnCos = 0.9925;
    const fFwd: BodyVec3 = [side * turnSin, 0, turnCos];
    const fOut: BodyVec3 = [side * turnCos, 0, -turnSin]; // lateral outward (+X*side)
    const ankleRing8: BodyVec3[] = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const cF = Math.cos(ang); // +1 front, -1 back
      const sO = Math.sin(ang); // +1 lateral, -1 medial
      const rAP = cF >= 0 ? 12.6 : 13.6;
      const rLat = sO >= 0 ? 11.8 : 12.2;
      const yOff = sO < -0.5 ? 1.6 : sO > 0.5 ? -1.2 : 0.0;
      ankleRing8.push([
        anklePivot[0] + fFwd[0] * cF * rAP + fOut[0] * sO * rLat,
        anklePivot[1] + yOff,
        anklePivot[2] + fFwd[2] * cF * rAP + fOut[2] * sO * rLat,
      ]);
    }

    // Watertight 10-to-8 ankle bridge (cur10[0..9] -> ankleRing8[0..7], 8 quads + 2 collapse tris = 0 T-junctions!)
    const cur10 = legRings10[legRings10.length - 1];
    const ankMidC: BodyVec3 = [side * 35.0, -833, -14.3];
    const emitAnkQuad = (a: BodyVec3, b: BodyVec3, c: BodyVec3, d: BodyVec3, diag: boolean) => {
      const m = scale3(add3(add3(a, b), add3(c, d)), 0.25);
      col.emitQuad(a, b, c, d, pal.base, '#e8c7b5', 7, side, diag, norm3(sub3(m, ankMidC)));
    };
    const emitAnkTri = (a: BodyVec3, b: BodyVec3, c: BodyVec3) => {
      const m = scale3(add3(add3(a, b), c), 1 / 3);
      col.emitTri(a, b, c, pal.warm, '#e8c7b5', 7, side, norm3(sub3(m, ankMidC)));
    };
    emitAnkQuad(cur10[0], cur10[1], ankleRing8[1], ankleRing8[0], true);
    emitAnkQuad(cur10[1], cur10[2], ankleRing8[2], ankleRing8[1], false);
    emitAnkQuad(cur10[2], cur10[3], ankleRing8[3], ankleRing8[2], true);
    emitAnkQuad(cur10[3], cur10[4], ankleRing8[4], ankleRing8[3], false);
    emitAnkQuad(cur10[4], cur10[5], ankleRing8[5], ankleRing8[4], true);
    emitAnkTri(cur10[5], cur10[6], ankleRing8[5]);
    emitAnkQuad(cur10[6], cur10[7], ankleRing8[6], ankleRing8[5], false);
    emitAnkQuad(cur10[7], cur10[8], ankleRing8[7], ankleRing8[6], true);
    emitAnkTri(cur10[8], cur10[9], ankleRing8[7]);
    emitAnkQuad(cur10[9], cur10[0], ankleRing8[0], ankleRing8[7], false);

    // ---- 5. SCULPTED ARCHED FEMALE FOOT + 5 ARTICULATED TOES + U-SHAPED TOENAILS (`part = 9`) ----
    buildSculptedFoot(side, ankleRing8, anklePivot, floorY, col, pal);

    // Ball-of-foot (MTP) pivot & axis for realistic toe flexion/dorsiflexion during walking stride!
    const toePivot: BodyVec3 = [
      anklePivot[0] + fFwd[0] * 59.0,
      floorY + 4.4,
      anklePivot[2] + fFwd[2] * 59.0,
    ];
    // Positive rotation around toeAxis (-X/transverse) bends toes UPWARD (+Y, dorsiflexion during push-off!)
    const toeAxis: BodyVec3 = [-turnCos, 0, side * turnSin];

    const legMeta: LegSkeletonMeta = {
      side,
      hipPivot: [side * 43.0, -366, -10.0],
      kneePivot: [side * 36.2, -618, -5.5],
      anklePivot,
      toePivot,
      hipFlexAxis: [-1, 0, 0],
      kneeFlexAxis: [1, 0, 0],
      ankleAxis: [-1, 0, 0],
      toeAxis,
    };
    if (side === 1) legR = legMeta;
    else legL = legMeta;
  }

  return {
    legR,
    legL,
    hipCenter,
    gluteCenterR,
    gluteCenterL,
    floorY,
  };
}
