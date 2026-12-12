import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import * as THREE from 'three';
import { buildSoraPintura3DV2Character } from '../src/engine/soraPintura3DV2Builder';

/**
 * Software Z-Buffer 3D Renderer + FFmpeg WebM Turntable Generator for Sora v2 (Do Zero).
 * Renders the exact Three.js geometry, vertex colors, normals, studio airbrush lighting,
 * and skinned DoG 3D ink lines into:
 *   1. `.audit/sora_v2_audit_sheet.png` (8-panel high-res inspection sheet)
 *   2. `.audit/sora_v2_turntable.webm`  (360° turntable video via ffmpeg)
 */

interface RenderTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  anx: number; any: number; anz: number;
  bnx: number; bny: number; bnz: number;
  cnx: number; cny: number; cnz: number;
  ar: number; ag: number; ab: number;
  br: number; bg: number; bb: number;
  cr: number; cg: number; cb: number;
}

interface RenderLine {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
}

interface CamView {
  yawDeg: number;
  pitchDeg: number;
  tx: number;
  ty: number;
  tz: number;
  dist: number;
  fovDeg: number;
}

const LIGHT_DIR = new THREE.Vector3(-0.48, 0.48, 0.73).normalize();

function linToSrgbByte(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

function shadeVertex(
  rLin: number, gLin: number, bLin: number,
  nx: number, ny: number, nz: number,
  vx: number, vy: number, vz: number,
): [number, number, number] {
  let nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-6) nLen = 1;
  let nnx = nx / nLen, nny = ny / nLen, nnz = nz / nLen;
  // Flip normal if facing away from camera (double-sided material parity)
  if (nnx * vx + nny * vy + nnz * vz < 0) {
    nnx = -nnx; nny = -nny; nnz = -nnz;
  }
  const ndl = nnx * LIGHT_DIR.x + nny * LIGHT_DIR.y + nnz * LIGHT_DIR.z;
  const wrap = Math.max(0, Math.min(1, (ndl + 0.48) / 1.48));
  const ndv = Math.max(0, Math.min(1, nnx * vx + nny * vy + nnz * vz));
  const luma = rLin * 0.299 + gLin * 0.587 + bLin * 0.114;
  const isDarkInk = luma < 0.018 ? 1 : luma > 0.09 ? 0 : 1 - (luma - 0.018) / (0.09 - 0.018);

  const sm = wrap < 0.08 ? 0 : wrap > 0.92 ? 1 : ((wrap - 0.08) / 0.84);
  const smoothW = sm * sm * (3 - 2 * sm);
  const shadowAmt = Math.max(0, Math.min(0.72, (1 - smoothW) * 0.82 * 0.72));
  const curveShade = 1.07 + (0.73 - 1.07) * shadowAmt;
  const mul = 1.0 + (curveShade - 1.0) * (1 - isDarkInk * 0.85);
  const rim = Math.pow(1 - ndv, 3.0) * 0.24 * (0.45 + 0.55 * wrap) * (1 - isDarkInk);
  const edgeInk = Math.pow(1 - ndv, 4.6) * 0.10;

  const r = (rLin * mul + 0.95 * rim * 0.22) * (1 - edgeInk);
  const g = (gLin * mul + 0.96 * rim * 0.22) * (1 - edgeInk);
  const b = (bLin * mul + 1.00 * rim * 0.22) * (1 - edgeInk);
  return [r, g, b];
}

