import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { analyzeFrontRgbaForTest } from '../src/playground/referenceCapture3D';
import { buildReferenceProceduralCharacter } from '../src/playground/referenceProceduralBuilder';
import type { CharacterDNA } from '../src/playground/types';

const IMAGE_PATH = 'src/assets/images/genshin_vpose_palms_back_1796605230548.jpg';

const TEST_DNA: CharacterDNA = {
  id: 'front_pencil_test',
  name: 'Teste Frontal (Captura + Lápis 3D)',
  gender: 'female',
  style: 'anime',
  height: 1.64,
  headScale: 1.22,
  shoulderWidth: 0.94,
  waistWidth: 0.85,
  hipWidth: 0.98,
  bustVolume: 0.90,
  legLength: 1.07,
  refArmElevation: 0.44,
  skinColor: '#f6cca9',
  blushColor: '#ea9585',
  lipColor: '#b96f6b',
  irisColor: '#e29e16',
  browColor: '#302f4d',
  freckles: false,
  frontTestOnly: true,
  referenceImageUrl: IMAGE_PATH,
  wardrobe: {
    top: 'croppedTank',
    topColor: '#2d55a6',
    topTrimWhite: false,
    bottom: 'denimShorts',
    bottomColor: '#30445e',
    shoes: 'barefoot',
    shoeColor: '#f2f1ed',
    shoeAccent: '#2d55a6',
    hair: 'animeBob',
    hairColor: '#3b3b5c',
    hairHighlight: '#7c7aa8',
    accessory: 'none',
  },
};

