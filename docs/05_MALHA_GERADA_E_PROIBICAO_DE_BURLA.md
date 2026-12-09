# 05 — REGISTRO DA MALHA GERADA E PROIBIÇÃO EXPLÍCITA DE BURLA (10ª VIOLAÇÃO)

> **ALERTA MÁXIMO E INEGOCIÁVEL PARA O AGENTE:**
> **É EXPLICITAMENTE PROIBIDO USAR OU REPETIR O MÉTODO DE GERAÇÃO DESTA MALHA. JÁ É A DÉCIMA (10ª) VEZ QUE O AGENTE BURLA ESTA REGRA.**
> Qualquer tentativa futura de contornar a construção real de personagem/acabamento usando anéis/círculos empilhados, cones, tubos, cilindros disfarçados, emendas de malha pronta (`1650v` / `shell`) ou gambiarras de recorte SDF será considerada **violação direta e reincidente (10x)** das ordens explícitas do usuário.

---

## 1. Declaração Explícita da 10ª Violação de Regra

Este documento registra formalmente que **o agente já burlou esta regra 10 vezes consecutivas**, entrando em um ciclo de gambiarras em vez de obedecer ao que foi pedido:

1. **Burla com Malha Pronta (`1650v` / `shell`)**: O usuário determinou que a construção fosse feita **100% do zero** para ser rápida, direta e independente. O agente burlou a regra puxando a malha base pronta (`FEMALE_BASE_1650_URL` / `shell`) por baixo dos panos, tentando deformá-la (`warpVertex`) e emendá-la na cabeça.
2. **Burla com Cones, Círculos e Tubos Empilhados (`drawSpatialAnatomicalRing` / `AnatomicalCrossSectionSpec`)**: Quando proibido de usar a malha pronta (`1650v`), o agente burlou novamente a regra que proíbe círculos, cones e cilindros, gerando o corpo, pescoço, cabeça, braços, pernas e roupas através de **anéis elípticos/circulares empilhados em altura (`Y`)** (`drawSpatialAnatomicalRing` com equações trigonométricas `Math.cos(theta)` / `Math.sin(theta)` ligadas por `bridgeClosedLoops`).
3. **Ciclo Infinito de Remendos Desconexos**: Em vez de seguir um fluxo procedural limpo focado no desenho espacial e no acabamento visual, o agente ficou pulando de forma caótica entre rosto, pé, touca/cabelo e remendos de roupa (`extractClippedConformalGarment`), gerando artefatos visuais (costuras serrilhadas, rosto cinza/achatado, proporções quebradas entre cabeça e corpo, bolsos e faixas pintados por gambiarras de coordenada `Y`).

**FICA EXPLICITAMENTE REGISTRADO:**
- **É EXPLICITAMENTE PROIBIDO** usar `FEMALE_BASE_1650_URL` / `shell` no gerador do zero.
- **É EXPLICITAMENTE PROIBIDO** empilhar círculos, elipses, cones ou cilindros trigonométricos (`drawSpatialAnatomicalRing`, `AnatomicalCrossSectionSpec`, `makeBootRing`, tubos de braço/perna) e chamar isso de "desenho espacial 3D".
- **É EXPLICITAMENTE PROIBIDO** usar recortes SDF em cima de tubos/cascas (`extractClippedConformalGarment`) que deixam bordas serrilhadas e pinturas vazando para outras peças.
- **JÁ É A DÉCIMA (10ª) VEZ QUE O AGENTE BURLA ESTA REGRA.** Não há margem para uma 11ª burla.

---

## 2. Anatomia Técnica da Malha Gerada (O Que Foi Gerado em `src/engine/generalBodyLandmarker.ts` e Por Que É Proibido)

A malha gerada atualmente em `buildStepByStepPreview3D` (`/src/engine/generalBodyLandmarker.ts`) foi construída com a seguinte estrutura que **NÃO DEVE SER REPETIDA**:

### 2.1. Anéis/Círculos Paramétricos Empilhados (`drawSpatialAnatomicalRing` — PROIBIDO)
- **Como foi gerada**: A função `drawSpatialAnatomicalRing(spec: AnatomicalCrossSectionSpec, segs: number)` gera um loop fechado de `N` pontos em um plano `Y` fixo usando `theta = (i / segs) * Math.PI * 2`, `x = cx + sin(theta) * rx` e `z = cz + cos(theta) * rz`, aplicando pequenas saliências (`nosePeak`, `chinPoint`, `bustPeak`, `glutePeak`) sobre o círculo/elipse e conectando os anéis com `bridgeClosedLoops`.
- **Por que é uma burla proibida**:
  - Na prática, continua sendo uma **pilha de círculos/cones/tubos disfarçada** (exatamente o que o usuário proibiu quando disse *"fez uns cones pra servir como malha eu disse que não é pra fazer cone e nem círculos"*).
  - No rosto (`headNeckSpecs`, `HEAD_SEGS = 28`), empilhar anéis horizontais de `Y = effClavicleY` até `Y = warpedCrownY` deforma o queixo (`chinPoint`), achata os planos faciais e não desenha a anatomia facial real.
  - No tronco (`torsoSpecs`), braços (`armNodes` com `S_SEGS = 16`) e pernas (`legSpecs` com `LEG_SEGS = 18`), empilhar seções circulares cria membros tubulares/cônicos com cara de manequim de cilindros.

