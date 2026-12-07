/**
 * Lightweight zero-allocation Verlet Cloth Engine (inspired by bandinopla/three-simplecloth)
 * adapted for WebGL + Three.js BufferGeometry on CPU TypedArrays.
 *
 * Features:
 * - Pinned anchor weights (`invMass === 0`) + optional soft shape-memory tether (`tetherStiff`)
 * - Structural (warp/weft), diagonal shear, and 2-hop bend distance constraints
 * - Tapered capsule colliders with directional bias ('up' for shoulder-over-arm drape,
 *   'back' for behind-torso drape, 'none' for isotropic surface push-out)
 * - Automatic velocity clamp + energy rest detection so static views sleep at 0% CPU
 */

export type ColliderBias = 'none' | 'up' | 'back';

export interface ClothCapsuleCollider {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  rA: number;
  rB: number;
  bias: ColliderBias;
  /** Optional minimum capsule index mask or tag ('arm' | 'torso' | 'thigh' | 'head') */
  tag: 'arm' | 'torso' | 'thigh' | 'head';
}

export interface VerletClothGrid {
  cols: number;
  rows: number;
  closedCols: boolean;
  vertCount: number;
  pos: Float32Array;
  prevPos: Float32Array;
  anchorPos: Float32Array;
  invMass: Float32Array;
  tetherStiff: Float32Array;
  /** 0 = normal, 1 = shoulder/arm cap (prefer top-of-arm drape), 2 = back cape (prefer behind torso/arms) */
  zoneTag: Uint8Array;
  cCount: number;
  cA: Uint16Array;
  cB: Uint16Array;
  cRestLen: Float32Array;
  cStiff: Float32Array;
  initialized: boolean;
  awakeFrames: number;
  lastEnergy: number;
}

export interface VerletStepOptions {
  gravity: number;
  damping: number;
  iterations: number;
  windX?: number;
  windZ?: number;
  /** Blend speed (0..1) when updating rest lengths toward new garment dimensions */
  restLenAlpha?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createVerletClothGrid(
  cols: number,
  rows: number,
  closedCols: boolean
): VerletClothGrid {
  const vertCount = cols * rows;
  const pairsA: number[] = [];
  const pairsB: number[] = [];
  const stiffs: number[] = [];

  const idx = (r: number, c: number) => r * cols + (closedCols ? ((c % cols) + cols) % cols : c);
  const cLim = closedCols ? cols : cols - 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = idx(r, c);

      // 1. Horizontal structural (ring/weft)
      if (closedCols || c < cols - 1) {
        pairsA.push(i);
        pairsB.push(idx(r, c + 1));
        stiffs.push(0.86);
      }

      // 2. Vertical structural (warp)
      if (r < rows - 1) {
        pairsA.push(i);
        pairsB.push(idx(r + 1, c));
        stiffs.push(0.94);
      }

      // 3. Diagonal shear links (resist diamond collapse)
      if (r < rows - 1 && (closedCols || c < cols - 1)) {
        const iRight = idx(r, c + 1);
        const iDown = idx(r + 1, c);
        const iDiag = idx(r + 1, c + 1);
        pairsA.push(i);
        pairsB.push(iDiag);
        stiffs.push(0.56);

        pairsA.push(iRight);
        pairsB.push(iDown);
        stiffs.push(0.56);
      }

      // 4. 2-hop Vertical bend resistance (semi-rigid shoulder yoke, softer toward hem)
      if (r < rows - 2) {
        pairsA.push(i);
        pairsB.push(idx(r + 2, c));
        stiffs.push(r <= 6 ? 0.52 : 0.28);
      }

      // 5. 2-hop Horizontal bend resistance (smooth silhouette folds)
      if (closedCols || c < cols - 2) {
        if (cLim >= 3) {
          pairsA.push(i);
          pairsB.push(idx(r, c + 2));
          stiffs.push(0.24);
        }
      }
    }
  }

  const cCount = pairsA.length;
  return {
    cols,
    rows,
    closedCols,
    vertCount,
    pos: new Float32Array(vertCount * 3),
    prevPos: new Float32Array(vertCount * 3),
    anchorPos: new Float32Array(vertCount * 3),
    invMass: new Float32Array(vertCount),
    tetherStiff: new Float32Array(vertCount),
    zoneTag: new Uint8Array(vertCount),
    cCount,
    cA: new Uint16Array(pairsA),
    cB: new Uint16Array(pairsB),
    cRestLen: new Float32Array(cCount),
    cStiff: new Float32Array(stiffs),
    initialized: false,
    awakeFrames: 0,
    lastEnergy: 0,
  };
}

