# 01 — Regras Inegociáveis de Construção de Malha e Encaixe Anatômico de Polígonos

Este documento define o **padrão técnico mínimo obrigatório** para qualquer criação, modificação ou extensão de geometria 3D neste projeto. **A base atual (`refineHandRegion` — "Anatômica Otimizada") é o piso de qualidade; nada abaixo disso é aceito.**

---

## 1. Proibições Absolutas e Regra Oficial de Forma Poligonal ("100% 3D Procedural Real, Zero Quadrados e Zero Balões")

- **REGRA ZERO INEGOCIÁVEL — TUDO É 3D PROCEDURAL REAL NO THREE.JS (IMAGEM É APENAS REFERÊNCIA, NUNCA O MODELO FINAL)**:
  - Toda construção de personagem, rosto, corpo, mãos, dedos, boca, olhos, cabelo e roupas é **geometria 3D procedural real no Three.js**, com volume verdadeiro em 360° e articulação real (**dedos individuais que dobram, boca 3D que abre/sorri/fala, olhos em órbitas 3D reais e membros articulados**).
  - Imagens enviadas pelo usuário servem **EXCLUSIVAMENTE como referência** (landmarks, proporções, medidas e paleta). **Nunca** podem virar o modelo final.
  - **PROIBIÇÃO PERMANENTE (SEM EXCEÇÕES)**: É proibido recortar imagem 2D (alpha/flood-fill) e inflar como almofada/biscoito (*visual hull* / EDT / placa frente-e-costas com textura colada), fazer *billboard* ou cartão 2.5D/parallax fingindo que é 3D, ou colar cartões 2D de expressão no rosto em vez de modelar e articular boca/rosto em 3D real.

0. **REGRA OFICIAL DE FORMA — POLÍGONOS EFICIENTES TRIANGULADOS COM CURVAS (PADRÃO DA INDÚSTRIA)**:
   - A topologia deve usar **polígonos eficientes**: a triangulação acompanha as **curvas anatômicas (*curved edge loops*)** ao redor dos olhos, nariz, boca, mandíbula, crânio, pescoço, clavículas, busto, tronco, articulações, dedos e roupas.
   - **PROIBIDO repetir grades densas inúteis** (subdivisão uniforme cega): superfícies amplas usam poucos polígonos limpos e bem posicionados; densidade extra só existe onde há curvatura acentuada ou articulação.
   - **PROIBIDO fazer quadrados blocados** (grades ortogonais retas tipo bloco/voxel) e **PROIBIDO fazer balões, bolas ou esferas infladas** para cabeça, bochechas, crânio, busto ou membros.
1. **PROIBIDO construir partes com tubos ou cilindros repetidos**:
   - Nunca empilhe `CylinderGeometry`, prismas uniformes ou anéis idênticos para representar braços, antebraços, coxas, panturrilhas, dedos, pescoço ou mechas de cabelo.
   - Todo segmento orgânico tem **seção transversal anatômica assimétrica** (sulco deltóide-peitoral, achatamento dorsal do antebraço, crista tibial anterior, cavidade poplítea atrás do joelho, arco plantar do pé).
2. **PROIBIDO usar esferas ou bolas como atalho de volume**:
   - Nunca insira esferas para simular ombros, rótulas, cabeças, pontas de dedos, articulações ou tufos/cachos de cabelo.
   - Esferas criam silhueta de boneco de massinha, geram interseções secas (*clipping*) e quebram a leitura de planos iluminados no shader *Fortiche*.
3. **PROIBIDO ignorar o encaixe topológico entre polígonos ou quebrar a malha ao redimensionar**:
   - Antes de adicionar, mover ou redimensionar vértices (como na redução da `650v` para proporção de **personagem infantil**), preserve 100% da conectividade dos polígonos em curva, mantendo `nonManifoldEdges === 0`, costura simétrica `X = 0` (`sym: true`), zero T-junctions e 100% dos pivôs de rig e animações funcionais.

---

## 2. Anatomia do Pipeline Atual (`src/engine/meshEngine.ts` e `src/engine/handRig.ts`)

### 2.1. Formato Base Espelhado (`Arcane-Base-V2-RealMesh`)
- Arquivo fonte: `public/assets/aistudio/female_base_model_estrutural_1650v__1__83ff9b42.json`.
- Possui metade da malha (`1.650` vértices, `3.194` triângulos, `scale: 10`, `mirrored: true`).
- `buildMeshFromPackedJSON` reconstrói ambos os lados travando vértices com `|x| < 0.05` em `x = 0` e `sym = true`, invertendo a ordem de enrolamento (`[mc, mb, ma]`) do lado espelhado para preservar normais consistentes para fora.

