import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import * as THREE from 'three';
import { buildSoraPintura3DV3Character } from '../src/engine/soraPintura3DV3Builder';

/**
 * Software Z-Buffer 3D Renderer + FFmpeg WebM Turntable Generator for Sora v3 (Frontal x Perfil).
 * Renders BOTH:
 *   - Bald Frontal x Perfil anatomical base (bodySkin + headFace)
 *   - Dressed Simple Panel-3 Cutout Paint-Over (+ topOutfit + skirtOutfit + hair)
 * Outputs:
 *   1. `.audit/sora_v3_audit_sheet.png` (8-panel high-res inspection sheet)
 *   2. `.audit/sora_v3_turntable.webm`  (360° turntable video via ffmpeg)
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

function extractLayerTris(
  char: ReturnType<typeof buildSoraPintura3DV3Character>,
  ids: readonly ('bodySkin' | 'headFace' | 'topOutfit' | 'skirtOutfit' | 'hair')[],
): RenderTri[] {
  const tris: RenderTri[] = [];
  for (const id of ids) {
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
  return tris;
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
  ihdr[8] = 8;
  ihdr[9] = 2;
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
  const stageArg = process.argv.find((a) => a.startsWith('--stage='));
  const stageNum = stageArg ? Number(stageArg.split('=')[1]) : 4;
  const stageMode: 'bodyOnly' | 'headAndBody' | 'fullNoHair' =
    stageNum === 2 ? 'bodyOnly' : stageNum === 3 ? 'headAndBody' : 'fullNoHair';

  const t0 = Date.now();
  const char = buildSoraPintura3DV3Character({ stage: stageMode });
  const baldTris = extractLayerTris(char, ['bodySkin', 'headFace']);
  const dressedTris = extractLayerTris(char, ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair']);

  const lines: RenderLine[] = [];
  const lPos = char.inkLines.lineSegments.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i + 1 < lPos.count; i += 2) {
    lines.push({
      ax: lPos.getX(i), ay: lPos.getY(i), az: lPos.getZ(i),
      bx: lPos.getX(i + 1), by: lPos.getY(i + 1), bz: lPos.getZ(i + 1),
    });
  }
  console.log(
    `Sora v3 [stage=${stageMode}] built in ${Date.now() - t0}ms: bald=${baldTris.length} tris, dressed=${dressedTris.length} tris, DoG lines=${lines.length}`,
  );
  for (const id of ['bodySkin', 'headFace', 'topOutfit', 'skirtOutfit', 'hair'] as const) {
    console.log(`  layer ${id}: ${char.layers[id].triangleCount} tris`);
  }

  const PW = 450, PH = 450;
  const sheetW = PW * 4, sheetH = PH * 2;
  const sheetRgb = new Uint8Array(sheetW * sheetH * 3);

  if (stageNum === 2) {
    // Etapa 2: Pure 3D Body Only (0°, 3/4, -90° Profile, 180° Back + Torso/Armpit 3/4, Glutes/Hips 3/4 Back, Hand/Fingers, Feet)
    const bodyViews: CamView[] = [
      { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.72, tz: 0, dist: 2.05, fovDeg: 44 },
      { yawDeg: 38, pitchDeg: 3, tx: 0, ty: 0.72, tz: 0, dist: 2.05, fovDeg: 44 },
      { yawDeg: -90, pitchDeg: 1, tx: 0, ty: 0.72, tz: 0, dist: 2.05, fovDeg: 44 },
      { yawDeg: 180, pitchDeg: 2, tx: 0, ty: 0.72, tz: 0, dist: 2.05, fovDeg: 44 },
    ];
    const detailViews: CamView[] = [
      { yawDeg: 34, pitchDeg: 6, tx: 0, ty: 1.16, tz: 0.02, dist: 0.92, fovDeg: 42 },
      { yawDeg: 145, pitchDeg: 8, tx: 0, ty: 0.92, tz: 0, dist: 0.85, fovDeg: 42 },
      { yawDeg: 20, pitchDeg: 5, tx: 0.34, ty: 0.88, tz: 0.01, dist: 0.45, fovDeg: 38 },
      { yawDeg: -42, pitchDeg: 14, tx: 0, ty: 0.12, tz: 0.03, dist: 0.52, fovDeg: 40 },
    ];
    for (let i = 0; i < 4; i++) {
      renderPanel(baldTris, [], bodyViews[i], PW, PH, sheetRgb, sheetW, i * PW, 0);
      renderPanel(baldTris, [], detailViews[i], PW, PH, sheetRgb, sheetW, i * PW, PH);
    }
    const p2 = path.join(outDir, 'sora_v3_etapa2_corpo.png');
    writePng(p2, sheetW, sheetH, sheetRgb);
    console.log(`Wrote Etapa 2 PNG: ${p2}`);
    return;
  }

  if (stageNum === 3) {
    // Etapa 3: Profile-Matched Bald Head Welded to Body (0°, 3/4, -90°, 180° + Face 0°, Face 3/4, Face -90° Profile, Neck/Ear 3/4)
    const fullViews: CamView[] = [
      { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 44 },
      { yawDeg: 38, pitchDeg: 3, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 44 },
      { yawDeg: -90, pitchDeg: 1, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 44 },
      { yawDeg: 180, pitchDeg: 2, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 44 },
    ];
    const headViews: CamView[] = [
      { yawDeg: 0, pitchDeg: 1, tx: 0, ty: 1.54, tz: 0.01, dist: 0.54, fovDeg: 36 },
      { yawDeg: 32, pitchDeg: 2, tx: 0, ty: 1.54, tz: 0.01, dist: 0.56, fovDeg: 36 },
      { yawDeg: -90, pitchDeg: 1, tx: 0, ty: 1.54, tz: 0.01, dist: 0.56, fovDeg: 36 },
      { yawDeg: 138, pitchDeg: 4, tx: 0, ty: 1.48, tz: 0.0, dist: 0.62, fovDeg: 38 },
    ];
    for (let i = 0; i < 4; i++) {
      renderPanel(baldTris, [], fullViews[i], PW, PH, sheetRgb, sheetW, i * PW, 0);
      renderPanel(baldTris, [], headViews[i], PW, PH, sheetRgb, sheetW, i * PW, PH);
    }
    const p3 = path.join(outDir, 'sora_v3_etapa3_cabeca_corpo.png');
    writePng(p3, sheetW, sheetH, sheetRgb);
    console.log(`Wrote Etapa 3 PNG: ${p3}`);
    return;
  }

  // Etapa 4: Full Sheet (Row 0 Bald, Row 1 Dressed Simple Tank/Shorts without hair) + 360° Turntable WebM
  const baldViews: CamView[] = [
    { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: 38, pitchDeg: 3, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: -90, pitchDeg: 1, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: 180, pitchDeg: 2, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
  ];
  const dressedViews: CamView[] = [
    { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: 38, pitchDeg: 3, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: -90, pitchDeg: 1, tx: 0, ty: 0.87, tz: 0, dist: 2.30, fovDeg: 45 },
    { yawDeg: 16, pitchDeg: 1, tx: 0, ty: 1.54, tz: 0.01, dist: 0.56, fovDeg: 36 },
  ];

  for (let i = 0; i < 4; i++) {
    renderPanel(baldTris, [], baldViews[i], PW, PH, sheetRgb, sheetW, i * PW, 0);
    renderPanel(dressedTris, lines, dressedViews[i], PW, PH, sheetRgb, sheetW, i * PW, PH);
  }
  const sheetPath = path.join(outDir, 'sora_v3_audit_sheet.png');
  writePng(sheetPath, sheetW, sheetH, sheetRgb);
  console.log(`Wrote 8-panel PNG: ${sheetPath}`);

  const VW = 640, VH = 480;
  const FRAMES = 36;
  const rawAll = Buffer.alloc(VW * VH * 3 * FRAMES);
  for (let f = 0; f < FRAMES; f++) {
    const yawDeg = (f / FRAMES) * 360;
    const frameRgb = new Uint8Array(VW * VH * 3);
    renderPanel(
      dressedTris, lines,
      { yawDeg, pitchDeg: 3, tx: 0, ty: 0.87, tz: 0, dist: 2.28, fovDeg: 45 },
      320, 480, frameRgb, VW, 0, 0,
    );
    renderPanel(
      baldTris, [],
      { yawDeg, pitchDeg: 3, tx: 0, ty: 0.87, tz: 0, dist: 2.28, fovDeg: 45 },
      320, 480, frameRgb, VW, 320, 0,
    );
    rawAll.set(frameRgb, f * VW * VH * 3);
  }

  const webmPath = path.join(outDir, 'sora_v3_turntable.webm');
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
