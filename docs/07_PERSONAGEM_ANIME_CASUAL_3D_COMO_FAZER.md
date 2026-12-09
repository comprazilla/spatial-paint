# 07 — Personagem de Anime Casual 3D: Como Fazer (Do Desenho/Pintura ao 3D Procedural Completo)

> **Propósito deste guia:** Registrar de forma clara, técnica e reproduzível tudo o que foi construído no módulo **Personagem Anime Casual 3D (Pose V — Estilo Cel-Anime / Genshin)** — cobrindo a **mudança de mentalidade** (*parar de pensar primeiro em malha genérica e partir direto da pintura e das curvas*), **todas as ferramentas utilizadas**, **as 4 imagens de referência geradas e especificações de prompt**, **o uso do Landmarker facial/craniano**, **a arquitetura 3D procedural de cada parte anatômica** e **o histórico completo de conflitos, bugs e correções geradas**.

---

## 1. Visão Geral e Mudança de Paradigma ("Parar de Pensar em Malha e Ir Direto para a Pintura")

### Por que o jeito tradicional de "montar tubos e anéis primeiro" falhou
Nas tentativas anteriores do projeto (documentadas em `docs/05_MALHA_GERADA_E_PROIBICAO_DE_BURLA.md`), a abordagem tradicional começava pensando em **malha genérica antes da estética**:
- Ou puxava uma malha pronta (`FEMALE_BASE_1650_URL` / `650v`) tentando torcê-la sobre uma pose;
- Ou empilhava seções transversais circulares/cônicas em altura (`drawSpatialAnatomicalRing`, `AnatomicalCrossSectionSpec`) e depois recortava roupas por SDF (`extractClippedConformalGarment`).

Esse método gerava três problemas crônicos:
1. **Silhueta tubular/cônica ("manequim de cilindros"):** o corpo e o rosto perdiam o traço firme e os ângulos da ilustração anime.
2. **Briga entre pintura e topologia:** tentar "pintar por coordenada `Y`" depois da malha pronta fazia cores vazarem (ex.: alça amarela vazando para bolsos traseiros) e bordas de decotes ficarem serrilhadas.
3. **Remendos desconexos:** cada ajuste no busto, quadril ou cabelo exigia mexer manualmente em dezenas de anéis horizontais.

### A Virada de Chave: "Pintura Antes da Malha" + Construtores Anatômicos em 360°
A abordagem que resolveu o problema inverteu a ordem de criação — documentada e implementada entre `src/engine/genshin2dVectorData.ts`, `src/engine/genshin2dPainter.ts`, `src/components/AnimeOriginal2DStudio.tsx` e `src/engine/genshinCurvedFlowFront3D.ts`:

```text
1. Imagens Ortográficas de Referência (Frente 0° + Lado 90° + Costas 180°)
        │
        ▼
2. Passes Vetoriais de Pintura 2D (`RAW_GENSHIN_VECTOR_PASSES`)
   ├── base (silhueta preenchida)
   ├── shade (sombras cel)
   ├── innerLine (traços anatômicos e dobras internas)
   └── outerLine (contorno externo)
        │
        ▼
3. Triangulação Direta das Curvas Pintadas + Subdivisão Sem T-Junctions
   ├── Simplificação RDP (`simplifyClosedLoopRDP`)
   ├── Aninhamento Par-Ímpar (`triangulateEvenOddCurvedLoops` + `THREE.ShapeUtils.triangulateShape`)
   └── Bisseção Adaptativa pela Maior Aresta (`subdivideWideCurvedTriangle`)
        │
        ▼
4. Projeção Volumétrica C² Contínua (`dome = √(1 - (1 - tIn)²)`) + Módulos 3D Reais
   ├── Corpo, Busto, Lombar e Glúteos (`evaluateUnifiedAnteriorDepthZ` / `PosteriorDepthZ`)
   ├── Cabeça, Crânio, Olho "Follow-Me", Orelha, Boca/Dentes (`genshinTrue3DHeadBuilder.ts`)
   ├── Peruca 3D 360° das 3 vistas pintadas (`genshinTrue3DWigBuilder.ts`)
   ├── Roupas Manifold (`genshinTrue3DOutfitBuilder.ts`)
   ├── Mãos 5 Dedos + Unhas em Sulco Côncavo (`genshinTrue3DHandNailsBuilder.ts`)
   └── Pés Contínuos + Arco Plantar + 5 Dedos/Unhas (`genshinTrue3DFootBuilder.ts`)
```

