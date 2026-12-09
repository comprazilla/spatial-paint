# AGENTS.md — Female Base Studio V2 (Regras, Arquitetura e Skills)

Este repositório contém o **Female Base Studio V2**, um estúdio interativo 3D/2D estilizado (inspiração *Arcane / Fortiche* e ilustração 2D com contorno) baseado em uma malha anatômica estrutural real (`Arcane-Base-V2-RealMesh`, 1.650 vértices espelhados na base, refinada com subdivisão seletiva sem T-junctions e retopologia híbrida Quads + Triângulos).

> **PASSO 1 OBRIGATÓRIO (ANTES DE ESCREVER QUALQUER CÓDIGO DE PERSONAGEM OU MALHA):**
> 0. **PRIMEIRA AÇÃO OBRIGATÓRIA:** Ler e executar `node scripts/verify-no-burla.mjs` **ANTES** de criar ou alterar qualquer arquivo de geometria.
>    - O `verify-no-burla.mjs` varre **automaticamente** TODOS os arquivos novos em `src/engine/` e `*Stage.tsx` / `*Viewport.tsx`, com **trava estrutural** que bloqueia (mesmo se a função for renomeada!): anéis/tubos trigonométricos empilhados (`2*PI` + `sin`/`cos` em grade linha-a-linha), cabeça/corpo em grade polar UV-Sphere (`phi`/`theta`), balão inflado de recorte 2D (`sqrt(1 - u*u)`), primitivas prontas e reuso da malha `1650v`.
>    - **TRAVA PÓS-CONSTRUÇÃO (NUNCA MOSTRAR VIOLAÇÃO AO USUÁRIO):** Depois de gerar, executar obrigatoriamente `node scripts/verify-no-burla.mjs` e checar a topologia/wireframe. Se disparar qualquer bloqueio ou aparecer tubo/anel empilhado/grade esférica, **ABORTAR E DESCARTAR imediatamente — NUNCA mostrar esse resultado ao usuário.**
>
> **LEITURA OBRIGATÓRIA ANTES DE ALTERAR QUALQUER CÓDIGO:**
> 1. `docs/01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md` — **Regras inegociáveis de modelagem/polígonos** (base mínima de qualidade atual, proibição de tubos/cilindros repetidos e atalhos com esferas/bolas, encaixe anatômico real de polígonos).
> 2. `docs/02_HYBRID_RENDERING_AND_HAIR_2D_SKILL.md` — **Pipeline Híbrido WebGL + Canvas 2D + Engine de Cabelo 2D (`StudioHair2D`)**.
> 3. `docs/03_UI_HONEYCOMB_AND_ISOLATION_SPEC.md` — **Interface Espacial em Colméia (`HoneycombNav`), Isolamento Anatômico e Regras de Design**.
> 4. `docs/04_GAMEPLAN_E_PROXIMOS_PASSOS.md` — **Plano exato já aprovado pelo usuário para continuar imediatamente**.
> 5. `docs/05_MALHA_GERADA_E_PROIBICAO_DE_BURLA.md` — **PROIBIÇÃO EXPLÍCITA (10ª VIOLAÇÃO REGISTRADA): Proibido usar cones, círculos/anéis empilhados (`drawSpatialAnatomicalRing`), tubos ou emendar a malha pronta `1650v`**.
> 6. `docs/06_PIPELINE_SPATIAL_PAINT_E_RIGGING_RASCUNHO.md` — **Rascunho Técnico — Pipeline Spatial Paint 3D, Malha de Rosto, Juntas e Rigging**.
> 7. `docs/07_PERSONAGEM_ANIME_CASUAL_3D_COMO_FAZER.md` — **Personagem de Anime Casual 3D: Como Fazer (Pintura antes da malha, ferramentas, prompts, landmarker e conflitos/correções)**.
> 8. `docs/08_11A_VIOLACAO_MAYA_PROCEDURAL_360_PROIBIDO.md` — **PROIBIÇÃO EXPLÍCITA (11ª VIOLAÇÃO REGISTRADA — MAYA PROCEDURAL 360°): Pedido literal do usuário, prompt exato da Maya, como o agente burlou via arquivo novo + renomeação de anéis (`bridgeGrid`/`sin`/`cos`) + regra colocada por último em vez de Passo 1**.
> 9. `docs/09_MAYA_V1_PROCEDURAL_PROCESSO_3D.md` — **Maya v1 Procedural: Documentação completa do processo (silhueta contínua + Lawson Delaunay → pintura volumétrica → 3D 360° estanque sem anéis/tubos/bolas, correções visuais e limitações conhecidas para a v2)**.



