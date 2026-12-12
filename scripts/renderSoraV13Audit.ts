import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import {
  buildSoraV13BodyCage,
  edgeKey,
  SORA_V13_NECK_WELD_Y_MM,
  SORA_V13_PALETTE,
  type RawSculptTri,
} from '../src/engine/soraPintura3DV13BodyCage';
import {
  buildSoraPintura3DV13Character,
  createSoraPintura3DSmoothState,
  stepSoraPintura3DV13Rig,
  type SoraV13BuildAuditInfo,
} from '../src/engine/soraPintura3DV13Builder';
import type { SoraPintura3DCharacter, SoraPintura3DLayerId } from '../src/engine/soraPintura3DBuilder';
import { DEFAULT_UNIFIED_RIG, type UnifiedRigState } from '../src/components/unifiedEngineTypes';

/**
 * Software Z-Buffer 3D Renderer for Sora v1.3 (Dual-Pose Facet Cage) Stage-by-Stage Audit.
 *   --stage=2 : Etapa 2 Body Facet Cage Only (Body + Hands/10 Fingers + Feet/10 Toes)
 *   --stage=3 : Etapa 3 Full Head + Body + Welded Neck + Live 80-Bone Rig Verification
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

interface CamView {
  yawDeg: number;
  pitchDeg: number;
  tx: number;
  ty: number;
  tz: number;
  dist: number;
  fovDeg: number;
}

const LIGHT_DIR = new THREE.Vector3(-0.48, 0.50, 0.72).normalize();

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

  const sm = wrap < 0.08 ? 0 : wrap > 0.92 ? 1 : ((wrap - 0.08) / 0.84);
  const smoothW = sm * sm * (3 - 2 * sm);
  const shadowAmt = Math.max(0, Math.min(0.72, (1 - smoothW) * 0.80 * 0.72));
  const curveShade = 1.06 + (0.72 - 1.06) * shadowAmt;
  const rim = Math.pow(1 - ndv, 3.0) * 0.22 * (0.45 + 0.55 * wrap);
  const edgeInk = Math.pow(1 - ndv, 4.8) * 0.12;

  const r = (rLin * curveShade + 0.95 * rim * 0.22) * (1 - edgeInk);
  const g = (gLin * curveShade + 0.96 * rim * 0.22) * (1 - edgeInk);
  const b = (bLin * curveShade + 1.00 * rim * 0.22) * (1 - edgeInk);
  return [r, g, b];
}

function auditAndConvertRawTris(rawTris: RawSculptTri[]): {
  tris: RenderTri[];
  vertexCount: number;
  nonManifoldEdges: number;
  openEdgesTotal: number;
  openEdgesOutsideNeck: number;
  minY: number;
  maxY: number;
  nanCount: number;
} {
  const vMap = new Map<string, number>();
  const verts: Array<[number, number, number]> = [];
  const vNorms: Array<[number, number, number]> = [];
  const edgeCount = new Map<string, number>();
  const triIdx: Array<[number, number, number]> = [];

  let minY = 1e9;
  let maxY = -1e9;
  let nanCount = 0;

  const getV = (p: readonly [number, number, number]) => {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) {
      nanCount++;
    }
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
    const k = `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)},${Math.round(p[2] * 20)}`;
    const ex = vMap.get(k);
    if (ex !== undefined) return ex;
    const idx = verts.length;
    verts.push([p[0] * 0.001, p[1] * 0.001, p[2] * 0.001]);
    vNorms.push([0, 0, 0]);
    vMap.set(k, idx);
    return idx;
  };

  for (let i = 0; i < rawTris.length; i++) {
    const tr = rawTris[i];
    const ia = getV(tr.a);
    const ib = getV(tr.b);
    const ic = getV(tr.c);
    triIdx.push([ia, ib, ic]);

    const ux = verts[ib][0] - verts[ia][0];
    const uy = verts[ib][1] - verts[ia][1];
    const uz = verts[ib][2] - verts[ia][2];
    const vx = verts[ic][0] - verts[ia][0];
    const vy = verts[ic][1] - verts[ia][1];
    const vz = verts[ic][2] - verts[ia][2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    for (const iv of [ia, ib, ic]) {
      vNorms[iv][0] += nx;
      vNorms[iv][1] += ny;
      vNorms[iv][2] += nz;
    }

    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]] as const) {
      const ek = edgeKey(u, v);
      edgeCount.set(ek, (edgeCount.get(ek) ?? 0) + 1);
    }
  }

  let nonManifoldEdges = 0;
  let openEdgesTotal = 0;
  let openEdgesOutsideNeck = 0;
  edgeCount.forEach((cnt, ek) => {
    if (cnt > 2) nonManifoldEdges++;
    else if (cnt === 1) {
      openEdgesTotal++;
      const sep = ek.indexOf('_');
      const u = parseInt(ek.slice(0, sep), 10);
      const v = parseInt(ek.slice(sep + 1), 10);
      const yuMm = verts[u][1] * 1000;
      const yvMm = verts[v][1] * 1000;
      if (
        Math.abs(yuMm - SORA_V13_NECK_WELD_Y_MM) > 1.0 ||
        Math.abs(yvMm - SORA_V13_NECK_WELD_Y_MM) > 1.0
      ) {
        openEdgesOutsideNeck++;
      }
    }
  });

  const skinCol = new THREE.Color(SORA_V13_PALETTE.skinBase);
  const tris: RenderTri[] = [];
  for (let i = 0; i < triIdx.length; i++) {
    const [ia, ib, ic] = triIdx[i];
    const pa = verts[ia], pb = verts[ib], pc = verts[ic];
    const na = vNorms[ia], nb = vNorms[ib], nc = vNorms[ic];
    tris.push({
      ax: pa[0], ay: pa[1], az: pa[2],
      bx: pb[0], by: pb[1], bz: pb[2],
      cx: pc[0], cy: pc[1], cz: pc[2],
      anx: na[0], any: na[1], anz: na[2],
      bnx: nb[0], bny: nb[1], bnz: nb[2],
      cnx: nc[0], cny: nc[1], cnz: nc[2],
      ar: skinCol.r, ag: skinCol.g, ab: skinCol.b,
      br: skinCol.r, bg: skinCol.g, bb: skinCol.b,
      cr: skinCol.r, cg: skinCol.g, cb: skinCol.b,
    });
  }

  return {
    tris,
    vertexCount: verts.length,
    nonManifoldEdges,
    openEdgesTotal,
    openEdgesOutsideNeck,
    minY,
    maxY,
    nanCount,
  };
}

function renderPanel(
  tris: RenderTri[],
  view: CamView,
  w: number,
  h: number,
  dstRgb: Uint8Array,
  dstStrideW: number,
  offX: number,
  offY: number,
  wireframeMix = 0,
) {
  const zBuf = new Float32Array(w * h);
  zBuf.fill(1e9);

  for (let y = 0; y < h; y++) {
    const t = y / Math.max(1, h - 1);
    const bgR = Math.round(238 - t * 22);
    const bgG = Math.round(240 - t * 20);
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
          let r = w0 * c0[0] + w1 * c1[0] + w2 * c2[0];
          let g = w0 * c0[1] + w1 * c1[1] + w2 * c2[1];
          let b = w0 * c0[2] + w1 * c1[2] + w2 * c2[2];
          if (wireframeMix > 0) {
            const minB = Math.min(w0, w1, w2);
            if (minB < 0.045) {
              const wf = wireframeMix * (1 - minB / 0.045);
              r = r * (1 - wf) + 0.14 * wf;
              g = g * (1 - wf) + 0.12 * wf;
              b = b * (1 - wf) + 0.24 * wf;
            }
          }
          dstRgb[rowDst + px * 3] = linToSrgbByte(r);
          dstRgb[rowDst + px * 3 + 1] = linToSrgbByte(g);
          dstRgb[rowDst + px * 3 + 2] = linToSrgbByte(b);
        }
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

function extractSkinnedRenderTris(char: SoraPintura3DCharacter): {
  tris: RenderTri[];
  nanCount: number;
} {
  const bMats = char.skeleton.boneMatrices;
  const tris: RenderTri[] = [];
  let nanCount = 0;
  const layerIds: SoraPintura3DLayerId[] = ['headFace', 'bodySkin'];

  const vRest = new THREE.Vector3();
  const nRest = new THREE.Vector3();
  const vAcc = new THREE.Vector3();
  const nAcc = new THREE.Vector3();
  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const mTmp = new THREE.Matrix4();
  const mNorm = new THREE.Matrix3();

  for (const id of layerIds) {
    const entry = char.layers[id];
    if (entry.vertexCount === 0) continue;
    const geom = entry.mesh.geometry;
    const pos = geom.getAttribute('position') as THREE.BufferAttribute;
    const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
    const col = geom.getAttribute('color') as THREE.BufferAttribute;
    const sIdx = geom.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sW = geom.getAttribute('skinWeight') as THREE.BufferAttribute;
    const idx = geom.getIndex();
    if (!idx) continue;

    const vCount = pos.count;
    const liveP = new Float32Array(vCount * 3);
    const liveN = new Float32Array(vCount * 3);

    for (let i = 0; i < vCount; i++) {
      vRest.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      nRest.set(norm.getX(i), norm.getY(i), norm.getZ(i));
      vAcc.set(0, 0, 0);
      nAcc.set(0, 0, 0);

      if (bMats) {
        for (let k = 0; k < 4; k++) {
          const w = k === 0 ? sW.getX(i) : k === 1 ? sW.getY(i) : k === 2 ? sW.getZ(i) : sW.getW(i);
          if (w <= 0.0001) continue;
          const bId = k === 0 ? sIdx.getX(i) : k === 1 ? sIdx.getY(i) : k === 2 ? sIdx.getZ(i) : sIdx.getW(i);
          mTmp.fromArray(bMats, bId * 16);
          mNorm.setFromMatrix4(mTmp);
          vTmp.copy(vRest).applyMatrix4(mTmp).multiplyScalar(w);
          nTmp.copy(nRest).applyMatrix3(mNorm).multiplyScalar(w);
          vAcc.add(vTmp);
          nAcc.add(nTmp);
        }
      } else {
        vAcc.copy(vRest);
        nAcc.copy(nRest);
      }

      if (!Number.isFinite(vAcc.x) || !Number.isFinite(vAcc.y) || !Number.isFinite(vAcc.z)) {
        nanCount++;
      }
      nAcc.normalize();
      const i3 = i * 3;
      liveP[i3] = vAcc.x;
      liveP[i3 + 1] = vAcc.y;
      liveP[i3 + 2] = vAcc.z;
      liveN[i3] = nAcc.x;
      liveN[i3 + 1] = nAcc.y;
      liveN[i3 + 2] = nAcc.z;
    }

    const triCount = idx.count / 3;
    for (let t = 0; t < triCount; t++) {
      const ia = idx.getX(t * 3) * 3;
      const ib = idx.getX(t * 3 + 1) * 3;
      const ic = idx.getX(t * 3 + 2) * 3;
      tris.push({
        ax: liveP[ia], ay: liveP[ia + 1], az: liveP[ia + 2],
        bx: liveP[ib], by: liveP[ib + 1], bz: liveP[ib + 2],
        cx: liveP[ic], cy: liveP[ic + 1], cz: liveP[ic + 2],
        anx: liveN[ia], any: liveN[ia + 1], anz: liveN[ia + 2],
        bnx: liveN[ib], bny: liveN[ib + 1], bnz: liveN[ib + 2],
        cnx: liveN[ic], cny: liveN[ic + 1], cnz: liveN[ic + 2],
        ar: col.array[ia], ag: col.array[ia + 1], ab: col.array[ia + 2],
        br: col.array[ib], bg: col.array[ib + 1], bb: col.array[ib + 2],
        cr: col.array[ic], cg: col.array[ic + 1], cb: col.array[ic + 2],
      });
    }
  }

  return { tris, nanCount };
}

function poseCharacterAndExtract(
  char: SoraPintura3DCharacter,
  patch: Partial<UnifiedRigState>,
): { tris: RenderTri[]; nanCount: number } {
  const rig: UnifiedRigState = {
    ...DEFAULT_UNIFIED_RIG,
    paused: true,
    ...patch,
  };
  const smooth = createSoraPintura3DSmoothState();
  for (let s = 0; s < 40; s++) {
    stepSoraPintura3DV13Rig(char, rig, 0, smooth, 0.05);
  }
  return extractSkinnedRenderTris(char);
}

function main() {
  const outDir = path.resolve(process.cwd(), '.audit');
  fs.mkdirSync(outDir, { recursive: true });
  const stageArg = process.argv.find((a) => a.startsWith('--stage='));
  const stageNum = stageArg ? Number(stageArg.split('=')[1]) : 3;

  const PW = 450;
  const PH = 450;
  const sheetW = PW * 4;
  const sheetH = PH * 2;
  const sheetRgb = new Uint8Array(sheetW * sheetH * 3);

  if (stageNum === 2) {
    const t0 = Date.now();
    const rawTris = buildSoraV13BodyCage();
    const audit = auditAndConvertRawTris(rawTris);
    console.log(
      `Sora v1.3 [Etapa 2 Body Cage] built in ${Date.now() - t0}ms: ` +
        `verts=${audit.vertexCount}, tris=${audit.tris.length}, ` +
        `nonManifold=${audit.nonManifoldEdges}, openEdges=${audit.openEdgesTotal} (outsideNeck=${audit.openEdgesOutsideNeck}), ` +
        `minY=${audit.minY.toFixed(2)}mm, maxY=${audit.maxY.toFixed(2)}mm, nans=${audit.nanCount}`,
    );

    const bodyViews: CamView[] = [
      { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.72, tz: 0, dist: 2.02, fovDeg: 44 },
      { yawDeg: 38, pitchDeg: 3, tx: 0, ty: 0.72, tz: 0, dist: 2.02, fovDeg: 44 },
      { yawDeg: 90, pitchDeg: 1, tx: 0, ty: 0.72, tz: 0, dist: 2.02, fovDeg: 44 },
      { yawDeg: 180, pitchDeg: 2, tx: 0, ty: 0.72, tz: 0, dist: 2.02, fovDeg: 44 },
    ];
    const detailViews: CamView[] = [
      { yawDeg: 32, pitchDeg: 5, tx: 0, ty: 1.15, tz: 0.02, dist: 0.90, fovDeg: 42 },
      { yawDeg: 145, pitchDeg: 7, tx: 0, ty: 0.94, tz: 0, dist: 0.85, fovDeg: 42 },
      { yawDeg: 14, pitchDeg: 4, tx: 0.36, ty: 0.88, tz: 0.02, dist: 0.44, fovDeg: 38 },
      { yawDeg: 56, pitchDeg: 16, tx: 0, ty: 0.06, tz: 0.04, dist: 0.50, fovDeg: 40 },
    ];

    for (let i = 0; i < 4; i++) {
      renderPanel(audit.tris, bodyViews[i], PW, PH, sheetRgb, sheetW, i * PW, 0, i === 1 ? 0.16 : 0);
      renderPanel(audit.tris, detailViews[i], PW, PH, sheetRgb, sheetW, i * PW, PH, i >= 2 ? 0.14 : 0);
    }
    const p2 = path.join(outDir, 'sora_v13_etapa2_corpo.png');
    writePng(p2, sheetW, sheetH, sheetRgb);
    console.log(`Wrote Etapa 2 PNG: ${p2}`);
    return;
  }

  if (stageNum === 3) {
    const t0 = Date.now();
    const auditInfo: SoraV13BuildAuditInfo = {
      headNonManifold: 0,
      headOpenEdges: 0,
      neckWeldMaxGapMm: 0,
    };
    const char = buildSoraPintura3DV13Character(auditInfo);
    const restPose = poseCharacterAndExtract(char, { action: 'idle', expression: 'serio', armPose: 0, mouthOpen: 0, smile: 0 });
    const armsUpPose = poseCharacterAndExtract(char, { action: 'armsUp', armPose: 1.0, expression: 'sorrir', smile: 0.9 });
    const walkTalkPose = poseCharacterAndExtract(char, {
      action: 'walk',
      poseScrub: 0.25,
      expression: 'falando',
      mouthOpen: 0.95,
      armPose: 0,
    });

    console.log(
      `Sora v1.3 [Etapa 3 Head + Body + Rig] built in ${Date.now() - t0}ms: ` +
        `totalVerts=${char.stats.totalVertices}, totalTris=${char.stats.totalTriangles}, bones=${char.stats.boneCount}, ` +
        `headFace=(${char.layers.headFace.vertexCount}v/${char.layers.headFace.triangleCount}t, nonManifold=${auditInfo.headNonManifold}, openEdges=${auditInfo.headOpenEdges}), ` +
        `bodySkin=(${char.layers.bodySkin.vertexCount}v/${char.layers.bodySkin.triangleCount}t), ` +
        `emptyLayers=(top:${char.layers.topOutfit.vertexCount}v, shorts:${char.layers.skirtOutfit.vertexCount}v, hair:${char.layers.hair.vertexCount}v), ` +
        `neckWeldMaxGap=${auditInfo.neckWeldMaxGapMm.toFixed(4)}mm, nans=${restPose.nanCount + armsUpPose.nanCount + walkTalkPose.nanCount}`,
    );

    // Row 0: Full bald Sora v1.3 (0° Front, 36° 3/4, +90° Left-Facing Profile matching Panel 2, 180° Back)
    const row0Views: CamView[] = [
      { yawDeg: 0, pitchDeg: 2, tx: 0, ty: 0.86, tz: 0, dist: 2.38, fovDeg: 44 },
      { yawDeg: 36, pitchDeg: 3, tx: 0, ty: 0.86, tz: 0, dist: 2.38, fovDeg: 44 },
      { yawDeg: 90, pitchDeg: 1, tx: 0, ty: 0.86, tz: 0.02, dist: 2.38, fovDeg: 44 },
      { yawDeg: 180, pitchDeg: 2, tx: 0, ty: 0.86, tz: 0, dist: 2.38, fovDeg: 44 },
    ];
    for (let i = 0; i < 4; i++) {
      renderPanel(restPose.tris, row0Views[i], PW, PH, sheetRgb, sheetW, i * PW, 0, i === 1 ? 0.12 : 0);
    }

    // Row 1: Face Front 0°, Face Profile +90° (matching Panel 2), Rig ArmsUp + Smile, Rig Walk + Talk
    const faceFrontView: CamView = { yawDeg: 0, pitchDeg: 1, tx: 0, ty: 1.545, tz: 0.04, dist: 0.48, fovDeg: 36 };
    const faceSideView: CamView = { yawDeg: 90, pitchDeg: 1, tx: 0, ty: 1.545, tz: 0.02, dist: 0.50, fovDeg: 36 };
    const armsUpView: CamView = { yawDeg: 16, pitchDeg: 3, tx: 0, ty: 0.90, tz: 0, dist: 2.48, fovDeg: 44 };
    const walkTalkView: CamView = { yawDeg: 28, pitchDeg: 3, tx: 0, ty: 0.88, tz: 0, dist: 2.42, fovDeg: 44 };

    renderPanel(restPose.tris, faceFrontView, PW, PH, sheetRgb, sheetW, 0 * PW, PH, 0);
    renderPanel(restPose.tris, faceSideView, PW, PH, sheetRgb, sheetW, 1 * PW, PH, 0);
    renderPanel(armsUpPose.tris, armsUpView, PW, PH, sheetRgb, sheetW, 2 * PW, PH, 0);
    renderPanel(walkTalkPose.tris, walkTalkView, PW, PH, sheetRgb, sheetW, 3 * PW, PH, 0);

    const p3 = path.join(outDir, 'sora_v13_etapa3_cabeca_corpo.png');
    writePng(p3, sheetW, sheetH, sheetRgb);
    console.log(`Wrote Etapa 3 PNG: ${p3}`);

    char.dispose();
  }
}

main();
