import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';

if (process.env.DISABLE_HMR === undefined) {
  process.env.DISABLE_HMR = 'true';
}

interface SavedCharacterEntry {
  id: string;
  name: string;
  sourceFile: string;
  jsonUrl: string;
  previewUrl: string | null;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  savedAt: string;
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const CHAR_DIR = path.resolve(ROOT_DIR, 'public', 'assets', 'characters');
const MANIFEST_FILENAME = 'manifest.json';
const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const PNG_DATA_URI_RE = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/;
const IMG_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp);base64,/i;
const MAX_VERTS_FLOATS = 2_400_000;
const MAX_PREVIEW_BYTES = 10 * 1024 * 1024;

function resolveConfinedPath(filename: string): string {
  const resolved = path.resolve(CHAR_DIR, filename);
  if (!resolved.startsWith(CHAR_DIR + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

function sanitizeSlug(raw: string): string {
  const base = raw
    .replace(/\.(glb|gltf|json)$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const slug = base || 'personagem';
  return /^[a-z0-9]/.test(slug) ? slug : `char_${slug}`;
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = raw
    .replace(/\.(glb|gltf|json)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return cleaned || 'Personagem';
}

function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  const xrw = req.get('x-requested-with');
  if (xrw === 'StudioClient') {
    next();
    return;
  }
  const origin = req.get('origin');
  const host = req.get('x-forwarded-host') || req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to reject
    }
  }
  res.status(403).json({ error: 'Requisição não autorizada.' });
}

async function ensureCharDir(): Promise<void> {
  await fs.mkdir(CHAR_DIR, { recursive: true });
}

async function readManifest(): Promise<SavedCharacterEntry[]> {
  await ensureCharDir();
  const manifestPath = resolveConfinedPath(MANIFEST_FILENAME);
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedCharacterEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item.id !== 'string' || !SAFE_ID_RE.test(item.id)) continue;
      const jsonPath = resolveConfinedPath(`${item.id}.json`);
      try {
        await fs.access(jsonPath);
        valid.push(item as SavedCharacterEntry);
      } catch {
        // skip orphaned manifest entries
      }
    }
    return valid;
  } catch {
    return [];
  }
}

async function writeManifest(entries: SavedCharacterEntry[]): Promise<void> {
  await ensureCharDir();
  const manifestPath = resolveConfinedPath(MANIFEST_FILENAME);
  const tmpPath = resolveConfinedPath(`${MANIFEST_FILENAME}.tmp`);
  await fs.writeFile(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
  await fs.rename(tmpPath, manifestPath);
}

function validatePackedMesh(mesh: unknown): {
  ok: true;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
} | { ok: false; reason: string } {
  if (!mesh || typeof mesh !== 'object') {
    return { ok: false, reason: 'Objeto de malha ausente.' };
  }
  const m = mesh as Record<string, unknown>;
  if (!Array.isArray(m.v) || m.v.length < 9 || m.v.length % 3 !== 0 || m.v.length > MAX_VERTS_FLOATS) {
    return { ok: false, reason: 'Array de vértices (v) inválido.' };
  }
  if (!Array.isArray(m.f) || m.f.length < 3 || m.f.length % 3 !== 0 || m.f.length > MAX_VERTS_FLOATS) {
    return { ok: false, reason: 'Array de triângulos (f) inválido.' };
  }
  if (m.textures !== undefined) {
    if (!Array.isArray(m.textures) || m.textures.length > 64) {
      return { ok: false, reason: 'Lista de texturas inválida.' };
    }
    for (const tex of m.textures) {
      if (
        !tex ||
        typeof tex !== 'object' ||
        typeof (tex as Record<string, unknown>).dataUri !== 'string' ||
        !IMG_DATA_URI_RE.test((tex as Record<string, unknown>).dataUri as string)
      ) {
        return { ok: false, reason: 'Textura embutida com formato inválido.' };
      }
    }
  }
  const vertexCount =
    typeof m.vertexCount === 'number' && Number.isFinite(m.vertexCount)
      ? Math.max(0, Math.round(m.vertexCount))
      : Math.floor(m.v.length / 3);
  const triangleCount =
    typeof m.triangleCount === 'number' && Number.isFinite(m.triangleCount)
      ? Math.max(0, Math.round(m.triangleCount))
      : Math.floor(m.f.length / 3);
  const materialCount = Array.isArray(m.materials) ? m.materials.length : 0;
  const textureCount = Array.isArray(m.textures) ? m.textures.length : 0;
  return { ok: true, vertexCount, triangleCount, materialCount, textureCount };
}

function decodeValidatedPng(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== 'string' || !dataUrl) return null;
  const match = PNG_DATA_URI_RE.exec(dataUrl.trim());
  if (!match) return null;
  const buf = Buffer.from(match[1], 'base64');
  if (buf.length < 24 || buf.length > MAX_PREVIEW_BYTES) return null;
  // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47 ||
    buf[4] !== 0x0d ||
    buf[5] !== 0x0a ||
    buf[6] !== 0x1a ||
    buf[7] !== 0x0a
  ) {
    return null;
  }
  return buf;
}