### 2.2. O Pipeline de 5 Estágios (`refineHandRegion` e `buildSelectiveSuaveCC`)

Qualquer refino de malha DEVE seguir este fluxo ordenado em `src/engine/handRig.ts`:

#### Estágio 0 — Simplificação Segura APENAS em Zonas de Baixa Prioridade (`simplifyLowPriorityBodyZones`)
Objetivo: economizar orçamento de polígonos em tubos lisos ou áreas cobertas por roupa (tronco, coxas, panturrilhas, braços médios) para investir densidade onde os olhos focam (rosto, articulações, mãos, pés).
- **Guardas geométricos estritos** (obrigatórios antes de colapsar qualquer aresta `(u, v)`):
  1. **Nunca tocar** cabeça/orelhas/pescoço (`y >= 74`), costura central (`u.sym || v.sym`), mãos/pulsos (`|x| >= 140`), pés/tornozelos (`y <= -354`), nem cintos articulares (ombro, cotovelo, quadril, joelho).
  2. **Link Condition Topológica**: os dois vértices da aresta devem compartilhar **exatamente 2 vizinhos em comum** (`common.size === 2`). Caso contrário, o colapso cria geometria não-manifold e é abortado.
  3. **Espelhamento travado**: o colapso aplica exatamente a mesma contração no par espelhado em `-X` para manter simetria perfeita.
  4. **Anti-inversão e anti-degeneração**: nenhuma face vizinha pode cair abaixo de área mínima (`nlen < 1.2`) nem girar normal (`dot(nAntes, nDepois) < 0.78`).
  5. **Limite de planicidade dihedral**: tronco exige `dot >= 0.86`; membros médios exigem `dot >= 0.80`.

#### Estágio 1 e 2 — Subdivisão Seletiva Manifold Livre de T-Junctions (`subdivideSelectedTriangles`)
Objetivo: aumentar resolução **cirurgicamente** onde há escultura fina ou flexão articular.
- **Pass 1**:
  - Cabeça e pescoço (`cy >= 80`).
  - Dobradiças articulares cirúrgicas: ombros (`acx 52..72, cy 18..64`), cotovelos (`acx 100..120, cy -36..-6`), punhos (`acx 143..154, cy -92..-56`), dobra do quadril (`acx < 68, cy -120..-90`), joelhos (`acx < 68, cy -246..-214`), tornozelos (`acx < 68, cy -384..-362`).
  - *(No modo `buildSelectiveSuaveCC`, Pass 1 também inclui dedos das mãos/pés e rótulas/cotovelos).*
- **Pass 2**:
  - Face escultórica de alta densidade (`acx < 24.5, cy 96..160, cz >= 4.0`) cobrindo mandíbula, maçãs do rosto, queixo, olhos, nariz, lábios e testa.
- **Regra anti-T-junction**:
  - Triângulos selecionados têm suas **3 arestas** divididas ao meio (puxadas por tensão Loop para curvatura orgânica) -> 4 sub-triângulos.
  - Triângulos vizinhos não selecionados que encostam em **2 arestas divididas** são partidos em 3 sub-triângulos.
  - Triângulos vizinhos com **1 aresta dividida** são partidos em 2 sub-triângulos conectando o ponto médio ao vértice oposto.
  - Se houver 2 lados iguais na escolha da diagonal, escolhe a diagonal mais curta para melhorar a razão de aspecto. **Resultado: zero frestas e zero T-junctions.**

#### Estágio 3 — Relaxamento Tangencial, Taubin e Escultura Anatômica Facial
1. `relaxMeshTangential`: desliza cada vértice apenas no **plano tangente à sua normal** (projeção `d - (d·N)N`), regularizando triângulos **sem encolher o volume da cabeça/rosto**.
2. `smoothHeadSilhouetteTaubin`: suavização alternada `+λ / -μ` (`+0.42 / -0.40`) preservando contornos da silhueta e protegendo zonas de detalhe (olhos, nariz, boca) com pesos diferenciados.
3. `applyReferenceFaceSculpt` (guiado por `src/assets/images/character_hair_ref_1796142065326.jpg`):
   - Modela **planos anatômicos reais**: mandíbula coração-oval esguia (afinando bigonial e elevando canto gonial em direção à orelha), queixo curto/delicado sem ponta caída, arco zigomático suave com triângulo de luz sub-malar, ponte nasal esbelta com dorso côncavo sutil, ponta de botão e asas nasais compactas, filtro labial, Arco do Cupido no lábio superior, lábio inferior cheio com sulco mentolabial, concavidade submentual e pescoço esguio.
4. Nova passagem leve de `relaxMeshTangential` + `smoothHeadSilhouetteTaubin(2)` para assentar transições.

