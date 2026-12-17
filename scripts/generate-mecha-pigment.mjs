#!/usr/bin/env node
/**
 * Procedural 3D Spatial Ink-Drop ("Gotas de Tinta") Generator for Yellow Industrial Mecha.
 * Built 100% from scratch in canonical Experiments space (Y_FLOOR = 1092, 1 unit = 1.68/971 m).
 * Proportions calibrated directly from the front (0°) & side (90°) turnaround reference.
 *
 * Outputs:
 *   - public/assets/experiments/mecha-pigment.bin (10 bytes/drop: Int16 x*16, (1092-y)*16, z*16 + Uint8 R,G,B,size)
 *   - public/assets/experiments/mecha-groups.json (Array<[groupName, startIndex, endIndex]>)
 */
import fs from 'node:fs';
import path from 'node:path';

const Y_FLOOR = 1092;
const OUT_DIR = path.resolve(process.cwd(), 'public/assets/experiments');
const BIN_OUT = path.join(OUT_DIR, 'mecha-pigment.bin');
const GROUPS_OUT = path.join(OUT_DIR, 'mecha-groups.json');

// Spatial ink-drop density (canonical units; 1 unit ≈ 1.73 mm) — tuned for crisp solid ink coverage even when foreshortened
const STEP = 2.35;
const VOXEL = 1.90;
const DROP_STD = 148;
const DROP_FINE = 122;

// Directional studio key light in canonical space (+X right, +Y down, +Z front)
const LX = -0.24;
const LY = -0.62;
const LZ = 0.75;
const LLEN = Math.hypot(LX, LY, LZ);
const L = [LX / LLEN, LY / LLEN, LZ / LLEN];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// Palette sampled & artist-calibrated from the reference mecha turnaround
const PAL = {
  yelTop: [255, 208, 42],
  yelFront: [253, 193, 18],
  yelSide: [232, 167, 10],
  yelBack: [208, 142, 6],
  yelDark: [156, 98, 4],
  yelHi: [255, 232, 128],

  darkHi: [96, 94, 88],
  darkMid: [54, 53, 49],
  darkDeep: [26, 26, 23],
  darkRim: [122, 119, 110],

  visorBase: [21, 22, 20],
  visorSheen: [52, 57, 56],
  visorDeep: [10, 11, 10],

  seam: [34, 28, 16],
  amberGlow: [255, 202, 54],
  amberHot: [255, 240, 178],
  metalSlit: [168, 164, 152],
};

function shadeYellow(nx, ny, nz, ao = 1.0, edgeGlow = 0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  let c;
  if (ny < -0.5) {
    // Upward-facing top plate / chamfer
    c = mix3(PAL.yelFront, PAL.yelTop, clamp(-ny, 0, 1));
  } else if (ny > 0.45) {
    // Underside shadow
    c = mix3(PAL.yelBack, PAL.yelDark, clamp(ny, 0, 1));
  } else if (nz > 0.35) {
    // Front-facing armor
    const t = clamp(nl * 0.5 + 0.5, 0, 1);
    c = mix3(PAL.yelSide, PAL.yelFront, clamp(0.45 + 0.55 * t, 0, 1));
  } else if (nz < -0.35) {
    // Back-facing armor
    const t = clamp(nl * 0.5 + 0.5, 0, 1);
    c = mix3(PAL.yelDark, PAL.yelBack, 0.45 + 0.55 * t);
  } else {
    // Lateral flank
    const t = clamp(nl * 0.5 + 0.5, 0, 1);
    c = mix3(PAL.yelBack, PAL.yelSide, 0.35 + 0.65 * t);
  }
  if (edgeGlow > 0) {
    c = mix3(c, PAL.yelHi, edgeGlow * 0.42);
  } else if (edgeGlow < 0) {
    c = mix3(c, PAL.yelDark, -edgeGlow * 0.52);
  }
  const f = clamp(ao, 0.32, 1.08);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

function shadeDark(nx, ny, nz, ao = 1.0, edgeGlow = 0) {
  const nl = nx * L[0] + ny * L[1] + nz * L[2];
  const t = clamp(nl * 0.55 + 0.52, 0, 1);
  let c = mix3(PAL.darkDeep, PAL.darkMid, t);
  if (ny < -0.55) c = mix3(c, PAL.darkHi, 0.42);
  if (edgeGlow > 0) c = mix3(c, PAL.darkRim, edgeGlow * 0.46);
  else if (edgeGlow < 0) c = mix3(c, PAL.darkDeep, -edgeGlow * 0.55);
  const f = clamp(ao, 0.42, 1.12);
  return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)];
}

// Per-group voxel map so higher-priority detail ink drops cleanly override base panel drops without overlapping artifacts
class InkCloudBuilder {
  constructor() {
    this.groups = new Map();
  }

  _getMap(groupName) {
    let m = this.groups.get(groupName);
    if (!m) {
      m = new Map();
      this.groups.set(groupName, m);
    }
    return m;
  }

  addDrop(groupName, x, y, z, rgb, sizeByte = DROP_STD, priority = 1) {
    const m = this._getMap(groupName);
    const ix = Math.round(x / VOXEL);
    const iy = Math.round(y / VOXEL);
    const iz = Math.round(z / VOXEL);
    const key = `${ix},${iy},${iz}`;
    const prev = m.get(key);
    if (!prev || priority >= prev.p) {
      m.set(key, { x, y, z, r: rgb[0], g: rgb[1], b: rgb[2], s: sizeByte, p: priority });
    }
  }

