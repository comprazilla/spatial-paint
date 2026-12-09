# 09 — Maya v1 Procedural: Documentação Completa do Processo (Silhueta Contínua → Pintura Volumétrica → 3D 360° Estanque)

Este documento registra **exatamente como chegamos ao pipeline da personagem `Maya v1 Procedural`**, desde o bloqueio das burlas anteriores (11ª violação em `docs/08_11A_VIOLACAO_MAYA_PROCEDURAL_360_PROIBIDO.md`) até a personagem completa em **3D contínuo 360° no Three.js WebGL**, incluindo decisões técnicas, erros corrigidos em inspeção visual, limitações conhecidas e próximos passos para a `v2`.

---

## 1. Ponto de Partida e Restrições Inegociáveis

Após a 11ª violação (`mayaPainted360Builder.ts` com anéis trigonométricos empilhados e `bridgeGrid`), o processo foi reiniciado do zero obedecendo às diretrizes literais do usuário:

1. **Zero formas primitivas e zero atalhos proibidos**: nada de bolinhas nas mãos/articulações, nada de cilindros/tubos/anéis empilhados em `Y`, nada de linhas pretas de contorno geométrico e nada de recortar imagem 2D com `CanvasTexture`.
2. **Foco primeiro em anatomia humana correta e volume por luz e sombra**: construir cabeça, pescoço, clavículas, ombros/deltoides, braços e antebraços musculosos, mãos contínuas de 5 dedos, busto, quadril, coxas, joelhos, panturrilhas e pés antes de vestir cabelo e roupa.
3. **Verificação anti-burla como Passo 1 (nunca último passo)**: antes de gerar geometria 3D, os novos arquivos da Maya (`mayaOilBrushPainting.ts`, `mayaHairAndOutfitBuilder.ts` e `mayaContinuous3DBuilder.ts`) foram incluídos em `scripts/verify-no-burla.mjs`.
4. **Fidelidade ao Prompt Salvo (`docs/PROMPT_MAYA_RUIVA.md`)**: rosto oval-alongado estilo *Fortiche*, olhos amendoados verde-esmeralda com anel âmbar, sardas, cabelo ruivo acobreado em degradê (raízes cobre-escuro → laranja-queimado → pontas dourado-mel) com meio-coque alto bagunçado, presilha metálica, franja cortina e mechas frontais; jaqueta cropped verde-musgo aberta com mangas arregaçadas, regata creme justa, calça cargo cinza-grafite de cintura alta com bolsos laterais, cinto de couro marrom com fivela retangular de latão e coturnos marrons com cadarço e solado tratorado.

---

## 2. Etapas Reais Que Levaram à `Maya v1 Procedural`

### Etapa 1 — Malha Contínua de Silhueta Orgânica + Delaunay Isotrópico (`src/engine/mayaOilBrushPainting.ts`)

Em vez de montar a personagem colando peças soltas ou empilhando elipses em `Y`, desenhamos **uma única silhueta anatômica fechada contínua** (`buildContinuousFemaleSilhouette`) com curvas Catmull-Rom suavizadas cobrindo corpo, braços, mãos de 5 dedos e pés em uma única borda fechada.

Para transformar essa silhueta em uma malha limpa e pronta para receber pintura volumétrica e 3D:

1. **Triangulação base com borda travada (`triangulateContinuousPolygon`)**:
   - Triangulação inicial com `THREE.ShapeUtils.triangulateShape`;
   - Rastreamento explícito de `isBoundaryVert` e `boundaryEdges` para que a silhueta nunca sofra serrilhado nem colapso durante o refinamento;
   - Subdivisão adaptativa sem T-junctions (arestas mais curtas no rosto `~6.6u` e mãos/dedos `~5.2u`, maiores no tronco/pernas `~10.5..13u`).
2. **Qualidade de triângulos (Lawson 2D Delaunay + Relaxamento Laplaciano)**:
   - *Edge-flipping* de Lawson apenas nas arestas internas (preservando 100% da borda anatômica) para eliminar triângulos esticados/estrias;
   - 4 passos de relaxamento Laplaciano restrito ao interior do polígono (validado via `fastPointInPolygon`), seguidos de nova passada de Lawson.