// Minimal CRC32 + PNG encoder (zero external deps)
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(w: number, h: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function loadResizedRgba(path: string, maxDim = 440): { w: number; h: number; rgba: Uint8ClampedArray } {
  const dimOut = execFileSync('/usr/bin/convert', [
    path,
    '-resize', `${maxDim}x${maxDim}>`,
    '-format', '%w %h',
    'info:',
  ], { encoding: 'utf8' }).trim();
  const [wStr, hStr] = dimOut.split(/\s+/);
  const w = parseInt(wStr, 10);
  const h = parseInt(hStr, 10);
  const raw = execFileSync('/usr/bin/convert', [
    path,
    '-resize', `${w}x${h}!`,
    '-alpha', 'on',
    '-depth', '8',
    'rgba:-',
  ], { maxBuffer: 64 * 1024 * 1024 });
  return { w, h, rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength) };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ACES Filmic tone mapping + linear -> sRGB (matching PlaygroundRenderPipeline)
function acesChannel(x: number): number {
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp01((x * (a * x + b)) / (x * (c * x + d) + e));
}
function linearToSrgbByte(lin: number): number {
  const mapped = acesChannel(lin * 1.02);
  const s = mapped <= 0.0031308 ? 12.92 * mapped : 1.055 * Math.pow(mapped, 1 / 2.4) - 0.055;
  return Math.round(clamp01(s) * 255);
}

// Software Z-buffer PBR rasterizer matching PlaygroundStudio 3-point lights
interface RenderCam {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fovDeg: number;
}

function renderMeshesToPanel(
  meshes: THREE.Mesh[],
  panelW: number,
  panelH: number,
  camSpec: RenderCam,
  drawWireframe = false
): Uint8Array {
  const out = new Uint8Array(panelW * panelH * 4);
  const zbuf = new Float32Array(panelW * panelH);
  zbuf.fill(Infinity);

  // Studio background #e6dfd7
  for (let i = 0; i < panelW * panelH; i++) {
    out[i * 4] = 0xe6;
    out[i * 4 + 1] = 0xdf;
    out[i * 4 + 2] = 0xd7;
    out[i * 4 + 3] = 255;
  }

  const cam = new THREE.PerspectiveCamera(camSpec.fovDeg, panelW / panelH, 0.05, 40);
  cam.position.copy(camSpec.pos);
  cam.lookAt(camSpec.target);
  cam.updateMatrixWorld(true);
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

  // Calibrated PlaygroundStudio lights
  const keyDir = new THREE.Vector3(2.1, 3.6, 2.9).normalize();
  const fillDir = new THREE.Vector3(-2.4, 1.8, 2.1).normalize();
  const rimDir = new THREE.Vector3(-0.6, 2.5, -2.6).normalize();

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const p0 = new THREE.Vector4();
  const p1 = new THREE.Vector4();
  const p2 = new THREE.Vector4();

  const edgeFn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (cx - ax) * (by - ay) - (cy - ay) * (bx - ax);

  const wireEdges: Array<[number, number, number, number, number, number]> = [];

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const idx = geo.getIndex();
    if (!pos || !norm || !idx) continue;

    const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
    const mapTex = mat?.map as THREE.DataTexture | undefined;
    const texData = mapTex?.image?.data as Uint8Array | Uint8ClampedArray | undefined;
    const texW = (mapTex?.image?.width as number) ?? 0;
    const texH = (mapTex?.image?.height as number) ?? 0;
    const isSkinMesh = mesh.name.toLowerCase().includes('body');

    const triCount = idx.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx.getX(t * 3);
      const i1 = idx.getX(t * 3 + 1);
      const i2 = idx.getX(t * 3 + 2);

      v0.set(pos.getX(i0), pos.getY(i0), pos.getZ(i0));
      v1.set(pos.getX(i1), pos.getY(i1), pos.getZ(i1));
      v2.set(pos.getX(i2), pos.getY(i2), pos.getZ(i2));

      p0.set(v0.x, v0.y, v0.z, 1).applyMatrix4(vp);
      p1.set(v1.x, v1.y, v1.z, 1).applyMatrix4(vp);
      p2.set(v2.x, v2.y, v2.z, 1).applyMatrix4(vp);
      if (p0.w <= 0.01 || p1.w <= 0.01 || p2.w <= 0.01) continue;

      const sx0 = ((p0.x / p0.w) * 0.5 + 0.5) * panelW;
      const sy0 = (0.5 - (p0.y / p0.w) * 0.5) * panelH;
      const sz0 = p0.z / p0.w;

      const sx1 = ((p1.x / p1.w) * 0.5 + 0.5) * panelW;
      const sy1 = (0.5 - (p1.y / p1.w) * 0.5) * panelH;
      const sz1 = p1.z / p1.w;

      const sx2 = ((p2.x / p2.w) * 0.5 + 0.5) * panelW;
      const sy2 = (0.5 - (p2.y / p2.w) * 0.5) * panelH;
      const sz2 = p2.z / p2.w;

      const area = edgeFn(sx0, sy0, sx1, sy1, sx2, sy2);
      if (Math.abs(area) < 1e-4) continue;
      if (drawWireframe) {
        wireEdges.push(
          [sx0, sy0, sz0, sx1, sy1, sz1],
          [sx1, sy1, sz1, sx2, sy2, sz2],
          [sx2, sy2, sz2, sx0, sy0, sz0]
        );
      }
      const invArea = 1 / area;

      const minX = Math.max(0, Math.floor(Math.min(sx0, sx1, sx2)));
      const maxX = Math.min(panelW - 1, Math.ceil(Math.max(sx0, sx1, sx2)));
      const minY = Math.max(0, Math.floor(Math.min(sy0, sy1, sy2)));
      const maxY = Math.min(panelH - 1, Math.ceil(Math.max(sy0, sy1, sy2)));

      const n0x = norm.getX(i0), n0y = norm.getY(i0), n0z = norm.getZ(i0);
      const n1x = norm.getX(i1), n1y = norm.getY(i1), n1z = norm.getZ(i1);
      const n2x = norm.getX(i2), n2y = norm.getY(i2), n2z = norm.getZ(i2);

      const u0 = uvAttr ? uvAttr.getX(i0) : 0, vv0 = uvAttr ? uvAttr.getY(i0) : 0;
      const u1 = uvAttr ? uvAttr.getX(i1) : 0, vv1 = uvAttr ? uvAttr.getY(i1) : 0;
      const u2 = uvAttr ? uvAttr.getX(i2) : 0, vv2 = uvAttr ? uvAttr.getY(i2) : 0;

      const c0r = col ? col.getX(i0) : 1, c0g = col ? col.getY(i0) : 1, c0b = col ? col.getZ(i0) : 1;
      const c1r = col ? col.getX(i1) : 1, c1g = col ? col.getY(i1) : 1, c1b = col ? col.getZ(i1) : 1;
      const c2r = col ? col.getX(i2) : 1, c2g = col ? col.getY(i2) : 1, c2b = col ? col.getZ(i2) : 1;

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const cx = px + 0.5;
          const cy = py + 0.5;
          const w0 = edgeFn(sx1, sy1, sx2, sy2, cx, cy) * invArea;
          const w1 = edgeFn(sx2, sy2, sx0, sy0, cx, cy) * invArea;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;

          const z = w0 * sz0 + w1 * sz1 + w2 * sz2;
          const pIdx = py * panelW + px;
          if (z >= zbuf[pIdx]) continue;
          zbuf[pIdx] = z;

          let nx = w0 * n0x + w1 * n1x + w2 * n2x;
          let ny = w0 * n0y + w1 * n1y + w2 * n2y;
          let nz = w0 * n0z + w1 * n1z + w2 * n2z;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          nx /= nLen; ny /= nLen; nz /= nLen;
          if (area < 0) { nx = -nx; ny = -ny; nz = -nz; }

          let ar = w0 * c0r + w1 * c1r + w2 * c2r;
          let ag = w0 * c0g + w1 * c1g + w2 * c2g;
          let ab = w0 * c0b + w1 * c1b + w2 * c2b;

          if (texData && texW > 0 && texH > 0) {
            const u = clamp(w0 * u0 + w1 * u1 + w2 * u2, 0, 1) * (texW - 1);
            const v = clamp(w0 * vv0 + w1 * vv1 + w2 * vv2, 0, 1) * (texH - 1);
            const x0i = Math.floor(u), y0i = Math.floor(v);
            const x1i = Math.min(texW - 1, x0i + 1), y1i = Math.min(texH - 1, y0i + 1);
            const fx = u - x0i, fy = v - y0i;
            const i00 = (y0i * texW + x0i) * 4;
            const i10 = (y0i * texW + x1i) * 4;
            const i01 = (y1i * texW + x0i) * 4;
            const i11 = (y1i * texW + x1i) * 4;
            const sr = ((texData[i00] * (1 - fx) + texData[i10] * fx) * (1 - fy) + (texData[i01] * (1 - fx) + texData[i11] * fx) * fy) / 255;
            const sg = ((texData[i00 + 1] * (1 - fx) + texData[i10 + 1] * fx) * (1 - fy) + (texData[i01 + 1] * (1 - fx) + texData[i11 + 1] * fx) * fy) / 255;
            const sb = ((texData[i00 + 2] * (1 - fx) + texData[i10 + 2] * fx) * (1 - fy) + (texData[i01 + 2] * (1 - fx) + texData[i11 + 2] * fx) * fy) / 255;
            ar *= sr <= 0.04045 ? sr / 12.92 : Math.pow((sr + 0.055) / 1.055, 2.4);
            ag *= sg <= 0.04045 ? sg / 12.92 : Math.pow((sg + 0.055) / 1.055, 2.4);
            ab *= sb <= 0.04045 ? sb / 12.92 : Math.pow((sb + 0.055) / 1.055, 2.4);
          }

          // Physical diffuse + soft SSS skin wrap + Hemisphere + Rim light
          const ndKey = Math.max(0, nx * keyDir.x + ny * keyDir.y + nz * keyDir.z);
          const ndFill = Math.max(0, nx * fillDir.x + ny * fillDir.y + nz * fillDir.z);
          const ndRim = Math.max(0, nx * rimDir.x + ny * rimDir.y + nz * rimDir.z);
          const hemiT = ny * 0.5 + 0.5;

          const ambR = (0.42 * (0.82 * hemiT + 0.66 * (1 - hemiT)) + 0.28 * 0.68);
          const ambG = (0.42 * (0.80 * hemiT + 0.62 * (1 - hemiT)) + 0.28 * 0.66);
          const ambB = (0.42 * (0.78 * hemiT + 0.58 * (1 - hemiT)) + 0.28 * 0.64);

          const sssBoostR = isSkinMesh ? 0.075 : 0;
          const sssBoostG = isSkinMesh ? 0.044 : 0;
          const sssBoostB = isSkinMesh ? 0.035 : 0;

          const irrR = ambR + ndKey * 0.72 + ndFill * 0.24 + ndRim * 0.22 + sssBoostR;
          const irrG = ambG + ndKey * 0.70 + ndFill * 0.22 + ndRim * 0.20 + sssBoostG;
          const irrB = ambB + ndKey * 0.68 + ndFill * 0.20 + ndRim * 0.18 + sssBoostB;

          out[pIdx * 4] = linearToSrgbByte(ar * irrR);
          out[pIdx * 4 + 1] = linearToSrgbByte(ag * irrG);
          out[pIdx * 4 + 2] = linearToSrgbByte(ab * irrB);
          out[pIdx * 4 + 3] = 255;
        }
      }
    }
  }

  if (drawWireframe) {
    const drawLine = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      if (steps > 400) return;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = Math.round(x0 + (x1 - x0) * t);
        const py = Math.round(y0 + (y1 - y0) * t);
        const pz = z0 + (z1 - z0) * t;
        if (px < 0 || px >= panelW || py < 0 || py >= panelH) continue;
        const pIdx = py * panelW + px;
        if (pz > zbuf[pIdx] + 0.0018) continue;
        const p4 = pIdx * 4;
        out[p4] = Math.round(out[p4] * 0.62 + 34 * 0.38);
        out[p4 + 1] = Math.round(out[p4 + 1] * 0.62 + 40 * 0.38);
        out[p4 + 2] = Math.round(out[p4 + 2] * 0.62 + 48 * 0.38);
      }
    };
    for (const [x0, y0, z0, x1, y1, z1] of wireEdges) drawLine(x0, y0, z0, x1, y1, z1);
  }

  return out;
}