  /**
   * Paint a planar quadrilateral defined by 4 corners (p00, p10, p11, p01) with ink drops.
   * Supports optional cutout predicate `skip(u, v, x, y, z)` and custom color callback `colorFn(u, v, x, y, z, nx, ny, nz)`.
   */
  paintQuad(groupName, p00, p10, p11, p01, colorFn, opts = {}) {
    const step = opts.step ?? STEP;
    const sizeByte = opts.sizeByte ?? 134;
    const priority = opts.priority ?? 1;
    const skip = opts.skip ?? null;

    // Edge lengths for uniform density
    const lenU = Math.max(
      Math.hypot(p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2]),
      Math.hypot(p11[0] - p01[0], p11[1] - p01[1], p11[2] - p01[2])
    );
    const lenV = Math.max(
      Math.hypot(p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2]),
      Math.hypot(p11[0] - p10[0], p11[1] - p10[1], p11[2] - p10[2])
    );
    const nu = Math.max(1, Math.ceil(lenU / step));
    const nv = Math.max(1, Math.ceil(lenV / step));

    // Face normal from cross product (p10 - p00) x (p01 - p00)
    let nx = opts.normal ? opts.normal[0] : 0;
    let ny = opts.normal ? opts.normal[1] : 0;
    let nz = opts.normal ? opts.normal[2] : 0;
    if (!opts.normal) {
      const ux = p10[0] - p00[0], uy = p10[1] - p00[1], uz = p10[2] - p00[2];
      const vx = p01[0] - p00[0], vy = p01[1] - p00[1], vz = p01[2] - p00[2];
      nx = uy * vz - uz * vy;
      ny = uz * vx - ux * vz;
      nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
    }

    for (let iu = 0; iu <= nu; iu++) {
      const u = iu / nu;
      for (let iv = 0; iv <= nv; iv++) {
        const v = iv / nv;
        const a0 = (1 - u) * (1 - v);
        const a1 = u * (1 - v);
        const a2 = u * v;
        const a3 = (1 - u) * v;
        const x = p00[0] * a0 + p10[0] * a1 + p11[0] * a2 + p01[0] * a3;
        const y = p00[1] * a0 + p10[1] * a1 + p11[1] * a2 + p01[1] * a3;
        const z = p00[2] * a0 + p10[2] * a1 + p11[2] * a2 + p01[2] * a3;
        if (skip && skip(u, v, x, y, z)) continue;
        const rgb = colorFn(u, v, x, y, z, nx, ny, nz);
        if (rgb) this.addDrop(groupName, x, y, z, rgb, sizeByte, priority);
      }
    }
  }

  /**
   * Paint a chamfered/beveled industrial armor block with optional per-face color overrides & cutouts.
   * Bounds: [x0, x1], [y0, y1], [z0, z1], chamfer radius `b`.
   * Optional `frontSlope(y)` shifts `z1` as a function of y (for sloped windshield/nose panels!).
   */
  paintBeveledBlock(groupName, spec) {
    const {
      x0, x1, y0, y1, z0, z1,
      bevel = 5,
      material = 'yellow',
      step = STEP,
      sizeByte = DROP_STD,
      priority = 1,
      frontZAtY = null,
      backZAtY = null,
      skipFace = {},
      skipPoint = null,
      customColor = null,
      aoFn = null,
    } = spec;

    const b = Math.min(bevel, (x1 - x0) * 0.28, (y1 - y0) * 0.28, (z1 - z0) * 0.28);
    const fz = (y) => (frontZAtY ? frontZAtY(y) : z1);
    const bz = (y) => (backZAtY ? backZAtY(y) : z0);

    const shade = (nx, ny, nz, x, y, z, edgeGlow = 0, faceTag = '') => {
      const ao = aoFn ? aoFn(x, y, z, nx, ny, nz, faceTag) : 1.0;
      if (customColor) {
        const cc = customColor(x, y, z, nx, ny, nz, ao, edgeGlow, faceTag);
        if (cc) return cc;
      }
      return material === 'dark' ? shadeDark(nx, ny, nz, ao, edgeGlow) : shadeYellow(nx, ny, nz, ao, edgeGlow);
    };

    const emitFace = (tag, p00, p10, p11, p01, normal, edgeGlow = 0, isEdgeStrip = false) => {
      if (skipFace[tag]) return;
      this.paintQuad(
        groupName,
        p00, p10, p11, p01,
        (u, v, x, y, z, nx, ny, nz) => shade(nx, ny, nz, x, y, z, edgeGlow, tag),
        {
          normal,
          step: isEdgeStrip ? Math.min(step * 0.56, 1.32) : step,
          sizeByte: isEdgeStrip ? Math.min(200, sizeByte + 18) : sizeByte,
          priority: isEdgeStrip ? priority + 1 : priority,
          skip: skipPoint ? (u, v, x, y, z) => skipPoint(tag, x, y, z, u, v) : null,
        }
      );
    };

    // Inner inset coordinates
    const xi0 = x0 + b, xi1 = x1 - b;
    const yi0 = y0 + b, yi1 = y1 - b;

    // Main 6 faces
    // Front (+Z)
    emitFace(
      'front',
      [xi0, yi0, fz(yi0)],
      [xi1, yi0, fz(yi0)],
      [xi1, yi1, fz(yi1)],
      [xi0, yi1, fz(yi1)],
      (() => {
        const dz = fz(yi1) - fz(yi0);
        const dy = yi1 - yi0 || 1;
        const l = Math.hypot(dy, dz);
        return [0, -dz / l, dy / l];
      })(),
      0
    );
    // Back (-Z)
    emitFace(
      'back',
      [xi1, yi0, bz(yi0)],
      [xi0, yi0, bz(yi0)],
      [xi0, yi1, bz(yi1)],
      [xi1, yi1, bz(yi1)],
      [0, 0, -1],
      0
    );
    // Left (-X)
    emitFace(
      'left',
      [x0, yi0, bz(yi0) + b],
      [x0, yi0, fz(yi0) - b],
      [x0, yi1, fz(yi1) - b],
      [x0, yi1, bz(yi1) + b],
      [-1, 0, 0],
      0
    );
    // Right (+X)
    emitFace(
      'right',
      [x1, yi0, fz(yi0) - b],
      [x1, yi0, bz(yi0) + b],
      [x1, yi1, bz(yi1) + b],
      [x1, yi1, fz(yi1) - b],
      [1, 0, 0],
      0
    );
    // Top (-Y in canonical)
    emitFace(
      'top',
      [xi0, y0, bz(y0) + b],
      [xi1, y0, bz(y0) + b],
      [xi1, y0, fz(y0) - b],
      [xi0, y0, fz(y0) - b],
      [0, -1, 0],
      0.1
    );
    // Bottom (+Y in canonical)
    emitFace(
      'bottom',
      [xi0, y1, fz(y1) - b],
      [xi1, y1, fz(y1) - b],
      [xi1, y1, bz(y1) + b],
      [xi0, y1, bz(y1) + b],
      [0, 1, 0],
      -0.15
    );

    if (b >= 0.8) {
      const inv = 1 / Math.SQRT2;
      // 4 Vertical Chamfers (extra-dense ink strips so zero sub-pixel specks appear on 45° bevels!)
      emitFace('chamferFL', [x0, yi0, fz(yi0) - b], [xi0, yi0, fz(yi0)], [xi0, yi1, fz(yi1)], [x0, yi1, fz(yi1) - b], [-inv, 0, inv], 0.45, true);
      emitFace('chamferFR', [xi1, yi0, fz(yi0)], [x1, yi0, fz(yi0) - b], [x1, yi1, fz(yi1) - b], [xi1, yi1, fz(yi1)], [inv, 0, inv], 0.35, true);
      emitFace('chamferBL', [xi0, yi0, bz(yi0)], [x0, yi0, bz(yi0) + b], [x0, yi1, bz(yi1) + b], [xi0, yi1, bz(yi1)], [-inv, 0, -inv], -0.2, true);
      emitFace('chamferBR', [x1, yi0, bz(yi0) + b], [xi1, yi0, bz(yi0)], [xi1, yi1, bz(yi1)], [x1, yi1, bz(yi1) + b], [inv, 0, -inv], -0.25, true);

      // 4 Top Chamfers
      emitFace('chamferTF', [xi0, y0, fz(y0) - b], [xi1, y0, fz(y0) - b], [xi1, yi0, fz(yi0)], [xi0, yi0, fz(yi0)], [0, -inv, inv], 0.65, true);
      emitFace('chamferTB', [xi1, y0, bz(y0) + b], [xi0, y0, bz(y0) + b], [xi0, yi0, bz(yi0)], [xi1, yi0, bz(yi0)], [0, -inv, -inv], 0.25, true);
      emitFace('chamferTL', [x0, yi0, bz(yi0) + b], [xi0, y0, bz(y0) + b], [xi0, y0, fz(y0) - b], [x0, yi0, fz(yi0) - b], [-inv, -inv, 0], 0.45, true);
      emitFace('chamferTR', [xi1, y0, fz(y0) - b], [xi1, y0, bz(y0) + b], [x1, yi0, bz(yi0) + b], [x1, yi0, fz(yi0) - b], [inv, -inv, 0], 0.35, true);

      // 4 Bottom Chamfers
      emitFace('chamferBF', [xi0, yi1, fz(yi1)], [xi1, yi1, fz(yi1)], [xi1, y1, fz(y1) - b], [xi0, y1, fz(y1) - b], [0, inv, inv], -0.35, true);
      emitFace('chamferBB', [xi1, yi1, bz(yi1)], [xi0, yi1, bz(yi1)], [xi0, y1, bz(y1) + b], [xi1, y1, bz(y1) + b], [0, inv, -inv], -0.45, true);
      emitFace('chamferBLo', [x0, yi1, fz(yi1) - b], [xi0, y1, fz(y1) - b], [xi0, y1, bz(y1) + b], [x0, yi1, bz(yi1) + b], [-inv, inv, 0], -0.4, true);
      emitFace('chamferBRo', [xi1, y1, bz(y1) + b], [xi1, y1, fz(y1) - b], [x1, yi1, fz(yi1) - b], [x1, yi1, bz(yi1) + b], [inv, inv, 0], -0.4, true);

      // 8 Corner Micro-Caps so beveled corners never show pinholes
      const cornerPairs = [
        [[xi0, y0, fz(y0) - b], [x0, yi0, fz(yi0) - b], [xi0, yi0, fz(yi0)], [-0.58, -0.58, 0.58], 0.6],
        [[xi1, y0, fz(y0) - b], [xi1, yi0, fz(yi0)], [x1, yi0, fz(yi0) - b], [0.58, -0.58, 0.58], 0.5],
        [[xi0, y0, bz(y0) + b], [xi0, yi0, bz(yi0)], [x0, yi0, bz(yi0) + b], [-0.58, -0.58, -0.58], 0.2],
        [[xi1, y0, bz(y0) + b], [x1, yi0, bz(yi0) + b], [xi1, yi0, bz(yi0)], [0.58, -0.58, -0.58], 0.15],
        [[xi0, y1, fz(y1) - b], [xi0, yi1, fz(yi1)], [x0, yi1, fz(yi1) - b], [-0.58, 0.58, 0.58], -0.35],
        [[xi1, y1, fz(y1) - b], [x1, yi1, fz(yi1) - b], [xi1, yi1, fz(yi1)], [0.58, 0.58, 0.58], -0.4],
        [[xi0, y1, bz(y1) + b], [x0, yi1, bz(yi1) + b], [xi0, yi1, bz(yi1)], [-0.58, 0.58, -0.58], -0.45],
        [[xi1, y1, bz(y1) + b], [xi1, yi1, bz(yi1)], [x1, yi1, bz(yi1) + b], [0.58, 0.58, -0.58], -0.5],
      ];
      for (const [a, cPt, d, nrm, glow] of cornerPairs) {
        emitFace('corner', a, cPt, d, d, nrm, glow, true);
      }
    }
  }

  /**
   * Paint an oriented faceted prism (e.g. cannon barrel, elbow hinge drum, mechanical joints)
   * along an axis from `p0` to `p1` with radii `r0 -> r1` and `sides` polygon facets.
   */
  paintFacetedPrism(groupName, p0, p1, r0, r1, sides, material = 'dark', opts = {}) {
    const step = opts.step ?? STEP;
    const sizeByte = opts.sizeByte ?? DROP_STD;
    const priority = opts.priority ?? 2;
    const cap0 = opts.cap0 ?? true;
    const cap1 = opts.cap1 ?? true;
    const hollow1 = opts.hollow1 ?? 0; // inner bore radius at p1

    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ax = [dx / len, dy / len, dz / len];
    // Orthonormal basis (uVec, vVec) perpendicular to ax
    const ref = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ux = ax[1] * ref[2] - ax[2] * ref[1];
    let uy = ax[2] * ref[0] - ax[0] * ref[2];
    let uz = ax[0] * ref[1] - ax[1] * ref[0];
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ax[1] * uz - ax[2] * uy;
    const vy = ax[2] * ux - ax[0] * uz;
    const vz = ax[0] * uy - ax[1] * ux;

    const ringPt = (center, r, idx) => {
      const ang = (idx / sides) * Math.PI * 2 + (opts.phase ?? Math.PI / sides);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      return [
        center[0] + (ux * ca + vx * sa) * r,
        center[1] + (uy * ca + vy * sa) * r,
        center[2] + (uz * ca + vz * sa) * r,
      ];
    };

    const shade = (nx, ny, nz, edgeGlow = 0) => {
      if (opts.colorFn) return opts.colorFn(nx, ny, nz, edgeGlow);
      return material === 'dark' ? shadeDark(nx, ny, nz, opts.ao ?? 1.0, edgeGlow) : shadeYellow(nx, ny, nz, opts.ao ?? 1.0, edgeGlow);
    };

    for (let s = 0; s < sides; s++) {
      const a0 = ringPt(p0, r0, s);
      const b0 = ringPt(p0, r0, s + 1);
      const b1 = ringPt(p1, r1, s + 1);
      const a1 = ringPt(p1, r1, s);
      const angMid = ((s + 0.5) / sides) * Math.PI * 2 + (opts.phase ?? Math.PI / sides);
      const nx = ux * Math.cos(angMid) + vx * Math.sin(angMid);
      const ny = uy * Math.cos(angMid) + vy * Math.sin(angMid);
      const nz = uz * Math.cos(angMid) + vz * Math.sin(angMid);
      this.paintQuad(
        groupName,
        a0, b0, b1, a1,
        (u, v) => shade(nx, ny, nz, (u < 0.12 || u > 0.88) ? 0.25 : 0),
        { normal: [nx, ny, nz], step, sizeByte, priority }
      );

      if (cap0) {
        this.paintQuad(
          groupName,
          p0, b0, a0, p0,
          () => shade(-ax[0], -ax[1], -ax[2], -0.1),
          { normal: [-ax[0], -ax[1], -ax[2]], step, sizeByte, priority }
        );
      }
      if (cap1 && hollow1 <= 0) {
        this.paintQuad(
          groupName,
          p1, a1, b1, p1,
          () => shade(ax[0], ax[1], ax[2], 0.18),
          { normal: [ax[0], ax[1], ax[2]], step, sizeByte, priority }
        );
      } else if (cap1 && hollow1 > 0) {
        const ia1 = ringPt(p1, hollow1, s);
        const ib1 = ringPt(p1, hollow1, s + 1);
        // Muzzle rim lip
        this.paintQuad(
          groupName,
          a1, b1, ib1, ia1,
          () => shade(ax[0], ax[1], ax[2], 0.5),
          { normal: [ax[0], ax[1], ax[2]], step: step * 0.8, sizeByte, priority: priority + 1 }
        );
        // Dark hollow inner bore wall
        const pIn = [p1[0] - ax[0] * 26, p1[1] - ax[1] * 26, p1[2] - ax[2] * 26];
        const iaIn = ringPt(pIn, hollow1 * 0.92, s);
        const ibIn = ringPt(pIn, hollow1 * 0.92, s + 1);
        this.paintQuad(
          groupName,
          ia1, ib1, ibIn, iaIn,
          () => [14, 14, 13],
          { normal: [-nx, -ny, -nz], step: step * 0.9, sizeByte, priority: priority + 1 }
        );
        // Deep bore plug
        this.paintQuad(
          groupName,
          pIn, iaIn, ibIn, pIn,
          () => [8, 8, 8],
          { normal: ax, step, sizeByte, priority: priority + 1 }
        );
      }
    }
  }

  /**
   * Paint an oriented chamfered rectangular box defined by center, basis (X, Y, Z), and half-extents (hx, hy, hz).
   */
  paintOrientedBox(groupName, center, ex, ey, ez, hx, hy, hz, material = 'dark', opts = {}) {
    const step = opts.step ?? STEP;
    const sizeByte = opts.sizeByte ?? 134;
    const priority = opts.priority ?? 2;
    const pt = (sx, sy, sz) => [
      center[0] + ex[0] * sx * hx + ey[0] * sy * hy + ez[0] * sz * hz,
      center[1] + ex[1] * sx * hx + ey[1] * sy * hy + ez[1] * sz * hz,
      center[2] + ex[2] * sx * hx + ey[2] * sy * hy + ez[2] * sz * hz,
    ];
    const shade = (n, x, y, z, glow = 0) => {
      if (opts.customColor) {
        const c = opts.customColor(x, y, z, n[0], n[1], n[2], glow);
        if (c) return c;
      }
      return material === 'dark' ? shadeDark(n[0], n[1], n[2], opts.ao ?? 1.0, glow) : shadeYellow(n[0], n[1], n[2], opts.ao ?? 1.0, glow);
    };
    const faces = [
      [pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), ez],
      [pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), [-ez[0], -ez[1], -ez[2]]],
      [pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), [-ex[0], -ex[1], -ex[2]]],
      [pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), ex],
      [pt(-1, -1, -1), pt(1, -1, -1), pt(1, -1, 1), pt(-1, -1, 1), [-ey[0], -ey[1], -ey[2]]],
      [pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), ey],
    ];
    for (const [p00, p10, p11, p01, n] of faces) {
      this.paintQuad(
        groupName,
        p00, p10, p11, p01,
        (u, v, x, y, z) => {
          const edge = Math.min(u, 1 - u, v, 1 - v);
          const glow = edge < 0.09 ? 0.38 : 0;
          return shade(n, x, y, z, glow);
        },
        { normal: n, step, sizeByte, priority }
      );
    }
  }

  exportBinary() {
    const groupsMeta = [];
    const allDrops = [];
    for (const [name, m] of this.groups.entries()) {
      const start = allDrops.length;
      for (const d of m.values()) allDrops.push(d);
      const end = allDrops.length;
      if (end > start) groupsMeta.push([name, start, end]);
    }

    const buf = Buffer.alloc(allDrops.length * 10);
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < allDrops.length; i++) {
      const d = allDrops[i];
      const off = i * 10;
      const qx = clamp(Math.round(d.x * 16), -32768, 32767);
      const qy = clamp(Math.round((Y_FLOOR - d.y) * 16), -32768, 32767);
      const qz = clamp(Math.round(d.z * 16), -32768, 32767);
      buf.writeInt16LE(qx, off);
      buf.writeInt16LE(qy, off + 2);
      buf.writeInt16LE(qz, off + 4);
      buf.writeUInt8(clamp(d.r, 0, 255), off + 6);
      buf.writeUInt8(clamp(d.g, 0, 255), off + 7);
      buf.writeUInt8(clamp(d.b, 0, 255), off + 8);
      buf.writeUInt8(clamp(d.s, 20, 255), off + 9);
      if (d.y < minY) minY = d.y;
      if (d.y > maxY) maxY = d.y;
      if (d.x < minX) minX = d.x;
      if (d.x > maxX) maxX = d.x;
      if (d.z < minZ) minZ = d.z;
      if (d.z > maxZ) maxZ = d.z;
    }

    return { buf, groupsMeta, count: allDrops.length, bounds: { minX, maxX, minY, maxY, minZ, maxZ } };
  }
}

