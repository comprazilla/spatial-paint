# 15 — Provas Visuais e Referências Base: `Engine SDF 3D` (Sora) & `Pintura Procedural` (Índigo e Lebrom)

> **Propósito deste documento:** Guardar em um único arquivo visual de referência:
> 1. **A primeira criação aprovada da `Engine SDF 3D` (`Sora v1 Anime`)** — sempre que for pedido *"dá uma olhada na primeira criação do SDF"*, esta é a linha de corte: **toda nova personagem em SDF 3D precisa ficar melhor que ela**.
> 2. **As provas com imagem de referência da `Pintura Procedural` (`PipelinePintura3D`)** com **Índigo 360°** e **Lebrom V3 (antigo Basquete)** — comprovando como a engine parte da imagem (1, 2 ou 3 poses, com ou sem outfit) para chegar o mais próximo possível da referência.

---

## 1. `Engine SDF 3D` — Primeira Criação Base (`Sora v1 Anime`)

> **Regra de Evolução do SDF:** A `Engine SDF 3D` modela no estilo clássico 3D contínuo (SDF + PCHIP + decimação adaptativa QEM 2-manifold), usando imagem apenas como guia opcional ou construindo sem imagem para buscar uma forma 3D genérica/estrutural limpa e sem emenda.
> **Meta obrigatória:** Qualquer nova criação feita na `Engine SDF 3D` **tem que superar a qualidade anatômica, facial, de cabelo e de acabamento da Sora v1 Anime**.

### 1.1. Folhas de Referência Anatômica e de Cabeça/Cabelo Associadas à Sora

| Datasheet 3-Vistas (Corpo / Proporção / PoseAberta) | Headsheet 3-Vistas (Cabeça & Cabelo Bob Curto) |
| :---: | :---: |
| ![Datasheet Sora 3 Vistas](../src/assets/images/sora_datasheet_3views_1797003051879.jpg) | ![Headsheet Cabelo Curto Sora](../src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg) |
| `src/assets/images/sora_datasheet_3views_1797003051879.jpg` | `src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg` |

### 1.2. O Que a Primeira Criação SDF (`Sora v1 Anime`) Entregou e Deve Ser Superado
- **Código-fonte isolado (Legacy V1 Aprovada):** `src/engine/soraAnime3DEngine.ts` + `src/components/SoraAnimeV1Stage.tsx` (`docs/PROMPT_SORA_ANIME_V1.md`).
- **Pontos conquistados nesta 1ª criação (piso mínimo):**
  1. Corpo, pescoço e cabeça em **campo SDF contínuo único 100% sem emenda frente/costas**.
  2. **Pose V aberta (~36°–40°)** pronta para **abaixar/subir os braços** sem esmagar axila ou clavícula, além de **andar** e **falar**.
  3. **Decimação QEM 2-manifold** (polígonos amplos nas áreas lisas e malha densa nos 5 dedos das mãos, 5 dedos dos pés, lábios e órbitas).
  4. **Órbitas oculares côncavas reais + globos oculares 3D independentes** + camiseta preta, calça de moletom cinza e chinelo em Y moldado entre os dedos.
- **O que próximas versões SDF devem superar:** definição escultural ainda mais refinada de planos faciais/nariz/orelha, mechas de cabelo com silhueta mais viva e caimento de dobras de tecido mais natural.

---

## 2. `Pintura Procedural` (`PipelinePintura3D`) — Provas com Imagem de Referência

> **Regra da Pintura Procedural:** O que define esta engine é que **existe uma imagem de referência** (1, 2 ou 3 poses, com ou sem roupa, humano ou animal como um gato) e o pipeline pinta/projeta a geometria usando pincéis variados + **Landmarker**, **DoG**, **Depth** (ou a combinação dos 3) para ficar **o mais próximo possível da imagem**.

---

### 2.1. Prova 1 — **Índigo 360°** (3 Poses Ortográficas em Pose V + Pose Casual)

#### Imagens de Referência Usadas na Entrada (`0°`, `90°`, `180°` e Referência Casual)

| Frente `0°` (Pose V) | Lateral `90°` (Pose V) | Costas `180°` (Pose V) | Referência Casual Inicial |
| :---: | :---: | :---: | :---: |
| ![Índigo Frente 0](../src/assets/images/genshin_vpose_palms_back_1796605230548.jpg) | ![Índigo Lateral 90](../src/assets/images/genshin_vpose_side_1796651268247.jpg) | ![Índigo Costas 180](../src/assets/images/genshin_vpose_back_1796651264751.jpg) | ![Índigo Casual](../src/assets/images/genshin_anime_ref_1796604820577.jpg) |

#### Prova do Modelo 3D Procedural Gerado a Partir das Referências Acima

| Auditoria 360° Verificada (Frente, 3/4, Perfil, Costas, Rosto, Mão 5 Dedos, Pés e Roupa) | Inspeção Estrutural (Landmarks Faciais + Malha + Peruca e Roupa Separadas ao Lado) |
| :---: | :---: |
| ![Prova 3D Índigo 360](./assets/05_audit_genshin_3d_procedural_verificado.png) | ![Inspeção Camadas Índigo](../public/assets/aistudio/image_b276cf43.png) |
| `docs/assets/05_audit_genshin_3d_procedural_verificado.png` | `public/assets/aistudio/image_b276cf43.png` |

---

### 2.2. Prova 2 — **Lebrom V3** *(antigo Basquete — Folha Dupla com 2 Poses: Frente `0°` + Diagonal `3/4`)*

#### Imagem de Referência Original vs. Evolução Real Até a Pintura Procedural V3

| Folha de Referência Original (2 Poses com Uniforme) | Prova Comparativa: V1 (SDF) → V2 (Esculpido) → **V3 (Pintura Procedural em Curvas)** |
| :---: | :---: |
| ![Referência Lebrom](../src/assets/images/basketball_player_ref_sheet_1796772181539.jpg) | ![Comparativo V1 V2 V3 Lebrom](../src/assets/images/basketball_v1_v2_v3_comparison.png) |
| `src/assets/images/basketball_player_ref_sheet_1796772181539.jpg` | `src/assets/images/basketball_v1_v2_v3_comparison.png` |

**O que a prova do Lebrom demonstra com clareza:**
- Na **coluna esquerda (V1)** e **central (V2)**, tentar esculpir sem seguir a pintura direta da imagem perdeu a fisionomia, as listras amarelas da regata/calção e a proporção real da faixa/cabelo afro.
- Na **coluna direita (V3 — `PipelinePintura3D`)**, ao usar a imagem como referência direta de pintura em curvas + cabeça esculpida com landmarks da própria folha, o modelo 3D atingiu fidelidade visual direta com a ilustração original.
