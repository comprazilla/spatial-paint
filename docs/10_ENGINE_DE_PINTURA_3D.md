# 10 — `PipelinePintura3D` (Arquitetura Unificada & Mapa dos Métodos Compartilhados)

> **Leitura Prévia Obrigatória:** `docs/00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md` (Resumo Único Anti-Burla) e `docs/15_PROVAS_E_REFERENCIAS_SDF_E_PINTURA_3D.md` (Provas com imagem de referência da **Índigo** e **Lebrom**).
>
> **Identidade Exclusiva desta Engine (`PipelinePintura3D` — Evolui Sozinha):**
> - **O que define esta engine:** existe **uma imagem de referência** (seja **1, 2 ou 3 poses**, **com outfit ou sem outfit**, **humano ou criatura/animal como um gato**) e o objetivo principal é **chegar o mais próximo possível da imagem através de Pintura Procedural 3D**.
> - **Flexibilidade de Ferramentas Universais:** pode usar diferentes pincéis (`universalBrush360Engine.ts`) e construir a forma combinando **Landmarker**, **DoG**, **Depth** ou **a combinação dos 3**, além de acoplar roupa (`docs/13`) ou cabelo (`docs/14`) apenas se o contexto da personagem pedir.
> - **Rig Universal Enxuto (Herdado do Gerador de Personagem):** testa apenas **Andar**, **Falar** e **Abaixar / Subir os Braços**.
> - **Status Histórico:** todos os personagens listados abaixo gerados até a fase atual (**Índigo 360°**, **Lebrom V3**, **Elisa 3:4**, **Eliana V3**, **Eliana 3D Teste**, **Maya V1**) ficam preservados como **`Legacy (≤ Procedural V2)`** (os 3 últimos no acesso rápido e os demais na Gaveta).

---

## 1. Filosofia Central: "Tem Imagem + Pipeline Mandou Pintar = Fidelidade Visual Máxima"

Em vez de construir tubos, cilindros, cones ou deformar moldes prontos (`1650v`/`650v`), o **`PipelinePintura3D`** segue 4 princípios fixos:

1. **A forma nasce da imagem de referência (1, 2 ou 3 vistas)** — seja personagem vestida, manequim sem roupa ou quadrúpede/gato — mantendo proporções, recortes, pinceladas e contornos fiéis à arte.
2. **Extração flexível com ferramentas universais:** usa **Landmarker**, **DoG**, **Depth** ou **os 3 combinados** + pincéis artísticos variados, escolhendo a combinação que deixa o modelo mais próximo da imagem.
3. **Triangulação limpa das curvas pintadas + volume `C²` 360°** sem T-junctions e sem balões inflados.
4. **Construtores manifold dedicados** onde há articulação real, aplicando o **Rig Universal** apenas para **Andar**, **Falar** e **Abaixar / Subir os Braços**.

---

## 2. Sequência Oficial do `PipelinePintura3D` (7 Etapas)