// ============================================================================
// BUILD THE YELLOW INDUSTRIAL MECHA (100% Spatial Ink-Drop Construction)
// ============================================================================
const cloud = new InkCloudBuilder();

// Front chest slope from side profile: slightly angled back from y=446 upward toward roof y=246
const torsoFrontZ = (y) => {
  if (y >= 446) return 162;
  const t = clamp((446 - y) / (446 - 246), 0, 1);
  return 162 - t * 28; // +162 at mid-chest -> +134 at roof brow
};

// ----------------------------------------------------------------------------
// 1. TORSO / COCKPIT CAB ("Tronco")
// ----------------------------------------------------------------------------
const VISOR_X = 128;
const VISOR_Y0 = 268;
const VISOR_Y1 = 376;
const VISOR_DEPTH = 14;

cloud.paintBeveledBlock('Tronco', {
  x0: -151, x1: 151,
  y0: 246, y1: 650,
  z0: -171, z1: 162,
  bevel: 9,
  material: 'yellow',
  frontZAtY: torsoFrontZ,
  skipPoint: (face, x, y) => {
    // Cut out the recessed cockpit windshield opening cleanly on the front armor plate!
    if (face === 'front' && Math.abs(x) < VISOR_X && y > VISOR_Y0 && y < VISOR_Y1) return true;
    // Cut out recessed rear maintenance bay on back face
    if (face === 'back' && Math.abs(x) < 76 && y > 292 && y < 414) return true;
    return false;
  },
  customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
    // Crisp horizontal panel seam line across mid-torso (front, sides, back)
    if (Math.abs(y - 446) < 2.2) return PAL.seam;

    if (face === 'front') {
      // Corner fastener notches on upper visor brow (seen in front reference)
      if (y >= 257 && y <= 265 && Math.abs(Math.abs(x) - 122) < 9) return PAL.darkMid;

      // Recessed dark lower-cockpit dashboard & asymmetric yellow/slit tab (y = 384..434)
      if (Math.abs(x) <= 126 && y >= 384 && y <= 434) {
        // Yellow rectangular cutout on viewer's left (-X: x in [-124, -64]) with indicator slit
        if (x >= -124 && x <= -64 && y >= 385 && y <= 433) {
          if (y >= 394 && y <= 402 && x >= -118 && x <= -70) return PAL.metalSlit;
          if (Math.abs(y - 385) < 1.8 || Math.abs(y - 433) < 1.8 || Math.abs(x + 64) < 1.8) return PAL.seam;
          return shadeYellow(nx, ny, nz, 0.98, 0);
        }
        // Subtle seam groove along bottom-right of dashboard band
        if (y >= 425 && y <= 431 && x >= 44 && x <= 118) return PAL.darkDeep;
        return shadeDark(nx, ny, nz, 0.96, Math.abs(y - 384) < 2 ? 0.35 : 0);
      }

      // 4-slat dark louver vent near lower-left of chest (-X: x in [-112, -72], y in [580, 626])
      if (x >= -112 && x <= -72 && y >= 580 && y <= 626) {
        const localY = y - 580;
        const slot = localY % 11.5;
        if (slot < 7.2) {
          return slot < 2.4 ? PAL.darkDeep : PAL.darkMid;
        }
        return shadeYellow(nx, ny, nz, 0.84, 0);
      }

      // Subtle vertical framing seam lines on outer chest flanks
      if (Math.abs(Math.abs(x) - 134) < 1.4 && y > 266 && y < 632) return shadeYellow(nx, ny, nz, 0.72, 0);
    }

    // Side lower dark trapezoidal armor intake panel (visible in Side reference!)
    if ((face === 'left' || face === 'right') && z >= 26 && z <= 114 && y >= 542 && y <= 630) {
      // Top slanted edge rises toward the back (smaller z -> higher y_top? Wait: in side view, front=+Z left, back=-Z right;
      // the dark trapezoid slopes UP from front-low to back-high!)
      const tBack = clamp((114 - z) / (114 - 26), 0, 1); // 0 at front (z=114), 1 at back (z=26)
      const yTop = lerp(574, 542, tBack);
      if (y >= yTop) {
        const onRim = y - yTop < 3.2 || 630 - y < 3.2 || 114 - z < 3.2 || z - 26 < 3.2;
        return onRim ? PAL.darkHi : shadeDark(nx, ny, nz, 0.94, 0);
      }
    }

    // Subtle vertical panel seam on side behind arm
    if ((face === 'left' || face === 'right') && Math.abs(z + 82) < 1.8 && y > 258 && y < 638) {
      return shadeYellow(nx, ny, nz, 0.76, 0);
    }

    return null;
  },
  aoFn: (x, y, z, nx, ny, nz, face) => {
    // Subtle grounded AO near bottom underside & beneath visor brow
    if (face === 'front' && y > 626) return 0.88;
    if (face === 'back' && y > 624) return 0.85;
    return 1.0;
  },
});

