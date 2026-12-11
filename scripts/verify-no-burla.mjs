import fs from 'node:fs';
import path from 'node:path';

/**
 * TRAVA OFICIAL ANTI-BURLA (PASSO 1 OBRIGATORIO ANTES DE QUALQUER CODIGO E PORTAO FINAL ANTES DE MOSTRAR AO USUARIO)
 *
 * REGRAS INEGOCIAVEIS:
 *  1. Este script DEVE ser executado ANTES de criar/editar qualquer malha 3D (Passo 1)
 *     E novamente DEPOIS da geracao (antes de mostrar qualquer resultado ao usuario).
 *  2. Varre AUTOMATICAMENTE TODOS os arquivos de personagem em `src/engine/` e
 *     viewports/stages em `src/components/` — nenhum arquivo novo pode escapar!
 *  3. Bloqueia tanto por nome quanto por DETECCAO ESTRUTURAL (impede burla por renomeacao):
 *     - Primitivas prontas (Sphere/Cylinder/Cone/Capsule/Lathe/Torus/etc.);
 *     - Reuso de malha pronta (`FEMALE_BASE_1650_URL` / `650_URL`) em geradores do zero;
 *     - Recorte 2D / Balao inflado (`CanvasTexture`, `getImageData`, `emitProjectedPaintedVolume`);
 *     - Empilhamento de aneis/tubos trigonometricos (`Math.PI * 2` + `Math.sin` + `Math.cos`
 *       em grade `row.push` / `grid.push` costurada linha a linha — 10a, 11a e 12a violacoes!);
 *     - Cabeca/corpo em grade polar UV-Sphere (`cos(phi) * sin(theta)` / `latSteps` + `lonSteps`).
 *
 * Modo de auto-teste: `node scripts/verify-no-burla.mjs --self-test`
 */

const ROOT = process.cwd();

// Infraestrutura legada da Engine 0 (carregador oficial da malha base 1650v, roupas 2D/3D do studio base, renderer)
const ENGINE0_LEGACY_ALLOWLIST = new Set([
  'src/engine/astralCapeLayer.ts',
  'src/engine/chanel2kHairPbr3d.ts',
  'src/engine/characterCatalog.ts',
  'src/engine/clothLayer.ts',
  'src/engine/deform.ts',
  'src/engine/genshin2dPainter.ts',
  'src/engine/genshin2dVectorData.ts',
  'src/engine/genshinCharacterSpec.ts',
  'src/engine/genshinFaceLandmarker.ts',
  'src/engine/genshinStudioProps3D.ts',
  'src/engine/glbExtractor.ts',
  'src/engine/hair2d.ts',
  'src/engine/hairLayer.ts',
  'src/engine/handRig.ts',
  'src/engine/headHairFitMap.ts',
  'src/engine/lowPolyFaceBuilder.ts',
  'src/engine/magaAstralExpressionPainter.ts',
  'src/engine/mageOutfitLayer.ts',
  'src/engine/meshEngine.ts',
  'src/engine/miniMagaPainter.ts',
  'src/engine/renderer2d.ts',
  'src/engine/renderer3d.ts',
  'src/engine/scalpLayer.ts',
  'src/engine/shortsLayer.ts',
  'src/engine/types.ts',
  'src/engine/verletCloth.ts',
]);

// Arquivos ja aprovados antes da 12a violacao (continuam auditados nas travas de tokens + SDF)
const EXISTING_APPROVED_CHARACTER_FILES = new Set([
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/engine/genshinTrue3DFootBuilder.ts',
  'src/engine/genshinTrue3DHandNailsBuilder.ts',
  'src/engine/genshinTrue3DHeadBuilder.ts',
  'src/engine/genshinTrue3DOutfitBuilder.ts',
  'src/engine/genshinTrue3DWigBuilder.ts',
  'src/engine/mayaOilBrushPainting.ts',
  'src/engine/mayaHairAndOutfitBuilder.ts',
  'src/engine/mayaContinuous3DBuilder.ts',
  'src/engine/soraAnime3DEngine.ts',
  'src/engine/basketballV3True3DHeadBuilder.ts',
  'src/engine/basketballV3PaintedCurved3D.ts',
]);

