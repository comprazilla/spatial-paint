import { clamp, gauss, lerp, smoothstep } from '../engine/deform';
import type { BodyAndHandRig, HandSideRig, LegSideRig, MeshShell, Vec3 } from '../engine/types';

function cloneVec3(v: Vec3): Vec3 {
  return [v[0], v[1], v[2]];
}

function cloneHandSideRig(sideRig: HandSideRig, dx: number, shoulderDy: number): HandSideRig {
  return {
    ...sideRig,
    shoulder: [sideRig.shoulder[0] + dx, sideRig.shoulder[1] + shoulderDy, sideRig.shoulder[2]],
    elbow: [sideRig.elbow[0] + dx, sideRig.elbow[1], sideRig.elbow[2]],
    wrist: [sideRig.wrist[0] + dx, sideRig.wrist[1], sideRig.wrist[2]],
    palm: [sideRig.palm[0] + dx, sideRig.palm[1], sideRig.palm[2]],
    forearmAxis: cloneVec3(sideRig.forearmAxis),
    armAxis: cloneVec3(sideRig.armAxis),
    elbowAxis: cloneVec3(sideRig.elbowAxis),
    handFwd: cloneVec3(sideRig.handFwd),
    handLat: cloneVec3(sideRig.handLat),
    palmIn: cloneVec3(sideRig.palmIn),
    fingers: sideRig.fingers.map((f) => ({
      ...f,
      mcp: [f.mcp[0] + dx, f.mcp[1], f.mcp[2]],
      pip: [f.pip[0] + dx, f.pip[1], f.pip[2]],
      dip: [f.dip[0] + dx, f.dip[1], f.dip[2]],
      tip: [f.tip[0] + dx, f.tip[1], f.tip[2]],
      axisFwd: cloneVec3(f.axisFwd),
      axisFlex: cloneVec3(f.axisFlex),
      axisPalm: cloneVec3(f.axisPalm),
    })),
  };
}

function cloneLegSideRig(leg: LegSideRig, hipScaleX: number): LegSideRig {
  return {
    ...leg,
    hip: [leg.hip[0] * hipScaleX, leg.hip[1], leg.hip[2]],
    knee: [leg.knee[0] * lerp(1, hipScaleX, 0.28), leg.knee[1], leg.knee[2]],
    ankle: cloneVec3(leg.ankle),
  };
}

function buildVertexAdjacency(vertCount: number, faces: MeshShell['faces']): number[][] {
  const sets: Set<number>[] = Array.from({ length: vertCount }, () => new Set<number>());
  for (let f = 0; f < faces.length; f++) {
    const fv = faces[f].v;
    const n = fv.length;
    for (let k = 0; k < n; k++) {
      const a = fv[k];
      const b = fv[(k + 1) % n];
      sets[a].add(b);
      sets[b].add(a);
    }
  }
  return sets.map((s) => Array.from(s));
}