// Recessed 3D Cockpit Windshield Bay (inner dark jamb walls + deep tinted obsidian glass!)
{
  const zTopOut = torsoFrontZ(VISOR_Y0);
  const zBotOut = torsoFrontZ(VISOR_Y1);
  const zTopIn = zTopOut - VISOR_DEPTH;
  const zBotIn = zBotOut - VISOR_DEPTH;

  // Inner recessed dark cockpit glass pane
  cloud.paintQuad(
    'Tronco',
    [-VISOR_X, VISOR_Y0, zTopIn],
    [VISOR_X, VISOR_Y0, zTopIn],
    [VISOR_X, VISOR_Y1, zBotIn],
    [-VISOR_X, VISOR_Y1, zBotIn],
    (u, v) => {
      // Subtle diagonal glass reflection band + dark upper overhang shadow + dashboard reflection at bottom
      const diag = Math.abs((u * 0.78 + v * 0.62) - 0.62);
      const sheen = Math.max(0, 1 - diag / 0.14) * 0.55;
      const topShadow = v < 0.14 ? (0.14 - v) / 0.14 : 0;
      const botRim = v > 0.91 ? (v - 0.91) / 0.09 : 0;
      let c = mix3(PAL.visorBase, PAL.visorSheen, sheen);
      c = mix3(c, PAL.visorDeep, topShadow * 0.72);
      c = mix3(c, PAL.darkHi, botRim * 0.45);
      // Inner thin dark window mullion frame inset
      if (u < 0.04 || u > 0.96 || v < 0.05 || v > 0.95) c = PAL.darkDeep;
      return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
    },
    { normal: [0, -0.14, 0.99], step: 1.4, sizeByte: 136, priority: 3 }
  );

  // Inner jamb walls (top, bottom, left, right) giving true 3D cockpit depth from ¾ and side angles!
  const jambC = (n) => () => shadeDark(n[0], n[1], n[2], 0.92, 0.15);
  // Top jamb (facing down)
  cloud.paintQuad('Tronco', [-VISOR_X, VISOR_Y0, zTopOut], [VISOR_X, VISOR_Y0, zTopOut], [VISOR_X, VISOR_Y0, zTopIn], [-VISOR_X, VISOR_Y0, zTopIn], jambC([0, 1, 0]), { normal: [0, 1, 0], step: 1.4, sizeByte: 134, priority: 3 });
  // Bottom jamb / sill (facing up, catches top light!)
  cloud.paintQuad('Tronco', [-VISOR_X, VISOR_Y1, zBotIn], [VISOR_X, VISOR_Y1, zBotIn], [VISOR_X, VISOR_Y1, zBotOut], [-VISOR_X, VISOR_Y1, zBotOut], () => shadeDark(0, -1, 0.25, 1.08, 0.35), { normal: [0, -1, 0], step: 1.4, sizeByte: 134, priority: 3 });
  // Left jamb (facing +X)
  cloud.paintQuad('Tronco', [-VISOR_X, VISOR_Y0, zTopIn], [-VISOR_X, VISOR_Y0, zTopOut], [-VISOR_X, VISOR_Y1, zBotOut], [-VISOR_X, VISOR_Y1, zBotIn], jambC([1, 0, 0]), { normal: [1, 0, 0], step: 1.4, sizeByte: 134, priority: 3 });
  // Right jamb (facing -X)
  cloud.paintQuad('Tronco', [VISOR_X, VISOR_Y0, zTopOut], [VISOR_X, VISOR_Y0, zTopIn], [VISOR_X, VISOR_Y1, zBotIn], [VISOR_X, VISOR_Y1, zBotOut], jambC([-1, 0, 0]), { normal: [-1, 0, 0], step: 1.4, sizeByte: 134, priority: 3 });

  // Outer dark thin bezel framing the cockpit window (cleanly recessed around VISOR opening)
  const rimW = 5;
  cloud.paintQuad('Tronco', [-VISOR_X - rimW, VISOR_Y0 - rimW, torsoFrontZ(VISOR_Y0 - rimW) + 0.5], [VISOR_X + rimW, VISOR_Y0 - rimW, torsoFrontZ(VISOR_Y0 - rimW) + 0.5], [VISOR_X, VISOR_Y0, zTopOut + 0.5], [-VISOR_X, VISOR_Y0, zTopOut + 0.5], () => PAL.darkMid, { normal: [0, 0, 1], step: 1.4, sizeByte: 130, priority: 3 });
  cloud.paintQuad('Tronco', [-VISOR_X, VISOR_Y1, zBotOut + 0.5], [VISOR_X, VISOR_Y1, zBotOut + 0.5], [VISOR_X + rimW, VISOR_Y1 + rimW, torsoFrontZ(VISOR_Y1 + rimW) + 0.5], [-VISOR_X - rimW, VISOR_Y1 + rimW, torsoFrontZ(VISOR_Y1 + rimW) + 0.5], () => PAL.darkMid, { normal: [0, 0, 1], step: 1.4, sizeByte: 130, priority: 3 });
  cloud.paintQuad('Tronco', [-VISOR_X - rimW, VISOR_Y0 - rimW, torsoFrontZ(VISOR_Y0 - rimW) + 0.5], [-VISOR_X, VISOR_Y0, zTopOut + 0.5], [-VISOR_X, VISOR_Y1, zBotOut + 0.5], [-VISOR_X - rimW, VISOR_Y1 + rimW, torsoFrontZ(VISOR_Y1 + rimW) + 0.5], () => PAL.darkMid, { normal: [0, 0, 1], step: 1.4, sizeByte: 130, priority: 3 });
  cloud.paintQuad('Tronco', [VISOR_X, VISOR_Y0, zTopOut + 0.5], [VISOR_X + rimW, VISOR_Y0 - rimW, torsoFrontZ(VISOR_Y0 - rimW) + 0.5], [VISOR_X + rimW, VISOR_Y1 + rimW, torsoFrontZ(VISOR_Y1 + rimW) + 0.5], [VISOR_X, VISOR_Y1, zBotOut + 0.5], () => PAL.darkMid, { normal: [0, 0, 1], step: 1.4, sizeByte: 130, priority: 3 });
}