/**
 * Updates pinned targets, per-vertex mass/tether weights, and desired cloth rest edge lengths
 * from a freshly sculpted garment buffer (`targetPos`).
 *
 * - On first call or `hardReset = true`, snaps `pos` and `prevPos` cleanly to `targetPos`.
 * - On incremental updates (e.g. arm slider drag), preserves live cloth `pos`/`prevPos`
 *   so fabric reacts physically with real inertia and arm collisions!
 */
export function syncVerletClothAnchors(
  cloth: VerletClothGrid,
  targetPos: Float32Array,
  targetOffsetVerts: number,
  invMassArr: Float32Array,
  tetherArr: Float32Array,
  zoneTagArr: Uint8Array,
  hardReset: boolean
): void {
  const V = cloth.vertCount;
  const off3 = targetOffsetVerts * 3;

  cloth.invMass.set(invMassArr);
  cloth.tetherStiff.set(tetherArr);
  cloth.zoneTag.set(zoneTagArr);

  for (let i = 0; i < V * 3; i++) {
    cloth.anchorPos[i] = targetPos[off3 + i];
  }

  // Compute ideal tailored edge rest lengths directly from targetPos
  const cCount = cloth.cCount;
  const cA = cloth.cA;
  const cB = cloth.cB;
  const cRest = cloth.cRestLen;
  for (let k = 0; k < cCount; k++) {
    const a3 = cA[k] * 3;
    const b3 = cB[k] * 3;
    const dx = cloth.anchorPos[b3] - cloth.anchorPos[a3];
    const dy = cloth.anchorPos[b3 + 1] - cloth.anchorPos[a3 + 1];
    const dz = cloth.anchorPos[b3 + 2] - cloth.anchorPos[a3 + 2];
    const d = Math.hypot(dx, dy, dz);
    cRest[k] = cloth.initialized && !hardReset ? cRest[k] * 0.35 + d * 0.65 : d;
  }

  if (!cloth.initialized || hardReset) {
    cloth.pos.set(cloth.anchorPos);
    cloth.prevPos.set(cloth.anchorPos);
    cloth.initialized = true;
  } else {
    // Re-clamp strictly pinned particles immediately
    for (let i = 0; i < V; i++) {
      if (cloth.invMass[i] === 0) {
        const i3 = i * 3;
        cloth.pos[i3] = cloth.anchorPos[i3];
        cloth.pos[i3 + 1] = cloth.anchorPos[i3 + 1];
        cloth.pos[i3 + 2] = cloth.anchorPos[i3 + 2];
        cloth.prevPos[i3] = cloth.anchorPos[i3];
        cloth.prevPos[i3 + 1] = cloth.anchorPos[i3 + 1];
        cloth.prevPos[i3 + 2] = cloth.anchorPos[i3 + 2];
      }
    }
  }
}

/**
 * Advances one Verlet integration step + iterative constraint & capsule collision solver.
 * Returns max squared particle step displacement (for auto-sleep).
 */
