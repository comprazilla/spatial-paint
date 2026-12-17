# 00 — Regra Única Anti-Burla, Isolamento das Engines e Componentes Compartilhados

> **LEITURA ÚNICA OBRIGATÓRIA ANTES DE INICIAR QUALQUER PROCESSO:**
> Este resumo único vale para **100% do projeto e todas as engines**. Leia este arquivo primeiro antes de criar ou modificar qualquer personagem, malha, roupa, cabelo ou rig.

---

## 1. Resumo Único da Regra Anti-Burla (Vale Para Tudo)

1. **Verificador Obrigatório Antes e Depois:** Executar `node scripts/verify-no-burla.mjs` antes e depois de qualquer edição geométrica. Se falhar, **descartar imediatamente e nunca exibir ao usuário**.
2. **100% 3D Procedural Real em 360° no Three.js:**
   - **PROIBIDO** usar primitivas prontas (`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`).
   - **PROIBIDO** empilhar anéis/tubos trigonométricos (`2 * PI` + `sin`/`cos` em grade), fazer grade polar UV-Sphere (`phi`/`theta`), ou colar bolas/esferas em cabeça, ombro, cotovelo, joelho, dedos ou cabelo.
   - **PROIBIDO** recortar imagem 2D e inflar como almofada/balão (`sqrt(1 - u*u)` / *visual hull* / cartão 2.5D / *billboard*). Imagem é **apenas referência**, nunca a malha final.
   - **PROIBIDO** puxar ou deformar escondido a malha pronta (`1650v` / `1100v` / `650v`) dentro de motores procedurais do zero.
3. **Topologia Limpa de Indústria:** Polígonos eficientes triangulados ao longo das curvas anatômicas (amplos em áreas lisas, densos apenas em curvas de detalhe e articulações), **100% manifold** e **zero T-junctions**.

---

## 2. Identidade e Objetivo de Cada Engine (Cada Uma Evolui Sozinha)

Cada engine tem seu próprio estilo e propósito. **É proibido misturar o processo de uma engine dentro de outra:**

| Engine | Objetivo Central & Quando Usar | Como Evolui |
| :--- | :--- | :--- |
| **1. Pintura Procedural (`PipelinePintura3D`)** | **Guiada por Imagem de Referência:** pode receber **1, 2 ou 3 poses**, com ou sem outfit, humano ou criatura/animal (ex.: gato). O que manda nesta engine é **ficar o mais próximo possível da imagem**, pintando com diferentes pincéis e combinando **Landmarker**, **DoG**, **Depth** ou **os 3 juntos**. | Evolui em fidelidade pictórica à referência (`docs/10_ENGINE_DE_PINTURA_3D.md` e provas em `docs/15_PROVAS_E_REFERENCIAS_SDF_E_PINTURA_3D.md`). |
| **2. Engine SDF 3D** | **Construção Clássica 3D Contínua:** modela direto no espaço 3D contínuo (SDF + PCHIP + decimação adaptativa QEM 2-manifold), podendo usar imagem de referência ou construir **sem referência**, buscando um modelo 3D mais genérico/estrutural sem emenda. | Evolui tendo a **Sora v1 Anime** como primeira criação base — toda nova criação SDF deve superar a Sora (`docs/11_ENGINE_SDF_3D_SORA_APROVADA.md` e `docs/15_PROVAS_E_REFERENCIAS_SDF_E_PINTURA_3D.md`). |
| **3. Gerador de Personagem** | **Geração Paramétrica / Captura Automática + Rig Base:** cria personagens rápidos para teste e detém a **melhor arquitetura de Rig (80 ossos)** do projeto. | Evolui sua geração própria e **fornece seu código de Rig como padrão universal** (`docs/12_GERADOR_DE_PERSONAGEM_GENERICO.md`). |
| **4. Importados** | **Assets Externos:** recebe qualquer malha, personagem completo ou objeto externo (`.GLB`, `.GLTF`, `.OBJ`, `.JSON`) sem deformá-lo. | Evolui apenas em leitura, materiais e inspeção limpa de arquivos importados. |

