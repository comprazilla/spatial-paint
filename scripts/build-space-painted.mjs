/**
 * Compiles each Space Painted 2.5.3D viewer into a single self-contained ESM bundle
 * under `public/space-painted/` using the root `node_modules` (`esbuild` + `three`),
 * avoiding duplicate `node_modules`, duplicate binaries, and fragile multi-chunk chains.
 */
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const SP_DIR = path.resolve(ROOT, 'space-painted-2.5.3d');
const OUT_DIR = path.resolve(ROOT, 'public', 'space-painted');
const STUDIES = ['maya-pigment', 'maya-pigment-rig', 'maya-identidade', 'sora-manequim', 'sora-final', 'mechas'];

await fs.rm(OUT_DIR, { recursive: true, force: true });
await fs.mkdir(OUT_DIR, { recursive: true });

await Promise.all(
  STUDIES.map((id) =>
    build({
      absWorkingDir: SP_DIR,
      entryPoints: [`experiments/${id}/viewer.js`],
      outfile: path.resolve(OUT_DIR, 'experiments', id, 'viewer.js'),
      format: 'esm',
      splitting: false,
      bundle: true,
      minify: true,
      nodePaths: [path.resolve(ROOT, 'node_modules')],
    })
  )
);

console.log(`Built ${STUDIES.length} self-contained Space Painted 2.5.3D viewer bundles -> public/space-painted/`);