// Recessed Back Maintenance Hatch & Twin Rear Exhaust Vents (so 180° Back view is rich and industrial!)
{
  const zBack = -171;
  const zIn = zBack + 12;
  cloud.paintQuad(
    'Costas',
    [76, 292, zIn], [-76, 292, zIn], [-76, 414, zIn], [76, 414, zIn],
    (u, v) => {
      // Horizontal cooling fins inside rear hatch
      const fin = (v * 8) % 1;
      return fin < 0.48 ? PAL.darkDeep : PAL.darkMid;
    },
    { normal: [0, 0, -1], step: 1.5, sizeByte: 134, priority: 3 }
  );
  // Rear hatch inner jambs
  cloud.paintQuad('Costas', [-76, 292, zBack], [76, 292, zBack], [76, 292, zIn], [-76, 292, zIn], () => PAL.darkDeep, { normal: [0, 1, 0], step: 1.5, sizeByte: 132, priority: 3 });
  cloud.paintQuad('Costas', [-76, 414, zIn], [76, 414, zIn], [76, 414, zBack], [-76, 414, zBack], () => PAL.darkHi, { normal: [0, -1, 0], step: 1.5, sizeByte: 132, priority: 3 });
  cloud.paintQuad('Costas', [-76, 292, zIn], [-76, 292, zBack], [-76, 414, zBack], [-76, 414, zIn], () => PAL.darkMid, { normal: [1, 0, 0], step: 1.5, sizeByte: 132, priority: 3 });
  cloud.paintQuad('Costas', [76, 292, zBack], [76, 292, zIn], [76, 414, zIn], [76, 414, zBack], () => PAL.darkMid, { normal: [-1, 0, 0], step: 1.5, sizeByte: 132, priority: 3 });

  // Twin rear dark thruster blocks on lower-back cab
  for (const s of [-1, 1]) {
    cloud.paintBeveledBlock('Costas', {
      x0: s > 0 ? 34 : -106, x1: s > 0 ? 106 : -34,
      y0: 472, y1: 572,
      z0: -186, z1: -168,
      bevel: 4,
      material: 'dark',
      priority: 2,
    });
  }
}