**O que mudou na prática ao ir direto para a pintura:**
- Em vez de inventar um tronco ou uma franja "do nada" em coordenadas 3D cegas, **a pintura vetorial já nasce com a forma exata do desenho** (recorte do olho, mecha do cabelo, contorno do shorts, curva da cintura).
- O usuário pode acompanhar **4 camadas visuais em tempo real** no estúdio (`GenshinHollowFront3DViewport.tsx` e `AnimeOriginal2DStudio.tsx`):
  1. **`1. Ref no Fundo (Centro)`**: projeta os planos ortográficos das 3 vistas (`0°`, `90°`, `180°`, `opacity = 0.30`) para conferência visual direta.
  2. **`2. Roupa ao Lado (No Ar)`**: desloca crop top e shorts para `PARKED_CLOTHES_OFFSET_3D = [385, -45, -185]`, deixando o corpo nu visível para checar anatomia (clavícula, busto, cintura, quadril, glúteos).
  3. **`3. Cabelo Frente/Lado (No Ar)`**: estaciona frente/costas da peruca em `PARKED_HAIR_OFFSET_3D = [-290, -295, 0]` e referência lateral em `[-55, -215, -335]`, permitindo auditar o crânio careca, occipital, nuca e orelhas.
  4. **`4. Aberturas (Olhos/Boca)`**: exibe os pontos e arames 3D do Landmarker facial.

### 1.1. Distinção Crítica de Comando: "Como Fazer" (Metodologia) ≠ "Copiar / Reutilizar Outra Personagem"

Este documento ensina **COMO FAZER** (a metodologia de engenharia: pintar curvas primeiro -> mapear aberturas/landmarks -> triangular curvas sem T-junctions -> projetar volume 3D 360° articulado). Ele **NÃO** é uma autorização para copiar ou reutilizar os arquivos e coordenadas da personagem azul quando o usuário pede uma nova personagem do zero.

Existem **duas nuances de comando completamente diferentes** que o agente deve distinguir e respeitar estritamente:

| Critério | **Modo 1: Com Imagem de Referência em 3 Posições** (*"gere imagens da personagem em 3 posições e pinte por cima para fazer a 3D"*) | **Modo 2: Pintar e Construir 100% do Zero Sem Referência** (*"pinte do zero, construa do zero, não gere imagem de referência, não olhe a personagem anterior"*) |
| :--- | :--- | :--- |
| **Geração de Imagem (`generate_image`)** | **SIM** — Gera as 3 vistas ortográficas (`0°`, `90°`, `180°`) primeiro. | **PROIBIDO** — Zero uso de `generate_image` e zero imagem pronta no fundo. |
| **Relação com a Personagem Anterior (`genshin*`)** | Usa o pipeline de decalque sobre as novas imagens geradas. | **ISOLAMENTO TOTAL (ZERO REUTILIZAÇÃO)**: É **proibido** importar, olhar, copiar coordenadas ou adicionar `variant` dentro de `genshin2dVectorData.ts`, `genshinCurvedFlowFront3D.ts`, `genshinTrue3DHeadBuilder.ts`, `genshinTrue3DFootBuilder.ts`, `genshinTrue3DHandNailsBuilder.ts` ou `genshin2dPainter.ts`. |
| **Corpo, Cabeça, Mãos e Pés** | Traçados a partir das 3 imagens de referência geradas. | **Pintados e esculpidos 100% do zero** em módulos próprios, do calçado/pé até a cabeça, com proporções, pose de braços/mãos, rosto/landmarker e anatomia próprios. |
| **Regra de Confirmação Prévia** | Se houver qualquer dúvida sobre as 3 poses ou estilo, perguntar antes de gerar. | **Perguntar e alinhar exatamente o que o usuário quer antes de escrever código**, sem nunca entregar remendo sobre o manequim de outra personagem. |