function recomputeShellNormals(shell: MeshShell): void {
  const V = shell.verts.length;
  const F = shell.faces.length;
  const rx = shell.restX;
  const ry = shell.restY;
  const rz = shell.restZ;
  const vNorms = shell.restNorms;
  vNorms.fill(0);

  for (let f = 0; f < F; f++) {
    const fv = shell.faces[f].v;
    const i0 = fv[0];
    const i1 = fv[1];
    const i2 = fv[2];
    const e1x = rx[i1] - rx[i0];
    const e1y = ry[i1] - ry[i0];
    const e1z = rz[i1] - rz[i0];
    const e2x = rx[i2] - rx[i0];
    const e2y = ry[i2] - ry[i0];
    const e2z = rz[i2] - rz[i0];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < fv.length; k++) {
      const vi = fv[k];
      vNorms[vi * 3] += nx;
      vNorms[vi * 3 + 1] += ny;
      vNorms[vi * 3 + 2] += nz;
      cx += rx[vi];
      cy += ry[vi];
      cz += rz[vi];
    }

    const nl = Math.hypot(nx, ny, nz) || 1;
    shell.fNorms[f * 3] = nx / nl;
    shell.fNorms[f * 3 + 1] = ny / nl;
    shell.fNorms[f * 3 + 2] = nz / nl;
    const invN = 1 / fv.length;
    shell.fCenters[f * 3] = cx * invN;
    shell.fCenters[f * 3 + 1] = cy * invN;
    shell.fCenters[f * 3 + 2] = cz * invN;
  }

  for (let i = 0; i < V; i++) {
    const i3 = i * 3;
    const nx = vNorms[i3];
    const ny = vNorms[i3 + 1];
    const nz = vNorms[i3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    vNorms[i3] = nx / l;
    vNorms[i3 + 1] = ny / l;
    vNorms[i3 + 2] = nz / l;
  }

  shell.vNorms.set(vNorms);
  for (let f = 0; f < F; f++) {
    const fv = shell.faces[f].v;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = 0; k < fv.length; k++) {
      const vi3 = fv[k] * 3;
      sx += vNorms[vi3];
      sy += vNorms[vi3 + 1];
      sz += vNorms[vi3 + 2];
    }
    const sl = Math.hypot(sx, sy, sz) || 1;
    shell.fSmoothNorm[f * 3] = sx / sl;
    shell.fSmoothNorm[f * 3 + 1] = sy / sl;
    shell.fSmoothNorm[f * 3 + 2] = sz / sl;
  }
}

/**
 * Computes the target flat-athletic male pectoral chest depth Z(x, y) measured directly
 * against the clavicle (y ≈ +58, z ≈ 24.5) and lower ribcage (y ≈ -10, z ≈ 33.8) of the base shell.
 * Completely eliminates both the female breast mounds (peak z ≈ +48.3) and inframammary creases!
 */
function targetMaleChestZ(x: number, y: number, ribScaleX: number): number {
  const ax = Math.abs(x);
  // Smooth anatomical sternum/anterior ribcage profile from clavicle down to upper abs
  const upperT = smoothstep(62, 34, y);
  const baseSpineZ = lerp(23.5, 34.0, upperT) - smoothstep(14, -12, y) * 0.6;

  // Natural gentle cylindrical ribcage wrap toward the lateral chest wall
  const chestHalfW = 46.0 * ribScaleX;
  const latFrac = clamp(ax / chestHalfW, 0, 1.15);
  const lateralWrap = Math.pow(latFrac, 1.85) * 14.5;

  // Sculpted flat-angled male pectoralis major shelf (broad & flat, crisp straight lower line at y ≈ 18)
  const pecLat = smoothstep(2.0, 10.5, ax) * smoothstep(chestHalfW * 0.92, chestHalfW * 0.56, ax);
  const pecVert = smoothstep(14.5, 21.5, y) * smoothstep(55.0, 38.0, y);
  const pecPlane = pecLat * pecVert * 3.4;

  // Very slight flat sternum separation line (0.6u max — masculine, zero cleavage valley)
  const sternumPlane = gauss(ax, 0, 4.5) * smoothstep(16, 44, y) * 0.65;

  return baseSpineZ + pecPlane - sternumPlane - lateralWrap;
}

/**
 * Reconstructs the manifold `MeshShell` from the female base into an authentic athletic
 * male Levi physique — zero spheres/cylinders/boxes, 100% preserved manifold topology & rig!
 *
 * Key Anatomical Reconstructions:
 * 1. Complete Female Bust Removal + Surface-Constrained Male Pectoral Chest Patch Reconstruction
 *    (re-projects front chest onto a flat athletic male pectoral plane + runs 8 passes of
 *     tangential Laplacian vertex redistribution to erase inframammary creases & bunching!).
 * 2. Broader, Squared Athletic Male Shoulders (+11.5u/side) + Trapezius + Coherent Arm/Hand Rig Shift.
 * 3. Filled Athletic Male V-Taper Waist + Compact Narrower Pelvis/Hips + Tamed Glute Curve.
 * 4. Straight Athletic Thighs ("coxa reta"): trims feminine outer hip/trochanter flare and straightens
 *    outer & inner thigh contours cleanly from hip to knee.
 * 5. Stronger Male Neck & Angular Levi Jawline.
 */
