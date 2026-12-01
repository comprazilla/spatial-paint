# 02 — Pipeline Híbrido de Renderização e Motor de Cabelo 2D (`StudioHair2D`)

Este documento explica como o estúdio combina **Three.js (WebGL)** com **Canvas 2D em duas camadas** para obter traço autoral estilo *Arcane / ilustração pintada à mão*, além de detalhar o funcionamento completo do cabelo 2D e as evoluções pendentes.

---

## 1. Arquitetura em 3 Camadas no Viewport WebGL (`src/App.tsx`)

Quando `renderEngine === 'webgl'` e `isolationPart === 'full' || isolationPart === 'head'`, cada frame desenha exatamente nesta ordem (em Modo Único e na Folha de 6 Ângulos):

```text
[Camada 1 — Fundo]  #hairBackCanvas      -> hair2d.renderBack(...)
                       Massa posterior do cabelo, halo de luz recortada e cachos/camadas atrás da cabeça/orelhas/pescoço.
[Camada 2 — Meio]   WebGLRenderer        -> StudioRenderer3D (fundo transparente: alpha: true)
                       Malha 3D anatômica (pele + couro cabeludo pintado), outline inverted-hull, regata, shorts e sombra de contato.
[Camada 3 — Topo]   #overlay2dCanvas     -> renderer.renderFaceOverlayOnly(...) + hair2d.renderFront(...)
                       1) Olhos multicamada, cílios, sobrancelhas, traço nasal, lábios e sardas baricêntricas.
                       2) Fusão suave de raiz (root melt), baby hairs a lápis na testa/têmporas e camada frontal do cabelo.
```

