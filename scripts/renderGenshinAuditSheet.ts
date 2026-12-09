import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  buildGenshinCurvedFlowFront3D,
  evaluateDeformedVertex3D,
  getViewModeColor,
  type Genshin3DArticulationPose,
} from '../src/engine/genshinCurvedFlowFront3D';

/**
 * 6-Panel Software Z-Buffer Rasterizer for Genshin Casual Anime 3D Character
 * Produces a high-resolution 1500x1000 PNG to visually verify all angles:
 * 1. Frente (0°)
 * 2. Fatia de 8 (45°)
 * 3. Lateral Esquerda (90°)
 * 4. Costas (180°)
 * 5. Close-up Rosto / Olhos Follow-Me
 * 6. Close-up Mãos 5 Dedos / Pés
 */

interface CameraView {
  title: string;
  yawDeg: number;
  pitchDeg: number;
  camTarget: [number, number, number];
  zoom: number;
}

const VIEWS: CameraView[] = [
  { title: 'Frente 0° (Chinelo à Cabeça)', yawDeg: 180, pitchDeg: 0, camTarget: [0, -500, 0], zoom: 0.31 },
  { title: 'Perspectiva 3/4 (45°)', yawDeg: 225, pitchDeg: 2, camTarget: [0, -500, 0], zoom: 0.31 },
  { title: 'Perfil Lateral 90°', yawDeg: 270, pitchDeg: 0, camTarget: [0, -500, 0], zoom: 0.31 },
  { title: 'Costas 180° (Cabelo 360°)', yawDeg: 0, pitchDeg: 0, camTarget: [0, -500, 0], zoom: 0.31 },
  { title: 'Zoom Rosto 3D & Olhos Esmeralda', yawDeg: 180, pitchDeg: 0, camTarget: [0, 50, 10], zoom: 2.2 },
  { title: 'Zoom Mão 5 Dedos & Manicure', yawDeg: 180, pitchDeg: 0, camTarget: [-440, 85, 0], zoom: 1.8 },
  { title: 'Zoom Chinelos Flip-Flop & Pés', yawDeg: 195, pitchDeg: -15, camTarget: [0, -1180, 20], zoom: 2.2 },
  { title: 'Zoom Shorts Jeans & Cropped', yawDeg: 195, pitchDeg: 4, camTarget: [0, -380, 0], zoom: 0.88 },
];

const PANEL_W = 500;
const PANEL_H = 500;
const COLS = 4;
const ROWS = 2;
const TOTAL_W = PANEL_W * COLS;
const TOTAL_H = PANEL_H * ROWS;

function createBuffer(w: number, h: number) {
  return {
    w,
    h,
    rgb: new Uint8Array(w * h * 3),
    z: new Float32Array(w * h),
  };
}

function clearBuffer(buf: ReturnType<typeof createBuffer>, bgR = 15, bgG = 23, bgB = 42) {
  const { rgb, z, w, h } = buf;
  z.fill(Infinity);
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = bgR;
    rgb[i * 3 + 1] = bgG;
    rgb[i * 3 + 2] = bgB;
  }
}

function projectVertex(
  vx: number,
  vy: number,
  vz: number,
  yawRad: number,
  pitchRad: number,
  target: [number, number, number],
  zoom: number,
  halfW: number,
  halfH: number
): [number, number, number] {
  // Translate relative to target
  let x = vx - target[0];
  let y = vy - target[1];
  let z = vz - target[2];

  // Rotate Yaw (around Y)
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;

  // Rotate Pitch (around X)
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const y2 = y * cosP - z1 * sinP;
  const z2 = y * sinP + z1 * cosP;

  // Orthographic / subtle perspective projection
  const camDist = 1200;
  const pFactor = 1 / Math.max(0.2, 1 - z2 / camDist);
  const px = halfW + x1 * zoom * pFactor;
  const py = halfH - y2 * zoom * pFactor; // Invert Y for screen
  const pz = z2;

  return [px, py, pz];
}

function rasterizeTriangle(
  buf: ReturnType<typeof createBuffer>,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  col: [number, number, number],
  offX: number,
  offY: number
) {
  const minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
  const maxX = Math.min(PANEL_W - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
  const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
  const maxY = Math.min(PANEL_H - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));

  if (minX > maxX || minY > maxY) return;

  const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
  if (Math.abs(area) < 1e-5) return;
  const invArea = 1 / area;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = ((p1[0] - x) * (p2[1] - y) - (p1[1] - y) * (p2[0] - x)) * invArea;
      const w1 = ((p2[0] - x) * (p0[1] - y) - (p2[1] - y) * (p0[0] - x)) * invArea;
      const w2 = 1 - w0 - w1;

      if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
        const depth = w0 * p0[2] + w1 * p1[2] + w2 * p2[2];
        const screenX = offX + x;
        const screenY = offY + y;
        const idx = screenY * TOTAL_W + screenX;

        // Front-to-back: smaller Z is in front
        if (depth < buf.z[idx]) {
          buf.z[idx] = depth;
          buf.rgb[idx * 3] = Math.min(255, Math.max(0, Math.round(col[0] * 255)));
          buf.rgb[idx * 3 + 1] = Math.min(255, Math.max(0, Math.round(col[1] * 255)));
          buf.rgb[idx * 3 + 2] = Math.min(255, Math.max(0, Math.round(col[2] * 255)));
        }
      }
    }
  }
}

