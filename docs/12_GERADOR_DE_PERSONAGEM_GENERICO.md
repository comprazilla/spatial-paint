# 12 — Gerador de Personagem (Engine Genérica por Captura — Antigo Playground & Procedural V2)

> **Leitura Prévia Obrigatória:** `docs/00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md`.
>
> **Papel Estratégico desta Engine + Rig Universal Compartilhado:**
> 1. **Engine Genérica Independente:** gera personagens parametrizados ou por captura automática (DoG + Depth + Landmarks), evoluindo de forma separada da Pintura Procedural e da Engine SDF 3D.
> 2. **Fonte Oficial do Código de Rig Universal (80 Ossos):** o Gerador de Personagem possui o melhor estilo de rig para teste (`src/playground/` + `src/engine/proceduralV2Engine.ts`). Seu código/função de rig é **compartilhado universalmente** com as demais engines (mudando apenas a UI), expondo em todas as engines **somente `Andar`, `Falar` e `Abaixar / Subir os Braços`** para não desperdiçar tempo fazendo rig complexo em personagem ainda não validado.
> 3. **Marco `Legacy (≤ Procedural V2)`:** tudo o que foi feito até a **Procedural V2** (incluindo os presets iniciais e a própria Procedural V2) fica marcado como **Legacy**, servindo como base histórica enquanto as próximas versões evoluem limpas.

---

## 1. Ideia Central da Engine Genérica

Ao contrário das engines dedicadas por personagem, o **Gerador de Personagem** separa **código** de **dados da personagem**:

```text
[Imagem Única ou Datasheet 3 Painéis (Frente | Perfil 90° | Costas/Finalizada)]
        │
        ▼
[Módulo Único de Captura (`referenceCapture3D.ts` + `datasheetSplitter.ts`)]
  ├── Separação automático-adaptativa dos 3 painéis do datasheet
  ├── Segmentação de fundo (foreground matting)
  ├── Extração automática de:
  │     • Silhueta e faixas de largura (48+ bandas Frente X e Lateral Z)
  │     • Landmarks anatômicos (coroa, olhos, nariz, boca, queixo, ombros, dedos, joelhos, pés)
  │     • Mapa de bordas DoG (Difference of Gaussians)
  │     • Campo de profundidade / relevo (`depthField` + `edtField`)
  │     • Paleta real amostrada (pele, rubor, lábio, íris, cabelo, roupas)
        │
        ├──► Caminho A: Gerador de Personagem Clássico (`src/playground/`)
        └──► Caminho B: Procedural V2 Sem Balões (`proceduralV2*`)
```

---

## 2. Parte 1 — Gerador de Personagem (Antigo Playground · 12.499 Linhas)

Módulo mantido separado em `src/playground/` com modo por captura de referência (1 a 4 poses) e modo paramétrico adaptativo:

| Arquivo | Linhas | Papel no Gerador |
| :--- | :---: | :--- |
| `src/playground/datasheetSplitter.ts` | 127 | Detecta e recorta automaticamente datasheets largos de 3 painéis |
| `src/playground/imageCapture.ts` | 850 | Orquestra captura de 1..4 imagens ou datasheet |
| `src/playground/referenceCapture3D.ts` | 2.537 | Extrator real de silhueta, matting, DoG, Depth, EDT, paleta e landmarks |
| `src/playground/referenceProceduralBuilder.ts` | 2.438 | Constrói geometria 3D procedural dirigida pela captura |
| `src/playground/characterBuilder.ts` | 115 | Decide entre modo captura por referência e modo base paramétrica |
| `src/playground/baseMeshAdapter.ts` | 1.102 | Adaptação paramétrica de corpo e esqueleto quando não há referência |
| `src/playground/wardrobeAdapter.ts` | 1.499 | Roupas adaptativas sobre o corpo paramétrico |
| `src/playground/faceRigBuilder.ts` | 701 | Rig facial 3D funcional acoplado |
| `src/playground/animationEngine.ts` | 367 | Loop de animação de ações e expressões |
| `src/playground/renderPipeline.ts` | 195 | Renderização WebGL do palco |
| `src/playground/presets.ts` | 207 | Presets (`Eliana`, `Lucas`, `Clara`, URLs padrão) |
| `src/playground/types.ts` | 375 | Tipos `CharacterDNA`, `ReferenceCaptureResult`, rig e presets |
| `src/playground/PlaygroundStudio.tsx` | 1.983 | Interface completa do Gerador de Personagem |

---

## 3. Parte 2 — Procedural V2 (Evolução Sem Balões + Pintura 3D + Lápis 3D · 6.623 Linhas)

A **Procedural V2** herda a **captura real** de `src/playground/referenceCapture3D.ts` (DoG + Depth + Landmarks + Paleta), **remove 100% as extrusões em balão/almofada**, combina escultura facial + silhueta pintada contínua em 6 camadas estanques (`openBoundaryEdges === 0`) e entrega um **esqueleto completo de 80 ossos (`THREE.Skeleton`)** pronto para rig:

1. **Captura Real Antes de Construir:** aceita datasheet completo 3-vistas (padrão Sora ou Eliana) ou imagem única enviada por upload.
2. **Cabeça Verdadeira 3D (`proceduralV2HeadBuilder.ts`):** crânio 360° + remesh Botsch-Kobbelt + PN-Hermite com `lipSeamTag`, olhos Follow-Me em órbitas fechadas, dentes/cavidade oral e envelope craniano real para encaixe do cabelo.
3. **Corpo, Roupas e Cabelo Sem Balões (`proceduralV2DatasheetBuilder.ts`):**
   - Corpo fino anatômico abaixo do pescoço com dedos individuais separados e `evalArmHand` sem contaminação com pernas/quadril;
   - Cabelo, regata, shorts e calçados em camadas estanques ajustadas ao crânio e corpo (sem penetração nas costas ou virilha).
4. **DoG + Depth + Lápis 3D + Esqueleto de 80 Ossos (`proceduralV2Engine.ts`):**
   - Aplica relevo controlado do `depthField` capturado (sem empurrar roupa para dentro da pele);
   - Projeta traços de **Lápis 3D** (DoG capturado + linhas estruturais de landmarks) diretamente sobre a malha skinnada;
   - Escopo limpo e enxuto de controle no palco (`ProceduralV2Stage.tsx`): modos `Pintado`, `Lápis 3D`, `Depth 3D`, `Argila`, ações `Andar` e `Baixar Braço`, e expressões `Sorrir`, `Falar` e `Piscar`.

| Arquivo | Linhas | Papel na Procedural V2 |
| :--- | :---: | :--- |
| `src/engine/proceduralV2DatasheetBuilder.ts` | 2.384 | Construtor multi-camada sem balões guiado por silhueta/captura + atribuição anatômica |
| `src/engine/proceduralV2HeadBuilder.ts` | 1.738 | Cabeça Botsch-Kobbelt adaptativa guiada por métricas e paleta capturadas |
| `src/engine/proceduralV2Engine.ts` | 1.704 | Orquestração da captura -> Lápis 3D -> Depth -> skinning completo no esqueleto de 80 ossos |
| `src/components/ProceduralV2Stage.tsx` | 797 | Palco enxuto com upload de referência, troca de presets e testes de rig limitado |
| `src/assets/images/sora_datasheet_3views_1797003051879.jpg` | — | Datasheet padrão de validação da Procedural V2 |
| `src/assets/images/eliana_master_datasheet_1796851694623.jpg` | — | Segundo datasheet de validação na mesma engine genérica |