```text
[1] Folha Ortográfica de Referência (Frente 0° · Perfil 90° · Costas 180° + Close Facial)
      • Pose recomendada: Pose V aberta (Índigo / Eliana / Maya) ou A-Pose aberta (Lebrom / Elisa)
      • Fundo sólido uniforme para leitura limpa de silhueta, proporções e paleta
        │
        ▼
[2] Landmarker Facial e Craniano Explícito (~92 a 400 pontos semânticos)
      • Olhos, pálpebras superior/inferior, íris, sobrancelhas, nariz, narinas,
        lábios/comissuras, queixo, orelhas, linha capilar, ombros, quadril, dedos
      • Conversão direta pintura (px) -> espaço 3D normalizado
        │
        ▼
[3] Camadas Pintadas Vetoriais / Contínuas (`base`, `shade`, `innerLine`, `outerLine`)
      • Loops fechados (`Pt2[][]`) por camada: pele, cabeça/rosto, top/camisa,
        shorts/saia/calça, cabelo frente/costas, calçados/tênis/botas
      • 2 modos compatíveis de contorno na entrada:
        - Curvas Vetoriais Manuais (`genshin*`, Lebrom, Eliana V3, Elisa)
        - Contorno Contínuo / DoG + Delaunay (`Maya V1`, `Eliana 3D Teste`)
        │
        ▼
[4] Triangulação Direta das Curvas Pintadas (Zero T-Junctions)
      • Limpeza de contorno (`simplifyClosedLoopRDP` / `dedupePts`)
      • Estratégia A: `THREE.ShapeUtils.triangulateShape` + bisseção recursiva pela maior aresta
      • Estratégia B: Delaunay com borda travada (`triangulateContinuousPolygon`)
      • Concentra triângulos menores apenas nas curvas de detalhe (rosto, dedos, busto, flancos)
        │
        ▼
[5] Projeção Volumétrica C² Contínua (Frente +Z / Costas -Z Soldados em 360°)
      • Linha sagital `dMid(y)` / `evalSpineZ(x, y)` garante `dome === 1.0` no eixo central
        e `dome === 0` em toda a costura lateral (`evaluateUnifiedSeamZ`)
      • Perfil suave: `dome = √(1 - (1 - tIn)²)` (sem calombos nem quinas de "biscoito")
      • Perfil lateral 90° calibra curvatura em S da coluna, busto, lordose lombar e glúteos
        │
        ▼
[6] Construtores Manifold Especializados (Substituem Áreas Críticas)
      • Cabeça + Pescoço + Órbita + Olho "Follow-Me" (Remesher Botsch-Kobbelt + PN-Hermite)
      • Cabelo / Peruca 360° (frente 0° + lateral 90° + costas 180° + coroa + forro escuro)
      • Roupas Manifold Conformais (`emitManifoldGrid` + flancos 360° + barras dobradas)
      • Mãos 5 Dedos + Unhas em Sulco Côncavo (recorte da ponta + leito rebaixado)
      • Pés Contínuos (tornozelo soldado na canela + arco plantar + 5 dedos)
        │
        ▼
[7] Renderização WebGL & Rig em Tempo Real (60 FPS)
      • Modos visuais: Pintado, Argila, Zonas/Sem Contorno, Normal e Wireframe
      • Auditoria no palco: Ref. 1:1 / Papel Vegetal, Roupa ao Lado, Cabelo ao Lado, Landmarks
      • Articulação (CPU Zero-GC ou GPU Vertex Skinning): Ações, Braços, 5 Dedos, Boca 3D, Sorrir, Piscar, Olhar
```

---

## 3. Organização dos Métodos Iguais no Mesmo Lugar (Mapeamento Entre Personagens)

Abaixo está o **catálogo centralizado de todos os métodos duplicados** hoje nos arquivos individuais e como cada método converge para o mesmo bloco dentro do **`PipelinePintura3D`**.

### Bloco A — Kernel de Curvas 2D, Catmull-Rom, RDP e Contorno Fechado
> **Função no pipeline:** Normalizar, suavizar, espelhar e gerar faixas/loops limpos (`Pt2[]`) a partir do desenho 2D antes de triangular.