async function startServer() {
  await ensureCharDir();
  const app = express();

  app.use(compression());
  app.use(express.json({ limit: '45mb' }));

  // Serve saved workspace characters directly (fresh without aggressive immutable caching)
  app.use(
    '/assets/characters',
    express.static(CHAR_DIR, {
      etag: true,
      maxAge: 0,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );

  // Serve Space Painted 2.5.3D viewers without duplicating heavy binaries
  const spacePaintedBundlesDir = path.resolve(ROOT_DIR, 'public', 'space-painted');
  const spacePaintedSourceDir = path.resolve(ROOT_DIR, 'space-painted-2.5.3d');
  const srcImagesDir = path.resolve(ROOT_DIR, 'src', 'assets', 'images');
  const sharedMayaPigmentPath = path.resolve(
    ROOT_DIR,
    'public',
    'assets',
    'experiments',
    'maya-pigment.bin'
  );

  // Serve plain /src/assets/images/* requests directly (skip Vite ?import/?url/?raw module queries)
  const srcImagesStatic = express.static(srcImagesDir, {
    etag: true,
    maxAge: 0,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-cache');
    },
  });
  app.use('/src/assets/images', (req: Request, res: Response, next: NextFunction) => {
    if (Object.keys(req.query).length > 0) {
      next();
      return;
    }
    srcImagesStatic(req, res, next);
  });

  // Dedicated alias under /space-painted/assets for Space Painted reference sheets (zero duplication)
  app.use('/space-painted/assets', srcImagesStatic);

  app.get('/space-painted/experiments/maya-pigment/pigment.bin', (_req: Request, res: Response) => {
    res.sendFile(sharedMayaPigmentPath);
  });

  // Zero-duplication aliases for Sora Índigo native ExperimentsStage loader
  const soraManequimDir = path.join(spacePaintedSourceDir, 'experiments', 'sora-manequim');
  app.get('/assets/experiments/sora-pigment.bin', (_req: Request, res: Response) => {
    res.sendFile(path.join(soraManequimDir, 'pigment.bin'));
  });
  app.get('/assets/experiments/sora-groups.json', (_req: Request, res: Response) => {
    res.sendFile(path.join(soraManequimDir, 'groups.json'));
  });
  app.get('/assets/experiments/sora-iris.bin', (_req: Request, res: Response) => {
    res.sendFile(path.join(soraManequimDir, 'iris.bin'));
  });

  app.use(
    '/space-painted',
    express.static(spacePaintedBundlesDir, {
      etag: true,
      maxAge: 0,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );

  app.use(
    '/space-painted',
    express.static(spacePaintedSourceDir, {
      etag: true,
      maxAge: 0,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );

  app.get('/api/characters', async (_req: Request, res: Response) => {
    try {
      const characters = await readManifest();
      res.json({ characters });
    } catch {
      res.status(500).json({ error: 'Falha ao listar personagens salvos.' });
    }
  });

  app.post('/api/characters/save', verifyMutationOrigin, async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        name?: unknown;
        sourceFile?: unknown;
        packedMesh?: unknown;
        previewDataUrl?: unknown;
      };

      const rawName =
        typeof body?.name === 'string' && body.name.trim()
          ? body.name
          : typeof body?.sourceFile === 'string' && body.sourceFile.trim()
          ? body.sourceFile
          : 'personagem';
      const id = sanitizeSlug(rawName);
      if (!SAFE_ID_RE.test(id)) {
        res.status(400).json({ error: 'Nome de personagem inválido.' });
        return;
      }

      const check = validatePackedMesh(body?.packedMesh);
      if (!check.ok) {
        res.status(400).json({ error: check.reason });
        return;
      }

      const displayName = sanitizeDisplayName(rawName);
      const sourceFile =
        typeof body?.sourceFile === 'string' && body.sourceFile.trim()
          ? body.sourceFile.trim().slice(0, 120)
          : `${id}.glb`;

      const jsonPath = resolveConfinedPath(`${id}.json`);
      await fs.writeFile(jsonPath, JSON.stringify(body.packedMesh), 'utf8');

      let previewUrl: string | null = null;
      const pngBuf = decodeValidatedPng(body?.previewDataUrl);
      if (pngBuf) {
        const pngPath = resolveConfinedPath(`${id}.png`);
        await fs.writeFile(pngPath, pngBuf);
        const latestPngPath = resolveConfinedPath('latest_preview.png');
        await fs.writeFile(latestPngPath, pngBuf);
        previewUrl = `/assets/characters/${id}.png?v=${Date.now()}`;
      }

      const entry: SavedCharacterEntry = {
        id,
        name: displayName,
        sourceFile,
        jsonUrl: `/assets/characters/${id}.json`,
        previewUrl,
        vertexCount: check.vertexCount,
        triangleCount: check.triangleCount,
        materialCount: check.materialCount,
        textureCount: check.textureCount,
        savedAt: new Date().toISOString(),
      };

      const existing = await readManifest();
      const filtered = existing.filter((c) => c.id !== id);
      const updated = [entry, ...filtered];
      await writeManifest(updated);

      const latestMetaPath = resolveConfinedPath('latest.json');
      await fs.writeFile(latestMetaPath, JSON.stringify(entry, null, 2), 'utf8');

      res.json({ character: entry, characters: updated });
    } catch {
      res.status(500).json({ error: 'Não foi possível salvar o personagem no projeto.' });
    }
  });

  app.delete('/api/characters/:id', verifyMutationOrigin, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '');
      if (!SAFE_ID_RE.test(id)) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const jsonPath = resolveConfinedPath(`${id}.json`);
      const pngPath = resolveConfinedPath(`${id}.png`);
      await fs.unlink(jsonPath).catch(() => {});
      await fs.unlink(pngPath).catch(() => {});

      const existing = await readManifest();
      const updated = existing.filter((c) => c.id !== id);
      await writeManifest(updated);
      res.json({ ok: true, characters: updated });
    } catch {
      res.status(500).json({ error: 'Não foi possível remover o personagem.' });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/space-painted') || req.path.startsWith('/api')) {
        res.status(404).end();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Studio server:', err);
  process.exit(1);
});