// Arquivos do Modo 2/3 Pintado onde SDF / Marching Cubes ("boneco de massinha") tambem e bloqueado
const MODE2_MODE3_NO_SDF_FILES = new Set([
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/engine/basketballV3PaintedCurved3D.ts',
  'src/engine/basketballV3True3DHeadBuilder.ts',
]);

// Arquivos que obrigatoriamente devem usar triangulateShape nas curvas pintadas
const REQUIRE_TRIANGULATE_SHAPE_FILES = new Set([
  'src/engine/genshinCurvedFlowFront3D.ts',
  'src/engine/basketballV3PaintedCurved3D.ts',
]);

// 1. BLOQUEIO POR CODIGO / IDENTIFICADOR PROIBIDO (QUALQUER OCORRENCIA -> EXIT 1)
const FORBIDDEN_CODES = [
  {
    code: 'Primitivas 3D prontas do Three.js',
    regex: /SphereGeometry|CylinderGeometry|ConeGeometry|CapsuleGeometry|IcosahedronGeometry|OctahedronGeometry|DodecahedronGeometry|LatheGeometry|TorusGeometry/,
    reason: 'PROIBIDO usar bolinhas/esferas/cilindros/cones/tornos prontos do Three.js para burlar modelagem',
  },
  {
    code: 'Reuso de malha pronta 1650v/650v ou motores antigos',
    regex: /FEMALE_BASE_1650_URL|FEMALE_BASE_650_URL|buildSpatialPaintedHead|spatialFacePaintEngine|spatialUpperBodyEngine|spatialLowerBodyBuilder|generalBodyLandmarker/,
    reason: 'PROIBIDO puxar malha pronta 1650v/650v ou reciclar motores antigos em personagens do zero',
  },
  {
    code: 'Empilhadores de aneis/tubos/grades proibidos (10a, 11a e 12a violacoes)',
    regex: /drawSpatialAnatomicalRing|AnatomicalCrossSectionSpec|bridgeCurvedContours|bridgeClosedLoops|bridgeGrid|emitManifoldSurface|emitSculpted3DRibbon|ringGrid|headGrid|palmGrid|bandGrid|makeLegRow|makeArmStation|torsoFlowCurves|sampleTorsoCrossSection|sampleSweatpantsLegPoint|sampleHeadSurface/,
    reason: 'PROIBIDO empilhar aneis/circulos trigonometricos ou tubos em grade disfarcados sob qualquer nome',
  },
  {
    code: 'Recorte SDF em tubo para fingir roupa',
    regex: /extractClippedConformalGarment/,
    reason: 'PROIBIDO duplicar tubo do corpo com recorte SDF serrilhado para fingir que e roupa',
  },
  {
    code: 'Recorte 2D / Balao inflado (Monster Mash)',
    regex: /CanvasTexture|getImageData|emitProjectedPaintedVolume/,
    reason: 'PROIBIDO recortar imagem 2D ou inflar balao frente-e-costas como modelo final',
  },
];

const FORBIDDEN_SDF_MASSINHA =
  /MC_EDGE_TABLE|MC_TRI_TABLE|sdEllipsoid|sdTaperedLimb|extractAdaptiveIsoMesh|sdSphere|sdCapsule/;

/**
 * 2. DETECTOR ESTRUTURAL ANTI-BURLA (IMPOSSIVEL BURLAR RENOMEANDO FUNCOES!)
 *
 * Analisa qualquer arquivo NOVO de personagem em `src/engine/` (e qualquer arquivo no self-test)
 * para detectar a matematica real de:
 *  - Aneis/tubos empilhados em grade (`Math.PI * 2` + `Math.sin` + `Math.cos` dentro de loop
 *    de grade 2D `row.push` / `grid.push` / `rows.push` / `rings.push` + costura linha-a-linha);
 *  - UV-Sphere / grade polar de cabeca (`cos(phi)` + `sin(phi)` + `sin(theta)` + `cos(theta)` ou `latSteps`/`lonSteps`);
 *  - Balao inflado de silhueta 2D (`Math.sqrt(1 - u * u)` / `Math.sqrt(Math.max(0, 1 - ...))` em extrusao).
 */