function writePng(filename: string, w: number, h: number, rgb: Uint8Array) {
  const lineSize = w * 3 + 1;
  const raw = Buffer.alloc(lineSize * h);
  for (let y = 0; y < h; y++) {
    const rowStart = y * lineSize;
    raw[rowStart] = 0; // Filter: None
    const srcStart = y * w * 3;
    for (let x = 0; x < w * 3; x++) {
      raw[rowStart + 1 + x] = rgb[srcStart + x];
    }
  }

  const compressed = zlib.deflateSync(raw);

  const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function makeChunk(type: string, data: Buffer): Buffer {
    const len = data.length;
    const buf = Buffer.alloc(12 + len);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + len; i++) {
      let c = buf[i];
      for (let k = 0; k < 8; k++) {
        if ((crc ^ c) & 1) {
          crc = 0xedb88320 ^ (crc >>> 1);
        } else {
          crc = crc >>> 1;
        }
        c >>>= 1;
      }
    }
    buf.writeInt32BE((crc ^ 0xffffffff) | 0, 8 + len);
    return buf;
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 2; // ColorType: TrueColor RGB
  ihdr[10] = 0; // Compression
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // Interlace

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  const finalPng = Buffer.concat([pngHeader, ihdrChunk, idatChunk, iendChunk]);
  fs.writeFileSync(filename, finalPng);
}

async function run() {
  console.log('Construindo modelo Anime Casual 3D Procedural...');
  const model = buildGenshinCurvedFlowFront3D('blue_genshin');
  console.log(`Modelo gerado: ${model.triangles.length} triângulos.`);

  const pose: Genshin3DArticulationPose = {
    mouthOpen: 0,
    smile: 0.35,
    blink: 0,
    fingerCurl: 0.05,
    thumbPose: 0,
    armRaise: 0,
    eyeLookX: 0,
    eyeLookY: 0,
  };

  const buffer = createBuffer(TOTAL_W, TOTAL_H);
  clearBuffer(buffer, 16, 24, 38);

  // Key light dir
  const keyLight = [0.35, 0.72, 0.60];
  const keyLen = Math.hypot(keyLight[0], keyLight[1], keyLight[2]);
  const kx = keyLight[0] / keyLen;
  const ky = keyLight[1] / keyLen;
  const kz = keyLight[2] / keyLen;

  for (let vIdx = 0; vIdx < VIEWS.length; vIdx++) {
    const v = VIEWS[vIdx];
    const colIdx = vIdx % COLS;
    const rowIdx = Math.floor(vIdx / COLS);
    const offX = colIdx * PANEL_W;
    const offY = rowIdx * PANEL_H;
    const yawRad = (v.yawDeg * Math.PI) / 180;
    const pitchRad = (v.pitchDeg * Math.PI) / 180;

    console.log(`Rasterizando vista ${vIdx + 1}/${VIEWS.length}: ${v.title}...`);

    for (let tIdx = 0; tIdx < model.triangles.length; tIdx++) {
      const tr = model.triangles[tIdx];
      if (tr.isSideHairCutout) continue; // Skip floating reference side hair

      const pa = evaluateDeformedVertex3D(tr.a, pose);
      const pb = evaluateDeformedVertex3D(tr.b, pose);
      const pc = evaluateDeformedVertex3D(tr.c, pose);

      // Normal
      const e1x = pb[0] - pa[0], e1y = pb[1] - pa[1], e1z = pb[2] - pa[2];
      const e2x = pc[0] - pa[0], e2y = pc[1] - pa[1], e2z = pc[2] - pa[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-6) {
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
      } else {
        nx = 0; ny = 0; nz = 1;
      }

      const rgb = getViewModeColor(tr.colorLin, nx, ny, nz, 'painted', tr.role, tr.layer);

      const s0 = projectVertex(pa[0], pa[1], pa[2], yawRad, pitchRad, v.camTarget, v.zoom, PANEL_W * 0.5, PANEL_H * 0.5);
      const s1 = projectVertex(pb[0], pb[1], pb[2], yawRad, pitchRad, v.camTarget, v.zoom, PANEL_W * 0.5, PANEL_H * 0.5);
      const s2 = projectVertex(pc[0], pc[1], pc[2], yawRad, pitchRad, v.camTarget, v.zoom, PANEL_W * 0.5, PANEL_H * 0.5);

      rasterizeTriangle(buffer, s0, s1, s2, rgb, offX, offY);
    }
  }

  const outPath = path.resolve('docs/assets/05_audit_genshin_3d_procedural_verificado.png');
  writePng(outPath, TOTAL_W, TOTAL_H, buffer.rgb);
  console.log(`Auditoria 3D salva com sucesso em: ${outPath} (${fs.statSync(outPath).size} bytes)`);
}

run().catch(console.error);