---

## 2. Ferramentas, Bibliotecas e Scripts Utilizados

| Categoria | Ferramenta / Módulo | Papel no Pipeline |
| :--- | :--- | :--- |
| **Geração de Referências** | `generate_image` (modelo de imagem, proporção `3:4`) | Geração da folha base e das vistas ortográficas alinhadas em Pose V sobre fundo `#f6f3ee`. |
| **Frontend & UI** | **React 19** (`19.2.3`) + **TypeScript 7** (`strict`) + **Vite 8** + **Tailwind CSS v4** + **lucide-react** | Interface do estúdio (`AnimeOriginal2DStudio.tsx`), controles de sliders 3D (`Boca 3D`, `Sorriso`, `Dedos 3D`), modos de render e botões de camadas. |
| **Motor 3D** | **Three.js** (`0.187.0`) + `OrbitControls` (`three/examples/jsm/controls/OrbitControls.js`) | Cena WebGL, câmera perspectiva (`FOV = 28°`, `near = 1.0`, `far = 8000`), raycasting de duplo clique para foco, buffers `BufferGeometry` indexados/não-indexados, `LineSegments` de wireframe e material `MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })`. |
| **Triangulação de Curvas** | `THREE.ShapeUtils.triangulateShape` + RDP + Bisseção recursiva | Converte loops pintados (`Pt2[][]`) com furos par-ímpar diretamente em triângulos conformes sem *T-junctions*. |
| **Remeshing de Cabeça/Face** | Remesher Adaptativo **Botsch-Kobbelt + PN-Hermite** (`genshinTrue3DHeadBuilder.ts`) | Refina a malha anatômica da cabeça/face/orelha preservando bordas vivas de costura labial (`lipSeamTag` 1 e 2) e simetria `X = 0`. |
| **Motor 2D de Pintura** | **HTML5 Canvas 2D** (`genshin2dPainter.ts` + `genshin2dVectorData.ts`) | Renderização 2D em 4 passos (`Pintura`, `Sem Contorno`, `Lineart`, `Cor Base`) na tela `1200×1600`, além da exportação de PNG. |
| **Landmarker Anatômico** | `genshinFaceLandmarker.ts` (92 pontos faciais/cranianos) | Mapeamento estrutural 2D/3D para olhos, pálpebras, nariz, boca, orelhas, linha capilar e contorno mandibular. |
| **Auditoria Offscreen PNG** | Node + `tsx` + `zlib` Software Z-Buffer Rasterizer (`scripts/renderHeadAuditPng.ts`) | Padrão de rasterização por software em Node.js para inspecionar múltiplos ângulos sem depender de screenshot manual. |
| **Barreira Anti-Burla (CI)** | `scripts/verify-no-burla.mjs` (executado em `npm run lint`) | Impede regressão: exige `triangulateShape` e **bloqueia fatalmente** `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`, `CanvasTexture`, `getImageData`, `1650v`/`650v` ou anéis empilhados. |

---

## 3. Imagens Geradas e Especificação dos Prompts (`generate_image`)

As 4 imagens de referência usadas pelo pipeline ficam armazenadas em `/src/assets/images/`:

| Arquivo | Vista & Pose | Papel Técnico no Estúdio |
| :--- | :--- | :--- |
| `src/assets/images/genshin_anime_ref_1796604820577.jpg` | Frente (A-Pose com braços relaxados) | Definição inicial de design, paleta e proporções: cabelo curto bob azul-índigo/violeta (`#48466b`), olhos âmbar/dourados, cropped regata azul royal com friso branco, shorts jeans escuro com barra dobrada, descalça em fundo `#f6f3ee`. |
| `src/assets/images/genshin_vpose_palms_back_1796605230548.jpg` | **Frente `0°` (Pose V)** | Folha frontal oficial para vetorização 2D (`view: 'front'`). Braços erguidos em V, **palmas/mãos abertas com os 5 dedos separados**, tronco limpo (cropped contínuo, sem adesivo duplo) e pés inteiros apoiados no chão. |
| `src/assets/images/genshin_vpose_side_1796651268247.jpg` | **Perfil Esquerdo `90°` (Pose V)** | Folha lateral oficial (`view: 'side'`). Define a **curva real do busto** desde a clavícula até o ápice e sulco submamário, pescoço esbelto, **orelha esquerda visível** (*cabelo colocado atrás da orelha com apenas uma mecha fina na bochecha*), lordose lombar + glúteos, bolso traseiro do shorts e arco do pé. |
| `src/assets/images/genshin_vpose_back_1796651264751.jpg` | **Costas `180°` (Pose V)** | Folha traseira oficial (`view: 'back'`). Define o volume posterior da cabeça/nuca com pontas do cabelo, escápulas e coluna, passantes de cinto, dois bolsos traseiros no shorts, dobra posterior dos joelhos, panturrilhas e calcanhares. |

### Nota de Transparência Sobre os Prompts
Os binários `.jpg` salvos no repositório possuem assinatura C2PA padrão, e o histórico literal das chamadas `generate_image` anteriores à compactação não fica gravado no diretório do projeto (não há repositório `.git` em `/app/applet`). Portanto, os blocos abaixo representam a **especificação reconstruída de prompt** fiel ao conteúdo visual verificado em cada arquivo, pronta para reprodução com `generate_image` (`AspectRatio: "3:4"`):

1. **Prompt Base (Frente A-Pose / Conceito — `genshin_anime_ref_1796604820577.jpg`):**
   - *AspectRatio:* `3:4`
   - *Especificação:* Ilustração de corpo inteiro em estilo anime *cel-shaded* limpo (inspiração Genshin Impact), personagem feminina jovem adulta em pose frontal neutra com braços levemente afastados, cabelo curto tipo bob azul-índigo escuro (`#48466b`) com franja assimétrica e pontas suaves, olhos grandes dourado-âmbar olhando para frente, regata cropped azul royal ajustada com acabamento limpo no decote, shorts jeans azul-marinho escuro com bolsos, costura frontal e barra dobrada, descalça com dedos bem desenhados apoiados no chão. Fundo sólido liso bege claro (`#f6f3ee`), sem sombras no chão, sem texto, sem grade, iluminação suave de estúdio.
2. **Prompt Frente `0°` em Pose V (`genshin_vpose_palms_back_1796605230548.jpg`):**
   - *AspectRatio:* `3:4`
   - *Especificação:* Mesma personagem anime *cel-shaded* de corpo inteiro exatamente alinhada em vista ortográfica frontal `0°`, porém com **os dois braços erguidos em V aberto** e **mãos espalmadas mostrando claramente todos os 5 dedos separados** (polegar para baixo/fora, palma/dorso visíveis para captura de articulação), mesma roupa (cropped regata azul royal contínuo + shorts jeans escuro dobrado), descalça, fundo plano `#f6f3ee`.
3. **Prompt Lateral `90°` em Pose V (`genshin_vpose_side_1796651268247.jpg`):**
   - *AspectRatio:* `3:4`
   - *Especificação:* Folha ortográfica de **perfil esquerdo `90°`** da mesma personagem e mesma altura/escala da vista frontal em Pose V: braço erguido em ângulo diagonal para cima, rosto em perfil limpo com nariz arrebitado e queixo definido, **cabelo bob azul-índigo com a mecha lateral colocada atrás da orelha esquerda deixando a orelha totalmente visível** e volume arredondado na nuca, curva anatômica suave do colo/clavícula descendo até o busto e abdômen, curvatura lombar e glúteo natural, shorts com bolso lateral/traseiro, pés descalços em perfil sobre fundo `#f6f3ee`.