---

## 1. Stack e Comandos do Projeto

- **Frontend**: React 19 + TypeScript 7 (`strict`) + Vite 8 + Tailwind CSS v4 (`@import "tailwindcss";` em `src/index.css`).
- **3D Engine**: Three.js (`0.187+`) com materiais `MeshStandardMaterial` / `MeshPhysicalMaterial` + `onBeforeCompile` para *terminator* quente e *rim light*, outline *inverted-hull*, iluminação via `RoomEnvironment`.
- **2D Engine / Overlays**: HTML5 Canvas 2D puro para renderização 2D alternativa (`StudioRenderer2D`), overlay facial (`renderFaceOverlayOnly`) e cabelo ilustrado 2D (`StudioHair2D`).
- **Ícones**: `lucide-react`.
- **Porta do dev server**: `3000` (`npx vite --port=3000 --host=0.0.0.0`).
- **Verificação obrigatória após edições**:
  - `npm run lint` (`tsc --noEmit`) — zero erros de tipagem.
  - `npm run build` (`vite build`) — build de produção limpo.

---

## 2. Regras Inegociáveis de Engenharia e Modelagem (Zero Slop)

### A. Construção de Malha e Polígonos (PRIORIDADE MÁXIMA)
0. **REGRA ZERO INEGOCIÁVEL — 100% 3D PROCEDURAL NO THREE.JS (IMAGEM É APENAS REFERÊNCIA, NUNCA O MODELO FINAL)**:
   - **TODO personagem, criatura, roupa, cabelo, mão, rosto, boca e olho é construído em 3D PROCEDURAL VERDADEIRO no Three.js**, com geometria 3D real em 360° e articulação funcional real: **dedos individuais que dobram, boca 3D que abre/sorri/fala, olhos em órbitas 3D reais e membros articulados**.
   - **IMAGEM É EXCLUSIVAMENTE REFERÊNCIA** (para extrair medidas, proporções, landmarks faciais/corporais e paleta de cores). **A imagem NUNCA é usada como malha final, textura recortada de corpo inteiro ou cartão 2D/2.5D.**
   - **PROIBIÇÃO ABSOLUTA E PERMANENTE (ZERO BURLA)**: É estritamente PROIBIDO recortar imagem 2D (alpha/flood-fill) e inflar como almofada/biscoito (*visual hull* / EDT *inflation* / Monster Mash / placa extrudada frente-e-costas), fazer *billboard* ou cartão 2.5D/parallax fingindo que é 3D, ou colar cartões 2D de expressão facial em cima do rosto no lugar de modelar e articular boca/rosto em 3D real. Qualquer solução onde não seja possível mexer os dedos em 3D e mexer a boca em 3D viola esta regra e deve ser descartada imediatamente.
1. **REGRA PERMANENTE — POLÍGONOS EFICIENTES TRIANGULADOS COM CURVAS (PADRÃO DA INDÚSTRIA, ZERO REPETIÇÃO INÚTIL, ZERO QUADRADOS BLOCADOS E ZERO BALÕES)**:
   - Toda malha estrutural é construída com **polígonos eficientes triangulados ao longo das curvas anatômicas** (onde a triangulação entre curvas vizinhas segue o fluxo natural da forma, padrão clássico da indústria).
   - **PROIBIDO repetir grades densas inúteis**: superfícies amplas usam poucos polígonos limpos; triângulos menores concentram-se apenas nas curvas de detalhe e articulações.
   - **PROIBIDO fazer quadrados blocados** (grades ortogonais retas tipo voxel/Minecraft) e **PROIBIDO fazer balões / bolas / esferas infladas** para cabeça, rosto, tronco, articulações ou membros.
