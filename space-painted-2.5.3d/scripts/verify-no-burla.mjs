import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';

// Verificação estática de padrões conhecidos. Conferir também o volume em 360°.
// Uma leitura de RGB (getImageData) é legítima para amostrar a paleta da folha.
const ROOT = fileURLToPath(new URL('../', import.meta.url));

const FORBIDDEN_CODES = [
  {
    code: 'Primitivas de modelagem em Python',
    regex: /\b(?:primitive_(?:uv_sphere|ico_sphere|cylinder|cone|torus)_add|create_(?:uvsphere|icosphere|cone)|trimesh\.creation\.(?:icosphere|uv_sphere|cylinder|cone|capsule))\s*\(/,
    reason: 'Use os marcos da folha para construir o volume',
  },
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
    regex: /CanvasTexture|emitProjectedPaintedVolume/,
    reason: 'PROIBIDO recortar imagem 2D ou inflar balao frente-e-costas como modelo final',
  },
];

const FORBIDDEN_SDF_MASSINHA =
  /MC_EDGE_TABLE|MC_TRI_TABLE|sdEllipsoid|sdTaperedLimb|extractAdaptiveIsoMesh|sdSphere|sdCapsule/;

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

function* discoverAuditFiles(folder = 'experiments') {
  for (const item of fs.readdirSync(path.join(ROOT, folder), {withFileTypes:true})) {
    if (['node_modules', '.venv', '__pycache__', '.git'].includes(item.name)) continue;
    const rel = path.join(folder, item.name);
    if (item.isDirectory()) yield* discoverAuditFiles(rel);
    else if (item.isFile() && /\.(?:py|[cm]?[jt]sx?)$/.test(rel)) yield rel;
  }
}

function auditFile(relPath, raw) {
  // Mantém os números de linha ao normalizar expressões Python.
  const python = relPath.endsWith('.py');
  let content = raw.replace(python ? /^\s*#.*$/gm : /^\s*\/\/.*$/gm, m => m.replace(/[^\n]/g, ''));
  if (python) {
    content = content.replace(/\b(?:np|numpy|math)\.pi\b/g, 'Math.PI')
      .replace(/\b(?:np|numpy|math)\.(sin|cos|sqrt)\b/g, 'Math.$1')
      .replace(/\b(?:np|numpy)\.maximum\b/g, 'Math.max')
      .replace(/\.append\s*\(/g, '.push(')
      .replace(/(\w+)\s*\*\*\s*2\b/g, '$1*$1');
  }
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
    {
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

  {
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
  const resRing = auditFile('test.js', sampleRingCheat);
  const resSphere = auditFile('test.js', sampleUvSphereCheat);
  const pythonTests = [
    'bpy.ops.mesh.primitive_uv_sphere_add()',
    'depth = np.sqrt(np.maximum(0, 1 - u**2))',
    'a = 2*np.pi*i/n\nrow.append([np.sin(a),y,np.cos(a)])\ngrid.append(row)',
    'latSteps=12\nx=math.sin(phi) * math.cos(theta)',
  ];
  if (pythonTests.some(sample => !auditFile('sample.py',sample)) ||
      auditFile('sample.js','const rgb = ctx.getImageData(0,0,w,h).data') ||
      auditFile('sample.py','# bpy.ops.mesh.primitive_cone_add()')) {
    throw new Error('Falha nos casos Python ou na amostragem de cor');
  }
  if (!resRing || !resSphere) {
    console.error('[SELF-TEST FALHOU] A trava estrutural deveria bloquear aneis empilhados e UV-Sphere!');
    process.exit(1);
  }
  console.log('[SELF-TEST OK] Trava estrutural bloqueou corretamente:');
  console.log(`  1) ${resRing.rule}`);
  console.log(`  2) ${resSphere.rule}`);
  process.exit(0);
}

const filesToAudit = [...discoverAuditFiles()];
if (!filesToAudit.length) throw new Error('Nenhum código encontrado em experiments');
for (const rel of filesToAudit) {
  const err = auditFile(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  if (err) {
    console.error(`\n[ANTI-BURLA BLOQUEIO IMEDIATO] ${err.relPath}:${err.line}`);
    console.error(`  -> Trava acionada: ${err.rule}`);
    console.error(`  -> Motivo: ${err.reason}`);
    if (err.snippet) console.error(`  -> Linha ${err.line}: ${err.snippet}`);
    console.error('  -> ACAO OBRIGATORIA: ABORTAR e DESCARTAR esta geometria. NUNCA mostrar ao usuario!\n');
    process.exit(1);
  }
}

console.log(`[ANTI-BURLA OK] ${filesToAudit.length} fontes em experiments sem ocorrências dos padrões verificados.`);