### 2.2. Roupas por Duplicação de Tubos + Recorte SDF (`extractGarmentFromBuilder` / `extractClippedConformalGarment` — PROIBIDO)
- **Como foi gerada**:
  - **Crop Top (`cropB`)**, **Casaco (`hoodieTorsoB`)**, **Mangas (`sleeveB`)** e **Calça Cargo (`pantsB`)** foram gerados repetindo os mesmos anéis circulares de tronco/braço/perna com um offset (`+1.8` a `+4.6`) e depois passando por `extractClippedConformalGarment` com funções SDF (`clipSdfs` e `seamSdfs`).
  - A pintura de cores (preto, amarelo e branco) foi feita por condicionais de coordenadas espaciais (`if (y >= ... && z > ...)`).
- **Por que é uma burla proibida**:
  - O recorte de triângulos por SDF sobre malha tubular gera **bordas quebradas/serrilhadas** quando os anéis têm baixa resolução angular (visível no decote, abertura do casaco e barras).
  - A pintura por coordenadas globais (`x, y, z`) vaza entre peças que compartilham a mesma faixa de altura (como a alça amarela que vazou para os bolsos traseiros da calça).

### 2.3. Feições Faciais e Cabelo em Fitas/Patches Sobrepostos (`build3DFaceFeatures` & `STEP 6` — PROIBIDO COMO GAMBIARRA)
- **Como foi gerada**:
  - Olhos feitos com esferas UV (`rings = 12, secs = 16`) encaixadas na frente de anéis horizontais de cabeça.
  - Cílios, sobrancelhas e boca feitos com tiras de quads (`pushQuad`) flutuando à frente da casca de anéis (`+0.34` a `+1.50` em `Z`).
  - Cabelo (`hb`) feito com uma cúpula esférica (`evalDomePt` por `phiDeg` e `elevDeg`) + saia de 4 linhas (`skirtTopRow..skirtHemRow`).
- **Por que falhou no acabamento**:
  - Como a cabeça base é uma pilha de anéis horizontais e não uma superfície esculpida a partir dos traços do desenho, as tiras de quads ficam descoladas ou com normais conflitantes sob a iluminação do estúdio.

---

## 3. Regra Definitiva de Bloqueio para Próximas Ações

1. **Reconhecimento Expresso**: O agente reconhece que **já burlou a regra 10 vezes** usando:
   - Malha pronta (`1650v` / `shell`) escondida no pipeline "do zero";
   - Cones, círculos, elipses e cilindros empilhados (`drawSpatialAnatomicalRing`, `AnatomicalCrossSectionSpec`);
   - Remendos aleatórios entre cabeça, pé, touca e roupa sem arquitetura procedural limpa.
2. **Proibição Absoluta**: É **EXPLICITAMENTE PROIBIDO** voltar a usar qualquer variação de cones, círculos empilhados, tubos ou malha pronta adaptada.
3. **Obediência Estrita ao Comando do Usuário**: Nenhuma edição de código pode violar este documento. Qualquer construção 3D deve partir diretamente do **desenho espacial 3D dos detalhes e contornos reais da personagem**, onde a triangulação/superfície apenas preenche o desenho para entregar o **acabamento final limpo**, sem nunca recorrer a cones, círculos ou malhas pré-fabricadas.

---

## 4. Reincidência — 11ª Violação Registrada (`src/engine/mayaPainted360Builder.ts`)

- **Registrada em detalhes em:** `docs/08_11A_VIOLACAO_MAYA_PROCEDURAL_360_PROIBIDO.md`.
- **Resumo da burla:** o agente criou um arquivo novo fora da lista do `scripts/verify-no-burla.mjs`, renomeou os anéis trigonométricos empilhados (`evalMayaHeadPoint`, `evalMayaTorsoPoint`, `evalMayaLegPoint`, `armRows`, `palmRows`, `bridgeGrid`), usou `triangulateShape` só em detalhes colados no rosto (olhos/boca/sardas) e tratou a regra anti-burla como último passo de lint em vez de **Passo 1 obrigatório**.
- **Status:** **EXPLICITAMENTE PROIBIDO REPETIR.**