2. **NUNCA repetir só tubos e cilindros** para braços, pernas, pescoço, tronco ou cabelo. Cada membro e articulação tem seção transversal anatômica variável, assimetria muscular, planos faciais escultóricos e dobras articulares contínuas.
3. **NUNCA fazer bolas / esferas para agilizar o processo** (proibido colar esferas no ombro, cotovelo, joelho, cabeça, dedo ou cabelo afro 3D). Volume se constrói analisando o **encaixe topológico dos polígonos em curva** com a vizinhança.
4. **Analisar como encaixar os polígonos antes de gerar ou redimensionar geometria**:
   - Manter malha **100% manifold** (`nonManifoldEdges === 0`) e **simetria em `X = 0`** (`sym: true`).
   - Preservar **costuras sem T-junctions** em qualquer subdivisão seletiva (`subdivideSelectedTriangles` divide vizinhos com 1 ou 2 arestas marcadas ao meio).
   - Usar **retopologia híbrida intencional** (`convertHybridZonesToQuads`): polígonos amplos no crânio e eixos suaves; triângulos curvos preservados no terço médio do rosto (olhos, zigomático, nariz, lábios) e dígitos onde o fluxo curvo evita *pinching*.
   - Em reduções proporcionais (ex.: **`Infantil 650v`** a partir da `650v`), preservar 100% da conectividade topológica, ajustando proporções anatômicas juvenis (estatura ancorada no chão `Y = -412`, tórax infantil sem busto adulto, relação cabeça/corpo juvenil) sem quebrar o rig nem perder nenhum movimento.
   - Alinhar encaixes rígidos (ex.: 20 leitos/unhas em `buildCleanNailSockets`) via **raycast Möller–Trumbore** na superfície dorsal real + **cavidade côncava rebaixada na pele subjacente** para eliminar z-fighting e interpenetração.
5. **A base mínima de qualidade é a malha estrutural real** (`650v` / `1.100v` / `1.650v` e `refineHandRegion`). Qualquer nova peça anatômica, proporção infantil, roupa ou acessório 3D deve igualar ou superar essa precisão de encaixe.
6. **REGRA DE OURO SOBRE NUANCES DE COMANDO ("COMO FAZER" ≠ "COPIAR / REUTILIZAR") E OBRIGAÇÃO DE PERGUNTAR ANTES DE GERAR**:
   - **Fluxo 1 — "Gere imagens da personagem em 3 posições e pinte por cima para fazer a 3D"**:
     1. Gera as 3 folhas ortográficas de referência (`generate_image`: Frente `0°`, Lateral `90°`, Costas `180°`).
     2. Vetoriza/pinta as camadas (`base`, `shade`, `innerLine`, `outerLine`) por cima dessas 3 vistas.
     3. Triangula as curvas pintadas (`triangulateShape`) e constrói o 3D 360° articulado.
   - **Fluxo 2 — "Pinte do zero / Construa do zero / Não gere imagem de referência / Não olhe a personagem anterior"**:
     1. **PROIBIDO chamar `generate_image`** (zero imagem de referência gerada por IA).
     2. **PROIBIDO olhar, importar, parametrizar (`variant`) ou copiar coordenadas/módulos de outra personagem pronta** (`genshin2dVectorData.ts`, `genshinCurvedFlowFront3D.ts`, `genshinTrue3DHeadBuilder.ts`, `genshinTrue3DFootBuilder.ts`, `genshinTrue3DHandNailsBuilder.ts`, `genshin2dPainter.ts`). Reutilizar o manequim, cabeça, mãos, braços, tronco ou pés de outra personagem e só trocar roupa/cabelo/cor por cima **É CÓPIA/REUTILIZAÇÃO, NÃO É CONSTRUIR DO ZERO**.
     3. Constrói a nova personagem em **arquivos 100% independentes**, pintando do zero absoluto (do calçado/pé até a cabeça, nas 3 vistas Frente, Lateral e Costas) com proporções, pose, traços faciais, mãos/dedos, pés, roupa e cabelo próprios, aplicando apenas a *metodologia* de engenharia (`docs/01` e `docs/07`: pintura vetorial em curvas -> landmarker próprio -> triangulação de curvas sem T-junctions -> volume 3D 360° articulado).
   - **Obrigação de Perguntar Antes de Gerar**: Se qualquer detalhe do pedido (fluxo com ou sem referência, pose exata, estilo do traço, peças de roupa ou onde a personagem deve abrir na interface) não estiver 100% claro, **PARE e PERGUNTE ao usuário antes de gerar código ou malha**, para nunca desperdiçar tokens fazendo o que não foi pedido.