3. **Índice Espacial Rápido (`FastPolygonIndex`)**:
   - Segmentos da silhueta indexados em faixas de `Y` (`yBinSize = 18`), permitindo calcular `fastSignedDist(x, y)` em menos de 50 ms para toda a malha.

### Etapa 2 — Pintura Volumétrica Interna por Luz, Sombra e AO (`mayaOilBrushPainting.ts` + Shader GLSL)

Com a malha contínua pronta, o volume frontal passou a ser pintado **por dentro da forma**, sem nenhuma linha preta:

1. **Campo C1 de Altura Volumétrica (`evalAnatomicalHeight`)**:
   - Base contínua a partir da distância assinada à silhueta (`fastSignedDist`) com espessura regional suave (`smoothMaxThickness`);
   - Escultura aditiva de relevo anatômico: arco superciliar, cavidades orbitais, maçãs do rosto, ponte/ponta do nariz, lábios, queixo, esternocleidomastóideo, clavículas, deltoides, busto, linha alba, joelhos, panturrilhas e eixos contínuos dos 5 dedos (`distToPolyline`).
2. **Cor de Pele + Oclusão Ambiente (`evalSkinBaseAndAO`)**:
   - Subtons quentes (rubor *Fortiche* nas maçãs, nariz, ombros, cotovelos, joelhos e extremidades) e AO nas dobras anatômicas (mandíbula sobre pescoço, clavículas, axilas, sulco inframamário, cotovelos, joelhos e membrana interdigital).
3. **Shader Pictórico Fortiche na GPU**:
   - Iluminação com *terminator* quente saturado na transição luz/sombra, luz de preenchimento oposta, textura de pincelada procedural e detalhes faciais pintados por pixel (íris esmeralda com anel âmbar, cílios, sobrancelhas arqueadas, sardas e lábios).
   - **Nota honesta registrada nesta etapa**: na `v1`, olhos e boca foram pintados no shader sobre a malha contínua do rosto (sem recorte físico dos polígonos nas pálpebras e fenda labial). O usuário inspecionou o wireframe, apontou explicitamente essa limitação e aprovou seguir adiante com esse processo mais rápido para ver cabelo, roupa e a versão 3D completa antes de atacar recortes/animação facial.

### Etapa 3 — Cabelo Ruivo e Figurino Completo no Mesmo Pipeline (`src/engine/mayaHairAndOutfitBuilder.ts`)

Sem alterar a base anatômica aprovada, cada peça de cabelo e roupa foi criada com o **mesmo motor contínuo** (`triangulateContinuousPolygon` + campo C1 de distância assinada + shader multi-material):

- **Cabelo Ruivo Acobreado**: cascata traseira com contorno ondulado orgânico + meio-coque alto bagunçado assimétrico + franja cortina esquerda/direita + duas mechas finas onduladas nos ombros + presilha metálica arredondada.
- **Figurino Completo**: forro interno da gola atrás do pescoço (nunca cruzando pela frente), regata creme justa, jaqueta cropped verde-musgo aberta com mangas arregaçadas e punhos dobrados, calça cargo grafite com bolsos laterais retangulares sob medida (`makeRoundedQuad`), cinto de couro marrom com passantes e fivela retangular de latão escovado, e coturnos marrom-escuro com solado tratorado serrilhado.
- **Refinamentos da Etapa 3**:
  - Bolsos cargo e fivela do cinto substituídos de Catmull-Rom de 4 pontos (que inflavam em losango/flor) para `makeRoundedQuad` limpos;
  - Microdetalhes (botões de latão na jaqueta, botões nos bolsos cargo, cadarços cruzados e ilhoses de latão nas botas) movidos de cor por vértice (borrada) para desenho **por pixel no fragment shader** (nitidez total);
  - Textura do cabelo convertida para coordenadas contínuas em ondas `S` no espaço de mundo, eliminando faixas horizontais na coroa.