> **Modo 2D alternativo (`renderEngine === '2d'`)**: `StudioRenderer2D` (`src/engine/renderer2d.ts`) rasteriza polígonos em software no Canvas 2D com ordenação por profundidade (*painter's algorithm*), usando a mesma lógica `faceMatchesIsolation`.

### Regra de Ouro de Performance WebGL
- `StudioRenderer3D.detectSoftwareWebGL()` detecta *SwiftShader / llvmpipe / Software* e ajusta DPR / *shadow map* / anti-aliasing automaticamente com controle de ritmo (`afterDraw`) para não travar a aba do navegador sem GPU dedicada.
- As camadas `#hairBackCanvas` e `#overlay2dCanvas` têm dimensionamento sincronizado ao `stageRef` em `resizeCanvas()`.

---

## 2. Como o Cabelo Afro 2D Foi Construído (`src/engine/hair2d.ts`)

O estilo **`afro`** é a **referência visual aprovada pelo usuário** porque abandona completamente malhas 3D pesadas e reproduz técnica manual de artista digital:

### 2.1. Ancoragem Rígida em 5 Vértices Vivos do Crânio (`ensureSkullAnchors` & `computeHeadFrame`)
- Ao receber um `MeshShell`, `StudioHair2D` localiza e memoriza os 5 vértices de repouso do crânio:
  - Topo (`(0, 180, -6)`), Esquerda (`(27, 152, -6)`), Direita (`(-27, 152, -6)`), Testa (`(0, 158, 28)`), Nuca (`(0, 152, -40)`).
- Em cada frame, `computeHeadFrame(shell)` reconstrói uma base ortonormal viva (`rX/Y/Z`, `uX/Y/Z`, `fX/Y/Z`) e fator de escala a partir desses 5 vértices deformados.
- Assim o cabelo 2D acompanha **headYaw, respiração, walk, jump, sit, lie e morph `head`** em tempo real sem depender de *rigging* manual extra.

### 2.2. Superfície Anatômica de Implante (`evalRefSkullPoint(theta, phi)`)
Mapeia a linha do cabelo (*hairline*) seguindo a folha de referência (`character_hair_ref_1796142065326.jpg`):
- Testa aberta e arqueada acima das sobrancelhas (`y ~ 156`, leve *widow's dip* no centro).
- Recuo elegante nas têmporas e delicada costeleta (*sideburnDip* em `absT ~ 1.16`).
- **Arco acima e atrás da orelha** (`earArch` em `absT ~ 1.54`) mantendo a orelha 100% visível.
- Nuca afilada abraçando a parte superior do pescoço (`y ~ 114`).

### 2.3. Distribuição em Espiral Áurea + 3 Anéis (`ensureAfroNodes`)
Com ângulo áureo (`2.39996323 rad`), gera determinísticamente **~258 nós de cachos 4C**:
1. **128 nós internos/médios** (`nInner`): formam massa coesa de volume.
2. **96 nós externos de silhueta** (`nOuter`): criam o recorte orgânico em nuvem de cachos (estilo "bico de confeiteiro / *cake-piping*").
3. **34 micro-cachos de raiz (`nHairline`) + `HairlineAnchor[]`**: abraçam testa, têmporas, costeletas e nuca com raio menor.

### 2.4. Cache de 7 Carimbos Artísticos Offscreen (`getAfroStamps` — 96×96 px)
Em vez de recalcular centenas de gradientes e arcos todo frame, `StudioHair2D` pré-pinta 7 carimbos offscreen em cache por `(colorId, paletteKey)`:
- `baseCloud`: nuvem escura de preenchimento profundo.
- `shadowCoil`, `midCoilA`, `midCoilB`, `litCoil`: **técnica de bico de confeiteiro + spray + espiral** (base radial + 5 espirais internas com "olho" escuro de cacho 4C + arco crescente de brilho na borda superior + 14 pontos de *spray*).
- `pencilLoop`: traços de lápis/nanquim em C e O + pontilhado para o contorno artístico.
- `rimCyan`: halo atmosférico + arcos de contra-luz (ciano no *Fortiche*, rosa no *Zaun*, quente no *Claro*).

### 2.5. Separação Back/Front e Fusão na Pele (`projectAfroCurls` + `drawAfroRootMeltAndBabyHairs`)
- Projeta cada nó usando `makeCam2D` e `project3D` alinhados exatamente ao FOV `31°` e câmera orbital do WebGL.
- Ordena por profundidade (`curls.sort((a, b) => b.cz - a.cz)`).
- Divide cada cacho entre `#hairBackCanvas` (`isBack: true`, atrás da orelha/pescoço/cabeça) e `#overlay2dCanvas` (`isBack: false`).
- Na camada frontal, `drawAfroRootMeltAndBabyHairs` aplica degradê suave de sombra da raiz sobre a testa e risca **baby hairs em curvas quadráticas finas** para o cabelo nascer da pele em vez de flutuar como peruca.

---

## 3. Camada Conformal no Couro Cabeludo (`src/engine/scalpLayer.ts`) + Cortes em 360°

### 3.1. Touca / Pele de Peruca Colada na Cabeça (`ScalpShell`)
Para eliminar qualquer fresta/buraco de pele por baixo do Afro ou das divisões de cabelo sem flutuar longe do crânio:
- `src/engine/scalpLayer.ts` gera `ScalpShell` recortando os próprios triângulos da cabeça (`Sutherland–Hodgman`) contra a função compartilhada `evalHairlineMaxPolar(absT)` + `evalScalpHairlineSignedDist(rx, ry, rz)`.
- Todos os vértices da touca ficam **ligados por coordenadas baricêntricas (`_triA/B/C`, `_wA/B/C`)** aos triângulos vivos da cabeça e deslocados apenas `+0.12u .. +0.36u` ao longo das normais vivas (acompanhando *morphs*, `headYaw`, respiração e ações sem *z-fighting* nem recorte de orelha).
- A borda da testa, têmporas, costeletas e nuca recebe `vAlpha` em degradê suave (`feather`) e `vTone` raiz-para-coroa, desenhada no WebGL (`scalpMat` com textura sutil de direção dos fios) e no `StudioRenderer2D`.
- O botão **`Só Cabelo`** (`hairOnlyView`) oculta corpo, roupa, shorts, sombra de chão e traço facial 2D, deixando isolados apenas a **touca colada + camadas 2D do cabelo** para inspeção em 360°.

### 3.2. Cortes Lisos/Ondulados em 360° (`curto` [Chanel], `medio`, `longo`, `rabo`)
- Em `src/engine/hair2d.ts`, `renderStraightStyle` utiliza `sampleSmoothSpine` (Catmull-Rom) com raízes afiladas em gota dentro da coroa (sem dentes serrilhados no topo) + massa contínua de silhueta (`drawCurtainSilhouetteMass`) + feixes direcionais em 360°.
- A divisão `Back` vs `Front` verifica o produto escalar normal-visão (`ndv`) da ancoragem superior no crânio para garantir que todo o cabelo no hemisfério voltado para a câmera seja pintado **acima** da `ScalpShell`, enquanto a cortina traseira atrás das orelhas fica atrás da orelha/mandíbula 3D quando visto de frente/3-4.
- `rabo` reúne 18 mechas tensionadas convergindo ao elástico (`pal.tie`) na nuca alta + 7 fitas curvas de cauda animadas por inércia (`lagYaw`) e ações (`walk`/`jump`), com zero vento em `idle`.
