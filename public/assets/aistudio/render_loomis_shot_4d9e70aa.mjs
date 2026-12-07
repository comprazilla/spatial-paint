#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire('/home/dre/Ia/anime three js/package.json');
const { chromium } = require('playwright-core');

const WORKSPACE = '/home/dre/Ia/anime three js';
const SHOT_DIR = path.join(WORKSPACE, 'shot_trem_loomis25d');
const OUT_DIR = path.join(SHOT_DIR, 'out');
const FRAMES_DIR = path.join(OUT_DIR, 'frames');

const W = 1280;
const H = 720;
const FPS = 24;
const DURATION = 3.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 72 frames

const MODE = process.argv.includes('--preview') ? 'preview' : 'render';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const safePath = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, '');
      let filePath = path.join(WORKSPACE, safePath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!filePath.startsWith(WORKSPACE) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function synthAudioWav(wavPath) {
  const pyCode = `
import math, struct, wave, random
sr = 44100
dur = 3.0
n = int(sr * dur)
rng = random.Random(42)

clack_times = []
t0 = 0.09
while t0 < dur:
    clack_times.append(t0)
    clack_times.append(t0 + 0.105)
    t0 += 0.675

notes = [
    (0.05, 349.23, 1.4, 0.065),
    (0.18, 440.00, 1.3, 0.055),
    (0.32, 523.25, 1.3, 0.050),
    (0.52, 659.25, 1.4, 0.045),
    (1.45, 329.63, 1.5, 0.060),
    (1.60, 392.00, 1.4, 0.052),
    (1.78, 493.88, 1.4, 0.048),
    (2.00, 587.33, 1.2, 0.042),
]

lp = 0.0
lp2 = 0.0
with wave.open(${JSON.stringify(wavPath)}, 'w') as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    buf = bytearray()
    for i in range(n):
        t = i / sr
        wn = rng.uniform(-1.0, 1.0)
        lp = 0.96 * lp + 0.04 * wn
        lp2 = 0.85 * lp2 + 0.15 * (wn - lp)
        rumble = lp * 0.24 + lp2 * 0.04 + math.sin(2*math.pi*52.0*t) * 0.032

        clack = 0.0
        for ct in clack_times:
            dt = t - ct
            if 0.0 <= dt < 0.075:
                clack += math.exp(-dt * 42.0) * math.sin(2*math.pi*(115.0 + 40.0*math.exp(-dt*60.0))*dt) * 0.18

        music = 0.0
        for ns, freq, ndur, amp in notes:
            dt = t - ns
            if 0.0 <= dt < ndur:
                env = min(1.0, dt / 0.025) * math.exp(-dt * 2.1)
                music += (math.sin(2*math.pi*freq*dt) + 0.25*math.sin(2*math.pi*freq*2.0*dt)) * env * amp

        fade = min(1.0, t / 0.15) * min(1.0, (dur - t) / 0.20)
        val = max(-0.95, min(0.95, (rumble + clack + music) * fade))
        buf += struct.pack('<h', int(val * 32767))
    w.writeframes(buf)
`;
  execFileSync('python3', ['-c', pyCode]);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  const { server, port } = await startServer();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });

  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(`http://127.0.0.1:${port}/shot_trem_loomis25d/index.html`, {
      waitUntil: 'networkidle',
    });
    await page.waitForFunction(() => window.__SHOT_READY === true, { timeout: 20000 });

    if (MODE === 'preview') {
      const times = [0.05, 0.65, 1.35, 1.90, 2.45, 2.95];
      const kfPaths = [];
      for (let i = 0; i < times.length; i++) {
        const t = times[i];
        await page.evaluate((time) => window.__SET_SHOT_TIME(time), t);
        const p = path.join(OUT_DIR, `kf_${i}.png`);
        await page.screenshot({ path: p });
        kfPaths.push({ path: p, t });
      }
      const sheetPath = path.join(OUT_DIR, 'loomis_6frames.jpg');
      const headSheetPath = path.join(OUT_DIR, 'loomis_head_angles.jpg');
      execFileSync('python3', [
        '-c',
        `
import json
from PIL import Image, ImageDraw
items = json.loads(${JSON.stringify(JSON.stringify(kfPaths))})
tw, th = 640, 360
sheet = Image.new('RGB', (tw * 3, th * 2), (20, 10, 18))
draw = ImageDraw.Draw(sheet)
for idx, item in enumerate(items):
    im = Image.open(item['path']).convert('RGB').resize((tw, th), Image.Resampling.LANCZOS)
    x = (idx % 3) * tw
    y = (idx // 3) * th
    sheet.paste(im, (x, y))
    draw.rectangle([x+8, y+8, x+118, y+30], fill=(20, 10, 18))
    draw.text((x+14, y+13), f"t = {item['t']:.2f}s", fill=(255, 228, 210))
sheet.save(${JSON.stringify(sheetPath)}, quality=92)

# Build zoomed head comparison strip (t=0.05s reading, t=1.35s blink, t=2.95s head turned)
cw, ch = 420, 420
head_strip = Image.new('RGB', (cw * 3, ch), (20, 10, 18))
hd = ImageDraw.Draw(head_strip)
for idx, k_idx in enumerate([0, 2, 5]):
    im = Image.open(items[k_idx]['path']).convert('RGB')
    crop = im.crop((470, 50, 890, 470))
    head_strip.paste(crop, (idx * cw, 0))
    hd.rectangle([idx * cw + 10, 10, idx * cw + 220, 34], fill=(20, 10, 18))
    hd.text((idx * cw + 16, 15), f"Loomis Head t={items[k_idx]['t']:.2f}s", fill=(255, 228, 210))
head_strip.save(${JSON.stringify(headSheetPath)}, quality=92)
print("Saved sheets:", ${JSON.stringify(sheetPath)}, ${JSON.stringify(headSheetPath)})
`,
      ]);
      if (errors.length) {
        console.error('BROWSER ERRORS:', errors);
        process.exitCode = 1;
      } else {
        console.log('Loomis 2.5D preview completed with 0 browser errors.');
      }
      return;
    }

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const t = f / FPS;
      await page.evaluate((time) => window.__SET_SHOT_TIME(time), t);
      const framePath = path.join(FRAMES_DIR, `frame_${String(f).padStart(4, '0')}.png`);
      await page.screenshot({ path: framePath });
      if ((f + 1) % 18 === 0) console.log(`Captured ${f + 1}/${TOTAL_FRAMES}`);
    }

    if (errors.length) {
      console.error('BROWSER ERRORS DURING RENDER:', errors);
      process.exitCode = 1;
      return;
    }

    const wavPath = path.join(OUT_DIR, 'audio_trem.wav');
    synthAudioWav(wavPath);

    const mp4Path = path.join(OUT_DIR, 'shot_trem_loomis25d_3s.mp4');
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        String(FPS),
        '-i',
        path.join(FRAMES_DIR, 'frame_%04d.png'),
        '-i',
        wavPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '16',
        '-preset',
        'medium',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-shortest',
        mp4Path,
      ],
      { stdio: 'inherit' }
    );
    console.log('Rendered final MP4:', mp4Path);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