### Etapa 4 — Evolução Direta para 3D Real 360° Estanque (`src/engine/mayaContinuous3DBuilder.ts`)

Para levar exatamente essa mesma construção rápida e limpa para **3D 360° verdadeiro** (sem recorrer a anéis/tubos proibidos e sem virar um cartão 2D ou almofada simétrica):

1. **Passo 1 Obrigatório (Anti-Burla Armado Antes do Código 3D)**:
   - `scripts/verify-no-burla.mjs` foi expandido para auditar `mayaOilBrushPainting.ts`, `mayaHairAndOutfitBuilder.ts` e `mayaContinuous3DBuilder.ts`, além de bloquear `bridgeGrid` permanentemente.
2. **Malha 3D Estanque por Costura na Borda (`buildWatertightContinuous3D`)**:
   - Reaproveita diretamente `{ verts, indices, isBoundaryVert }` de `triangulateContinuousPolygon`;
   - **Vértices da borda são compartilhados** entre a casca frontal (`+Z`) e a casca traseira (`-Z`) no plano mediano `evalZCenter(x, y)` — garantindo malha 100% fechada, estanque e sem costura visível;
   - **Perfil circular suave na borda (`roundEdgeDome`: `sqrt(u * (2 - u))`)** combinado com **normais 3D geométricas reais ponderadas por área** (`computeAreaWeightedNormals`), garantindo tangente vertical na silhueta lateral (zero vinco tipo "borda de biscoito" no perfil 90°).
3. **Espinha Dorsal Humana em "S" + Profundidade Assimétrica Real (`Frente ≠ Costas`)**:
   - `evalBodyZCenter(x, y)`: projeta a cabeça levemente à frente do pescoço, recua as orelhas, cria o arco lombar na cintura (`+Z`), recua pelve/glúteos (`-Z`), avança joelhos, recua panturrilhas e **projeta fortemente os pés e biqueiras dos coturnos para `+Z`**;
   - `evalBodyZFront`: soma o relevo escultórico frontal (nariz, lábios, queixo, clavículas, busto, mãos e dedos 3D, peito do pé);
   - `evalBodyZBack`: constrói anatomia traseira própria — occipício profundo (`1.18x`), nuca, escápulas, sulco central da coluna vertebral, arco lombar, glúteos arredondados com sulco infraglúteo, fossa poplítea atrás do joelho, panturrilha cheia, tendão de Aquiles e calcanhar sólido.
4. **Cabelo e Roupas Completos em 360°**:
   - **Jaqueta Verde-Musgo**: aberta na frente (mostrando a regata creme), mas com **painel traseiro fechado estruturado** (pala superior, costuras verticais e gola traseira estruturada) + mangas e punhos dobrados em 360°;
   - **Calça Cargo & Bolsos 3D**: frente e costas completas (glúteos, pala e bolsos traseiros) + bolsos cargo laterais em relevo 3D visíveis de frente, 3/4 e perfil 90°;
   - **Cinto 360° e Coturnos 3D**: cinto envolvendo toda a cintura com passantes frente/costas e fivela 3D à frente; coturnos com biqueira 3D projetada para frente, contraforte traseiro no calcanhar e solado tratorado;
   - **Cabelo Ruivo 360°**: cascata traseira abraçando toda a parte traseira do crânio e têmporas (eliminando faixa calva no perfil), meio-coque alto posicionado na parte traseira superior da coroa, coroa conectora, franja cortina rente à testa, mechas onduladas frontais sobre as lapelas e presilha metálica curva.