function extractSceneData(): { tris: RenderTri[]; lines: RenderLine[] } {
  const char = buildSoraPintura3DV2Character();
  const tris: RenderTri[] = [];
  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    const geom = char.layers[id].mesh.geometry;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute;
    const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
    const col = geom.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      tris.push({
        ax: pos.getX(i), ay: pos.getY(i), az: pos.getZ(i),
        bx: pos.getX(i + 1), by: pos.getY(i + 1), bz: pos.getZ(i + 1),
        cx: pos.getX(i + 2), cy: pos.getY(i + 2), cz: pos.getZ(i + 2),
        anx: norm.getX(i), any: norm.getY(i), anz: norm.getZ(i),
        bnx: norm.getX(i + 1), bny: norm.getY(i + 1), bnz: norm.getZ(i + 1),
        cnx: norm.getX(i + 2), cny: norm.getY(i + 2), cnz: norm.getZ(i + 2),
        ar: col.getX(i), ag: col.getY(i), ab: col.getZ(i),
        br: col.getX(i + 1), bg: col.getY(i + 1), bb: col.getZ(i + 1),
        cr: col.getX(i + 2), cg: col.getY(i + 2), cb: col.getZ(i + 2),
      });
    }
  }
  const lines: RenderLine[] = [];
  const lPos = char.inkLines.lineSegments.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i + 1 < lPos.count; i += 2) {
    lines.push({
      ax: lPos.getX(i), ay: lPos.getY(i), az: lPos.getZ(i),
      bx: lPos.getX(i + 1), by: lPos.getY(i + 1), bz: lPos.getZ(i + 1),
    });
  }
  return { tris, lines };
}

