import fs from 'node:fs';
import path from 'node:path';

/**
 * RESUMO OFICIAL ANTI-BURLA (ÚNICA FONTE DE LEITURA RÁPIDA — ZERO LEITURA LENTA DE DOCS):
 *  - MODO 1 (Só Prompt / Estudo Genérico): SDF permitido apenas nos motores V1/V2 de estudo.
 *  - MODO 2 (Imagem de Referência 1:1): Obrigatório Papel Vegetal 99% + Pintura antes da malha + triangulateShape + subdivisão manifold sem T-junctions.
 *  - MODO 3 (Combinado Rápido / Sem ou Com Ref): Proporções 3-vistas (0°/90°/180°) + malha pintada/manifold + Roupa Dinâmica (binding baricêntrico / pinos magnéticos / Verlet).
 */

const TARGET_FILES = [
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/components/GenshinHollowFront3DViewport.tsx',
  'src/engine/mayaOilBrushPainting.ts',
  'src/engine/mayaHairAndOutfitBuilder.ts',
  'src/engine/mayaContinuous3DBuilder.ts',
  'src/engine/soraAnime3DEngine.ts',
  'src/components/SoraAnimeV1Stage.tsx',
  'src/engine/basketballLandmarker.ts',
  'src/engine/basketballPlayer3DEngine.ts',
  'src/engine/basketballV2Landmarker.ts',
  'src/engine/basketballV2Player3DEngine.ts',
  'src/engine/basketballV3True3DHeadBuilder.ts',
  'src/engine/basketballV3PaintedCurved3D.ts',
  'src/components/BasketballPlayer3DStage.tsx',
];

// LISTA EXPLÍCITA DE CÓDIGOS PROIBIDOS (SE APARECER QUALQUER UM, BLOQUEIA NA HORA COM EXIT 1)
const FORBIDDEN_CODES = [
  { code: 'SphereGeometry | CylinderGeometry | ConeGeometry | CapsuleGeometry | IcosahedronGeometry', regex: /SphereGeometry|CylinderGeometry|ConeGeometry|CapsuleGeometry|IcosahedronGeometry/, reason: 'PROIBIDO fazer bolinhas/esferas/cilindros/cones prontos do Three.js para burlar modelagem' },
  { code: 'FEMALE_BASE_1650_URL | FEMALE_BASE_650_URL | buildSpatialPaintedHead', regex: /FEMALE_BASE_1650_URL|FEMALE_BASE_650_URL|buildSpatialPaintedHead|spatialFacePaintEngine|spatialUpperBodyEngine|spatialLowerBodyBuilder|generalBodyLandmarker/, reason: 'PROIBIDO puxar malha pronta 1650v/650v ou reciclar motores antigos' },
  { code: 'drawSpatialAnatomicalRing | AnatomicalCrossSectionSpec | bridgeClosedLoops | bridgeGrid', regex: /drawSpatialAnatomicalRing|AnatomicalCrossSectionSpec|bridgeCurvedContours|bridgeClosedLoops|bridgeGrid|makeLegRow|makeArmStation|torsoFlowCurves|sampleTorsoCrossSection|sampleSweatpantsLegPoint|sampleHeadSurface/, reason: 'PROIBIDO empilhar anéis/círculos trigonométricos disfarçados' },
  { code: 'extractClippedConformalGarment', regex: /extractClippedConformalGarment/, reason: 'PROIBIDO duplicar tubo do corpo com recorte SDF serrilhado para fingir que é roupa' },
  { code: 'CanvasTexture | getImageData', regex: /CanvasTexture|getImageData/, reason: 'PROIBIDO recortar foto 2D ou inflar balão Monster Mash como modelo final' },
];

// No Modo 2 / Modo 3 (V3 Pintado 1:1), SDF/Marching Cubes ("boneco de massinha") e bolinhas SDF são bloqueados:
const MODE2_MODE3_FILES = new Set([
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/engine/basketballV3PaintedCurved3D.ts',
  'src/engine/basketballV3True3DHeadBuilder.ts',
]);
const FORBIDDEN_SDF_MASSINHA = /MC_EDGE_TABLE|MC_TRI_TABLE|sdEllipsoid|sdTaperedLimb|extractAdaptiveIsoMesh|sdSphere|sdCapsule/;

for (const relPath of TARGET_FILES) {
  const fullPath = path.resolve(process.cwd(), relPath);
  if (!fs.existsSync(fullPath)) {
    console.error(`[ANTI-BURLA BLOQUEIO IMEDIATO] Arquivo ausente: ${relPath}`);
    process.exit(1);
  }
  const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of FORBIDDEN_CODES) {
      const m = line.match(rule.regex);
      if (m) {
        console.error(`\n[ANTI-BURLA BLOQUEIO IMEDIATO] ${relPath}:${i + 1}`);
        console.error(`  -> Código proibido detectado: "${m[0]}" (Regra: ${rule.code})`);
        console.error(`  -> Motivo: ${rule.reason}`);
        console.error(`  -> Linha ${i + 1}: ${line.trim()}\n`);
        process.exit(1);
      }
    }
    if (MODE2_MODE3_FILES.has(relPath)) {
      const mSdf = line.match(FORBIDDEN_SDF_MASSINHA);
      if (mSdf) {
        console.error(`\n[ANTI-BURLA BLOQUEIO IMEDIATO] ${relPath}:${i + 1} -> Proibido SDF/Marching Cubes/bolinha SDF ("${mSdf[0]}") no Modo 2/3 Pintado!\n`);
        process.exit(1);
      }
    }
  }
  if ((relPath === 'src/engine/genshinCurvedFlowFront3D.ts' || relPath === 'src/engine/basketballV3PaintedCurved3D.ts') && !lines.some((l) => l.includes('triangulateShape'))) {
    console.error(`[ANTI-BURLA BLOQUEIO IMEDIATO] ${relPath}: Obrigatório usar triangulateShape nas curvas pintadas.`);
    process.exit(1);
  }
}

console.log('[ANTI-BURLA OK] Bloqueador rápido ativo (0 bolinhas/esferas, 0 anéis empilhados, 0 malha pronta, 0 SDF no V3, triangulateShape verificado).');