// Twin Dark Side-Pack / Flank Housings (peeking inside arm-chest cavity in Front view, tucked behind forearm in Side view!)
for (const s of [-1, 1]) {
  cloud.paintBeveledBlock('Flancos', {
    x0: s > 0 ? 148 : -178, x1: s > 0 ? 178 : -148,
    y0: 382, y1: 508,
    z0: -56, z1: 18,
    bevel: 4,
    material: 'dark',
    priority: 2,
    customColor: (x, y, z, nx, ny, nz, ao, glow) => {
      if (Math.abs(y - 446) < 2.2) return PAL.darkDeep;
      return shadeDark(nx, ny, nz, ao, glow);
    },
  });
}

// Roof Dark Mounting Plate + Centered Amber Sensor Beacon ("Tronco")
cloud.paintBeveledBlock('Tronco', {
  x0: -56, x1: 56,
  y0: 234, y1: 248,
  z0: -48, z1: 48,
  bevel: 3,
  material: 'dark',
  priority: 3,
});
// Beacon dark base collar
cloud.paintFacetedPrism('Tronco', [0, 235, 0], [0, 226, 0], 14.5, 13.5, 12, 'dark', { step: 1.2, sizeByte: 128, priority: 4 });
// Glowing amber beacon lamp dome
cloud.paintFacetedPrism('Tronco', [0, 226, 0], [0, 214, 0], 11.5, 9.2, 12, 'yellow', {
  step: 1.15,
  sizeByte: 126,
  priority: 4,
  colorFn: (nx, ny, nz, glow) => {
    const c = mix3(PAL.amberGlow, PAL.amberHot, clamp(-ny * 0.65 + (nz > 0 ? 0.25 : 0) + glow * 0.4, 0, 1));
    return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])];
  },
});

// ----------------------------------------------------------------------------
// 2. SHOULDER-MOUNTED HEAVY CANNON ("Canhão" — Mecha's Left Shoulder, +X)
// ----------------------------------------------------------------------------
{
  // Inner yellow mounting stanchion/bracket connecting roof-left shoulder cleanly underneath cannon breech
  cloud.paintBeveledBlock('Canhão', {
    x0: 150, x1: 184,
    y0: 234, y1: 274,
    z0: -98, z1: 16,
    bevel: 4,
    material: 'yellow',
    priority: 3,
  });

  // Cannon pitch angle (~15.5° upward toward front +Z, -Y)
  const pitch = 0.27;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Cannon local axes: ex = [1, 0, 0], ez = forward along barrel [0, -sp, cp], ey = downward perp [0, cp, sp]
  const ex = [1, 0, 0];
  const ez = [0, -sp, cp];
  const ey = [0, cp, sp];

  // Heavy dark gunmetal rectangular breech & magazine housing (tilted cleanly along barrel axis!)
  cloud.paintOrientedBox('Canhão', [244, 212, -90], ex, ey, ez, 48, 40, 82, 'dark', {
    step: 1.45,
    sizeByte: 136,
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, glow) => {
      // Panel ribs along breech flanks
      if (Math.abs(nx) > 0.7 && Math.abs(Math.sin(z * 0.14)) > 0.92) return PAL.darkDeep;
      return shadeDark(nx, ny, nz, 1.0, glow);
    },
  });

  // Outer side auxiliary targeting/ammo pod bolted to the right side of the breech (visible in Front view up to x=322!)
  cloud.paintOrientedBox('Canhão', [304, 224, -76], ex, ey, ez, 18, 28, 52, 'dark', {
    step: 1.4,
    sizeByte: 132,
    priority: 3,
  });

  // Yellow rear-top corner accent cap on breech (visible in side view at back edge of breech)
  cloud.paintOrientedBox('Canhão', [244, 232, -162], ex, ey, ez, 40, 12, 10, 'yellow', {
    step: 1.4,
    sizeByte: 130,
    priority: 4,
  });

  // Barrel assembly along axis from breech front center [244, 192, -14] forward-upward to muzzle tip!
  const barrelPt = (dist) => [244, 192 + ez[1] * dist, -14 + ez[2] * dist];

  // Stepped collar mount
  cloud.paintFacetedPrism('Canhão', barrelPt(-8), barrelPt(26), 27, 25, 16, 'dark', { step: 1.35, sizeByte: 134, priority: 4 });
  // Thick recoil jacket
  cloud.paintFacetedPrism('Canhão', barrelPt(24), barrelPt(78), 22.5, 20.5, 16, 'dark', { step: 1.35, sizeByte: 134, priority: 4 });
  // Mid barrel flange ring
  cloud.paintFacetedPrism('Canhão', barrelPt(76), barrelPt(90), 23.5, 22.0, 16, 'dark', { step: 1.3, sizeByte: 132, priority: 5 });
  // Long tapered forward barrel
  cloud.paintFacetedPrism('Canhão', barrelPt(88), barrelPt(218), 18.5, 15.2, 16, 'dark', { step: 1.3, sizeByte: 132, priority: 4 });
  // Stepped muzzle brake collar with true dark hollow bore!
  cloud.paintFacetedPrism('Canhão', barrelPt(214), barrelPt(236), 17.5, 16.5, 16, 'dark', {
    step: 1.2,
    sizeByte: 130,
    priority: 5,
    cap1: true,
    hollow1: 10.5,
  });
}