| Método Unificado (`PipelinePintura3D`) | Índigo (`genshinCurvedFlowFront3D.ts`) | Lebrom (`basketballV3PaintedCurved3D.ts`) | Elisa (`verticalTestV3PaintedCurved3D.ts`) | Eliana V3 (`elianaV3PaintedCurved3D.ts`) | Maya (`mayaOilBrushPainting.ts` / `mayaContinuous3DBuilder.ts`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sampleCatmullRom2D` | amostragem de curvas Catmull em `genshinCurvedFlowFront3D` | `createCurveBuilder()` | `sampleCatmull2D()` | `sampleCatmull2D()` | `sampleCatmullRom()` |
| `dedupeContourPts` | limpeza pré-loop | `dedupePts` / `rdpOpenChain` | `dedupePts()` | `dedupePts()` | `dedupePoly()` |
| `simplifyClosedLoopRDP` | `simplifyClosedLoopRDP` + `pointLineSegmentDistance` | `simplifyClosedLoopRDP` + `rdpOpenChain` | — | — | — |
| `makeStrokedRibbon2D` | faixas de traço interno | `makeStrokedRibbonPolygon()` | `makeStrokedRibbon()` | `pushPaintedCurveOnSurface()` | — |
| `mirrorClosedLoopX` | simetria sagital `X=0` | simetria direita→esquerda | `mirrorLoopX()` / `mirrorRightSideClosed()` | espelhamento bilateral | `mirrorRightToClosed()` / `mirrorPolyX()` |
| `buildWeldedBodySilhouette` | contorno soldado da silhueta | `buildV3WeldedBodySilhouetteLoop()` | `buildVerticalTestWeldedBodyLoop()` | `buildElianaWeldedVPoseBodyLoop()` | `buildContinuousFemaleSilhouette()` |
| `buildFastPolygonSpatialIndex` | `compileBoundaryEdges` + `minDistanceToEdges` | `compileBoundaryEdges` + `minDistanceToEdges` | `distToLoopBoundary()` | `distToLoopBoundary()` | `buildFastPolygonIndex` + `fastSignedDist` |

### Bloco B — Triangulação 2D Adaptativa Sem T-Junctions
> **Função no pipeline:** Transformar qualquer loop fechado + furos em malha 2D limpa, refinando apenas regiões curvas.

| Método Unificado (`PipelinePintura3D`) | Índigo (`genshin*`) | Lebrom (`basketballV3*`) | Elisa (`verticalTestV3*`) | Eliana V3 & 3D Teste | Maya (`mayaOilBrushPainting.ts`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `triangulatePaintedLoops` *(modo `shapeUtils`)* | `triangulateEvenOddCurvedLoops()` | `triangulateV3PaintedCurvedLoops()` | `triangulateCurvedLoop()` | `triangulateCurvedLoop()` *(Eliana V3)* | — |
| `triangulateContinuousDelaunay` *(modo `lockedDelaunay`)* | — | — | — | `triangulateContinuousPolygon` *(Eliana 3D Teste)* | `triangulateContinuousPolygon()` + `delaunayFlipInteriorEdges()` |
| `subdivideCurvedManifold` | `subdivideWideCurvedTriangle()` + `pointInPolygon` | `subdivideManifold2DTriangulation()` | bisseção local no loop | subdivisão adaptativa | `triangulateSmoothInterior()` |

### Bloco C — Projeção Volumétrica `C²` e Espinha Sagital 360°
> **Função no pipeline:** Dar profundidade frontal (`+Z`) e traseira (`-Z`) contínua ao corpo desenhado em 2D, mantendo a costura lateral exata (`dome = 0`) e o perfil anatômico em `S`.

| Método Unificado (`PipelinePintura3D`) | Índigo (`genshinCurvedFlowFront3D.ts`) | Lebrom (`basketballV3PaintedCurved3D.ts`) | Elisa (`verticalTestV3PaintedCurved3D.ts`) | Eliana V3 (`elianaV3PaintedCurved3D.ts`) | Eliana 3D Teste & Maya |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `evalSmoothDomeProfile(t)` (`√(1-(1-t)²)`) | `evaluateNormalizedInteriorT()` | `evaluateV3NormalizedInteriorT()` | `smoothDomeProfile(tIn)` | `smoothDomeProfile()` | `smoothDomeProfile()` *(Eliana 3D)* / `roundEdgeDome()` *(Maya)* |
| `evalSagittalSpineZ(x, y)` | integrada em `evaluateUnifiedSeamZ()` | `evaluateV3UnifiedSeamZ()` | `evalVertTestSpineZ()` | `evalElianaSpineZ()` | `evalBodySpineZCenter()` / `evalBodyZCenter()` |
| `evalAnteriorDepthZ(x, y)` | `evaluateUnifiedAnteriorDepthZ()` | `evaluateV3UnifiedAnteriorDepthZ()` | `evalVertTestBodyDepth()` | `evalElianaBodyDepth()` | `evalBodyZFront()` *(Maya)* / `evalAnatomicalHeight()` |
| `evalPosteriorDepthZ(x, y)` | `evaluateUnifiedPosteriorDepthZ()` | `evaluateV3UnifiedPosteriorDepthZ()` | `evalVertTestBodyDepth()` | `evalElianaBodyDepth()` | `evalBodyZBack()` *(Maya)* |
| `evalBodySpanTableAtY(y)` | `buildBodySpanTable()` + `evaluateUnifiedBodySpanAtY()` | `evaluateV3LocalRadius()` | span local por `Y` | span local por `Y` | `smoothMaxThickness()` *(Maya)* |

### Bloco D — Construtor de Cabeça 360°, Órbita Côncava, Olho Follow-Me e Boca 3D
> **Função no pipeline:** Substituir o recorte plano facial por crânio + maxilar + orelhas + pescoço cilíndrico-C + remesher Botsch-Kobbelt + olho côncavo em prato parabólico + boca 3D articulável com dentes/língua.

| Método Unificado (`PipelinePintura3D`) | Índigo (`genshinTrue3DHeadBuilder.ts`) | Lebrom (`basketballV3True3DHeadBuilder.ts`) | Elisa (`verticalTestV3True3DHeadBuilder.ts`) | Eliana V3 (`elianaV3True3DHeadBuilder.ts`) | Eliana 3D Teste (`eliana3dTesteTrue3DHeadBuilder.ts`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `createHeadFacetBuilder()` | `createHeadFacetBuilder()` | `createHeadFacetBuilder()` (cópia) | builder de facetas cranianas | builder de facetas cranianas | builder de facetas + coroa |
| `remeshHeadBotschKobbelt()` *(protegendo `lipSeamTag` 1 e 2)* | `remeshHeadShellAdaptive()` | `remeshHeadShellAdaptive()` | remesh adaptativo facial | remesh adaptativo facial | remesh adaptativo denso |
| `buildHeadAndNeckManifold()` | `buildGenshinTrue3DHeadAndNeck()` | builder completo da cabeça Lebrom | builder completo da cabeça Elisa | builder completo da cabeça Eliana V3 | builder completo + coroa Eliana 3D Teste |
| `evalAdaptiveEdgeLen` & `triEquilateralQuality` | `evalHeadAdaptiveEdgeLen()` / `triEquilateralQuality()` | cópia equivalente | equivalente | equivalente | equivalente |

### Bloco E — Cabelo 360°, Roupas Manifold, Mãos/Unhas e Pés
> **Função no pipeline:** Construir camadas separáveis ("guardar do lado" no palco) e extremidades articuladas estanques sobre o corpo.

| Módulo Unificado (`PipelinePintura3D`) | Índigo | Lebrom | Elisa | Eliana V3 / 3D Teste | Maya V1 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Cabelo / Peruca 360°** (`buildPipelineHair360`) | `buildGenshinTrue3DWig()` + `enforceSkullClearance` + `appendOriginalWigHollowInteriorAndCrown` | `appendV3PaintedHeadbandAndAfroHair3D()` (faixa + afro em camadas pintadas) | `push3DHairLockRibbon()` (franja + mechas prata 3D) | `push3DHairLockRibbon()` + coroa real (`eliana3dTeste`) | `buildCopperHair3D()` (coroa + mechas volumétricas) |
| **Roupas Manifold** (`buildPipelineOutfit360`) | `buildGenshinTrue3DOutfit()` (`emitManifoldGrid`, `appendCurvedFlankWrap3D`, `appendLateralStrip3D`) | `buildV3PaintedUniformSpecs()` + `buildV3ConformalGarmentVertex3D()` + `appendAllV3Garment360LateralWraps()` + `appendV3PaintedHighTopSneakers3D()` | top branco + saia plissada 9 pregas + friso ouro + botas couro (`verticalTestV3PaintedCurved3D`) | vestido + coroa + sapatos | `buildCreamTank3D()`, `buildCargoPants3D()`, `buildLeatherBelt3D()`, `buildCombatBoots3D()`, `buildCroppedOliveJacket3D()` |
| **Mãos & Unhas Côncavas** (`buildPipelineHandsAndNails`) | `buildGenshinTrue3DHandNails()` (`buildSculptedDistalPhalanxAndNail`) | `buildPaintedLeftArmAndFiveFingersChain()` + rig 5 dedos | classificação 5 dedos + rig | classificação 5 dedos | `makeHandFingerAxes()` + dedos triangulados |
| **Pés Contínuos** (`buildPipelineAnatomicalFeet`) | `buildGenshinTrue3DAnatomicalFeet()` (`evalShinCutContour`, `buildSculptedToeAndNail`) | tênis cano alto 360° (`appendV3PaintedHighTopSneakers3D`) | botas couro cano alto conformais | reconstrução dos pés nas costas (`elianaV3PaintedCurved3D`) | coturnos 3D projetados (`buildCombatBoots3D`) |

### Bloco F — Rig, Deformação 60 FPS e Palco WebGL Único
> **Função no pipeline:** Evitar criar um `<*Stage.tsx>` de 1.500 linhas por personagem.

- **Abordagem 1 (CPU Zero-GC — usada em Índigo e Lebrom):** `evaluateDeformedVertex3D` / `evaluateV3DeformedVertex3DInto` usando `Float32Array` pré-alocado, flexão de Rodrigues nos dedos, ombros/cotovelos e cabeça.
- **Abordagem 2 (GPU Vertex Skinning — evoluída em Elisa e Eliana 3D Teste):** atributos de osso/peso gravados direto no `BufferGeometry` e animados por `ShaderMaterial` com uniforms unificados (`uActionTime`, `uArmPose`, `uFingerCurl`, `uSmile`, `uMouthOpen`, `uBlink`, `uEyeGazeX`, `uHeadYaw`, `uHeadPitch`, `uShowHair`, `uShowOutfit`).
- **Padrão oficial escolhido para a unificação futura:** **GPU Vertex Skinning + Fallback CPU Zero-GC**, controlado por um único palco `<PipelinePintura3DStage />` que recebe o `CharacterSpec` de qualquer personagem.

---

## 4. Arquitetura Planejada da Futura Pasta `src/engine/pipelinePintura3D/`

> **Nota:** Esta é a arquitetura-alvo para quando iniciarmos a unificação real do código. **Hoje os arquivos por personagem ainda estão preservados e separados**, sem risco de quebrar nenhum palco que já funciona.

```text
src/engine/pipelinePintura3D/
├── types.ts                        # Contratos: CharacterPaintSpec, Pt2, LayerId, RigUniforms, SeamTable
├── curveKernel.ts                  # Bloco A: Catmull-Rom, RDP, dedupe, mirrorX, ribbons, FastPolygonIndex
├── triangulator.ts                 # Bloco B: ShapeUtils + bisseção sem T-junctions & Locked Delaunay (Maya/Eliana3D)
├── volumeProjection.ts             # Bloco C: smoothDomeProfile C², espinha S, depth anterior/posterior, spans
├── headBuilder.ts                  # Bloco D: Cabeça 360° Botsch-Kobbelt + PN-Hermite + olho Follow-Me + boca 3D
├── wigBuilder.ts                   # Bloco E1: Peruca/Cabelo 360° (frente/perfil/costas + coroa + forro escuro)
├── outfitBuilder.ts                # Bloco E2: emitManifoldGrid + flancos 360° + barras dobradas + calçados
├── extremitiesBuilder.ts           # Bloco E3: Mãos 5 dedos + unhas côncavas & Pés contínuos soldados na canela
├── rigSkinning.ts                  # Bloco F: Pesos anatômicos + Shader GPU unificado (uniforms + shaders Pintado/Argila/Zonas/Normal)
└── characters/                     # SOMENTE DADOS (~300–600 linhas por personagem, ZERO engine duplicada!)
    ├── indigo.spec.ts              # Índigo 360° (antes ~12.300 linhas espalhadas em genshin*)
    ├── lebrom.spec.ts              # Lebrom V3 (antes 6.077 linhas em basketballV3*)
    ├── elisa.spec.ts               # Elisa 3:4 (antes 4.295 linhas em verticalTestV3*)
    ├── elianaV3.spec.ts            # Eliana Princesa V3 (antes 3.985 linhas)
    ├── eliana3dTeste.spec.ts       # Eliana 3D Teste (antes 7.907 linhas)
    └── mayaV1.spec.ts              # Maya V1 Pictórica (antes 5.012 linhas)

src/components/
└── PipelinePintura3DStage.tsx      # 1 único palco Three.js WebGL reutilizado por TODOS os personagens acima
```

### Contrato Mínimo de um Personagem Novo (`CharacterPaintSpec`)

Quando a arquitetura acima for implementada, criar um personagem novo no **`PipelinePintura3D`** exigirá apenas declarar um objeto de especificação (sem reescrever `remeshHeadShellAdaptive`, `subdivideWideCurvedTriangle`, `emitManifoldGrid` nem shaders):

```ts
export interface CharacterPaintSpec {
  id: 'indigo' | 'lebrom' | 'elisa' | 'eliana_v3' | 'eliana_3d_teste' | 'maya_v1' | string;
  displayName: string;
  restPose: 'v_pose' | 'a_pose';
  triangulationMode: 'shapeUtils' | 'lockedDelaunay';
  referenceSheets: {
    front: string;
    side?: string;
    back?: string;
    faceClose?: string;
    aspectRatio: '3:4' | '1:1' | '4:3';
  };
  palette: Record<string, string>;
  landmarks: SemanticLandmarkSet;      // Pontos da folha (rosto, crânio, corpo, mãos, pés)
  silhouetteLoop: Pt2[];               // Contorno fechado base
  depthProfile: SpineAndDepthParams;   // Espinha em S, altura de busto/quadril/tórax, escala C²
  headConfig: HeadSculptParams;        // Órbita, nariz, queixo, orelha, lábios, cor de íris
  hairConfig: HairSculptParams;        // Mechas/camadas 0°/90°/180°, faixa ou afro, fechamento coroa
  outfitLayers: OutfitLayerSpec[];     // Peças conformais, flancos, dobras e calçados
}
```

---

## 5. Regras Inegociáveis do `PipelinePintura3D`

1. **Zero Burlas Estruturais (`scripts/verify-no-burla.mjs`):**
   - **PROIBIDO** usar primitivas prontas (`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`).
   - **PROIBIDO** empilhar anéis trigonométricos (`2 * PI` + `sin`/`cos` em grade), criar UV-spheres (`phi`/`theta`), usar malha pronta (`1650v`/`650v`/`1100v`), extrudar recorte 2D como balão (`sqrt(1 - u*u)`) ou recortar cascas por SDF *(SDF pertence exclusivamente ao pipeline isolado da Sora — ver `docs/11_ENGINE_SDF_3D_SORA_APROVADA.md`)*.
   - **OBRIGATÓRIO** triangular contornos pintados (`THREE.ShapeUtils.triangulateShape` ou `triangulateContinuousPolygon`) sem T-junctions e manter malha estanque nas bordas.
2. **Cabeça e Rosto Esculpidos (Botsch-Kobbelt + PN-Hermite):**
   - Costura labial dupla com tags separadas (`lipSeamTag = 1` superior e `2` inferior) para impedir que o remesher solde os lábios e destrua a abertura bucal 3D.
   - `flippedTris` e `createdEdges` protegidos durante *edge flip* equilátero para nunca gerar buracos ou triângulos invertidos.
   - Olhos em **prato côncavo parabólico** recuado dentro da órbita fechada (`sockBackApex`), evitando o efeito de "globo saltado" de perfil e permitindo que a íris deslize acompanhando a câmera (*Follow-Me*).
   - Cavidade oral traseira escura + língua + arcada dentária superior reais em 3D atrás dos lábios.
3. **Mãos e Unhas sem Adesivo Colado:**
   - As pontas distais são recortadas da malha base (`clipBodyTriangleOutsideFingerTips`) e substituídas por ponta anatômica com **sulco côncavo rebaixado (`border -> trench -> cuticle -> plate`)**.
   - Cada dedo possui `knucklePivot` e `curlAxis` próprios para flexão de Rodrigues sem rasgar a palma.
4. **Cabelo 360° sem Vazio Interno:**
   - Une frente `0°`, lateral `90°` e costas `180°` sobre o envelope craniano, fecha o redemoinho do topo da coroa e gera **forro interno escuro côncavo** para que nenhum ângulo revele parte oca.
5. **Qualidade Visual e Auditoria Obrigatória:**
   - Modos de inspeção no palco (**Ref no Fundo / Papel Vegetal**, **Roupa ao Lado**, **Cabelo ao Lado**, **Aberturas/Landmarks**) permitem auditar anatomia nua, crânio/orelha e encaixe facial independentemente das roupas e do cabelo.
   - Toda alteração passa obrigatoriamente por `npm run lint` (`tsc --noEmit && node scripts/verify-no-burla.mjs`) e `npm run build`.

---

## 6. Inventário Atual Completo dos Arquivos Que Fazem Parte do `PipelinePintura3D`

> Todos os módulos abaixo estão hoje separados por personagem e somam **~39.600 linhas** porque cada personagem duplicou os mesmos métodos dos Blocos A–F. Na fase de consolidação, serão substituídos pelos ~8 módulos compartilhados + 6 arquivos de spec.

### 6.1. Índigo 360° *(Matriz Original — 12.239 linhas — arquivos ainda prefixados com `genshin*`)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/genshinCharacterSpec.ts` | 92 | `characters/indigo.spec.ts` (câmera, alvos e opções) |
| `src/engine/genshinFaceLandmarker.ts` | 379 | `characters/indigo.spec.ts` (92 landmarks faciais/cranianos) |
| `src/engine/genshin2dVectorData.ts` | 123 | `characters/indigo.spec.ts` (passes delta `base`, `shade`, `innerLine`, `outerLine`) |
| `src/engine/genshin2dPainter.ts` | 1.097 | Renderizador 2D auxiliar dos passes pintados |
| `src/engine/genshinCurvedFlowFront3D.ts` | 2.657 | Blocos A, B, C, F (Curvas, `ShapeUtils`, Bisseção, `C²` e Deformação CPU) |
| `src/engine/genshinTrue3DHeadBuilder.ts` | 1.570 | Bloco D (Cabeça Botsch-Kobbelt, Olho Follow-Me, Boca 3D) |
| `src/engine/genshinTrue3DWigBuilder.ts` | 828 | Bloco E1 (Peruca 3D 3 vistas + forro interno) |
| `src/engine/genshinTrue3DOutfitBuilder.ts` | 1.382 | Bloco E2 (`emitManifoldGrid` + flancos 360°) |
| `src/engine/genshinTrue3DHandNailsBuilder.ts` | 753 | Bloco E3 (Recorte distal + unhas em sulco côncavo) |
| `src/engine/genshinTrue3DFootBuilder.ts` | 908 | Bloco E3 (Pés contínuos soldados na canela + 5 dedos) |
| `src/engine/genshinStudioProps3D.ts` | 782 | Props e sombra de palco |
| `src/components/GenshinHollowFront3DViewport.tsx` | 1.669 | `PipelinePintura3DStage.tsx` (versão Índigo) |
| `src/assets/images/genshin_*.jpg` | — | 4 folhas de referência (`anime_ref`, `vpose_palms_back`, `vpose_side`, `vpose_back`) |

### 6.2. Lebrom V3 *(antigo Basquete V3 — 6.077 linhas)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/basketballV3PaintedCurved3D.ts` | 3.069 | Blocos A, B, C, E1/E2, F (Curvas, `ShapeUtils`, `C²`, uniforme + afro em faixas, tênis, deformação) |
| `src/engine/basketballV3True3DHeadBuilder.ts` | 1.564 | Bloco D (Cópia direta da cabeça Botsch-Kobbelt + olho Follow-Me da Índigo) |
| `src/components/BasketballPlayer3DStage.tsx` | 1.445 | `PipelinePintura3DStage.tsx` (versão Lebrom) |
| `src/assets/images/basketball_player_ref_sheet_1796772181539.jpg` | — | Folha de referência dupla (Frente 0° + Diagonal 3/4) |

### 6.3. Elisa (3:4) *(antigo Teste Vertical 3:4 — 4.295 linhas)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/verticalTestV3Landmarker.ts` | 574 | `characters/elisa.spec.ts` (254+ landmarks em 4 painéis `896×1200` + paleta prata/petróleo/ouro) |
| `src/engine/verticalTestV3PaintedCurved3D.ts` | 1.192 | Blocos A, B, C, E (Curvas Catmull, `ShapeUtils`, `C²`, mechas prata, saia plissada 9 pregas, botas) |
| `src/engine/verticalTestV3True3DHeadBuilder.ts` | 711 | Bloco D (Cabeça Botsch-Kobbelt + olho Follow-Me + boca 3D da Elisa) |
| `src/components/VerticalTestV3Stage.tsx` | 1.819 | `PipelinePintura3DStage.tsx` (versão Elisa com GPU Vertex Skinning V3 + modo 16-bit + Papel Vegetal 4 vistas) |
| `src/assets/images/vertical_test_3_4_*.jpg` | — | Folha vertical 3:4 (`896×1200`) em 4 painéis |

### 6.4. Eliana Princesa V3 *(3.985 linhas)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/elianaV3Landmarker.ts` | 1.103 | `characters/elianaV3.spec.ts` (landmarks + traços de `eliana_master_datasheet_1796851694623.jpg`) |
| `src/engine/elianaV3PaintedCurved3D.ts` | 1.548 | Blocos A, B, C, E (Curvas 3 vistas + pés reconstruídos de costas) |
| `src/engine/elianaV3True3DHeadBuilder.ts` | 708 | Bloco D (Cabeça Botsch-Kobbelt) |
| `src/components/ElianaAnime3DStage.tsx` | 626 | `PipelinePintura3DStage.tsx` (versão Eliana V3) |

### 6.5. Eliana 3D Teste *(7.907 linhas — variação com contorno DoG + Spray Grid + Coroa)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/eliana3dTesteDogContours.ts` | 44 | Extração DoG de contorno |
| `src/engine/eliana3dTesteLandmarker.ts` | 1.312 | `characters/eliana3dTeste.spec.ts` (400 landmarks: 150 rosto + 250 corpo/coroa) |
| `src/engine/eliana3dTestePaintedCurved3D.ts` | 1.586 | Blocos B (`triangulateContinuousPolygon` Delaunay), C (`C²`), E (coroa + pintura spray grid) |
| `src/engine/eliana3dTesteTrue3DHeadBuilder.ts` | 3.166 | Bloco D (Cabeça Botsch-Kobbelt densa + coroa real + sardas em shader) |
| `src/components/Eliana3DTesteStage.tsx` | 1.799 | `PipelinePintura3DStage.tsx` (GPU skinning + Papel Vegetal 1:1 + 16-bit Pixel) |

### 6.6. Maya V1 *(5.012 linhas — ramo pictórico guache + Delaunay contínuo)*
| Arquivo | Linhas | Bloco Equivalente no `PipelinePintura3D` |
| :--- | :---: | :--- |
| `src/engine/mayaOilBrushPainting.ts` | 1.030 | Blocos A & B (Silhueta contínua, `FastPolygonIndex`, `triangulateContinuousPolygon` Delaunay borda travada, pintura guache/AO) |
| `src/engine/mayaHairAndOutfitBuilder.ts` | 1.096 | Figurino frontal contínuo + cabelo ruivo |
| `src/engine/mayaContinuous3DBuilder.ts` | 1.762 | Blocos C & E (`evalBodyZCenter/Front/Back`, jaqueta olive, calça cargo, cinto, coturnos, cabelo cobre 360°) |
| `src/components/MayaFrontPaintGPUStage.tsx` | 1.124 | `PipelinePintura3DStage.tsx` (versão Maya com shaders Fortiche 3D) |

### 6.7. Orquestrador Comum das Abas do Estúdio
- `src/components/AnimeOriginal2DStudio.tsx` (2.830 linhas) — shell unificado do estúdio com abas (**Elisa**, **Eliana Princesa**, **Eliana 3D Teste**, **Lebrom V3**, **Sora**, **Maya**, **Índigo**, **Importados**), modos (`Pintado`, `Argila`, `Zonas`, `Normal`), iluminação e controles de rig.
- `src/components/unifiedEngineTypes.ts` (73 linhas) — contratos comuns de pose, foco, câmera e iluminação.
