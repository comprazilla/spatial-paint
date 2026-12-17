/**
 * Pre-bakes Sora Índigo's exact 3D wardrobe & hair layers (top, shorts, hair cap/fringe/bob)
 * with pixel-exact RGB sampled from the two official Sora reference sheets via ffmpeg,
 * writing a compact single binary `public/assets/experiments/sora-layers.bin` (~2.2 MB).
 *
 * Binary layout:
 *  - uint32 LE: headerByteLen
 *  - UTF-8 JSON: { unit, floor, parts: [{ slot, zone, vertCount, indexCount }] }
 *  - 4-byte aligned padding
 *  - For each part:
 *      Float32Array(vertCount * 3)  (meters, Y-up)
 *      Uint8Array(vertCount * 3)    (sRGB 0..255)
 *      (padded to 2-byte boundary)
 *      Uint16Array(indexCount)      (triangle indices; all parts < 65535 verts)
 *      (padded to 4-byte boundary)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { build as buildHair } from '../space-painted-2.5.3d/experiments/sora-final/hair.js';
import { build as buildShorts } from '../space-painted-2.5.3d/experiments/sora-final/shorts.js';
import { build as buildTop } from '../space-painted-2.5.3d/experiments/sora-final/top.js';

const ROOT = process.cwd();
const SORA_UNIT = 1.68 / 708;
const SORA_FLOOR = 753;

function decodeImageSampler(imgPath) {
  const probe = execFileSync('identify', ['-format', '%w %h', imgPath], { encoding: 'utf8' }).trim();
  const [width, height] = probe.split(/\s+/).map(Number);
  if (!width || !height) throw new Error(`Failed to read dimensions for ${imgPath}`);
  const rgb = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', imgPath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: width * height * 3 + 1024 * 1024 }
  );
  if (rgb.length !== width * height * 3) {
    throw new Error(`Unexpected RGB buffer size for ${imgPath}: ${rgb.length} vs ${width * height * 3}`);
  }
  return (x, y) => {
    const cx = THREE.MathUtils.clamp(Math.round(x), 0, width - 1);
    const cy = THREE.MathUtils.clamp(Math.round(y), 0, height - 1);
    const i = 3 * (cy * width + cx);
    return [rgb[i], rgb[i + 1], rgb[i + 2]];
  };
}

function curve(points, t, closed = false) {
  const n = points.length;
  const u = THREE.MathUtils.clamp(t, 0, 1) * (closed ? n : n - 1);
  const k = Math.floor(u);
  const s = u - k;
  const at = (i) => points[closed ? (i + n) % n : THREE.MathUtils.clamp(i, 0, n - 1)];
  return [0, 1].map((j) => {
    const a = at(k - 1)[j];
    const b = at(k)[j];
    const c = at(k + 1)[j];
    const d = at(k + 2)[j];
    return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));
  });
}

const rails = JSON.parse(
  fs.readFileSync(path.resolve(ROOT, 'space-painted-2.5.3d/experiments/sora-final/rails.json'), 'utf8')
);

function section(tag, y) {
  const { start, rows } = rails[tag];
  const p = THREE.MathUtils.clamp(y - start, 0, rows.length - 1);
  const a = Math.floor(p);
  const b = Math.min(a + 1, rows.length - 1);
  return rows[a].map((pair, i) => pair.map((v, j) => THREE.MathUtils.lerp(v, rows[b][i][j], p - a)));
}

const bodySample = decodeImageSampler(
  path.resolve(ROOT, 'src/assets/images/sora_datasheet_3views_1797003051879.jpg')
);
const hairSample = decodeImageSampler(
  path.resolve(ROOT, 'src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg')
);

const parts = [];
function add(slot, zone, xyz, rgb, indices) {
  const vertCount = xyz.length / 3;
  if (vertCount > 65535) throw new Error(`Part ${slot}/${zone} exceeds uint16 vertex limit: ${vertCount}`);
  const rest = Float32Array.from(xyz, (v, i) => SORA_UNIT * (i % 3 === 1 ? SORA_FLOOR - v : v));
  const colors = new Uint8Array(new Uint8ClampedArray(rgb).buffer);
  const idx = Uint16Array.from(indices);
  parts.push({ slot, zone, vertCount, indexCount: idx.length, rest, colors, idx });
}

buildTop({ section, curve, add, sample: bodySample });
buildShorts({ section, curve, add, sample: bodySample });
buildHair({ section, curve, add, sample: hairSample });

const headerJson = Buffer.from(
  JSON.stringify({
    unit: SORA_UNIT,
    floor: SORA_FLOOR,
    parts: parts.map(({ slot, zone, vertCount, indexCount }) => ({ slot, zone, vertCount, indexCount })),
  }),
  'utf8'
);

const chunks = [];
let totalLen = 0;
const pushBuf = (buf) => {
  chunks.push(buf);
  totalLen += buf.byteLength;
};
const padTo = (align) => {
  const rem = totalLen % align;
  if (rem) pushBuf(Buffer.alloc(align - rem));
};

const lenBuf = Buffer.alloc(4);
lenBuf.writeUInt32LE(headerJson.byteLength, 0);
pushBuf(lenBuf);
pushBuf(headerJson);
padTo(4);

for (const p of parts) {
  pushBuf(Buffer.from(p.rest.buffer, p.rest.byteOffset, p.rest.byteLength));
  pushBuf(Buffer.from(p.colors.buffer, p.colors.byteOffset, p.colors.byteLength));
  padTo(2);
  pushBuf(Buffer.from(p.idx.buffer, p.idx.byteOffset, p.idx.byteLength));
  padTo(4);
}

const outPath = path.resolve(ROOT, 'public/assets/experiments/sora-layers.bin');
fs.writeFileSync(outPath, Buffer.concat(chunks));
console.log(
  `Baked Sora Índigo layers -> ${outPath} (${(totalLen / 1024 / 1024).toFixed(2)} MB):`,
  parts.map((p) => `${p.slot}/${p.zone}(${p.vertCount}v)`).join(', ')
);