4. **Prompt Costas `180°` em Pose V (`genshin_vpose_back_1796651264751.jpg`):**
   - *AspectRatio:* `3:4`
   - *Especificação:* Folha ortográfica de **costas `180°`** da mesma personagem e mesma escala em Pose V: braços erguidos em V com mãos e 5 dedos visíveis, parte de trás do cabelo bob azul-índigo cobrindo a nuca com pontas definidas, ombros/escápulas suaves, regata cropped azul royal cobrindo as costas superiores, shorts jeans escuro com passantes e dois bolsos traseiros, parte posterior dos joelhos, panturrilhas e calcanhares apoiados no chão, fundo `#f6f3ee`.

> **Por que a Pose V com mãos abertas foi indispensável?** Em poses de braços colados ao corpo, os dedos ficam ocultos ou fundidos no quadril pela perspectiva 2D. A Pose V separa axila, ombro, antebraço, pulso e os 5 dedos em silhueta limpa, permitindo extrair **contornos sem sobreposição** e **articulação real** no 3D.

---

## 4. Como o Landmarker Foi Usado (`genshinFaceLandmarker.ts` + `genshinTrue3DHeadBuilder.ts`)

Em vez de deixar olhos e boca como "desenhos chapados na testa/queixo", o pipeline usa um sistema explícito de **92 pontos anatômicos** no espaço normalizado da pintura (`1200×1600`):

1. **Definição 2D Semântica (`src/engine/genshinFaceLandmarker.ts`):**
   - Array `GENSHIN_FACE_LANDMARKS` (92 pontos) divididos por zona (`cranium`, `ear`, `brow`, `eye`, `nose`, `mouth`, `cheek`, `silhouette`), cada um com coordenadas `(x, y)` no canvas `1200×1600`, além de `GENSHIN_LANDMARK_WIRE_CHAINS` (contorno craniano, mandíbula, orelhas, pálpebras superior/inferior, íris, ponte/narinas, fenda labial) e `LANDMARK_FACE_TRIANGLES` (triangulação simétrica sem cruzamento de arestas).
   - O sistema de coordenadas do mundo 3D converte diretamente a partir do centro do rosto:
     $$X = x_{2D} - 600, \quad Y = 320 - y_{2D}$$

2. **Ancoragem Sagital `Z` e Aberturas Reais (`src/engine/genshinTrue3DHeadBuilder.ts`):**
   - Cada grupo de landmarks recebe profundidades sagitais calibradas pela vista lateral:
     - `zHairline = 53`, `zForehead = 59.5`, `zGlabella = 58`, `zNasion = 54.5`, `zNoseTip = 74.5`, `zPhiltrum = 60.2`, `zLips = 60.5`, `zChin = 54`, `zOcciput = -76.5`, `zNape = -24.5`.
   - **Órbita ocular selada:** a borda da pálpebra recua para `sockBackApex` dentro da cavidade craniana — nunca deixando buraco transparente para o fundo ao girar a cabeça.
   - **Boca com costura dupla (`lipSeamTag` 1 e 2):** lábio superior e inferior recebem tags distintos no remesher para que **nunca sejam fundidos** durante o colapso de arestas; atrás deles existe **cavidade oral interna + fileira de dentes**, permitindo abrir a boca e sorrir em 3D real.

3. **Inspeção ao Vivo (`4. Aberturas (Olhos/Boca)`):**
   - `buildGenshinTrue3DHeadAndNeck` exporta `landmarkPoints3D` (pontos ciano/dourado para olhos e boca) e `landmarkWireSegments3D` (linhas de contorno das fendas), exibidos diretamente sobre o rosto quando o botão **`4. Aberturas (Olhos/Boca)`** está ativo no rodapé.

---

## 5. Passo a Passo Técnico da Construção 3D