function renderPanel(
  tris: RenderTri[],
  lines: RenderLine[],
  view: CamView,
  w: number,
  h: number,
  dstRgb: Uint8Array,
  dstStrideW: number,
  offX: number,
  offY: number,
) {
  const zBuf = new Float32Array(w * h);
  zBuf.fill(1e9);

  // Soft studio paper gradient background
  for (let y = 0; y < h; y++) {
    const t = y / Math.max(1, h - 1);
    const bgR = Math.round(238 - t * 24);
    const bgG = Math.round(240 - t * 22);
    const bgB = Math.round(246 - t * 18);
    const rowOff = ((offY + y) * dstStrideW + offX) * 3;
    for (let x = 0; x < w; x++) {
      dstRgb[rowOff + x * 3] = bgR;
      dstRgb[rowOff + x * 3 + 1] = bgG;
      dstRgb[rowOff + x * 3 + 2] = bgB;
    }
  }

  const yaw = (view.yawDeg * Math.PI) / 180;
  const pitch = (view.pitchDeg * Math.PI) / 180;
  const camX = view.tx + Math.sin(yaw) * Math.cos(pitch) * view.dist;
  const camY = view.ty + Math.sin(pitch) * view.dist;
  const camZ = view.tz + Math.cos(yaw) * Math.cos(pitch) * view.dist;

  // Camera basis (right, up, forward)
  const fx = view.tx - camX, fy = view.ty - camY, fz = view.tz - camZ;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  const fwdX = fx / fLen, fwdY = fy / fLen, fwdZ = fz / fLen;

  let rx = -fwdZ, ry = 0, rz = fwdX;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen; ry /= rLen; rz /= rLen;

  const ux = ry * fwdZ - rz * fwdY;
  const uy = rz * fwdX - rx * fwdZ;
  const uz = rx * fwdY - ry * fwdX;

  const focal = (0.5 * h) / Math.tan(((view.fovDeg * Math.PI) / 180) * 0.5);
  const halfW = w * 0.5;
  const halfH = h * 0.5;

  const project = (px: number, py: number, pz: number): [number, number, number] | null => {
    const dx = px - camX, dy = py - camY, dz = pz - camZ;
    const cz = dx * fwdX + dy * fwdY + dz * fwdZ;
    if (cz < 0.05) return null;
    const cx = dx * rx + dy * ry + dz * rz;
    const cy = dx * ux + dy * uy + dz * uz;
    return [halfW + (cx / cz) * focal, halfH - (cy / cz) * focal, cz];
  };

  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const p0 = project(t.ax, t.ay, t.az);
    const p1 = project(t.bx, t.by, t.bz);
    const p2 = project(t.cx, t.cy, t.cz);
    if (!p0 || !p1 || !p2) continue;

    const minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
    const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
    if (minX > maxX || minY > maxY) continue;

    const denom = (p1[1] - p2[1]) * (p0[0] - p2[0]) + (p2[0] - p1[0]) * (p0[1] - p2[1]);
    if (Math.abs(denom) < 1e-6) continue;
    const invD = 1 / denom;

    // View vector from triangle center to camera
    const mx = (t.ax + t.bx + t.cx) / 3;
    const my = (t.ay + t.by + t.cy) / 3;
    const mz = (t.az + t.bz + t.cz) / 3;
    const vdx = camX - mx, vdy = camY - my, vdz = camZ - mz;
    const vLen = Math.hypot(vdx, vdy, vdz) || 1;
    const vx = vdx / vLen, vy = vdy / vLen, vz = vdz / vLen;

    const c0 = shadeVertex(t.ar, t.ag, t.ab, t.anx, t.any, t.anz, vx, vy, vz);
    const c1 = shadeVertex(t.br, t.bg, t.bb, t.bnx, t.bny, t.bnz, vx, vy, vz);
    const c2 = shadeVertex(t.cr, t.cg, t.cb, t.cnx, t.cny, t.cnz, vx, vy, vz);

    for (let py = minY; py <= maxY; py++) {
      const sy = py + 0.5;
      const rowZ = py * w;
      const rowDst = ((offY + py) * dstStrideW + offX) * 3;
      for (let px = minX; px <= maxX; px++) {
        const sx = px + 0.5;
        const w0 = ((p1[1] - p2[1]) * (sx - p2[0]) + (p2[0] - p1[0]) * (sy - p2[1])) * invD;
        if (w0 < -1e-4) continue;
        const w1 = ((p2[1] - p0[1]) * (sx - p2[0]) + (p0[0] - p2[0]) * (sy - p2[1])) * invD;
        if (w1 < -1e-4) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -1e-4) continue;

        const z = w0 * p0[2] + w1 * p1[2] + w2 * p2[2];
        const idx = rowZ + px;
        if (z < zBuf[idx]) {
          zBuf[idx] = z;
          const r = w0 * c0[0] + w1 * c1[0] + w2 * c2[0];
          const g = w0 * c0[1] + w1 * c1[1] + w2 * c2[1];
          const b = w0 * c0[2] + w1 * c1[2] + w2 * c2[2];
          dstRgb[rowDst + px * 3] = linToSrgbByte(r);
          dstRgb[rowDst + px * 3 + 1] = linToSrgbByte(g);
          dstRgb[rowDst + px * 3 + 2] = linToSrgbByte(b);
        }
      }
    }
  }

  // Draw Z-tested DoG 3D ink segments
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const p0 = project(l.ax, l.ay, l.az);
    const p1 = project(l.bx, l.by, l.bz);
    if (!p0 || !p1) continue;
    const steps = Math.max(1, Math.ceil(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])));
    if (steps > 800) continue;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = Math.round(p0[0] + (p1[0] - p0[0]) * u);
      const y = Math.round(p0[1] + (p1[1] - p0[1]) * u);
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const z = p0[2] + (p1[2] - p0[2]) * u;
      if (z <= zBuf[y * w + x] + 0.004) {
        const dOff = ((offY + y) * dstStrideW + (offX + x)) * 3;
        dstRgb[dOff] = Math.round(dstRgb[dOff] * 0.35 + 26 * 0.65);
        dstRgb[dOff + 1] = Math.round(dstRgb[dOff + 1] * 0.35 + 24 * 0.65);
        dstRgb[dOff + 2] = Math.round(dstRgb[dOff + 2] * 0.35 + 42 * 0.65);
      }
    }
  }
}