// ----------------------------------------------------------------------------
// 3. ARMS & MECHANICAL HANDS (Symmetric left +X and right -X)
//    Groups: "Braços · ombro", "Braços · antebraço", "Braços · mãos"
// ----------------------------------------------------------------------------
for (const s of [1, -1]) {
  const xMin = (a, b) => (s > 0 ? a : -b);
  const xMax = (a, b) => (s > 0 ? b : -a);

  // Dark recessed shoulder axle / joint bridge linking torso flank to pauldron
  cloud.paintBeveledBlock('Braços · ombro', {
    x0: xMin(149, 186), x1: xMax(149, 186),
    y0: 276, y1: 344,
    z0: -48, z1: 42,
    bevel: 4,
    material: 'dark',
    priority: 2,
  });

  // Heavy boxy yellow shoulder pauldron armor
  cloud.paintBeveledBlock('Braços · ombro', {
    x0: xMin(182, 298), x1: xMax(182, 298),
    y0: 268, y1: 358,
    z0: -82, z1: 62,
    bevel: 7,
    material: 'yellow',
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      // Dark bottom inner undercut band under pauldron
      if (face === 'bottom') return shadeDark(nx, ny, nz, 0.78, 0);
      return null;
    },
  });

  // Dark upper-arm mechanical housing beneath pauldron
  cloud.paintBeveledBlock('Braços · ombro', {
    x0: xMin(212, 286), x1: xMax(212, 286),
    y0: 354, y1: 422,
    z0: -56, z1: 34,
    bevel: 4,
    material: 'dark',
    priority: 2,
  });

  // Prominent dark circular/16-sided elbow hinge drum visible on the inner arm!
  cloud.paintFacetedPrism(
    'Braços · ombro',
    [s * 194, 424, -14],
    [s * 228, 424, -14],
    34, 34, 16,
    'dark',
    { step: 1.35, sizeByte: 134, priority: 3 }
  );
  // Subtle lighter gunmetal central elbow bolt cap
  cloud.paintFacetedPrism(
    'Braços · ombro',
    [s * 190, 424, -14],
    [s * 196, 424, -14],
    16, 16, 12,
    'dark',
    {
      step: 1.2,
      sizeByte: 128,
      priority: 4,
      colorFn: (nx, ny, nz) => shadeDark(nx, ny, nz, 1.18, 0.35),
    }
  );

  // Heavy rectangular yellow forearm casing (outer/front/back armor)
  cloud.paintBeveledBlock('Braços · antebraço', {
    x0: xMin(222, 296), x1: xMax(222, 296),
    y0: 416, y1: 668,
    z0: -64, z1: 34,
    bevel: 6,
    material: 'yellow',
    step: 1.95,
    sizeByte: DROP_STD + 8,
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      // Subtle horizontal mechanical cuff seam near top & bottom of forearm
      if (Math.abs(y - 448) < 1.8 || Math.abs(y - 644) < 1.8) return PAL.seam;
      // Inner face facing torso is dark mechanical structure
      if ((s > 0 && face === 'left') || (s < 0 && face === 'right')) {
        return shadeDark(nx, ny, nz, 0.92, 0);
      }
      return null;
    },
  });

  // Dark inner mechanical forearm actuator frame (inset toward torso, visible in Front view!)
  cloud.paintBeveledBlock('Braços · antebraço', {
    x0: xMin(206, 224), x1: xMax(206, 224),
    y0: 428, y1: 656,
    z0: -48, z1: 20,
    bevel: 3,
    material: 'dark',
    step: 1.95,
    priority: 2,
  });

  // Compact yellow outer wrist cuff block (dense crisp ink drops, visible in BOTH front & side references!)
  cloud.paintBeveledBlock('Braços · mãos', {
    x0: xMin(232, 282), x1: xMax(232, 282),
    y0: 666, y1: 710,
    z0: -46, z1: 12,
    bevel: 4,
    material: 'yellow',
    step: 1.55,
    sizeByte: DROP_STD,
    priority: 3,
  });

  // Dark articulated mechanical hand palm housing
  cloud.paintBeveledBlock('Braços · mãos', {
    x0: xMin(220, 272), x1: xMax(220, 272),
    y0: 676, y1: 726,
    z0: -42, z1: 12,
    bevel: 3.5,
    material: 'dark',
    step: 1.55,
    sizeByte: DROP_FINE,
    priority: 2,
  });

  // Opposing curved dark mechanical thumb (extending forward-inward, clearly seen in Side & Front!)
  // Proximal thumb segment
  cloud.paintBeveledBlock('Braços · mãos', {
    x0: xMin(212, 236), x1: xMax(212, 236),
    y0: 696, y1: 724,
    z0: 6, z1: 28,
    bevel: 2.5,
    material: 'dark',
    priority: 3,
  });
  // Distal curled thumb tip curving inward & down
  cloud.paintBeveledBlock('Braços · mãos', {
    x0: xMin(204, 226), x1: xMax(204, 226),
    y0: 718, y1: 744,
    z0: 12, z1: 31,
    bevel: 2.2,
    material: 'dark',
    priority: 3,
  });

  // 4 segmented curled mechanical fingers (arranged along Z from front to back)
  const fingerZs = [4, -9, -22, -35];
  for (let fi = 0; fi < fingerZs.length; fi++) {
    const fz = fingerZs[fi];
    const extraLen = fi === 1 || fi === 2 ? 4 : 0;
    // Proximal phalanx (descending along outer hand)
    cloud.paintBeveledBlock('Braços · mãos', {
      x0: xMin(248, 270), x1: xMax(248, 270),
      y0: 720, y1: 744 + extraLen * 0.5,
      z0: fz - 4.5, z1: fz + 4.5,
      bevel: 1.8,
      material: 'dark',
      step: 1.25,
      sizeByte: 126,
      priority: 3,
    });
    // Distal phalanx curling inward toward the palm!
    cloud.paintBeveledBlock('Braços · mãos', {
      x0: xMin(224, 256), x1: xMax(224, 256),
      y0: 738 + extraLen * 0.5, y1: 754 + extraLen,
      z0: fz - 4.2, z1: fz + 4.2,
      bevel: 1.6,
      material: 'dark',
      step: 1.25,
      sizeByte: 124,
      priority: 3,
    });
  }
}

// ----------------------------------------------------------------------------
// 4. DARK MECHANICAL PELVIS & WAIST COLLAR ("Pelve")
// ----------------------------------------------------------------------------
// Narrow dark recessed waist neck connecting torso cab underside to pelvis
cloud.paintBeveledBlock('Pelve', {
  x0: -116, x1: 116,
  y0: 644, y1: 666,
  z0: -124, z1: 112,
  bevel: 4,
  material: 'dark',
  priority: 2,
});
// Central dark gunmetal pelvis/groin block
cloud.paintBeveledBlock('Pelve', {
  x0: -78, x1: 78,
  y0: 660, y1: 756,
  z0: -130, z1: 122,
  bevel: 7,
  material: 'dark',
  priority: 3,
  customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
    if (face === 'front' && Math.abs(y - 734) < 2.2) return PAL.darkDeep;
    return shadeDark(nx, ny, nz, ao, glow);
  },
});
// Left & Right heavy dark mechanical hip axle/yoke shafts bridging pelvis into upper leg sockets
for (const s of [1, -1]) {
  cloud.paintFacetedPrism(
    'Pelve',
    [s * 72, 704, 0],
    [s * 144, 704, 0],
    34, 34, 14,
    'dark',
    { step: 1.4, sizeByte: 134, priority: 2 }
  );
}

