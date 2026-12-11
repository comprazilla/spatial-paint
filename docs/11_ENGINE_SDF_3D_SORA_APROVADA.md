# 11 — Engine SDF 3D Contínuo + Decimação QEM (Pipeline Aprovado — Sora v1 Anime)

> **Leitura Prévia Obrigatória:** `docs/00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md` e `docs/15_PROVAS_E_REFERENCIAS_SDF_E_PINTURA_3D.md` (Imagens de referência da **Sora** como 1ª criação SDF).
>
> **Identidade Exclusiva da `Engine SDF 3D` (Evolui Sozinha):**
> - Constrói no **estilo clássico 3D contínuo** (SDF + PCHIP + Decimação QEM 2-manifold), podendo usar imagem como referência opcional ou construir **sem referência**, buscando um modelo 3D mais genérico/estrutural 100% sem emenda.
> - **Marco da 1ª Criação (`Sora v1 Anime` — Legacy V1 Base):** A Sora é a primeira criação aprovada desta engine. Sempre que o usuário pedir para olhar a primeira criação do SDF, consultar `docs/15_PROVAS_E_REFERENCIAS_SDF_E_PINTURA_3D.md` — **qualquer nova criação em SDF 3D tem obrigação de ficar melhor que a Sora**.
> - **Rig Universal Enxuto:** usa apenas **Andar**, **Falar** e **Abaixar / Subir os Braços** (padrão compartilhado do Gerador de Personagem), e pode usar roupa (`docs/13`) ou cabelo (`docs/14`) conforme o contexto.

---

## 1. Visão Geral da Arquitetura Isolada

Diferente da *Pintura Procedural (`PipelinePintura3D`)* — que pinta diretamente guiada pela imagem — a **`Engine SDF 3D`** modela o corpo, a cabeça, as roupas, o cabelo e o calçado diretamente no espaço 3D por **Campos de Distância Assinada Contínuos (SDF)** combinados com **splines cúbicas monótonas (PCHIP)** e operações booleanas suaves (`smin` / `smax`):

```text
[1] Especificação Anatômica & Pose Rig-Friendly (`docs/PROMPT_SORA_ANIME_V1.md`)
      • Pose V aberta para cima (~36°–40°), mãos abertas com 5 dedos separados,
        cabelo bob curto, camiseta preta, calça moletom até o tornozelo e chinelo de dedo em Y
        │
        ▼
[2] Funções SDF Contínuas 3D (`src/engine/soraAnime3DEngine.ts`)
      • `evalPchip` + `sdEllipsoid` + `sdTaperedLimb` + `smin` / `smax`
      • Corpo inteiro contínuo sem emenda frente/costas (`evalAnimeBodySDF` + `evalAnimeHeadSDF`)
      • Peças separadas por material: `evalBlackTeeSDF`, `evalSweatpantsSDF`,
        `evalShortBobHairSDF`, `evalFlipFlopSoleSDF` + `appendMoldedFlipFlopStraps`
        │
        ▼
[3] Extração em Grade Adaptativa + Decimação por Curvatura QEM
      • Eixos não-uniformes (`buildAdaptiveAxis`) concentrando resolução em rosto, dedos das mãos e pés
      • `extractSeamlessSDFMesh`: superfície contínua estanque 3D com `projectPointAboveFoot`
      • `decimateCurvatureAdaptiveQEM` (Garland & Heckbert): reduz polígonos em áreas lisas,
        mantém triângulos finos em olhos côncavos, boca, 5 dedos das mãos e 5 dedos dos pés,
        com checagem estrita de condição de link (2-manifold sem furos), flips Delaunay e Newton-Raphson
        │
        ▼
[4] Detalhes Faciais 3D Independentes
      • `buildSubdividedEyeball` (globos oculares 3D independentes dentro de órbitas côncavas reais)
      • `buildLashesAndBrows3D` projetado diretamente sobre a face (`projectOntoFaceSurface`)
        │
        ▼
[5] Rigging ao Vivo + Shading Cel-Painterly Estilo Índigo (`SoraAnimeV1Stage.tsx`)
      • `applySoraRigDeformation`: baixa os braços da Pose V para repouso/andar sem quebrar clavícula,
        anima olhar, piscar, sorriso e abertura bucal 3D em tempo real
      • Shader de íris estilo Genshin + cabelo com brilho em anel anime (*angel ring*)
```

---

## 2. Regras Técnicas Que Garantiram a Aprovação da Sora

1. **Superfície 100% Sem Emenda Frente/Costas:** corpo, pescoço e cabeça são avaliados no mesmo campo contínuo (`evalAnimeBodySDF`), evitando qualquer cicatriz lateral ou corte entre rosto e crânio.
2. **Pose Base em V Aberto Para Rig:** os ombros e clavículas nascem elevados para permitir baixar os braços (`applySoraRigDeformation`) sem esmagar axilas ou colapsar deltoides.
3. **Topologia Adaptativa Real (QEM):** polígonos grandes e limpos em tronco, moletom e áreas suaves; densidade alta preservada apenas em dedos das mãos, dedos dos pés, cavidades oculares e lábios.
4. **Olhos Côncavos + Globos Independentes:** ao contrário do olho em prato côncavo da Engine de Pintura, a Sora usa órbitas faciais côncavas reais acopladas a globos oculares 3D (`SoraEyeballData`) com shader de íris luminoso.
5. **Chinelo em Y Moldado Sobre o Pé:** a sola segue o contorno plantar e as tiras em Y (`evalCubicBezier3` + `projectPointAboveFoot`) passam exatamente entre o dedão e o segundo dedo, preservando os 5 dedos visíveis.
6. **Zero Burlas:** nenhuma primitiva Three.js pronta, nenhum anel trigonométrico empilhado e nenhuma malha `1650v` reutilizada.

---

## 3. Inventário Exclusivo da Sora (Pipeline Isolado)

| Arquivo | Linhas | Função |
| :--- | :---: | :--- |
| `src/engine/soraAnime3DEngine.ts` | 2.345 | Campos SDF (corpo, cabeça, roupa, cabelo, chinelo), extração adaptativa, decimação QEM 2-manifold, globos oculares, cílios/sobrancelhas 3D, `SORA_LANDMARKS` e `applySoraRigDeformation` |
| `src/components/SoraAnimeV1Stage.tsx` | 908 | Palco WebGL Three.js com foco por região (`full`, `face`, `hands`, `feet`), shaders anime cel-painterly / íris / angel ring e conexão com o estúdio |
| `docs/PROMPT_SORA_ANIME_V1.md` | 31 | Especificação e prompt oficial aprovado da personagem |

> **Regra de Manutenção:** Manter este módulo **congelado e isolado** como referência aprovada do método SDF 3D + QEM — não misturar com a Engine de Pintura 3D nem usar suas peças como manequim para outras personagens.