### B. Renderização de Cabelo e Rosto (Arquitetura Híbrida)
- Cabelo **NÃO é malha 3D de tubos ou esferas** (que parecem peruca/capacete/massinha). O render ativo de cabelo usa **`StudioHair2D`** em **2 camadas Canvas 2D (`#hairBackCanvas` atrás do WebGL e `#overlay2dCanvas` na frente do WebGL)** ancoradas em 5 vértices vivos do crânio 3D (`computeHeadFrame`).
- **Regra de movimento Idle**: Zero vento artificial em pose parada (`action === 'idle'`); movimento de pontas/cachos responde apenas à respiração, ações (`walk`, `jump`, etc.) e inércia angular de giro da cabeça (`lagYaw`).

### C. Performance em Navegador (60 FPS + WebGL em Hardware/Software)
- **Zero alocações por frame** nos loops quentes (`deform.ts`, `renderer3d.ts`, `renderer2d.ts`, `clothLayer.ts`, `shortsLayer.ts`): usar `Float32Array` pré-alocados (`MeshShell.restX/Y/Z`, `vNorms`, `fCenters`, `px/py/pz`) e variáveis de módulo (`_tmpColor`, `_tmpMat4`, `_tmpVec`).
- Manter cache de matrizes/índices na GPU por `IsolationPart` (`bodyPartIndices`) para trocar parte isolada sem recriar `BufferGeometry`.

### D. Interface e Tema (Claro & Escuro)
- **Menu Colméia dentro do canvas** (`src/components/HoneycombNav.tsx`): clique em `Corpo` expande sub-hexágonos (`Inteiro`, `Rosto`, `Mãos`, `Braços`, `Pernas`, `Pés`, `Medidas`), isolando a parte no canvas e enquadrando a câmera automaticamente.
- **Somente UM card inspetor** aberto por vez à direita (`max-w-[300px]`), sem clutter.
- **Suporte Dual Theme obrigatório** via `.dark` no `<html>` (modo `paper` claro + modos `fortiche`/`zaun` escuros), sem pills decorativos estáticos ou indicadores falsos de telemetria.

---

## 3. Mapa de Arquivos do Repositório

