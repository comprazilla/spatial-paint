import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  buildProceduralHead,
  DEFAULT_HEAD_PARAMS,
  type ProceduralHeadResult,
} from '../src/engine/proceduralHeadEngine';
import {
  buildAnimeFaceFinish,
  computeAnimeSkinVertexColor,
  type AnimeFaceFinishBundle,
} from '../src/engine/proceduralAnimeFaceFinish';
import { buildMeshFromPackedJSON } from '../src/engine/meshEngine';
import type { PackedMeshJSON } from '../src/engine/types';

/**
 * Pure Node.js + zlib 3D Software Rasterizer & Side-by-Side Audit Renderer
 *
 * Renders our 100% from-scratch procedural character RIGHT NEXT TO the real
 * Base 1650v reference mannequin (same height, same floor) so every single
 * anatomical curve (waist, inguinal V, hip flare, glutes, quadriceps, patella,
 * asymmetric gastrocnemius calf, ankles, and 5-toe feet) can be visually audited
 * side-by-side in Front, 3/4, Side, Back, Pelvis/Thigh close-up, and Foot close-up.
 */

interface RefMesh3D {
  verts: Array<{ x: number; y: number; z: number }>;
  tris: Array<[number, number, number]>;
}

function loadRef1650Mesh(targetMaxY: number, targetMinY: number, targetCenterZ: number): RefMesh3D {
  const raw = JSON.parse(
    fs.readFileSync('public/assets/aistudio/female_base_model_estrutural_1650v__1__83ff9b42.json', 'utf8')
  ) as PackedMeshJSON;
  const unpacked = buildMeshFromPackedJSON(raw);
  let minY = Infinity;
  let maxY = -Infinity;
  let zSum = 0;
  let zCnt = 0;
  for (const v of unpacked.verts) {
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (Math.abs(v.x) < 40) {
      zSum += v.z;
      zCnt++;
    }
  }
  const sc = (targetMaxY - targetMinY) / Math.max(1, maxY - minY);
  const yOff = targetMinY - minY * sc;
  const zAvg = zCnt > 0 ? (zSum / zCnt) * sc : 0;
  const zOff = targetCenterZ - zAvg;
  const verts = unpacked.verts.map((v) => ({
    x: v.x * sc,
    y: v.y * sc + yOff,
    z: v.z * sc + zOff,
  }));
  const tris: Array<[number, number, number]> = unpacked.faces
    .filter((f) => f.v.length === 3)
    .map((f) => [f.v[0], f.v[1], f.v[2]]);
  return { verts, tris };
}