export function stepVerletCloth(
  cloth: VerletClothGrid,
  colliders: readonly ClothCapsuleCollider[],
  dtRaw: number,
  opts: VerletStepOptions
): number {
  const V = cloth.vertCount;
  const pos = cloth.pos;
  const prev = cloth.prevPos;
  const anchor = cloth.anchorPos;
  const invMass = cloth.invMass;
  const tether = cloth.tetherStiff;
  const zoneTag = cloth.zoneTag;

  const dt = clamp(dtRaw, 0.006, 0.024);
  const dt2 = dt * dt;
  const damp = clamp(opts.damping, 0.78, 0.99);
  const gravStep = opts.gravity * dt2;
  const windXStep = (opts.windX ?? 0) * dt2;
  const windZStep = (opts.windZ ?? 0) * dt2;

  // 1. Verlet integration + soft tailored shape-memory tether (zero on free hem)
  for (let i = 0; i < V; i++) {
    const im = invMass[i];
    const i3 = i * 3;
    if (im <= 0) {
      pos[i3] = prev[i3] = anchor[i3];
      pos[i3 + 1] = prev[i3 + 1] = anchor[i3 + 1];
      pos[i3 + 2] = prev[i3 + 2] = anchor[i3 + 2];
      continue;
    }

    const x = pos[i3];
    const y = pos[i3 + 1];
    const z = pos[i3 + 2];

    const vx = clamp((x - prev[i3]) * damp, -6.5, 6.5);
    const vy = clamp((y - prev[i3 + 1]) * damp, -6.5, 6.5);
    const vz = clamp((z - prev[i3 + 2]) * damp, -6.5, 6.5);

    prev[i3] = x;
    prev[i3 + 1] = y;
    prev[i3 + 2] = z;

    let nx = x + vx + windXStep * im;
    let ny = y + vy + gravStep * im;
    let nz = z + vz + windZStep * im;

    const tk = tether[i];
    if (tk > 0) {
      nx += (anchor[i3] - nx) * tk;
      ny += (anchor[i3 + 1] - ny) * tk;
      nz += (anchor[i3 + 2] - nz) * tk;
    }

    pos[i3] = nx;
    pos[i3 + 1] = ny;
    pos[i3 + 2] = nz;
  }

  // 2. Iterative Gauss-Seidel constraints + capsule collider resolution
  const cCount = cloth.cCount;
  const cA = cloth.cA;
  const cB = cloth.cB;
  const cRest = cloth.cRestLen;
  const cStiff = cloth.cStiff;
  const nCol = colliders.length;
  const iters = Math.max(1, opts.iterations);

  for (let iter = 0; iter < iters; iter++) {
    // 2a. Distance constraints
    for (let k = 0; k < cCount; k++) {
      const ia = cA[k];
      const ib = cB[k];
      const wa = invMass[ia];
      const wb = invMass[ib];
      const wSum = wa + wb;
      if (wSum <= 1e-6) continue;

      const a3 = ia * 3;
      const b3 = ib * 3;
      const dx = pos[b3] - pos[a3];
      const dy = pos[b3 + 1] - pos[a3 + 1];
      const dz = pos[b3 + 2] - pos[a3 + 2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-5) continue;

      const corr = ((dist - cRest[k]) / dist) * (cStiff[k] / wSum);
      if (wa > 0) {
        const sA = corr * wa;
        pos[a3] += dx * sA;
        pos[a3 + 1] += dy * sA;
        pos[a3 + 2] += dz * sA;
      }
      if (wb > 0) {
        const sB = corr * wb;
        pos[b3] -= dx * sB;
        pos[b3 + 1] -= dy * sB;
        pos[b3 + 2] -= dz * sB;
      }
    }

    // 2b. Capsule Colliders (arms, shoulders, torso, bust, hips, thighs)
    for (let i = 0; i < V; i++) {
      if (invMass[i] <= 0) continue;
      const i3 = i * 3;
      let px = pos[i3];
      let py = pos[i3 + 1];
      let pz = pos[i3 + 2];
      const zTag = zoneTag[i];

      for (let ci = 0; ci < nCol; ci++) {
        const col = colliders[ci];
        const abx = col.bx - col.ax;
        const aby = col.by - col.ay;
        const abz = col.bz - col.az;
        const ab2 = abx * abx + aby * aby + abz * abz;
        const tSeg = ab2 > 1e-5
          ? clamp(((px - col.ax) * abx + (py - col.ay) * aby + (pz - col.az) * abz) / ab2, 0, 1)
          : 0;
        const cx = col.ax + abx * tSeg;
        const cy = col.ay + aby * tSeg;
        const cz = col.az + abz * tSeg;
        const rad = col.rA + (col.rB - col.rA) * tSeg;

        let dx = px - cx;
        let dy = py - cy;
        let dz = pz - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rad * rad) continue;

        const dist = Math.sqrt(d2);
        let nx = dist > 1e-5 ? dx / dist : 0;
        let ny = dist > 1e-5 ? dy / dist : 1;
        let nz = dist > 1e-5 ? dz / dist : 0;

        // Directional drape safety:
        // - Shoulder capelet over arm capsules: NEVER let cloth snag under the armpit!
        //   Always guide onto the top / back of the arm capsule.
        if (zTag === 1 && col.tag === 'arm') {
          if (ny < 0.08) {
            ny = Math.max(0.28, Math.abs(ny) + 0.35);
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
          }
        } else if (zTag === 2 && col.tag === 'arm') {
          // Flowing back cape colliding with arms sweeps smoothly behind (-Z) & over (+Y)
          if (nz > -0.15) {
            nz = -Math.max(0.32, Math.abs(nz));
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
          }
        } else if (zTag === 2 && col.tag === 'torso' && col.bias === 'back') {
          // Keep back cape cleanly behind back/spine/waist
          if (nz > -0.25) {
            nz = -0.65;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
          }
        } else if (col.bias === 'up' && ny < -0.15) {
          ny = 0.25;
          const l = Math.hypot(nx, ny, nz) || 1;
          nx /= l; ny /= l; nz /= l;
        }

        const pushDist = rad * 1.015;
        px = cx + nx * pushDist;
        py = cy + ny * pushDist;
        pz = cz + nz * pushDist;

        // Cloth sliding friction: gently damp inward normal velocity in final pass
        if (iter === iters - 1) {
          prev[i3] = prev[i3] * 0.72 + px * 0.28;
          prev[i3 + 1] = prev[i3 + 1] * 0.72 + py * 0.28;
          prev[i3 + 2] = prev[i3 + 2] * 0.72 + pz * 0.28;
        }
      }

      pos[i3] = px;
      pos[i3 + 1] = py;
      pos[i3 + 2] = pz;
    }

    // 2c. Re-pin fixed anchor vertices cleanly
    for (let i = 0; i < V; i++) {
      if (invMass[i] === 0) {
        const i3 = i * 3;
        pos[i3] = anchor[i3];
        pos[i3 + 1] = anchor[i3 + 1];
        pos[i3 + 2] = anchor[i3 + 2];
      }
    }
  }

  // 3. Measure max kinetic motion for sleep detection
  let maxMoveSq = 0;
  for (let i = 0; i < V; i++) {
    if (invMass[i] <= 0) continue;
    const i3 = i * 3;
    const mx = pos[i3] - prev[i3];
    const my = pos[i3 + 1] - prev[i3 + 1];
    const mz = pos[i3 + 2] - prev[i3 + 2];
    const m2 = mx * mx + my * my + mz * mz;
    if (m2 > maxMoveSq) maxMoveSq = m2;
  }
  cloth.lastEnergy = maxMoveSq;
  return maxMoveSq;
}

/** Copies simulated grid back into a larger `MagePartBuffer.pos` at `startVert`. */
export function copyVerletToBuffer(
  cloth: VerletClothGrid,
  dstPos: Float32Array,
  startVert: number
): void {
  dstPos.set(cloth.pos, startVert * 3);
}