export function buildMaleScoutShell(sourceShell: MeshShell): MeshShell {
  const V = sourceShell.verts.length;
  const rx = new Float32Array(sourceShell.restX);
  const ry = new Float32Array(sourceShell.restY);
  const rz = new Float32Array(sourceShell.restZ);
  const rig = sourceShell.rig;

  const adj = buildVertexAdjacency(V, sourceShell.faces);

  // Measure real outer thigh X envelope per Y-band on the source mesh so straightening is exact!
  const thighBins = 16; // covers y in [-235, -80]
  const binMinY = -235;
  const binMaxY = -80;
  const binMaxX = new Float32Array(thighBins);
  for (let i = 0; i < V; i++) {
    const isArm = rig ? rig.armSide[i] !== 0 : Math.abs(rx[i]) > 62 && ry[i] > -135;
    if (isArm) continue;
    const y = ry[i];
    if (y < binMinY || y > binMaxY) continue;
    const b = clamp(Math.floor(((y - binMinY) / (binMaxY - binMinY)) * thighBins), 0, thighBins - 1);
    const ax = Math.abs(rx[i]);
    if (ax > binMaxX[b]) binMaxX[b] = ax;
  }
  // Fill any sparse bin smoothly
  for (let b = 1; b < thighBins; b++) {
    if (binMaxX[b] < 20) binMaxX[b] = binMaxX[b - 1];
  }
  for (let b = thighBins - 2; b >= 0; b--) {
    if (binMaxX[b] < 20) binMaxX[b] = binMaxX[b + 1];
  }

  const sampleSourceOuterX = (y: number): number => {
    const f = clamp(((y - binMinY) / (binMaxY - binMinY)) * (thighBins - 1), 0, thighBins - 1);
    const b0 = Math.floor(f);
    const b1 = Math.min(thighBins - 1, b0 + 1);
    return lerp(binMaxX[b0], binMaxX[b1], f - b0);
  };

  // =========================================================================
  // PASS 1: COMPLETE FEMALE BUST REMOVAL & MALE PECTORAL CHEST RECONSTRUCTION
  // =========================================================================
  const chestPatchWeight = new Float32Array(V);
  const chestPinMask = new Uint8Array(V);

  for (let i = 0; i < V; i++) {
    const x = rx[i];
    const y = ry[i];
    const z = rz[i];
    const ax = Math.abs(x);
    const isArm = rig ? rig.armSide[i] !== 0 || rig.armWeight[i] > 0.35 : ax > 56;
    if (isArm) continue;

    // Cover full female breast mound + inframammary underbust crease + cleavage
    const wY = smoothstep(-14, -2, y) * smoothstep(61, 49, y);
    const wX = smoothstep(46, 34, ax);
    const wZ = smoothstep(4, 15, z);
    const w = wY * wX * wZ;
    chestPatchWeight[i] = w;

    if (w > 0.001) {
      const zMale = targetMaleChestZ(x, y, 1.0);
      // Completely remove female breast protrusion AND fill any underbust tuck cleanly!
      rz[i] = lerp(z, zMale, Math.pow(w, 0.72));
      // Gently lift vertices that sagged downward under the female breast mound
      const underBustLift = gauss(y, 11, 9.5) * smoothstep(6, 22, ax) * smoothstep(42, 28, ax) * w;
      ry[i] += underBustLift * 4.2;
    }

    if (w < 0.04) {
      chestPinMask[i] = 1;
    }
  }

  // 8 passes of surface-constrained tangential Laplacian vertex redistribution over the
  // reconstructed chest patch so compressed underbust polygons unfold into clean, uniform male chest quads!
  const tmpX = new Float32Array(V);
  const tmpY = new Float32Array(V);
  for (let iter = 0; iter < 8; iter++) {
    tmpX.set(rx);
    tmpY.set(ry);
    for (let i = 0; i < V; i++) {
      const w = chestPatchWeight[i];
      if (w < 0.06 || chestPinMask[i]) continue;
      const nbrs = adj[i];
      if (nbrs.length === 0) continue;
      let sx = 0;
      let sy = 0;
      for (let k = 0; k < nbrs.length; k++) {
        const ni = nbrs[k];
        sx += rx[ni];
        sy += ry[ni];
      }
      const inv = 1 / nbrs.length;
      const avgX = sx * inv;
      const avgY = sy * inv;
      const relax = 0.42 * w;
      // Preserve X=0 symmetry seam strictly!
      const isSym = sourceShell.verts[i].sym || Math.abs(sourceShell.restX[i]) < 0.05;
      tmpX[i] = isSym ? 0 : lerp(rx[i], avgX, relax);
      tmpY[i] = lerp(ry[i], avgY, relax * 1.15);
    }
    for (let i = 0; i < V; i++) {
      const w = chestPatchWeight[i];
      if (w < 0.06 || chestPinMask[i]) continue;
      rx[i] = tmpX[i];
      ry[i] = tmpY[i];
      // Re-project onto exact reconstructed flat male pectoral surface!
      const zMale = targetMaleChestZ(rx[i], ry[i], 1.0);
      rz[i] = lerp(rz[i], zMale, clamp(w * 0.92, 0, 1));
    }
  }

  // =========================================================================
  // PASS 2: BROADER SQUARED MALE SHOULDERS, TRAPEZIUS, V-TAPER WAIST,
  //         COMPACT HIPS & STRAIGHT ATHLETIC THIGHS ("COXA RETA")
  // =========================================================================
  const SHOULDER_SHIFT_X = 11.5; // +11.5u per side -> broad athletic male Levi shoulders!
  const SHOULDER_SQUARE_Y = 3.2; // square masculine acromion/deltoid top line
  const HIP_TARGET_OUTER_X = 47.0; // compact straight male pelvis (down from 60.4 female flare!)
  const KNEE_TARGET_OUTER_X = 42.8; // straight athletic outer thigh line down to knee

  const hipThighMask = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    let x = rx[i];
    let y = ry[i];
    let z = rz[i];
    const ax = Math.abs(x);
    const sgn = x >= 0 ? 1 : -1;
    const isSym = sourceShell.verts[i].sym || Math.abs(sourceShell.restX[i]) < 0.05;

    const armSide = rig ? rig.armSide[i] : ax > 62 && y > -135 && y < 88 ? sgn : 0;
    const armW = rig ? rig.armWeight[i] : armSide !== 0 ? 1 : 0;
    const isArm = armSide !== 0;

    // --- 2A. ARMS & DELTOIDS: shift coherently outward with broader male shoulders ---
    if (isArm) {
      const shiftFactor = smoothstep(0.0, 0.45, armW);
      x += armSide * SHOULDER_SHIFT_X * shiftFactor;

      // Square upper deltoid cap slightly for athletic male shoulder silhouette
      const deltoidCap = gauss(y, 56, 17) * smoothstep(42, 74, ax);
      y += deltoidCap * SHOULDER_SQUARE_Y;

      // Subtle lean athletic muscle fullness on upper arm & forearm (NOT hands/fingers!)
      const isHand = rig ? rig.wristWeight[i] > 0.25 || rig.fingerWeight[i] > 0.05 : false;
      if (!isHand && rig) {
        const sideRig = armSide > 0 ? rig.posX : rig.negX;
        const elbowY = sideRig.elbow[1];
        const shoulderY = sideRig.shoulder[1];
        const tArm = clamp((shoulderY - y) / Math.max(10, shoulderY - elbowY), 0, 1.5);
        const axisY = lerp(sideRig.shoulder[1], sideRig.elbow[1], clamp(tArm, 0, 1));
        const axisZ = lerp(sideRig.shoulder[2], sideRig.elbow[2], clamp(tArm, 0, 1));
        const armMuscle = (1 - smoothstep(0.15, 0.35, rig.wristWeight[i])) * 0.065;
        y += (y - axisY) * armMuscle;
        z += (z - axisZ) * armMuscle;
      }
    } else {
      // --- 2B. UPPER TORSO & SHOULDERS: broad athletic V-taper + square shoulder ridge ---
      const upperTorsoY = smoothstep(-28, 32, y) * smoothstep(96, 70, y);
      if (upperTorsoY > 0.001 && !isSym) {
        // Matches exact +SHOULDER_SHIFT_X at the shoulder seam (ax ≈ 55..62) with zero tearing!
        const latFactor = smoothstep(4, 56, ax);
        x += sgn * SHOULDER_SHIFT_X * upperTorsoY * latFactor;

        // Square off female sloping shoulder ridge & build athletic trapezius/upper back
        const shoulderTop = gauss(y, 64, 15) * smoothstep(18, 52, ax);
        y += shoulderTop * SHOULDER_SQUARE_Y;

        // Upper back / latissimus breadth (slight athletic depth behind chest)
        if (z < -6) {
          const upperBack = gauss(y, 34, 28) * smoothstep(8, 42, ax) * smoothstep(-6, -24, z);
          z -= upperBack * 3.2;
        }
      }

      // Athletic trapezius slope connecting neck cleanly to broader shoulders
      if (y > 64 && y < 98) {
        const trapMask = gauss(y, 78, 12) * smoothstep(9, 34, ax) * smoothstep(52, 34, ax);
        y += trapMask * 3.4;
      }

      // --- 2C. FILL PINCHED FEMALE WAIST INTO ATHLETIC MALE V-TAPER ---
      const waistY = gauss(y, -22, 23);
      if (waistY > 0.005 && !isSym) {
        // Female waist is ~35.7; widen to ~45.5 for straight athletic obliques (zero hourglass pinch!)
        const waistLat = smoothstep(6, 30, ax);
        x += sgn * waistY * waistLat * 9.8;
        // Slight athletic core depth on front/side waist
        z += waistY * smoothstep(-8, 22, z) * 1.4;
      }

      // --- 2D. COMPACT MALE PELVIS / HIPS + STRAIGHT ATHLETIC THIGHS ("COXA RETA") ---
      if (y < -45 && y > -255) {
        // Compute desired straight outer male silhouette from waist (-45) -> hip (-95) -> knee (-230)
        const hipZone = smoothstep(-45, -72, y) * smoothstep(-142, -108, y);
        const thighZone = smoothstep(-75, -102, y) * smoothstep(-245, -218, y);
        const htMask = clamp(hipZone + thighZone, 0, 1);
        hipThighMask[i] = htMask;

        if (!isSym && y <= -50 && y >= -245) {
          let targetOuterX: number;
          if (y > -95) {
            // Smooth straight line from filled athletic waist (~45.5 at y=-45) to male hip (47.0 at y=-95)
            const t = clamp((-45 - y) / 50, 0, 1);
            targetOuterX = lerp(45.5, HIP_TARGET_OUTER_X, smoothstep(0, 1, t));
          } else {
            // Strictly STRAIGHT athletic outer thigh line from male hip (47.0) down to knee (42.8)!
            const t = clamp((-95 - y) / 135, 0, 1);
            targetOuterX = lerp(HIP_TARGET_OUTER_X, KNEE_TARGET_OUTER_X, t);
          }

          const srcOuter = Math.max(36, sampleSourceOuterX(clamp(y, binMinY, binMaxY)));
          const desiredRatio = clamp(targetOuterX / srcOuter, 0.74, 1.02);
          const blend = smoothstep(-48, -72, y) * smoothstep(-246, -222, y);

          // Straighten outer thigh/hip cleanly while preserving clean inner-thigh stance gap!
          if (y < -104) {
            const legCenterX = lerp(22.5, 21.8, clamp((-104 - y) / 130, 0, 1));
            const localX = ax - legCenterX;
            if (localX > 0) {
              // Outer half of thigh: strictly track the straight hip-to-knee line (zero outer bulge!)
              const newOuterHalf = Math.max(10, targetOuterX - legCenterX);
              const oldOuterHalf = Math.max(10, srcOuter - legCenterX);
              const outerScale = clamp(newOuterHalf / oldOuterHalf, 0.50, 1.0);
              const straightAx = legCenterX + localX * lerp(1, outerScale, blend);
              x = sgn * Math.min(straightAx, targetOuterX + 0.4);
            } else {
              // Inner half of thigh: slightly leaner & straighter (removes feminine inner-thigh fullness)
              const innerTrim = smoothstep(-105, -135, y) * smoothstep(-215, -175, y);
              const straightAx = legCenterX + localX * lerp(1, 0.88, innerTrim * 0.75);
              x = sgn * Math.max(2.5, straightAx);
            }
          } else {
            // Pelvis / iliac crest zone (-50..-104): narrow female hip flare into straight compact male hips
            x = x * lerp(1, desiredRatio, blend);
          }
        }

        // Flatten excess feminine glute protrusion (back of pelvis: y ∈ [-142, -60], z < -12)
        if (z < -12) {
          const gluteMask = gauss(y, -100, 26) * smoothstep(-12, -32, z);
          z += gluteMask * 8.2;
        }

        // Trim subtle feminine front/back upper-thigh curve for lean straight trousers silhouette
        const thighDepthTrim = gauss(y, -148, 36) * smoothstep(8, 36, ax);
        z *= lerp(1, 0.90, thighDepthTrim);
      }

      // --- 2E. STRONGER MALE NECK & WIDER SQUARED ANGULAR MALE JAWLINE ---
      if (y > 68 && y < 108 && ax < 28) {
        const neckW = gauss(y, 88, 12) * smoothstep(28, 16, ax);
        if (!isSym) x *= lerp(1, 1.15, neckW);
        z *= lerp(1, 1.09, neckW);
      }

      if (y >= 94 && y <= 156 && ax < 38) {
        // Guard delicate mouth opening (|x|<9, y∈[107,116], z>19) & eye sockets from horizontal jaw widening
        const mouthGuard = 1.0 - smoothstep(10.5, 6.0, ax) * gauss(y, 111.0, 4.2) * smoothstep(17, 22, z);
        const eyeGuard = 1.0 - gauss(y, 134.0, 5.5) * smoothstep(21, 15, ax) * smoothstep(16, 21, z);

        // 1. Broad, strong masculine gonial jaw angle & ramus (y ≈ 108..122, widens female 19.5 -> ~24.8!)
        const gonialAngle =
          gauss(y, 113.5, 7.2) *
          smoothstep(7.5, 16.5, ax) *
          smoothstep(-10, 6, z) *
          mouthGuard;
        if (!isSym) {
          x += sgn * gonialAngle * 5.4;
          z += gonialAngle * smoothstep(2, 16, z) * 1.1;
        }

        // 2. Wider, squared lower mandibular body (y ≈ 102..112, widens female 13.0 -> ~17.8!)
        const jawBody =
          gauss(y, 105.5, 5.8) *
          smoothstep(4.5, 11.5, ax) *
          smoothstep(-2, 14, z) *
          mouthGuard;
        if (!isSym) {
          x += sgn * jawBody * 4.8;
          y -= jawBody * 1.1; // slightly lower, squarer jaw border
        }

        // 3. Squared masculine chin block (broader & stronger forward projection, zero pointy V-chin!)
        const chinBlock = gauss(y, 101.2, 4.2) * smoothstep(12, 20, z) * mouthGuard;
        if (chinBlock > 0.005) {
          if (!isSym) {
            x += sgn * chinBlock * smoothstep(1.2, 7.5, ax) * smoothstep(16, 9, ax) * 3.6;
          }
          z += chinBlock * gauss(ax, 0, 10.0) * 2.2;
          y -= chinBlock * gauss(ax, 0, 10.0) * 1.25;
        }

        // 4. Slightly wider, flatter masculine cheekbone / zygomatic plane (less soft rounded cheek)
        const maleZygoma = gauss(y, 124.0, 6.2) * smoothstep(14, 24, ax) * smoothstep(2, 16, z) * eyeGuard;
        if (!isSym) x += sgn * maleZygoma * 1.2;

        // 5. Defined masculine supraorbital brow ridge
        const browRidge = gauss(y, 146.5, 4.5) * smoothstep(26, 8, ax) * smoothstep(16, 26, z);
        z += browRidge * 1.25;
      }
    }

    rx[i] = isSym ? 0 : x;
    ry[i] = y;
    rz[i] = z;
  }

  // Gentle 2-pass transition smoothing across the waist-to-hip-to-thigh seam so narrowing
  // and straightening flow continuously with zero kinks or sharp shading bands!
  const smoothX = new Float32Array(V);
  const smoothZ = new Float32Array(V);
  for (let iter = 0; iter < 2; iter++) {
    smoothX.set(rx);
    smoothZ.set(rz);
    for (let i = 0; i < V; i++) {
      const m = hipThighMask[i];
      if (m < 0.08) continue;
      const isSym = sourceShell.verts[i].sym || Math.abs(sourceShell.restX[i]) < 0.05;
      const nbrs = adj[i];
      if (nbrs.length === 0) continue;
      let sx = 0;
      let sz = 0;
      for (let k = 0; k < nbrs.length; k++) {
        sx += rx[nbrs[k]];
        sz += rz[nbrs[k]];
      }
      const inv = 1 / nbrs.length;
      const f = 0.24 * m;
      smoothX[i] = isSym ? 0 : lerp(rx[i], sx * inv, f);
      smoothZ[i] = lerp(rz[i], sz * inv, f);
    }
    rx.set(smoothX);
    rz.set(smoothZ);
  }

  // =========================================================================
  // PASS 3: CLONE & SYNC SKELETAL RIG JOINT PIVOTS TO MALE PROPORTIONS
  // =========================================================================
  const maleRig: BodyAndHandRig = {
    ...rig,
    posX: cloneHandSideRig(rig.posX, SHOULDER_SHIFT_X, SHOULDER_SQUARE_Y * 0.65),
    negX: cloneHandSideRig(rig.negX, -SHOULDER_SHIFT_X, SHOULDER_SQUARE_Y * 0.65),
    legPosX: cloneLegSideRig(rig.legPosX, 0.86),
    legNegX: cloneLegSideRig(rig.legNegX, 0.86),
  };

  const maleVerts = new Array(V);
  for (let i = 0; i < V; i++) {
    maleVerts[i] = {
      x: rx[i],
      y: ry[i],
      z: rz[i],
      sym: sourceShell.verts[i].sym,
    };
  }

  const maleShell: MeshShell = {
    ...sourceShell,
    verts: maleVerts,
    restX: rx,
    restY: ry,
    restZ: rz,
    restNorms: new Float32Array(sourceShell.restNorms.length),
    vNorms: new Float32Array(sourceShell.vNorms.length),
    fNorms: new Float32Array(sourceShell.fNorms.length),
    fSmoothNorm: new Float32Array(sourceShell.fSmoothNorm.length),
    fCenters: new Float32Array(sourceShell.fCenters.length),
    vRebuildHeat: new Float32Array(sourceShell.vRebuildHeat.length),
    rig: maleRig,
  };

  recomputeShellNormals(maleShell);
  return maleShell;
}