// ----------------------------------------------------------------------------
// 5. HEAVY ARMORED LEGS ("Pernas · coxa", "Pernas · canela") & TREADED FEET ("Pés")
// ----------------------------------------------------------------------------
for (const s of [1, -1]) {
  const xMin = (a, b) => (s > 0 ? a : -b);
  const xMax = (a, b) => (s > 0 ? b : -a);

  // --- UPPER LEG / THIGH ("Pernas · coxa", y = 664..914) ---
  // Outer yellow hip wall rising cleanly up to y=664 (framing the recessed dark inner hip pocket!)
  cloud.paintBeveledBlock('Pernas · coxa', {
    x0: xMin(146, 182), x1: xMax(146, 182),
    y0: 664, y1: 746,
    z0: -102, z1: 106,
    bevel: 6,
    material: 'yellow',
    priority: 3,
  });

  // Recessed dark upper-inner hip mechanical socket (seen cleanly in Front view!)
  cloud.paintBeveledBlock('Pernas · coxa', {
    x0: xMin(44, 150), x1: xMax(44, 150),
    y0: 666, y1: 742,
    z0: -88, z1: 86,
    bevel: 5,
    material: 'dark',
    priority: 2,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      if (face === 'front' && Math.abs(Math.abs(x) - 96) < 6 && y > 684 && y < 732) {
        return shadeDark(nx, ny, nz, 1.15, 0.35);
      }
      return shadeDark(nx, ny, nz, ao, glow);
    },
  });

  // Main heavy rectangular yellow thigh armor pillar (y = 738..914)
  cloud.paintBeveledBlock('Pernas · coxa', {
    x0: xMin(38, 182), x1: xMax(38, 182),
    y0: 738, y1: 914,
    z0: -102, z1: 106,
    bevel: 7,
    material: 'yellow',
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      // 3-slat dark vent on upper-front of viewer's left leg (-X only, matching reference!)
      if (s === -1 && face === 'front' && x >= -134 && x <= -100 && y >= 796 && y <= 828) {
        const localY = y - 796;
        const slot = localY % 10.6;
        if (slot < 6.5) return slot < 2.2 ? PAL.darkDeep : PAL.darkMid;
        return shadeYellow(nx, ny, nz, 0.85, 0);
      }
      // Subtle top rim seam below hip pocket
      if (face === 'front' && Math.abs(y - 744) < 1.8) return PAL.seam;
      return null;
    },
  });

  // Dark knee mechanical hinge cylinder hidden cleanly inside the knee seam so bending knee shows dark machinery, never a gap!
  cloud.paintFacetedPrism(
    'Pernas · coxa',
    [s * 44, 914, 0],
    [s * 176, 914, 0],
    56, 56, 16,
    'dark',
    { step: 1.5, sizeByte: 136, priority: 1 }
  );

  // --- LOWER LEG / SHIN ("Pernas · canela", y = 914..996) ---
  cloud.paintBeveledBlock('Pernas · canela', {
    x0: xMin(38, 182), x1: xMax(38, 182),
    y0: 914, y1: 996,
    z0: -102, z1: 106,
    bevel: 7,
    material: 'yellow',
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      if (Math.abs(y - 918) < 2.2) return PAL.seam;
      // Dark front lower ankle cutout recess on shin bottom-front
      if (face === 'front' && y > 978) return shadeDark(nx, ny, nz, 0.9, 0);
      return null;
    },
  });

  // --- HEAVY TREADED INDUSTRIAL FOOT ("Pés", y = 954..1092) ---
  // Rear yellow armored heel/ankle block (full-width yellow in side profile matching 90° reference!)
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(40, 182), x1: xMax(40, 182),
    y0: 988, y1: 1078,
    z0: -102, z1: 56,
    bevel: 6,
    material: 'yellow',
    priority: 3,
  });

  // Dark recessed front instep / ankle housing (y = 978..1040, z = +48..+112)
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(46, 172), x1: xMax(46, 172),
    y0: 982, y1: 1042,
    z0: 44, z1: 112,
    bevel: 4,
    material: 'dark',
    priority: 3,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      if (face === 'front' && Math.abs(y - 1012) < 2.4) return PAL.darkHi;
      return shadeDark(nx, ny, nz, ao, glow);
    },
  });

  // Outer dark treaded ankle bumper guard (sits cleanly on the front-outer ankle so Front view shows dark treads while Side view keeps the bold yellow rear heel!)
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(166, 186), x1: xMax(166, 186),
    y0: 954, y1: 1078,
    z0: 44, z1: 104,
    bevel: 3.5,
    material: 'dark',
    priority: 4,
    customColor: (x, y, z, nx, ny, nz, ao, glow) => {
      const rib = (y - 954) % 15;
      if (rib < 4.5) return PAL.darkDeep;
      if (rib < 7.5) return shadeDark(nx, ny, nz, 1.12, 0.25);
      return shadeDark(nx, ny, nz, ao, glow);
    },
  });

  // Inner dark ankle guard trim
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(36, 48), x1: xMax(36, 48),
    y0: 982, y1: 1078,
    z0: 44, z1: 104,
    bevel: 3,
    material: 'dark',
    priority: 3,
  });

  // Extended chamfered yellow front toe-cap armor box (z = +80..+156, y = 1036..1078)
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(46, 168), x1: xMax(46, 168),
    y0: 1036, y1: 1078,
    z0: 76, z1: 156,
    bevel: 6,
    material: 'yellow',
    priority: 4,
    frontZAtY: (y) => {
      // Chamfered upward-front slope at the toe tip (matching Side view!)
      const t = clamp((1052 - y) / 16, 0, 1);
      return 156 - t * 14;
    },
  });

  // Heavy dark industrial rubber/steel sole resting 100% flush at Y_FLOOR = 1092!
  cloud.paintBeveledBlock('Pés', {
    x0: xMin(42, 178), x1: xMax(42, 178),
    y0: 1076, y1: Y_FLOOR,
    z0: -102, z1: 156,
    bevel: 3,
    material: 'dark',
    priority: 4,
    customColor: (x, y, z, nx, ny, nz, ao, glow, face) => {
      if (face === 'front' && Math.abs(y - 1084) < 1.8) return PAL.darkDeep;
      return shadeDark(nx, ny, nz, ao, glow);
    },
  });
}

// ============================================================================
// EXPORT BINARY INK-DROP CLOUD & GROUP MANIFEST
// ============================================================================
fs.mkdirSync(OUT_DIR, { recursive: true });
const { buf, groupsMeta, count, bounds } = cloud.exportBinary();
fs.writeFileSync(BIN_OUT, buf);
fs.writeFileSync(GROUPS_OUT, JSON.stringify(groupsMeta, null, 2));

const UNIT = 1.68 / 971;
console.log(`[mecha-pigment] Generated ${count.toLocaleString()} ink drops (${(buf.byteLength / 1024 / 1024).toFixed(2)} MB)`);
console.log('[mecha-pigment] Groups:', groupsMeta.map(([n, a, b]) => `${n}: ${(b - a).toLocaleString()}`).join(' | '));
console.log('[mecha-pigment] Canonical bounds:', {
  x: [bounds.minX.toFixed(1), bounds.maxX.toFixed(1)],
  y: [bounds.minY.toFixed(1), bounds.maxY.toFixed(1)],
  z: [bounds.minZ.toFixed(1), bounds.maxZ.toFixed(1)],
  heightM: ((Y_FLOOR - bounds.minY) * UNIT).toFixed(3),
  floorOffsetM: ((Y_FLOOR - bounds.maxY) * UNIT).toFixed(4),
});