### Passo A — Dos Passes Vetoriais ao Corpo Conformal (`genshinCurvedFlowFront3D.ts`)
1. **Decodificação de Passes:** `RAW_GENSHIN_VECTOR_PASSES` em `genshin2dVectorData.ts` armazena loops delta-codificados em escala `2×` (decodificados com `* 0.5` para `1200×1600`) separados por `view` (`front | side | back`), `layer` (`bodySkin`, `cropTop`, `shorts`, `frontHair`, `backHair`, `eyes`, `headFace`) e `role` (`base`, `shade`, `innerLine`, `outerLine`).
2. **Silhueta Soldada Sem Costuras (`buildUnified3DBodyBelowNeckLoop`):** solda o contorno corporal abaixo da raiz cervical (`y >= 382`), injeta correntes explícitas para os **5 dedos separados de cada mão**, ombro/trapézio e região pélvica.
3. **Triangulação de Curvas (`triangulateEvenOddCurvedLoops`):**
   - Limpa cada loop com Ramer-Douglas-Peucker (`simplifyClosedLoopRDP`);
   - Determina aninhamento contorno/furo por regra par-ímpar (`pointInPolygon` + área com sinal);
   - Executa `THREE.ShapeUtils.triangulateShape(contourVec, holesVec)`;
   - Refina triângulos grandes com **bisseção recursiva pela maior aresta (`subdivideWideCurvedTriangle`)**, aumentando densidade apenas onde há curvatura crítica (`4.0 px` na faixa sagital do rosto, `6.5 px` no colo/busto, `4.8 px` nos flancos laterais de cintura/quadril/coxa).
4. **Espessura 360° Unificada:** calcula `tIn ∈ [0, 1]` a partir da largura horizontal real (`evaluateUnifiedBodySpanAtY`) e transforma em cúpula suave `dome = √(1 - (1 - tIn)²)` aplicada sobre a costura lateral contínua `evaluateUnifiedSeamZ` para Frente (`evaluateUnifiedAnteriorDepthZ`) e Costas (`evaluateUnifiedPosteriorDepthZ`).

### Passo B — Módulos 3D Verdadeiros Especializados
Cada região que exigia volume 360° ou articulação mecânica ganhou um construtor dedicado livre de primitivas prontas:
- **Cabeça, Pescoço e Olho "Follow-Me" (`genshinTrue3DHeadBuilder.ts`):** espinha craniana completa da coroa (`Y = 149`) até o occipital (`Z = -76.5`) e nuca (`Y = -30, Z = -24.5`), orelhas esculpidas 3D, pirâmide nasal, lábios/dentes, remeshing Botsch-Kobbelt + PN-Hermite e **íris em prato côncavo (`evalAnimeEyePlaneZ` + recuo `-1.1..-5.4`)** com `eyeGazeWeight`.
- **Peruca 3D 360° (`genshinTrue3DWigBuilder.ts`):** projeta os próprios polígonos pintados das 3 vistas (`Front 0°`, `Side 90°` espelhado `±1`, `Back 180°`) sobre o envelope cranial `WIG_ENVELOPE_SAMPLES`, fecha o **redemoinho da coroa** (`apexOuter` em `Y = 185.5`) e adiciona um **forro interno escuro côncavo** (`#1b1630`) que impede ver "oca" a parte interna dos fios.
- **Roupas Manifold (`genshinTrue3DOutfitBuilder.ts`):** gera regata crop top (com frisos, cava e ponte suave sobre o vale entre os seios) e shorts jeans (com cintura, passantes, botão, bolsos pentagonais dianteiros/traseiros e barra dobrada) usando `emitManifoldGrid`, `appendCurvedFlankWrap3D` (7 colunas contínuas acopladas à silhueta) e **zero T-junctions**.
- **Mãos e Unhas Esculpidas (`genshinTrue3DHandNailsBuilder.ts`):** `clipBodyTriangleOutsideFingerTips` **recorta e remove a pele antiga** nas 10 falanges distais e reconstrói a ponta em U com **sulco cuticular côncavo rebaixado (`border -> trench -> cuticle -> plate`)** — a unha fica *encaixada dentro* da cavidade do dedo, nunca colada por cima.
- **Pés Contínuos (`genshinTrue3DFootBuilder.ts`):** malha única soldada exatamente no corte da canela (`y2d = 1400`, `evalShinCutContour`), percorrendo 11 estações (`FOOT_SPINE_STATIONS`: tornozelo, maléolos assimétricos, tendão de Aquiles, calcâneo, arco plantar medial elevado `+12.8px`, bola do pé e 5 dedos individuais + 10 unhas esculpidas em sulco).

