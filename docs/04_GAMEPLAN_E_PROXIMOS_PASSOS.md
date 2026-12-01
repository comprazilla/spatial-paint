# 04 — Plano Imediato e Próximos Passos (Handoff Antigravity)

Este documento resume o **estado exato em que o código foi entregue** e o **plano de execução imediato já confirmado pelo usuário** para a próxima sessão.

---

## 1. Estado Atual Verificado (Compilação Limpa)

- `npm run lint` (`tsc --noEmit`): **0 erros**.
- `npm run build` (`vite build`): **passando limpo**.
- Já concluído nesta etapa:
  - Malha anatômica refinada (`refineHandRegion` + `buildSelectiveSuaveCC` + 20 unhas via raycast + retopologia híbrida Quads/Triângulos).
  - Roupas encaixadas via baricêntrica (`shortsLayer.ts`) e pinos magnéticos (`clothLayer.ts`).
  - Menu Colméia dentro do canvas (`HoneycombNav.tsx`) + isolamento real multi-partes (`IsolationPart`) nos modos WebGL e 2D + inspetor único à direita.
  - Cabelo Afro 2D em camadas (`StudioHair2D`) aprovado visualmente pelo usuário como estilo artístico de base.

---

## 2. Solução Implementada (Camada Conformal + Cortes 360° + `Só Cabelo`)

1. **Camada Conformal no Couro Cabeludo (`src/engine/scalpLayer.ts`)**:
   - Criada `ScalpShell` ("touca / pele de peruca colada na cabeça") recortada diretamente sobre os triângulos vivos do crânio (`Sutherland–Hodgman` + `evalHairlineMaxPolar`), ligada por coordenadas baricêntricas (`+0.12u .. +0.36u`) e com borda em degradê suave (`vAlpha`) mantendo orelhas e testa 100% limpas.
   - Integrada tanto ao shader WebGL (`scalpMat` em `src/engine/renderer3d.ts`) quanto ao rasterizador 2D (`StudioRenderer2D` em `src/engine/renderer2d.ts`), fechando 100% dos buracos atrás do **Afro** e das divisões em 360°.
2. **Inspeção Isolada `Só Cabelo` (`src/App.tsx`)**:
   - Botão **`Só Cabelo`** dentro do bloco `Cabelo + Touca Base` permite isolar exclusivamente a touca colada no couro cabeludo + camadas 2D do cabelo em 360° (ocultando rosto, corpo, roupas e traços faciais).
3. **Cortes Lisos/Ondulados em 360° (`src/engine/hair2d.ts`)**:
   - `renderStraightStyle` reconstruído com curvas Catmull-Rom (`sampleSmoothSpine`), ponte contínua na coroa (`drawCrownCanopyBridge`), massa de silhueta externa (`drawCurtainSilhouetteMass`) e divisão hemisférica por `ndv` garantindo cobertura em 360° para **Médio**, **Chanel**, **Longo** e **Rabo** sem cobrir os olhos nem deixar falhas atrás das orelhas.

---

## 3. Referência Visual Canônica

Sempre comparar rosto, proporções cranianas, altura de testa, orelhas visíveis e textura pintada do cabelo contra:
- `src/assets/images/character_hair_ref_1796142065326.jpg` (acessível no app pelo botão `Ref. 2D` no topo).

---

## 4. Critérios de Aceite Atendidos

1. **Afro em 360°**: zero buracos claros aparecendo por baixo dos cachos; degradê natural na testa e orelhas limpas.
2. **Médio, Chanel, Longo e Rabo**: leitura contínua em 360° (0°, 3/4, 90°, 180°), sem dentes serrilhados na coroa e sem mechas bloqueando os olhos.
3. **`Só Cabelo`**: touca base + camadas do cabelo inspecionáveis isoladamente em WebGL e 2D.
4. `npm run lint` (`tsc --noEmit`) e `npm run build` (`vite build`) verdes sem erros.