class Framebuffer {
  w: number;
  h: number;
  rgba: Uint8Array;
  zbuf: Float32Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.rgba = new Uint8Array(w * h * 4);
    this.zbuf = new Float32Array(w * h);
    this.clear(18, 25, 42);
  }

  clear(r: number, g: number, b: number): void {
    for (let i = 0; i < this.w * this.h; i++) {
      this.rgba[i * 4] = r;
      this.rgba[i * 4 + 1] = g;
      this.rgba[i * 4 + 2] = b;
      this.rgba[i * 4 + 3] = 255;
      this.zbuf[i] = -1e9;
    }
  }

  setPixel(x: number, y: number, r: number, g: number, b: number, a = 1): void {
    const xi = x | 0;
    const yi = y | 0;
    if (xi < 0 || xi >= this.w || yi < 0 || yi >= this.h) return;
    const idx = (yi * this.w + xi) * 4;
    if (a >= 0.999) {
      this.rgba[idx] = r;
      this.rgba[idx + 1] = g;
      this.rgba[idx + 2] = b;
      this.rgba[idx + 3] = 255;
    } else {
      const ia = 1 - a;
      this.rgba[idx] = Math.round(this.rgba[idx] * ia + r * a);
      this.rgba[idx + 1] = Math.round(this.rgba[idx + 1] * ia + g * a);
      this.rgba[idx + 2] = Math.round(this.rgba[idx + 2] * ia + b * a);
      this.rgba[idx + 3] = 255;
    }
  }

  drawLineZ(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
    vpX: number,
    vpY: number,
    vpW: number,
    vpH: number,
    bias = 0.75
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const inv = 1 / steps;
    for (let s = 0; s <= steps; s++) {
      const t = s * inv;
      const px = Math.round(x0 + dx * t);
      const py = Math.round(y0 + dy * t);
      if (px < vpX || px >= vpX + vpW || py < vpY || py >= vpY + vpH) continue;
      const pz = z0 + (z1 - z0) * t + bias;
      const zi = py * this.w + px;
      if (pz >= this.zbuf[zi]) {
        this.setPixel(px, py, r, g, b, alpha);
      }
    }
  }

  drawRectBorder(x: number, y: number, w: number, h: number, r: number, g: number, b: number): void {
    for (let i = x; i < x + w; i++) {
      this.setPixel(i, y, r, g, b);
      this.setPixel(i, y + h - 1, r, g, b);
    }
    for (let j = y; j < y + h; j++) {
      this.setPixel(x, j, r, g, b);
      this.setPixel(x + w - 1, j, r, g, b);
    }
  }

  drawGrid(vpX: number, vpY: number, vpW: number, vpH: number): void {
    const cx = vpX + Math.floor(vpW / 2);
    const cy = vpY + Math.floor(vpH / 2);
    for (let x = vpX; x < vpX + vpW; x += 28) {
      for (let y = vpY; y < vpY + vpH; y++) {
        this.setPixel(x, y, 28, 38, 58, 0.45);
      }
    }
    for (let y = vpY; y < vpY + vpH; y += 28) {
      for (let x = vpX; x < vpX + vpW; x++) {
        this.setPixel(x, y, 28, 38, 58, 0.45);
      }
    }
    for (let y = vpY; y < vpY + vpH; y++) this.setPixel(cx, y, 48, 70, 102, 0.55);
    for (let x = vpX; x < vpX + vpW; x++) this.setPixel(x, cy, 48, 70, 102, 0.55);
  }
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(w: number, h: number, rgba: Uint8Array): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * stride + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderSimpleMesh(
  fb: Framebuffer,
  verts: Array<{ x: number; y: number; z: number }>,
  tris: Array<[number, number, number]>,
  opts: {
    vpX: number;
    vpY: number;
    vpW: number;
    vpH: number;
    yawDeg: number;
    pitchDeg: number;
    scale: number;
    centerY: number;
    screenOffsetX: number;
    wireAlpha: number;
    baseColor: [number, number, number];
    wireColor: [number, number, number];
    headColorLookup?: (vi: number, fi: number) => [number, number, number];
  }
): void {
  const {
    vpX,
    vpY,
    vpW,
    vpH,
    yawDeg,
    pitchDeg,
    scale,
    centerY,
    screenOffsetX,
    wireAlpha,
    baseColor,
    wireColor,
    headColorLookup,
  } = opts;
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const camDist = 660;
  const cxVp = vpX + vpW * 0.5 + screenOffsetX;
  const cyVp = vpY + vpH * 0.5;

  const V = verts.length;
  const rx = new Float32Array(V);
  const ry = new Float32Array(V);
  const rz = new Float32Array(V);
  const sx = new Float32Array(V);
  const syScreen = new Float32Array(V);
  const vnx = new Float32Array(V);
  const vny = new Float32Array(V);
  const vnz = new Float32Array(V);

  for (let i = 0; i < V; i++) {
    const v = verts[i];
    const y0 = v.y - centerY;
    const x1 = v.x * cy + v.z * sy;
    const z1 = -v.x * sy + v.z * cy;
    const y2 = y0 * cp - z1 * sp;
    const z2 = y0 * sp + z1 * cp;
    const persp = camDist / Math.max(40, camDist - z2);
    rx[i] = x1;
    ry[i] = y2;
    rz[i] = z2;
    sx[i] = cxVp + x1 * scale * persp;
    syScreen[i] = cyVp - y2 * scale * persp;
  }

  for (let fi = 0; fi < tris.length; fi++) {
    const [a, b, c] = tris[fi];
    const e1x = rx[b] - rx[a],
      e1y = ry[b] - ry[a],
      e1z = rz[b] - rz[a];
    const e2x = rx[c] - rx[a],
      e2y = ry[c] - ry[a],
      e2z = rz[c] - rz[a];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    vnx[a] += nx;
    vny[a] += ny;
    vnz[a] += nz;
    vnx[b] += nx;
    vny[b] += ny;
    vnz[b] += nz;
    vnx[c] += nx;
    vny[c] += ny;
    vnz[c] += nz;
  }
  for (let i = 0; i < V; i++) {
    const l = Math.hypot(vnx[i], vny[i], vnz[i]) || 1;
    vnx[i] /= l;
    vny[i] /= l;
    vnz[i] /= l;
  }

  const lx = -0.24,
    ly = 0.42,
    lz = 0.87;

  for (let fi = 0; fi < tris.length; fi++) {
    const [a, b, c] = tris[fi];
    const ax = sx[a],
      ay = syScreen[a];
    const bx = sx[b],
      by = syScreen[b];
    const cxP = sx[c],
      cyP = syScreen[c];
    const area2 = (bx - ax) * (cyP - ay) - (by - ay) * (cxP - ax);
    if (area2 >= -0.01) continue;

    const ca = headColorLookup ? headColorLookup(a, fi) : baseColor;
    const cb = headColorLookup ? headColorLookup(b, fi) : baseColor;
    const cc = headColorLookup ? headColorLookup(c, fi) : baseColor;

    const minX = Math.max(vpX, Math.floor(Math.min(ax, bx, cxP)));
    const maxX = Math.min(vpX + vpW - 1, Math.ceil(Math.max(ax, bx, cxP)));
    const minY = Math.max(vpY, Math.floor(Math.min(ay, by, cyP)));
    const maxY = Math.min(vpY + vpH - 1, Math.ceil(Math.max(ay, by, cyP)));
    const invA = 1 / area2;

    for (let py = minY; py <= maxY; py++) {
      const ppy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const ppx = px + 0.5;
        const w0 = ((bx - ppx) * (cyP - ppy) - (by - ppy) * (cxP - ppx)) * invA;
        if (w0 < -1e-4) continue;
        const w1 = ((cxP - ppx) * (ay - ppy) - (cyP - ppy) * (ax - ppx)) * invA;
        if (w1 < -1e-4) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -1e-4) continue;

        const pz = w0 * rz[a] + w1 * rz[b] + w2 * rz[c];
        const zi = py * fb.w + px;
        if (pz <= fb.zbuf[zi]) continue;
        fb.zbuf[zi] = pz;

        let nx = w0 * vnx[a] + w1 * vnx[b] + w2 * vnx[c];
        let ny = w0 * vny[a] + w1 * vny[b] + w2 * vny[c];
        let nz = w0 * vnz[a] + w1 * vnz[b] + w2 * vnz[c];
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        const ndl = nx * lx + ny * ly + nz * lz;
        const wrap = Math.max(0, Math.min(1, (ndl + 0.42) / 1.32));
        const cel = wrap * wrap * (3 - 2 * wrap);
        const rim = Math.pow(Math.max(0, 1 - Math.max(0, nz)), 3.2) * 0.14;

        const cr = (w0 * ca[0] + w1 * cb[0] + w2 * cc[0]) * 255;
        const cg = (w0 * ca[1] + w1 * cb[1] + w2 * cc[1]) * 255;
        const cbCol = (w0 * ca[2] + w1 * cb[2] + w2 * cc[2]) * 255;

        const litR = 0.72 + 0.30 * cel;
        const litG = 0.62 + 0.39 * cel;
        const litB = 0.65 + 0.36 * cel;

        const r = Math.min(255, Math.max(0, Math.round(cr * litR + rim * 210)));
        const g = Math.min(255, Math.max(0, Math.round(cg * litG + rim * 225)));
        const bCol = Math.min(255, Math.max(0, Math.round(cbCol * litB + rim * 255)));
        fb.setPixel(px, py, r, g, bCol);
      }
    }
  }

  if (wireAlpha > 0.01) {
    for (let fi = 0; fi < tris.length; fi++) {
      const [a, b, c] = tris[fi];
      const area2 =
        (sx[b] - sx[a]) * (syScreen[c] - syScreen[a]) -
        (syScreen[b] - syScreen[a]) * (sx[c] - sx[a]);
      if (area2 >= 0) continue;
      fb.drawLineZ(
        sx[a],
        syScreen[a],
        rz[a],
        sx[b],
        syScreen[b],
        rz[b],
        wireColor[0],
        wireColor[1],
        wireColor[2],
        wireAlpha,
        vpX,
        vpY,
        vpW,
        vpH
      );
      fb.drawLineZ(
        sx[b],
        syScreen[b],
        rz[b],
        sx[c],
        syScreen[c],
        rz[c],
        wireColor[0],
        wireColor[1],
        wireColor[2],
        wireAlpha,
        vpX,
        vpY,
        vpW,
        vpH
      );
      fb.drawLineZ(
        sx[c],
        syScreen[c],
        rz[c],
        sx[a],
        syScreen[a],
        rz[a],
        wireColor[0],
        wireColor[1],
        wireColor[2],
        wireAlpha,
        vpX,
        vpY,
        vpW,
        vpH
      );
    }
  }
}