function drawCrosshair(buf: Uint8Array, w: number, h: number, x: number, y: number, r: number, g: number, b: number, rad = 4) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  for (let d = -rad; d <= rad; d++) {
    for (const [px, py] of [[ix + d, iy], [ix, iy + d]]) {
      if (px < 0 || px >= w || py < 0 || py >= h) continue;
      const p4 = (py * w + px) * 4;
      buf[p4] = r; buf[p4 + 1] = g; buf[p4 + 2] = b; buf[p4 + 3] = 255;
    }
  }
}

function stitchPanels(panels: Array<{ w: number; h: number; rgba: Uint8Array }>, gap = 12): { w: number; h: number; rgba: Uint8Array } {
  const totalW = panels.reduce((acc, p) => acc + p.w, 0) + gap * (panels.length + 1);
  const maxH = Math.max(...panels.map((p) => p.h)) + gap * 2;
  const out = new Uint8Array(totalW * maxH * 4);
  for (let i = 0; i < totalW * maxH; i++) {
    out[i * 4] = 0x26; out[i * 4 + 1] = 0x22; out[i * 4 + 2] = 0x1f; out[i * 4 + 3] = 255;
  }
  let ox = gap;
  for (const p of panels) {
    for (let y = 0; y < p.h; y++) {
      const dstRow = ((y + gap) * totalW + ox) * 4;
      const srcRow = (y * p.w) * 4;
      out.set(p.rgba.subarray(srcRow, srcRow + p.w * 4), dstRow);
    }
    ox += p.w + gap;
  }
  return { w: totalW, h: maxH, rgba: out };
}