| Arquivo | Responsabilidade |
| :--- | :--- |
| `src/App.tsx` | Estado do estúdio, loop `requestAnimationFrame` 60fps, orquestração dos 3 canvas (`#hairBackCanvas`, WebGL, `#overlay2dCanvas`), câmera e shell ativo. |
| `src/engine/types.ts` | Todos os tipos (`MeshShell`, `BodyAndHandRig`, `FaceRigMeta`, `IsolationPart`, `HairLayerState`, etc.). |
| `src/engine/meshEngine.ts` | Carregamento do JSON espelhado (`FEMALE_BASE_1650_URL`), Catmull-Clark com costura `X=0`, parser `.GLB`, decimação, análise e `faceMatchesIsolation`. |
| `src/engine/handRig.ts` | **Coração da qualidade de malha**: simplificação segura (`simplifyLowPriorityBodyZones`), subdivisão manifold sem T-junction (`subdivideSelectedTriangles`), relaxamento tangencial, Taubin, escultura facial (`applyReferenceFaceSculpt`), orelhas, retopologia híbrida, 20 cavidades/unhas com raycast, e rigging topológico completo (`bakeBodyAndHandRig`). |
| `src/engine/deform.ts` | Morfologia anatômica (morphs, respiração), LBS 5-ossos de pernas/pés, LBS 3-falanges de dedos e **micro-reconstruções biomecânicas pré-LBS** (`vRebuildHeat`). |
| `src/engine/clothLayer.ts` | Regata (`TankTopShell`) com pinos magnéticos de clavícula/busto/costas/cava e alças superiores *single-sided*. |
| `src/engine/shortsLayer.ts` | Shorts (`ShortsShell`) com **binding baricêntrico exato nos triângulos da pelve/coxas** + barra dobrada realista. |
| `src/engine/hair2d.ts` | Engine ativo de cabelo pintado 2D em camadas (`StudioHair2D`: Back + Front + Root Melt + Baby Hairs). |
| `src/engine/hairLayer.ts` | Paletas de cor (`HAIR_PALETTES`) e estado padrão (`DEFAULT_HAIR_LAYER`) + gerador legado de malha 3D (não usar para render visual principal). |
| `src/engine/renderer3d.ts` | Renderizador Three.js WebGL (pele com terminator + rim shaders, outline inverted-hull, roupas, sombras, wireframes e buffers por `IsolationPart`). |
| `src/engine/renderer2d.ts` | Renderizador 2D em Canvas puro (`StudioRenderer2D`) e camada de traço facial (`renderFaceOverlayOnly`: olhos, cílios, sobrancelhas, nariz, lábios e sardas baricêntricas). |
| `src/components/HoneycombNav.tsx` | Menu hexagonal em colméia axial flutuante dentro do canvas. |
| `src/components/FaceControlsPanel.tsx` | Controles de cabelo 2D (`Estilo`, `Cor`, `Volume`, `Movimento`), expressões faciais e parâmetros finos. |
| `src/components/HandControlsPanel.tsx` | Controles individuais dos 5 dedos, abertura, punho e presets de mão. |
| `src/components/AnalysisDrawer.tsx` | Gaveta de auditoria de topologia (vértices, faces, arestas não-manifold, zonas anatômicas). |
| `src/engine/universalBrush360Engine.ts` | **Engine Universal de Pincéis Artísticos & Cruzamento 3-Vistas 360°**: pincel caligráfico com pressão, pincel chato/guache estilo *Fortiche*, pincel rake multi-cerdas, manchas de guache e triangulação direta de pinceladas (`triangulatePaintedBrushContour`). |
| `src/engine/sakuraStandalone2DPainter.ts` | Pintador de pinceladas 2D 100% independente da **Sakura Twin-Tails Casual** (3 vistas ortográficas do zero, zero importação dos arquivos `genshin*`). |
| `src/engine/sakuraStandalone3DBuilder.ts` | Construtor 3D procedural 360° 100% independente da **Sakura Twin-Tails Casual** (malha nascida 100% das pinceladas, maria-chiquinha com cerdas rake, blusa cropped com guache assimétrico, legging, chinelos e braços erguidos articulados). |
| `src/engine/catBrushed360Builder.ts` | Construtor 3D/2D 100% independente do **Gato Pincelado 360° (Do Zero)**, provando que a engine universal de pincéis constrói quadrúpedes com tronco em `Z`, 4 patas separadas, focinho felino, olhos côncavos e cauda em `S`. |
| `src/engine/mayaOilBrushPainting.ts` | Silhueta anatômica contínua + triangulação isotrópica Delaunay com borda travada (`triangulateContinuousPolygon`) + relevo/AO da **Maya v1 Procedural**. |
| `src/engine/mayaHairAndOutfitBuilder.ts` | Paleta, cabelo ruivo e figurino completo contínuo da **Maya v1 Procedural** (etapa frontal validada). |
| `src/engine/mayaContinuous3DBuilder.ts` | Evolução estanque 3D 360° da **Maya v1 Procedural** (espinha em S, frente/costas assimétricas, jaqueta fechada nas costas, cabelo 360° e coturnos projetados). |
| `src/components/MayaFrontPaintGPUStage.tsx` | Palco Three.js WebGL 3D 360° interativo da **Maya v1 Procedural** com órbita livre, shaders Fortiche 3D e inspeção de malha. |
| `src/engine/soraAnime3DEngine.ts` | Motor 3D procedural contínuo 100% sem emenda da **Sora v1 Anime** (Pose V aberta para cima, olhos côncavos + globos oculares 3D, 5 dedos nas mãos e pés, cabelo curto bob, camiseta preta, moletom até o tornozelo, chinelo em Y e rig vivo facial + braços). |
| `src/components/SoraAnimeV1Stage.tsx` | Palco Three.js WebGL 3D 360° da **Sora v1 Anime** com sombreamento anime cel-painterly estilo Índigo, shader de íris Genshin e controles de rig ao vivo. |
| `src/assets/images/character_hair_ref_1796142065326.jpg` | **Folha de referência oficial 3-vistas** (frente, 3/4, perfil) usada como alvo anatômico do rosto e cabelo. |