function renderComparisonPanel(
  fb: Framebuffer,
  head: ProceduralHeadResult,
  ref1650: RefMesh3D,
  opts: {
    vpX: number;
    vpY: number;
    vpW: number;
    vpH: number;
    yawDeg: number;
    pitchDeg: number;
    scale: number;
    centerY: number;
    wireAlpha: number;
    sideBySide: boolean;
  }
): void {
  const { vpX, vpY, vpW, vpH, yawDeg, pitchDeg, scale, centerY, wireAlpha, sideBySide } = opts;
  fb.drawGrid(vpX, vpY, vpW, vpH);
  fb.drawRectBorder(vpX, vpY, vpW, vpH, 52, 70, 96);

  const halfW = Math.floor(vpW * 0.5);

  // LEFT HALF: Reference 1650v mannequin (warm tan skin with crisp dark wireframe)
  if (sideBySide) {
    renderSimpleMesh(fb, ref1650.verts, ref1650.tris, {
      vpX,
      vpY,
      vpW: halfW,
      vpH,
      yawDeg,
      pitchDeg,
      scale,
      centerY,
      screenOffsetX: 0,
      wireAlpha: Math.max(0.28, wireAlpha),
      baseColor: [0.87, 0.74, 0.64],
      wireColor: [30, 34, 48],
    });
  }

  // RIGHT HALF (or Full): OUR 100% from-scratch procedural mesh!
  renderSimpleMesh(fb, head.verts, head.tris, {
    vpX: sideBySide ? vpX + halfW : vpX,
    vpY,
    vpW: sideBySide ? vpW - halfW : vpW,
    vpH,
    yawDeg,
    pitchDeg,
    scale,
    centerY,
    screenOffsetX: 0,
    wireAlpha,
    baseColor: [0.97, 0.87, 0.81],
    wireColor: [24, 28, 44],
    headColorLookup: (vi, fi) => {
      const vt = head.verts[vi];
      return computeAnimeSkinVertexColor(
        vt.x,
        vt.y,
        vt.z,
        head.triZones[fi],
        head,
        DEFAULT_HEAD_PARAMS.blushStrength
      );
    },
  });
}