#### Estágio 4 — Orelhas, Retopologia Híbrida (Quad + Tri) e 20 Cavidades/Unhas via Raycast
1. `sculptAnatomicalEars`: define relevo da orelha externa (hélice, escafa, anti-hélice, concha côncava, tragus e lóbulo suave) sem adicionar primitivas soltas.
2. `convertHybridZonesToQuads`:
   - Funde pares de triângulos coplanares em **quads estruturados** no crânio e nos tubos corporais (melhorando sombreamento e leitura de *wireframe*).
   - **REGRA CRÍTICA**: preserva propositalmente **triângulos no terço médio da face** (`|x| < 19.2, y 113.5..135.2, z >= 15.8`) e nos dígitos finos onde o fluxo anatômico muda rapidamente de direção.
3. `buildCleanNailSockets` / `appendCleanNailSocket`:
   - Constrói **20 estruturas de unha + leito ungueal** (10 dedos das mãos + 10 dedos dos pés).
   - Cada conjunto é um grid anatômico **4×4 *squoval* de quads** para a placa da unha + **anel em U de 2 camadas** formando a cavidade/cutícula (`36 vértices, 27 quads` por dedo).
   - **Encaixe via Raycast Möller–Trumbore**: dispara raios de cima para baixo contra as faces dorsais reais do dedo para assentar cada vértice da cavidade na superfície exata da pele, enquanto **rebaixa o assoalho da pele sob a placa** (`floorDepth ~ 0.56–0.62`) para eliminar 100% de colisão/z-fighting entre pele e unha.

---

## 3. Como Encaixar Roupas e Camadas Sobre a Malha (`clothLayer.ts` & `shortsLayer.ts`)

Nunca tente "adivinhar" posição de roupa via offsets globais independentes do esqueleto — a roupa rasgará ao andar, sentar ou girar o tronco.

1. **Shorts (`src/engine/shortsLayer.ts` — Padrão Ouro de Encaixe)**:
   - Gera anéis longitudinais e circunferenciais com **barra dobrada para dentro (*rolled cuff*)** de profundidade real.
   - Faz **binding baricêntrico exato** (`_triA`, `_triB`, `_triC`, `_wA`, `_wB`, `_wC` calculados contra triângulos do corpo no rest pose).
   - Em tempo real, cada vértice do shorts acompanha exatamente a posição e normal deformada pelo LBS 5-ossos de quadril/coxas/joelhos, acrescido apenas do folgado (`fit`), respiração e inércia.

2. **Regata (`src/engine/clothLayer.ts`)**:
   - Ancorada via **pinos magnéticos anatômicos** (`ombro`, `busto`, `costas`, `cava`) que se projetam diretamente na superfície do corpo antes de interpolar o drapeado inferior (`lower`).
   - Alças e decote superior são marcados com **`fSingleSided = 1`** para renderizar sem face traseira espessa nem outline *inverted-hull* interno que sujaria o pescoço/clavícula.

---

## 4. Deformação e Micro-Reconstrução Biomecânica (`src/engine/deform.ts`)

- O esqueleto (`bakeBodyAndHandRig` em `handRig.ts`) usa **BFS/DFS topológico pela conectividade real da malha** (nunca apenas caixa delimitadora AABB!), garantindo que dedos vizinhos não se puxem entre si.
- Cada dedo tem rig independente de 3 falanges (`mcp`, `pip`, `dip`, `tip`, `axisFlex`, `axisPalm`, `dorsalSign`).
- Cada perna tem rig hierárquico de 5 ossos (`hip`, `knee`, `ankle`, `toeBall`, dedos).
- **Regra do Micro-Rebuild Pré-LBS (`vRebuildHeat`)**: antes de aplicar a matriz LBS nas articulações, o deformador comprime/expande tecidos moles (contrações de flexão na fossa poplítea e dobra da virilha, projeção da rótula com `kneeFrontSign`, alívio de volume dorsal em nós dos dedos e pregas no cotovelo) para evitar o colapso clássico de "cano amassado" do LBS puro.

---

## 5. Checklist Rápido Antes de Entregar Qualquer Trabalho em Malha

- [ ] A nova geometria tem seção anatômica modelada e variação de plano, sem "cilindros puros" ou "bolas"?
- [ ] `analyzeShell` reporta `nonManifoldEdges === 0`?
- [ ] A costura `X = 0` (`sym`) e o espelhamento estão íntegros?
- [ ] Subdivisões locais mantiveram vizinhos 1-edge e 2-edge costurados sem T-junctions?
- [ ] Poses extremas (`sit`, `jump`, punho fechado em `handPose`) continuam sem colapso articular nem *clipping* com regata/shorts/unhas?
- [ ] `npm run lint` (`tsc --noEmit`) e `npm run build` passam com 0 erros?
