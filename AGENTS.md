# AGENTS.md — Female Base Studio V2 (Regras, Arquitetura e Skills)

Este repositório contém o **Female Base Studio V2**, um estúdio interativo 3D/2D estilizado (inspiração *Arcane / Fortiche* e ilustração 2D com contorno) baseado em uma malha anatômica estrutural real (`Arcane-Base-V2-RealMesh`, 1.650 vértices espelhados na base, refinada com subdivisão seletiva sem T-junctions e retopologia híbrida Quads + Triângulos).

> **LEITURA OBRIGATÓRIA ANTES DE ALTERAR QUALQUER CÓDIGO:**
> 1. `docs/01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md` — **Regras inegociáveis de modelagem/polígonos** (base mínima de qualidade atual, proibição de tubos/cilindros repetidos e atalhos com esferas/bolas, encaixe anatômico real de polígonos).
> 2. `docs/02_HYBRID_RENDERING_AND_HAIR_2D_SKILL.md` — **Pipeline Híbrido WebGL + Canvas 2D + Engine de Cabelo 2D (`StudioHair2D`)**.
> 3. `docs/03_UI_HONEYCOMB_AND_ISOLATION_SPEC.md` — **Interface Espacial em Colméia (`HoneycombNav`), Isolamento Anatômico e Regras de Design**.
> 4. `docs/04_GAMEPLAN_E_PROXIMOS_PASSOS.md` — **Plano exato já aprovado pelo usuário para continuar imediatamente**.
> 5. `docs/05_MALHA_GERADA_E_PROIBICAO_DE_BURLA.md` — **PROIBIÇÃO EXPLÍCITA (10ª VIOLAÇÃO REGISTRADA): Proibido usar cones, círculos/anéis empilhados (`drawSpatialAnatomicalRing`), tubos ou emendar a malha pronta `1650v`**.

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
| `src/assets/images/character_hair_ref_1796142065326.jpg` | **Folha de referência oficial 3-vistas** (frente, 3/4, perfil) usada como alvo anatômico do rosto e cabelo. |
