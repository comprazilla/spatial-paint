import fs from 'node:fs';
import path from 'node:path';

const TARGET_FILES = [
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/components/GenshinHollowFront3DViewport.tsx',
];

const FORBIDDEN_PATTERNS = [
  { pattern: /buildSpatialPaintedHead/, reason: 'Proibido reutilizar a personagem prateada (buildSpatialPaintedHead)' },
  { pattern: /spatialFacePaintEngine/, reason: 'Proibido importar spatialFacePaintEngine na personagem Genshin 3D' },
  { pattern: /spatialUpperBodyEngine/, reason: 'Proibido importar spatialUpperBodyEngine (anéis empilhados)' },
  { pattern: /spatialLowerBodyBuilder/, reason: 'Proibido importar spatialLowerBodyBuilder (anéis empilhados)' },
  { pattern: /generalBodyLandmarker/, reason: 'Proibido importar generalBodyLandmarker (10ª violação registrada)' },
  { pattern: /FEMALE_BASE_1650_URL|FEMALE_BASE_650_URL/, reason: 'Proibido puxar malha pronta 1650v/650v' },
  { pattern: /drawSpatialAnatomicalRing|AnatomicalCrossSectionSpec|bridgeCurvedContours|bridgeClosedLoops|makeLegRow|makeArmStation|torsoFlowCurves/, reason: 'Proibido empilhar fileiras/anéis horizontais sob outro nome' },
  { pattern: /extractClippedConformalGarment/, reason: 'Proibido duplicar tubos com recorte SDF para roupa' },
  { pattern: /CanvasTexture|getImageData/, reason: 'Proibido recortar imagem 2D ou colar CanvasTexture em grade inflada' },
  { pattern: /SphereGeometry|CylinderGeometry|ConeGeometry|CapsuleGeometry/, reason: 'Proibido usar primitivas prontas (esferas/cilindros/cones)' },
];

let failed = false;

for (const relPath of TARGET_FILES) {
  const fullPath = path.resolve(process.cwd(), relPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`[ANTI-BURLA ERRO] Arquivo obrigatório ausente: ${relPath}`);
    failed = true;
    continue;
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  for (const { pattern, reason } of FORBIDDEN_PATTERNS) {
    if (pattern.test(content)) {
      console.error(`[ANTI-BURLA BLOQUEIO FATAL] ${relPath}: ${reason} (padrão detectado: ${pattern})`);
      failed = true;
    }
  }
  if (relPath === 'src/engine/genshinCurvedFlowFront3D.ts' && !/triangulateShape/.test(content)) {
    console.error(`[ANTI-BURLA BLOQUEIO FATAL] ${relPath}: Deve usar triangulação real de polígonos em curvas (triangulateShape)`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

console.log('[ANTI-BURLA OK] Verificação de polígonos eficientes em curvas (triangulateShape, zero anéis/fileiras empilhadas, zero malha pronta, zero CanvasTexture) aprovada.');