5. **Palco 3D Interativo com Shaders Dependentes da Câmera (`src/components/MayaFrontPaintGPUStage.tsx`)**:
   - `PerspectiveCamera` em órbita 360° livre (arrastar para girar, Shift/botão direito para mover, roda para zoom) com atalhos **0° Frente**, **3/4**, **90° Perfil**, **180° Costas** e **Girar 360°**;
   - Vetor de visão real `V = normalize(cameraPosition - vWorldPos)` para brilho dourado (*rim light*) nos fios ruivos e especular em couro/latão em qualquer ângulo;
   - Atributo `aSide` (`+1` frente, `0` borda, `-1` costas) combinado com `N.z` para mascarar estritamente à face frontal olhos, sobrancelhas, sardas, lábios, botões da jaqueta e cadarços das botas — impedindo qualquer vazamento para as costas.

---

## 3. Correções Feitas na Auditoria Visual 360° (Playwright)

Todas as vistas (`0° Frente`, `3/4`, `90° Perfil`, `180° Costas`, close `Rosto & Cabelo`, close `Botas` e `Malha 3D`) foram renderizadas em WebGL real e corrigidas em duas rodadas:

1. **Vazamento de pele/regata nos ombros e axila da jaqueta (3/4 e frente)** → folga frontal mínima garantida de `+9.5u` sobre pele e regata em toda a extensão do ombro/lapela e ajuste da curva da axila.
2. **Vazamento da canela pela frente do cano dos coturnos** → folga mínima garantida de `+9.0u` sobre a canela em frente e costas no cano da bota, encobrindo também a barra da calça cargo.
3. **Faixa clara lateral no crânio em perfil 90° e franja muito avançada** → envolvimento lateral ampliado da cascata/coroa até as têmporas, franja mais rente ao crânio, presilha elevada para leitura completa e suavização da ponta do nariz no perfil.
4. **Dois pontos verdes do painel traseiro da jaqueta vazando nos vales das ondas do cabelo em 180° Costas** → folga traseira da cascata elevada para `bodyBackSurf - 24.5` com base positiva nas cristas das ondas.
5. **Pontas inferiores do cabelo em zigue-zague mecânico** → silhueta inferior redesenhada em mechas largas assimétricas estilo *Fortiche*.

---

## 4. Resumo de Arquivos da `Maya v1 Procedural`

| Arquivo | Papel no Processo |
| :--- | :--- |
| `docs/PROMPT_MAYA_RUIVA.md` | Prompt oficial preservado da personagem. |
| `src/engine/mayaOilBrushPainting.ts` | Silhueta anatômica contínua, triangulação Delaunay com borda travada, índice espacial `FastPolygonIndex`, altura anatômica e pele/AO. |
| `src/engine/mayaHairAndOutfitBuilder.ts` | Definição frontal validada de paleta, peças de cabelo e figurino (Etapa 3). |
| `src/engine/mayaContinuous3DBuilder.ts` | Construtor 3D 360° estanque (`buildWatertightContinuous3D`, espinha em S, frente/costas assimétricas, cabelo e figurino 360°). |
| `src/components/MayaFrontPaintGPUStage.tsx` | Palco Three.js 3D 360° da `Maya v1 Procedural` (órbita, shaders Fortiche 3D, mascaramento frontal, wireframe e export PNG). |
| `scripts/verify-no-burla.mjs` | Verificação anti-burla obrigatória cobrindo todos os arquivos da Maya. |

---

## 5. Limitações Conhecidas da `v1` e Próxima Evolução (`v2`)

- **O que a `v1` resolveu muito bem**: geração rápida e limpa a partir de silhueta contínua triangulada (sem anéis/tubos/bolas), anatomia humana coerente em 360°, zero linhas pretas, figurino completo e cabelo volumoso sem vazamentos.
- **Limitações honestas da `v1` (candidatas à `v2`)**:
  1. **Olhos e boca** ainda são pintados no shader sobre a malha facial contínua em vez de recortados fisicamente em órbitas 3D com globos oculares separados e cavidade bucal articulável;
  2. **Rigging e articulação 3D**: a `v1` é uma escultura 3D estática em A-pose limpa; para dobrar dedos individuais, abrir/falar com a boca e caminhar/posar, a `v2` precisará de recorte topológico facial + esqueleto LBS com pesos suaves nos membros e 5 dedos.