function writePng(filePath: string, width: number, height: number, rgb: Uint8Array) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    const srcOff = y * width * 3;
    raw.set(rgb.subarray(srcOff, srcOff + width * 3), y * (width * 3 + 1) + 1);
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const tBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
    return Buffer.concat([len, tBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

function main() {
  const outDir = path.resolve(process.cwd(), '.audit');
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  const { tris, lines } = extractSceneData();
  console.log(`Extracted ${tris.length} tris + ${lines.length} DoG lines in ${Date.now() - t0}ms`);

  // 1. 8-Panel High-Res Audit Sheet (1800 x 900)
  const PW = 450, PH = 450;
  const sheetW = PW * 4, sheetH = PH * 2;
  const sheetRgb = new Uint8Array(sheetW * sheetH * 3);

  const views: CamView[] = [
    // Row 0: Full body 0°, 3/4 38°, Profile 90°, Back 180°
    { yawDeg: 0, pitchDeg: 3, tx: 0, ty: 0.90, tz: 0, dist: 2.35, fovDeg: 45 },
    { yawDeg: 38, pitchDeg: 4, tx: 0, ty: 0.90, tz: 0, dist: 2.35, fovDeg: 45 },
    { yawDeg: 90, pitchDeg: 2, tx: 0, ty: 0.90, tz: 0, dist: 2.35, fovDeg: 45 },
    { yawDeg: 180, pitchDeg: 3, tx: 0, ty: 0.90, tz: 0, dist: 2.35, fovDeg: 45 },
    // Row 1: Face Front Close-up, Face 3/4 Close-up, Torso/Bust/Shorts 3/4, Hands & Feet Close-up
    { yawDeg: 0, pitchDeg: 1, tx: 0, ty: 1.54, tz: 0.01, dist: 0.56, fovDeg: 36 },
    { yawDeg: 34, pitchDeg: 2, tx: 0, ty: 1.54, tz: 0.01, dist: 0.58, fovDeg: 36 },
    { yawDeg: 36, pitchDeg: 4, tx: 0, ty: 1.12, tz: 0.01, dist: 0.95, fovDeg: 40 },
    { yawDeg: 22, pitchDeg: 12, tx: 0, ty: 0.14, tz: 0.03, dist: 0.72, fovDeg: 40 },
  ];

  for (let i = 0; i < views.length; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    renderPanel(tris, lines, views[i], PW, PH, sheetRgb, sheetW, col * PW, row * PH);
  }
  const sheetPath = path.join(outDir, 'sora_v2_audit_sheet.png');
  writePng(sheetPath, sheetW, sheetH, sheetRgb);
  console.log(`Wrote 8-panel PNG: ${sheetPath}`);

  // 2. 360° Turntable WebM Video (36 frames @ 15fps = 2.4s, 640x480 split: Full Body left + Face Close-up right)
  const VW = 640, VH = 480;
  const FRAMES = 36;
  const rawAll = Buffer.alloc(VW * VH * 3 * FRAMES);
  for (let f = 0; f < FRAMES; f++) {
    const yawDeg = (f / FRAMES) * 360;
    const frameRgb = new Uint8Array(VW * VH * 3);
    renderPanel(
      tris, lines,
      { yawDeg, pitchDeg: 4, tx: 0, ty: 0.90, tz: 0, dist: 2.32, fovDeg: 45 },
      320, 480, frameRgb, VW, 0, 0,
    );
    renderPanel(
      tris, lines,
      { yawDeg, pitchDeg: 2, tx: 0, ty: 1.54, tz: 0.01, dist: 0.62, fovDeg: 38 },
      320, 480, frameRgb, VW, 320, 0,
    );
    rawAll.set(frameRgb, f * VW * VH * 3);
  }

  const webmPath = path.join(outDir, 'sora_v2_turntable.webm');
  const ff = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgb24',
      '-s', `${VW}x${VH}`,
      '-r', '15',
      '-i', 'pipe:0',
      '-c:v', 'libvpx-vp9',
      '-b:v', '900k',
      '-pix_fmt', 'yuv420p',
      '-deadline', 'realtime',
      webmPath,
    ],
    { input: rawAll, maxBuffer: 64 * 1024 * 1024 },
  );
  if (ff.status !== 0) {
    console.error('ffmpeg error:', ff.stderr?.toString());
    process.exit(1);
  }
  console.log(`Wrote 360° WebM video: ${webmPath} (${fs.statSync(webmPath).size} bytes)`);
}

main();