async function main() {
  mkdirSync('docs/assets', { recursive: true });
  const { w, h, rgba } = loadResizedRgba(IMAGE_PATH, 640);
  console.log(`[1] Loaded real front image: ${w}x${h}`);

  const capture = analyzeFrontRgbaForTest(w, h, rgba, IMAGE_PATH);
  const front = capture.views.front;
  const gd = capture.geometryData;
  const lm = gd.landmarks;

  // Quantitative DoG & Depth vs EDT conflict audit
  let fgCount = 0, skinBodyCount = 0, hairCount = 0, topCount = 0, bottomCount = 0, faceCount = 0;
  let skinDepthSum = 0, skinEdtSum = 0, skinPx = 0;
  let hairDepthSum = 0, hairEdtSum = 0, hairPx = 0;
  let topDepthSum = 0, topEdtSum = 0, topPx = 0;
  let shortsDepthSum = 0, shortsEdtSum = 0, shortsPx = 0;
  let dogHighPx = 0, dogSum = 0;

  for (let i = 0; i < w * h; i++) {
    if (front.isBg[i]) continue;
    fgCount++;
    const dVal = gd.depthField?.[i] ?? 0;
    const eVal = gd.edtField?.[i] ?? 0;
    const dogVal = gd.dogField?.[i] ?? 0;
    dogSum += dogVal;
    if (dogVal > 0.25) dogHighPx++;

    if (gd.skinBodyMask?.[i]) skinBodyCount++;
    if (gd.faceMask[i]) faceCount++;
    if (gd.hairMask?.[i]) {
      hairCount++;
      hairDepthSum += dVal; hairEdtSum += eVal; hairPx++;
    }
    if (gd.topMask[i]) {
      topCount++;
      topDepthSum += dVal; topEdtSum += eVal; topPx++;
    }
    if (gd.bottomMask[i]) {
      bottomCount++;
      shortsDepthSum += dVal; shortsEdtSum += eVal; shortsPx++;
    }
    if (gd.faceMask[i] && !gd.hairMask?.[i]) {
      skinDepthSum += dVal; skinEdtSum += eVal; skinPx++;
    }
  }

  console.log(`[2] Segmentation counts: FG=${fgCount} | SkinBody=${skinBodyCount} | Face=${faceCount} | Hair=${hairCount} | Top=${topCount} | Shorts=${bottomCount}`);
  console.log(`[3] Palette:`, capture.palette);
  console.log(`[4] DoG stats: mean=${(dogSum / Math.max(1, fgCount)).toFixed(3)} | high-edge pixels (>0.25)=${((dogHighPx / Math.max(1, fgCount)) * 100).toFixed(1)}%`);
  console.log(`[5] Depth vs Pure EDT comparison (higher = closer to camera):`);
  console.log(`    Bare Face Skin : rawDepth=${(skinDepthSum / Math.max(1, skinPx)).toFixed(3)} | pureEDT=${(skinEdtSum / Math.max(1, skinPx)).toFixed(3)}`);
  console.log(`    Dark Hair      : rawDepth=${(hairDepthSum / Math.max(1, hairPx)).toFixed(3)} | pureEDT=${(hairEdtSum / Math.max(1, hairPx)).toFixed(3)}`);
  console.log(`    Blue Top       : rawDepth=${(topDepthSum / Math.max(1, topPx)).toFixed(3)} | pureEDT=${(topEdtSum / Math.max(1, topPx)).toFixed(3)}`);
  console.log(`    Dark Shorts    : rawDepth=${(shortsDepthSum / Math.max(1, shortsPx)).toFixed(3)} | pureEDT=${(shortsEdtSum / Math.max(1, shortsPx)).toFixed(3)}`);
  console.log(`[6] Landmarks (norm Y): crown=${lm.crownY.toFixed(3)}, eyeL=(${lm.eyeL[0].toFixed(3)},${lm.eyeL[1].toFixed(3)}), eyeR=(${lm.eyeR[0].toFixed(3)},${lm.eyeR[1].toFixed(3)}), nose=${lm.noseTip[1].toFixed(3)}, mouth=${lm.mouthCenter[1].toFixed(3)}, chin=${lm.chinY.toFixed(3)}, bust=${lm.bustY.toFixed(3)}, waist=${lm.waistY.toFixed(3)}, crotch=${lm.crotchY.toFixed(3)}`);

  // Build Panel Sheet 1: Matte | DoG | Raw Depth vs EDT | Separated Cutouts + Landmarks
  const pMatte = new Uint8Array(w * h * 4);
  const pDog = new Uint8Array(w * h * 4);
  const pDepthVsEdt = new Uint8Array(w * h * 4);
  const pCutouts = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const i4 = i * 4;
      const bg = front.isBg[i] === 1;

      // Panel 1: Matte
      if (bg) {
        pMatte[i4] = 28; pMatte[i4 + 1] = 26; pMatte[i4 + 2] = 24; pMatte[i4 + 3] = 255;
      } else {
        pMatte[i4] = rgba[i4]; pMatte[i4 + 1] = rgba[i4 + 1]; pMatte[i4 + 2] = rgba[i4 + 2]; pMatte[i4 + 3] = 255;
      }

      // Panel 2: DoG
      const dog = gd.dogField?.[i] ?? 0;
      const dv = bg ? 245 : Math.round(clamp(250 - dog * 235, 12, 250));
      pDog[i4] = dv; pDog[i4 + 1] = dv; pDog[i4 + 2] = dv; pDog[i4 + 3] = 255;

      // Panel 3: Left half = raw Depth (luminance-biased), Right half = pure EDT (clean geometric)
      const val = x < w / 2 ? (gd.depthField?.[i] ?? 0) : (gd.edtField?.[i] ?? 0);
      if (bg) {
        pDepthVsEdt[i4] = 18; pDepthVsEdt[i4 + 1] = 14; pDepthVsEdt[i4 + 2] = 30; pDepthVsEdt[i4 + 3] = 255;
      } else if (Math.abs(x - Math.floor(w / 2)) <= 1) {
        pDepthVsEdt[i4] = 255; pDepthVsEdt[i4 + 1] = 255; pDepthVsEdt[i4 + 2] = 255; pDepthVsEdt[i4 + 3] = 255;
      } else {
        pDepthVsEdt[i4] = Math.round(clamp(val * 255, 0, 255));
        pDepthVsEdt[i4 + 1] = Math.round(clamp(Math.pow(val, 1.3) * 210, 0, 255));
        pDepthVsEdt[i4 + 2] = Math.round(clamp((1 - val) * 190 + 45, 0, 255));
        pDepthVsEdt[i4 + 3] = 255;
      }

      // Panel 4: Separated Cutouts (Peach = SkinBody, Purple = Hair, Blue = Top, Teal = Shorts)
      if (gd.hairMask?.[i]) {
        pCutouts[i4] = 112; pCutouts[i4 + 1] = 86; pCutouts[i4 + 2] = 175; pCutouts[i4 + 3] = 255;
      } else if (gd.topMask[i]) {
        pCutouts[i4] = 48; pCutouts[i4 + 1] = 104; pCutouts[i4 + 2] = 212; pCutouts[i4 + 3] = 255;
      } else if (gd.bottomMask[i]) {
        pCutouts[i4] = 44; pCutouts[i4 + 1] = 136; pCutouts[i4 + 2] = 148; pCutouts[i4 + 3] = 255;
      } else if (gd.skinBodyMask?.[i]) {
        pCutouts[i4] = 242; pCutouts[i4 + 1] = 198; pCutouts[i4 + 2] = 166; pCutouts[i4 + 3] = 255;
      } else {
        pCutouts[i4] = 30; pCutouts[i4 + 1] = 28; pCutouts[i4 + 2] = 26; pCutouts[i4 + 3] = 255;
      }
    }
  }

  // Draw landmarks on cutout panel
  drawCrosshair(pCutouts, w, h, lm.eyeL[0] * w, lm.eyeL[1] * h, 255, 40, 40, 5);
  drawCrosshair(pCutouts, w, h, lm.eyeR[0] * w, lm.eyeR[1] * h, 255, 40, 40, 5);
  drawCrosshair(pCutouts, w, h, lm.noseTip[0] * w, lm.noseTip[1] * h, 40, 255, 80, 4);
  drawCrosshair(pCutouts, w, h, lm.mouthCenter[0] * w, lm.mouthCenter[1] * h, 255, 230, 40, 4);
  drawCrosshair(pCutouts, w, h, lm.centerX * w, lm.chinY * h, 255, 255, 255, 4);

  const sheet1 = stitchPanels([
    { w, h, rgba: pMatte },
    { w, h, rgba: pDog },
    { w, h, rgba: pDepthVsEdt },
    { w, h, rgba: pCutouts },
  ]);
  writeFileSync('docs/assets/07_capture_dog_depth_separation.png', encodePng(sheet1.w, sheet1.h, sheet1.rgba));
  console.log(`[7] Wrote docs/assets/07_capture_dog_depth_separation.png (${sheet1.w}x${sheet1.h})`);

  // Build ACTUAL Playground 3D Character via buildReferenceProceduralCharacter
  const built = await buildReferenceProceduralCharacter(TEST_DNA, capture);
  console.log(`[8] Built 3D Pencil meshes: totalTris=${built.stats.totalTriangles} | bodyVerts=${built.stats.bodyVertices} | bodyTris=${built.stats.bodyTriangles} | bones=${built.stats.boneCount}`);
  const collectMeshes = (root: THREE.Object3D): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    });
    return out;
  };

  const bodyOnlyMeshes = collectMeshes(built.bodyMesh);
  const allMeshes = collectMeshes(built.rootGroup);
  for (const m of allMeshes) {
    const pos = m.geometry.getAttribute('position');
    const idx = m.geometry.getIndex();
    console.log(`    Mesh ${m.name}: verts=${pos?.count ?? 0}, tris=${(idx?.count ?? 0) / 3}`);
  }

  const th = built.landmarks.totalHeight;
  const headY = built.landmarks.headCenterY;
  const PW = 320, PH = 440;

  // 1-4: Full Dressed 360° Caminho B High-Res UV + Soft SSS Views (Front, Face Zoom, 3/4, Back 180°)
  const rFullFront = renderMeshesToPanel(allMeshes, PW, PH, {
    pos: new THREE.Vector3(0, th * 0.50, 3.35),
    target: new THREE.Vector3(0, th * 0.50, 0),
    fovDeg: 34,
  }, false);
  const rFaceZoom = renderMeshesToPanel(allMeshes, PW, PH, {
    pos: new THREE.Vector3(0, headY - 0.06, 0.92),
    target: new THREE.Vector3(0, headY - 0.06, 0.04),
    fovDeg: 34,
  }, false);
  const rThreeQuarter = renderMeshesToPanel(allMeshes, PW, PH, {
    pos: new THREE.Vector3(1.85, th * 0.54, 2.55),
    target: new THREE.Vector3(0, th * 0.50, 0.0),
    fovDeg: 34,
  }, false);
  const rBackFull = renderMeshesToPanel(allMeshes, PW, PH, {
    pos: new THREE.Vector3(0, th * 0.50, -3.35),
    target: new THREE.Vector3(0, th * 0.50, 0),
    fovDeg: 34,
  }, false);

  // 5-7: Bare Body 360° (Front 3/4 UV+SSS, Bare Face 3/4 + Wireframe Check, Bare Back 180°)
  const rMoldFront34 = renderMeshesToPanel(bodyOnlyMeshes, PW, PH, {
    pos: new THREE.Vector3(0.85, th * 0.56, 2.95),
    target: new THREE.Vector3(0, th * 0.52, 0),
    fovDeg: 34,
  }, false);
  const rMoldFaceZoom = renderMeshesToPanel(bodyOnlyMeshes, PW, PH, {
    pos: new THREE.Vector3(0.32, headY - 0.01, 0.72),
    target: new THREE.Vector3(0, headY - 0.02, 0.02),
    fovDeg: 34,
  }, true);
  const rMoldBack = renderMeshesToPanel(bodyOnlyMeshes, PW, PH, {
    pos: new THREE.Vector3(-0.75, th * 0.54, -3.05),
    target: new THREE.Vector3(0, th * 0.50, 0),
    fovDeg: 34,
  }, false);

  const sheet2 = stitchPanels([
    { w: PW, h: PH, rgba: rFullFront },
    { w: PW, h: PH, rgba: rFaceZoom },
    { w: PW, h: PH, rgba: rThreeQuarter },
    { w: PW, h: PH, rgba: rBackFull },
    { w: PW, h: PH, rgba: rMoldFront34 },
    { w: PW, h: PH, rgba: rMoldFaceZoom },
    { w: PW, h: PH, rgba: rMoldBack },
  ]);
  writeFileSync('docs/assets/09_adaptable_mold_360.png', encodePng(sheet2.w, sheet2.h, sheet2.rgba));
  console.log(`[9] Wrote docs/assets/09_adaptable_mold_360.png (${sheet2.w}x${sheet2.h})`);
  built.dispose();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