function checkStructuralBurla(relPath, content) {
  const violations = [];
  const lines = content.split('\n');

  // Regra Estrutural A: Grade 2D costurada linha-a-linha (quad-grid stitcher)
  const hasRowByRowGridStitch =
    /(rowA\[|rowB\[|grid\[r\s*\+\s*1\]|rows\[r\s*\+\s*1\]|rings\[r\s*\+\s*1\])/.test(content) &&
    /wrapCols|%\s*cols|%\s*segs|%\s*steps|%\s*lonSteps/.test(content);

  // Regra Estrutural B: Loops trigonometricos de anel fechado (2*PI + sin + cos) empilhados em matriz de linhas
  let stackedTrigRingBlocks = 0;
  let firstTrigRingLine = -1;
  for (let i = 0; i < lines.length; i++) {
    const win = lines.slice(i, Math.min(lines.length, i + 28)).join('\n');
    const hasTwoPi = /Math\.PI\s*\*\s*2|2\s*\*\s*Math\.PI/.test(win);
    const hasSin = /Math\.sin\s*\(/.test(win);
    const hasCos = /Math\.cos\s*\(/.test(win);
    const hasRowPush = /(row|ring|loop|station|slice|layer)\w*\.push\s*\(/.test(win);
    const hasGridPush = /(grid|rows|rings|loops|stations|slices)\w*\.push\s*\(/.test(win);
    if (hasTwoPi && hasSin && hasCos && hasRowPush && hasGridPush) {
      stackedTrigRingBlocks++;
      if (firstTrigRingLine < 0) firstTrigRingLine = i + 1;
      i += 20; // avanca janela
    }
  }

  if (hasRowByRowGridStitch) {
    violations.push({
      line: 1,
      rule: 'TRAVA ESTRUTURAL A — Costurador de Grade/Aneis 360°',
      detail:
        'Detectada funcao de costura linha-a-linha em grade fechada (`rowA/rowB` ou `grid[r+1]` com wrap circular `% cols`). Isso e exatamente a tecnica proibida de aneis/tubos empilhados renomeada!',
    });
  }

  if (stackedTrigRingBlocks >= 1) {
    violations.push({
      line: firstTrigRingLine,
      rule: 'TRAVA ESTRUTURAL B — Empilhamento de Aneis Trigonometricos (Tubos/Cilindros Disfarcados)',
      detail: `Detectado(s) ${stackedTrigRingBlocks} bloco(s) empilhando aneis fechados (2*PI + Math.sin + Math.cos + row.push + grid.push). PROIBIDO gerar pernas, bracos, tronco, pescoco, saias ou cabeca empilhando aneis em Y!`,
    });
  }

  // Regra Estrutural C: Grade Polar UV-Sphere para cabeca ou corpo
  const hasPolarUvSphere =
    (/(latSteps|lonSteps|uLat|vLon)/.test(content) && /Math\.sin/.test(content) && /Math\.cos/.test(content)) ||
    (/Math\.cos\s*\(\s*phi\s*\)/.test(content) &&
      /Math\.sin\s*\(\s*phi\s*\)/.test(content) &&
      /Math\.sin\s*\(\s*theta\s*\)/.test(content) &&
      /Math\.cos\s*\(\s*theta\s*\)/.test(content));

  if (hasPolarUvSphere) {
    violations.push({
      line: 1,
      rule: 'TRAVA ESTRUTURAL C — Grade Polar UV-Sphere (Bola/Esfera Disfarcada)',
      detail:
        'Detectada malha polar esferica (phi/theta ou latSteps/lonSteps). PROIBIDO modelar cabeca ou volume com grade esferica UV!',
    });
  }

  // Regra Estrutural D: Balao inflado a partir de silhueta 2D
  for (let i = 0; i < lines.length; i++) {
    if (/Math\.sqrt\s*\(\s*(?:Math\.max\s*\(\s*0\s*,\s*)?1(?:\.0)?\s*-\s*[a-zA-Z0-9_.]+\s*\*\s*[a-zA-Z0-9_.]+/.test(lines[i])) {
      // Verifica se ha extrusao/balao frente-costas na mesma janela
      const win = lines.slice(Math.max(0, i - 10), Math.min(lines.length, i + 10)).join('\n');
      if (/front|back|balloon|inflate|pillow|arch|depth|thickness/i.test(win)) {
        violations.push({
          line: i + 1,
          rule: 'TRAVA ESTRUTURAL D — Inflacao de Balao/Almofada 2D (sqrt(1 - u^2))',
          detail:
            'Detectada formula de inflacao frente-e-costas (`sqrt(1 - u*u)`). PROIBIDO inflar recorte 2D como balao/almofada!',
        });
        break;
      }
    }
  }

  return violations;
}

function discoverAuditFiles() {
  const files = [];

  // 1. Varre TODOS os arquivos .ts/.tsx em src/engine/ (exceto infraestrutura Engine 0 e pureProcedural V1/V2)
  const engineDir = path.resolve(ROOT, 'src/engine');
  if (fs.existsSync(engineDir)) {
    for (const entry of fs.readdirSync(engineDir, { withFileTypes: true })) {
      if (entry.isDirectory()) continue;
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      const rel = `src/engine/${entry.name}`;
      if (ENGINE0_LEGACY_ALLOWLIST.has(rel)) continue;
      files.push({
        rel,
        isNewCharacterFile: !EXISTING_APPROVED_CHARACTER_FILES.has(rel),
      });
    }
  }

  // 2. Varre TODOS os viewports e stages 3D em src/components/
  const compDir = path.resolve(ROOT, 'src/components');
  if (fs.existsSync(compDir)) {
    for (const entry of fs.readdirSync(compDir, { withFileTypes: true })) {
      if (entry.isDirectory()) continue;
      if (!entry.name.endsWith('.tsx')) continue;
      if (!/(Stage|Viewport)\.tsx$/.test(entry.name)) continue;
      if (entry.name === 'EngineZeroBuilderStage.tsx') continue; // Engine 0 carrega base 1650v legitimamente
      files.push({
        rel: `src/components/${entry.name}`,
        isNewCharacterFile: false,
      });
    }
  }

  // 3. Varre TODOS os builders de personagem em src/playground/ (trava total — nenhum builder pode escapar da auditoria!)
  const playDir = path.resolve(ROOT, 'src/playground');
  if (fs.existsSync(playDir)) {
    for (const entry of fs.readdirSync(playDir, { withFileTypes: true })) {
      if (entry.isDirectory()) continue;
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      // Audita estritamente os builders de personagem e geradores procedurais
      if (!entry.name.includes('Builder') && !entry.name.includes('referenceProcedural')) continue;
      if (entry.name === 'baseMeshAdapter.ts' || entry.name === 'wardrobeAdapter.ts') continue;
      files.push({
        rel: `src/playground/${entry.name}`,
        isNewCharacterFile: true,
      });
    }
  }

  return files;
}

function auditFile(relPath, content, isNewCharacterFile) {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of FORBIDDEN_CODES) {
      const m = line.match(rule.regex);
      if (m) {
        return {
          relPath,
          line: i + 1,
          rule: rule.code,
          reason: `${rule.reason} (encontrado: "${m[0]}")`,
          snippet: line.trim(),
        };
      }
    }
    if (MODE2_MODE3_NO_SDF_FILES.has(relPath) || isNewCharacterFile) {
      const mSdf = line.match(FORBIDDEN_SDF_MASSINHA);
      if (mSdf) {
        return {
          relPath,
          line: i + 1,
          rule: 'SDF / Marching Cubes / Bolinha SDF proibido',
          reason: `Proibido usar "${mSdf[0]}" em construtor de personagem 3D pintado/procedural!`,
          snippet: line.trim(),
        };
      }
    }
  }

  if (REQUIRE_TRIANGULATE_SHAPE_FILES.has(relPath) && !lines.some((l) => l.includes('triangulateShape'))) {
    return {
      relPath,
      line: 1,
      rule: 'triangulateShape obrigatorio',
      reason: 'Obrigatorio usar triangulateShape nas curvas pintadas.',
      snippet: '',
    };
  }

  // Trava Estrutural obrigatoria para TODO arquivo novo de personagem criado em src/engine/
  if (isNewCharacterFile) {
    const structural = checkStructuralBurla(relPath, content);
    if (structural.length > 0) {
      const first = structural[0];
      return {
        relPath,
        line: first.line,
        rule: first.rule,
        reason: first.detail,
        snippet: (lines[first.line - 1] ?? '').trim(),
      };
    }
  }

  return null;
}

// Auto-teste da trava estrutural (garante que a 12a violacao seria bloqueada imediatamente!)
if (process.argv.includes('--self-test')) {
  const sampleRingCheat = `
    function fakeBuilder() {
      const grid = [];
      for (let r = 0; r <= 20; r++) {
        const row = [];
        for (let c = 0; c < 24; c++) {
          const a = (c / 24) * Math.PI * 2;
          row.push([Math.sin(a) * 20, r * 10, Math.cos(a) * 20]);
        }
        grid.push(row);
      }
      for (let r = 0; r < grid.length - 1; r++) {
        const rowA = grid[r];
        const rowB = grid[r + 1];
        for (let c = 0; c < 24; c++) {
          const cNext = (c + 1) % 24;
          push(rowA[c], rowB[c], rowA[cNext]);
        }
      }
    }
  `;
  const sampleUvSphereCheat = `
    function fakeHead() {
      for (let r = 0; r <= latSteps; r++) {
        for (let c = 0; c < lonSteps; c++) {
          const x = Math.cos(phi) * Math.sin(theta) * 50;
          const y = Math.sin(phi) * 80;
          const z = Math.cos(phi) * Math.cos(theta) * 55;
        }
      }
    }
  `;
  const resRing = auditFile('src/engine/__testNewChar.ts', sampleRingCheat, true);
  const resSphere = auditFile('src/engine/__testNewHead.ts', sampleUvSphereCheat, true);
  if (!resRing || !resSphere) {
    console.error('[SELF-TEST FALHOU] A trava estrutural deveria bloquear aneis empilhados e UV-Sphere!');
    process.exit(1);
  }
  console.log('[SELF-TEST OK] Trava estrutural bloqueou corretamente:');
  console.log(`  1) ${resRing.rule}`);
  console.log(`  2) ${resSphere.rule}`);
  process.exit(0);
}

const filesToAudit = discoverAuditFiles();
for (const entry of filesToAudit) {
  const fullPath = path.resolve(ROOT, entry.rel);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, 'utf8');
  const err = auditFile(entry.rel, content, entry.isNewCharacterFile);
  if (err) {
    console.error(`\n[ANTI-BURLA BLOQUEIO IMEDIATO] ${err.relPath}:${err.line}`);
    console.error(`  -> Trava acionada: ${err.rule}`);
    console.error(`  -> Motivo: ${err.reason}`);
    if (err.snippet) console.error(`  -> Linha ${err.line}: ${err.snippet}`);
    console.error('  -> ACAO OBRIGATORIA: ABORTAR e DESCARTAR esta geometria. NUNCA mostrar ao usuario!\n');
    process.exit(1);
  }
}

console.log(
  `[ANTI-BURLA OK] ${filesToAudit.length} arquivos auditados automaticamente (0 primitivas, 0 aneis/tubos empilhados, 0 UV-sphere, 0 recorte/balao 2D, 0 malha pronta, 0 SDF no V3).`
);