---

## 3. O Que É Universal / Compartilhado Entre as Engines

Para não reescrever código nem gastar tokens à toa, apenas estes recursos transversais são compartilhados:

1. **Ferramentas & Materiais Universais de Apoio:**
   - Pincéis artísticos 3D (`src/engine/universalBrush360Engine.ts`), extrator **DoG** (contornos), mapas de **Depth**, **Landmarker**, materiais/shaders e texturas/assets baixados.
2. **Construtores Contextuais de Roupa e Cabelo (Opcionais):**
   - **Outfit Solto com Movimento (Regata & Shorts):** `docs/13_OUTFIT_REGATA_E_SHORTS.md` (`clothLayer.ts` + `shortsLayer.ts`).
   - **Construtor de Cabelo (Pipeline Afro / Camadas):** `docs/14_CONSTRUTOR_DE_CABELO_AFRO.md` (`hair2d.ts` + `scalpLayer.ts` + `hairLayer.ts`).
   - *Regra de uso:* usar ou não **depende exclusivamente do contexto da personagem** (se a personagem já tem roupa/cabelo próprios pintados na imagem ou esculpidos no SDF, não forçar o outfit/cabelo padrão).
3. **Rig & Expressões Universais (Código Base do Gerador de Personagem):**
   - O código de rig do **Gerador de Personagem (80 ossos)** é a base compartilhada (mudando apenas a UI de cada palco, mantendo a mesma função).
   - **Regra Estrita de Economia de Tempo no Rig (Em TODAS as Engines):**
     Para não perder tempo fazendo rig complexo em personagem que ainda não está aprovado visualmente, **todas as engines expõem apenas os 3 testes universais**:
     1. **Andar** (`walk`)
     2. **Falar** (`talk` / abertura bucal 3D)
     3. **Abaixar ou Subir os Braços** (`lowerArms` / `armsUp` / elevação dos braços)
     *(mais o botão de voltar para **Repouso / Pose Ref.**)*

---

## 4. Marco `Legacy (≤ Procedural V2)` e Regra da Gaveta na UI

- **Tudo o que foi construído até a `Procedural V2` (inclusive)** fica oficialmente congelado como **`Legacy (≤ Procedural V2)`** — preservado como histórico, referência técnica e base comparativa, sem misturar com as novas gerações.
- **Organização na Interface:**
  - A barra rápida mostra apenas **até os 3 últimos personagens gerados por cada engine** para acesso imediato.
  - Todo o restante (personagens anteriores e versões `Legacy ≤ Procedural V2`) fica guardado na **Gaveta Legacy**.

---

## 5. Divisão Oficial de Produção — Experiments (`Gerador V1` vs. `Gerador V2`)

Os dois pipelines da aba **Experiments** trabalham juntos com papéis bem definidos:

| Pipeline | Quando Usar | Como Funciona |
| :--- | :--- | :--- |
| **Gerador V1 (`src/experiment/gerador-v1`)** | **Personagens Originais / Protagonistas** | Constrói o personagem com **seu próprio corpo, rosto e proporções exclusivas** diretamente das folhas de referência, sem adaptar nem reaproveitar um corpo pronto. |
| **Gerador V2 (`src/experiment/gerador-v2`)** | **Personagens Secundários & Roupas/Cabelo 3D Modulares** | Vai direto no fluxo V2 de **malhas poligonais trianguladas por trilhos** (*rail lofting*) para roupas/calçados e **fitas poligonais com física de mola** (*hair ribbons*) para cabelo em 3 camadas — podendo ser usado direto para secundários ou acoplado por cima de um corpo original criado no V1 (como validado na **Elfa Folha 2**). |

- **Foco atual:** priorizar fidelidade visual, encaixe limpo das camadas e movimentação em tempo real no estúdio. **Exportação `.GLB` não é prioridade no momento.**