### Passo C — Articulação 60 FPS Zero-GC (`evaluateDeformedVertex3D` + `GenshinHollowFront3DViewport.tsx`)
- Toda geometria usa buffers pré-alocados (`Float32Array`) sem alocações por frame.
- `evaluateDeformedVertex3D` aplica em tempo real:
  - **Boca 3D e Sorriso:** `upperLipWeight`, `jawWeight`, `lowerLipWeight`, `mouthCornerSide`, `mouthCavityDepth`.
  - **Olhar "Follow-Me":** projeta a direção da câmera sobre o eixo frontal/lateral da cabeça (`eyeLookX`, `eyeLookY`) e desliza pupila, íris e brilhos dentro do prato côncavo sem atravessar a pálpebra.
  - **Dedos 3D Separados:** rotação de Rodrigues ao redor de `knucklePivot` e `curlAxis` calculados por ângulo de cada um dos 5 dedos (`fingerIdx 0..4`).

---

## 6. Registro Histórico Completo de Conflitos e Correções Geradas

Esta seção documenta **cada conflito técnico ou visual identificado durante o desenvolvimento** e a **correção definitiva aplicada**:

| # | Conflito / Erro Reportado | Causa Raiz | Correção Implementada |
| :-: | :--- | :--- | :--- |
| **1** | **Burla de Malha Pronta & Cones/Anéis Empilhados (10ª Violação)** | Uso de `1650v`/`650v` disfarçada ou seções trigonométricas empilhadas (`drawSpatialAnatomicalRing`, `extractClippedConformalGarment`). | Proibição total formalizada em `docs/05` + barreira automática `scripts/verify-no-burla.mjs` no `npm run lint`; substituição completa por `triangulateEvenOddCurvedLoops` + construtores manifold. |
| **2** | **Cabeça sem volume traseiro e nuca achatada no perfil 45°/90°** | O perfil posterior parava cedo sem descer a abóbada occipital até a nuca atrás da orelha, achatando a parte de trás do crânio. | Reconstrução da espinha craniana completa em `genshinTrue3DHeadBuilder.ts` (`crownY=149 -> occiputMid (zOcciput=-76.5) -> subOcciput -> napeY=-30 (zNape=-24.5)`) + anéis mastoides soldados atrás da orelha e no pescoço. |
| **3** | **Rosto com aspecto "mosaico / camuflado" nas sombras** | Diferença alta de cor entre triângulos adjacentes no nariz, maçã e testa somada a sombreamento difuso forte. | Paleta facial sedosa unificada em `GENSHIN_HEAD_PAL` (`#fde6d6`–`#fae0ce`) + iluminação *cel* suave (`0.92 + 0.08 * keyDot + 0.04 * backFill`) em `getViewModeColor`, e remoção de ruídos de contorno da pele. |
| **4** | **Olho parecendo globo ocular humano estufado + olhar fixo** | Esfera convexa saltava para fora do perfil anime em 90° e não acompanhava o observador. | Substituição por **prato côncavo parabólico** (`evalAnimeEyePlaneZ` nivelado à face + íris recuada `-1.1..-5.4`) + peso `eyeGazeWeight` dirigido pela posição da câmera (*Follow-Me* anime). |
| **5** | **Limite de zoom e malha desaparecendo ao focar detalhes** | `minDistance` alto da câmera, `near` grande e *frustum culling* com bounding box desatualizada cortavam o rosto/unhas no zoom máximo. | Ajuste em `GenshinHollowFront3DViewport.tsx`: `camera.near = 1.0`, `OrbitControls.minDistance = 20`, `frustumCulled = false` no `mesh` e `wireLines`, `FOCUS_TARGETS` dedicados e duplo clique via `THREE.Raycaster`. |
| **6** | **Unhas "coladas por cima" dos dedos (aspecto de adesivo) e pés rudimentares** | Placas de unha eram desenhadas sobre a pele intacta do dedo; pés não tinham transição contínua de tornozelo, arco e dedos. | `genshinTrue3DHandNailsBuilder.ts` (`clipBodyTriangleOutsideFingerTips` remove a ponta antiga e esculpe **sulco côncavo rebaixado** `border -> trench -> plate`) e `genshinTrue3DFootBuilder.ts` (malha única desde `y2d = 1400` com maléolos, Aquiles, calcanhar, arco plantar e 5 dedos + 10 unhas). |
| **7** | **Busto "8 ou 80" (saía reto da clavícula ou ficava totalmente chapado)** | Primeira versão projetava o peito direto da clavícula em rampa reta; tentativa de suavizar zerou o volume superior na clavícula (`y ≈ 434..480`). | Calibração C² em `evaluateUnifiedAnteriorDepthZ`: base clavicular contínua (`y=382..425 -> 505`), busto iniciando em `y = 434` com **derivada superior zero**, arco cheio `(1 - u²)^1.45` até `yApex = 516`, polo inferior redondo `(1 - d²)^0.72` e ponte suave do crop top acompanhando a curva lateral. |
| **8** | **Calombo/quina lateral na emenda do quadril e vazamento nos glúteos do shorts** | `evaluateNormalizedInteriorT` usava distância mínima até o vértice do gancho (`y = 854`), colapsando o raio lateral do quadril e criando quina na costura + shorts vazando pele na fenda glútea. | Uso da meia-largura horizontal real (`evaluateUnifiedBodySpanAtY`, `pelvisR -> thighR` entre `y=770..885`), refinamento lateral `4.8 px` nos flancos em `subdivideWideCurvedTriangle` e ponte glútea/fenda no `genshinTrue3DOutfitBuilder.ts`. |
| **9** | **Cabelo 3D: buraco no topo da coroa, fios quebrados no ar e corte reto na orelha esquerda (`+X`)** | Centro da coroa ficava aberto; fragmentos 2D de mandíbula/braço/sobrancelha eram importados como cabelo; corte horizontal na mecha esquerda gerava degrau, sombra escura e cisco na bochecha. | `appendOriginalWigHollowInteriorAndCrown` fecha o topo (`apexOuter Y=185.5`) + forro `#1b1630`; filtros `isSideHairArtifact` e `isFrontBackHairArtifact` eliminam fragmentos soltos; `leftEarTuck` **puxa suavemente a mecha `+X` para trás da orelha (`Z <= -25.5`)** em curva 3D sem corte reto. |
| **10** | **Triângulos esticados (`LongZ`) no pescoço e recorte indesejado nas sobrancelhas** | Ponte frontal entre mecha de pescoço (`backHair`) e franja direita cruzava `Z` com salto `> 40px`; caixa de filtro da sobrancelha mordia pontas da franja. | Transição suave de `Z` na cortina interna `-X` (`isFrontInnerCurtain`, reduzindo `LongZ` de `20` para `2`) e caixa restrita de supressão da sobrancelha (`absX ∈ [20..48]`, `cy ∈ [56.5..61.5]`). |

---

## 7. Como Auditar e Validar Alterações

1. **Verificação de Tipagem + Barreira Anti-Burla (obrigatório após qualquer edição):**
   ```bash
   npm run lint
   ```
   Executa `tsc --noEmit` seguido de `node scripts/verify-no-burla.mjs` (deve imprimir `[ANTI-BURLA OK]`).
2. **Build de Produção:**
   ```bash
   npm run build
   ```
3. **Auditoria Visual no Estúdio (3D Procedural 360°):**
   - Ligar **`1. Ref no Fundo (Centro)`** e alternar `Frente 0°`, `Fatia de 8 (45°)`, `Lateral 90°` e `Costas 180°` para validar silhueta sobre a referência.
   - Ligar **`2. Roupa ao Lado (No Ar)`** para verificar clavícula, busto em S, cintura, lombar e emenda lateral lisa do quadril sem calombo.
   - Ligar **`3. Cabelo Frente/Lado (No Ar)`** + **`4. Aberturas (Olhos/Boca)`** e testar os sliders **`Boca 3D`**, **`Sorriso`** e **`Dedos 3D`** enquanto orbita em 360° (conferindo olhar *Follow-Me*, fechamento do crânio na nuca e dedos/unhas esculpidas no zoom máximo).