const outPath =
  process.argv[2] ||
  '.aistudio/artifacts/brain/2a66ffc9-994b-44f7-a8d9-70b39ed10b07/legs_audit.png';

const stepArg = Number(process.argv[3] || 16);

// Mathematical topology verification across ALL steps 1..16
for (let s = 1; s <= 16; s++) {
  const h = buildProceduralHead(DEFAULT_HEAD_PARAMS, s);
  const a = h.audit;
  console.log(
    `STEP ${String(s).padStart(2, ' ')}: ${a.fullVerts}v ${a.fullTris}t | NM:${a.nonManifoldEdges} BW:${a.inconsistentWinding} OB:${a.openBoundaryEdges} | ${a.width}x${a.height}x${a.depth}`
  );
}

const head = buildProceduralHead(DEFAULT_HEAD_PARAMS, stepArg);
let minY = Infinity;
let maxY = -Infinity;
for (const v of head.verts) {
  if (v.y < minY) minY = v.y;
  if (v.y > maxY) maxY = v.y;
}
const ref1650 = loadRef1650Mesh(maxY, minY, -6.0);

const W = 1500;
const H = 960;
const fb = new Framebuffer(W, H);

// Row 1: Side-by-side (LEFT=Base 1650v Reference | RIGHT=Our Procedural Mesh) — Front, 3/4, Side 88°
renderComparisonPanel(fb, head, ref1650, {
  vpX: 12,
  vpY: 12,
  vpW: 484,
  vpH: 462,
  yawDeg: 0,
  pitchDeg: 0,
  scale: 0.88,
  centerY: -194,
  wireAlpha: 0.28,
  sideBySide: true,
});

renderComparisonPanel(fb, head, ref1650, {
  vpX: 508,
  vpY: 12,
  vpW: 484,
  vpH: 462,
  yawDeg: 32,
  pitchDeg: -2,
  scale: 0.88,
  centerY: -194,
  wireAlpha: 0.25,
  sideBySide: true,
});

renderComparisonPanel(fb, head, ref1650, {
  vpX: 1004,
  vpY: 12,
  vpW: 484,
  vpH: 462,
  yawDeg: 88,
  pitchDeg: 0,
  scale: 0.88,
  centerY: -194,
  wireAlpha: 0.22,
  sideBySide: true,
});

// Row 2: Side-by-Side Zoomed Wireframe Audits — Front Waist→Knees, Back Waist→Knees, Feet & 5 Toes 3/4!
renderComparisonPanel(fb, head, ref1650, {
  vpX: 12,
  vpY: 486,
  vpW: 484,
  vpH: 462,
  yawDeg: 0,
  pitchDeg: 0,
  scale: 1.72,
  centerY: -222,
  wireAlpha: 0.44,
  sideBySide: true,
});

renderComparisonPanel(fb, head, ref1650, {
  vpX: 508,
  vpY: 486,
  vpW: 484,
  vpH: 462,
  yawDeg: 180,
  pitchDeg: 0,
  scale: 1.72,
  centerY: -222,
  wireAlpha: 0.44,
  sideBySide: true,
});

renderComparisonPanel(fb, head, ref1650, {
  vpX: 1004,
  vpY: 486,
  vpW: 484,
  vpH: 462,
  yawDeg: -26,
  pitchDeg: -16,
  scale: 2.35,
  centerY: -386,
  wireAlpha: 0.46,
  sideBySide: true,
});

const pngBuf = encodePNG(W, H, fb.rgba);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, pngBuf);

console.log('RENDERED SIDE-BY-SIDE 1650v AUDIT PNG:', outPath);
console.log('FINAL AUDIT:', head.audit);
