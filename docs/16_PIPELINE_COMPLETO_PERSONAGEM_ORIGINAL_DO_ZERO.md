# 16 — Pipeline Completo e Matemático: Personagem Original 3D 100% Do Zero (Sem Malha Base)

> **Público-alvo:** Qualquer engenheiro ou modelo de IA (incluindo modelos `latest`) que precise construir um **personagem 3D original 100% do zero** dentro do **Female Base Studio V2 (Linha `Experiments` V1 + V2)** **sem reutilizar nenhuma malha base pronta** (`1650v`, `shell`, Aria, Lucas, Lyra ou qualquer coordenada copiada) e com **0 violações** no auditor `scripts/verify-no-burla.mjs`.
>
> **Regra de Ouro:** Este documento contém **todas as equações, estruturas de dados, formatos binários, algoritmos de superfície, rig de 90 ossos, solvers de IK/CCD, shaders Anime 2D e protocolo de auditoria** comprovados em produção no repositório. Basta segui-lo na ordem exata de **§0 a §9**.

---

## §0. Pré-requisitos e Regra Inegociável Anti-Burla

Antes de escrever qualquer linha de código e depois de terminar toda geometria, execute:

```bash
node scripts/verify-no-burla.mjs
```

### Checklist de Proibições Absolutas (Zero Tolerância)

| Proibição | Por que falha | O que usar no lugar |
| :--- | :--- | :--- |
| **Primitivas prontas do Three.js** (`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`, `BoxGeometry`, `TorusGeometry`) | Blocado, artificial e barrado pelo `verify-no-burla.mjs` | Superfícies paramétricas de trilhos anatômicos (**PCHIP + Catmull-Rom**) |
| **Anéis/tubos trigonométricos empilhados** (`2 * Math.PI` com `Math.sin(theta)` / `Math.cos(theta)` para corpo/braços/pernas/cabeça) | Gera silhueta cilíndrica e é barrado como burla | Trilhos de seção fechada com **Catmull-Rom fechado** (`catmullClosedPoint` + `strokeClosedSmooth`) |
| **UV-Sphere** (`phi`/`theta` para cabeça, olhos, juntas ou cabelo) | Pólo visível e aparência de boneco de bola | Preenchimento horizontal na coroa + trilhos sagitais/faciais PCHIP |
| **Recorte 2D inflado / Billboard 2.5D** (`sqrt(1 - u*u)` / extrusão frente-costas de PNG) | Sem 3D real em 360°, dedos e boca não articulam | Geometria 3D verdadeira com profundidade `Z(x,y)` e 90 ossos |
| **Reuso de malha base pronta** (`FEMALE_BASE_1650_URL`, `shell`, ou copiar tabelas de coordenadas da Aria/Lucas/Lyra) | Personagem deixa de ser original | Arquivos 100% independentes: `generate-<nome>-v1-pigment.mjs`, `<nome>ExtremitiesV1.ts`, `<nome>WardrobeV2.ts`, `<nome>HairV2.ts` |

---

## §1. Sistema de Coordenadas, Escala e Entrada (Com ou Sem Referência)

### 1.1. Espaço Canônico de Construção (`Estudo 05 / V1`)

Todos os geradores trabalham em **unidades canônicas de desenho (`u`)** com origem horizontal no plano de simetria (`X = 0`) e chão travado no rodapé (`Y_FLOOR = 1092`), convertidos para **metros Three.js `Y`-up** no carregamento:

$$\text{UNIT} = \frac{1.68}{971} \approx 0.001730175\ \text{m/u}, \qquad Y_{\text{FLOOR}} = 1092$$

$$\begin{aligned}
x_m &= x_u \cdot \text{UNIT} \\
y_m &= (1092 - y_u) \cdot \text{UNIT} \\
z_m &= z_u \cdot \text{UNIT}
\end{aligned}$$

* **Eixo `X`**: `+X` = lado esquerdo do personagem (direita na tela vista de frente); simetria espelhada por `sign ∈ {+1, -1}`.
* **Eixo `Y` (em unidades `u`)**: `Y` cresce **para baixo** (`~115` = topo da coroa, `~1092` = sola do pé no chão). Em Three.js, `y_m = 0` é exatamente o plano do chão.
* **Eixo `Z`**: `+Z` = frente (nariz, peito, pontas dos pés); `-Z` = costas (nuca, escápulas, calcanhares).

### 1.2. Tabela de Proporções Anatômicas Referenciais (Personalize Para Seu Personagem!)

Para criar um personagem verdadeiramente original, **defina sua própria tabela de marcos `Y` e larguras `X`/`Z`** antes de escrever os trilhos (ex.: adulto estilizado `7.2–7.8` cabeças, jovem/anime `6.5–7.2` cabeças, atlético/alto `7.8–8.2` cabeças):

| Marco Anatômico | Faixa típica em `Y` (`u`) | Papel no Pipeline |
| :--- | :--- | :--- |
| Topo da coroa (`yCrown`) | `108 – 122` | Preenchimento horizontal sem pólo + topo da calota do cabelo |
| Linha dos olhos (`yEye`) | `204 – 216` | Referência de `sculptExperimentFace` (`faceOffsetY`) |
| Ponta do nariz / Boca / Queixo | `230 / 245 / 264` | Controle de perfil PCHIP do rosto |
| Base do pescoço / Clavícula (`yNeck`) | `282 – 304` | Transição tronco ↔ pescoço e gola de roupas |
| Articulação do ombro (`shoulder`) | `Y ≈ 320–332`, `X ≈ 78–104` | Pivô de `Ombro` + costura axilar do tronco/braço |
| Linha do busto / tórax | `Y ≈ 360–400` | Curvatura de profundidade `+Z` e caimento de camisa/jaqueta |
| Cintura (`yWaist`) | `Y ≈ 450–475` | Estreitamento de flancos + linha do cós/cinto |
| Pelve / Quadril (`hip`) | `Y ≈ 550–585` | Raiz `Pelve (bone 0)` + bifurcação da virilha |
| Cotovelo / Pulso (`elbow`, `wrist`) | `Y ≈ 440–465` / `Y ≈ 555–580` | `armGuide` para rig e soldagem das mãos (`*ExtremitiesV1.ts`) |
| Joelho / Tornozelo (`knee`, `ankle`) | `Y ≈ 795–825` / `Y ≈ 1030–1050` | `legGuide` para rig e soldagem dos pés (`*ExtremitiesV1.ts`) |
| Sola do pé (`yFloor`) | `1092.0` (exato!) | Contato firme no chão sem flutuar nem afundar |

### 1.3. Dois Modos de Entrada

1. **Modo A — Guiado por 2 Folhas Ortográficas (`Frente 0°` + `Perfil 90°`)**:
   * Gere ou receba 2 folhas limpas (corpo inteiro, pose A neutra, mesma escala vertical da coroa até a sola).
   * Mapeie os pixels das silhuetas esquerda/direita (vista `0°`) para `(x_u, y_u)` e frente/costas (vista `90°`) para `(z_u, y_u)`, normalizando o chão em `y_u = 1092` e a altura total desejada (ex.: `971 u` = `1.68 m`).
2. **Modo B — 100% Procedural Zero-Referência (como Aria)**:
   * Defina diretamente as matrizes de controle `(y, x_0, z_0, x_1, z_1, ...)` dos trilhos anatômicos em `scripts/generate-<nome>-v1-pigment.mjs`, validando cada zona nas 5 vistas ortográficas (`Frente`, `3/4`, `Perfil`, `Costas`, `Topo`) no Playwright.

---

## §2. Matemática da Superfície Base (Sem Primitivas e Sem Emendas)

A superfície base de um personagem original nasce de **4 algoritmos matemáticos puros** em `scripts/generate-<nome>-v1-pigment.mjs`.

### 2.1. Spline Cúbica Monótona PCHIP (Fritsch–Carlson)

Splines cúbicas comuns oscilam (*overshoot*) em transições bruscas como nariz, queixo, clavícula, busto, cintura e tornozelo. O **PCHIP (Piecewise Cubic Hermite Interpolating Polynomial)** garante monotonicidade absoluta entre pontos de controle:

Dados nós $x_0 < x_1 < \dots < x_{n-1}$ e valores $y_i$:

$$h_i = x_{i+1} - x_i, \qquad \delta_i = \frac{y_{i+1} - y_i}{h_i}$$

Para pontos internos $1 \le i \le n - 2$:

$$d_i = \begin{cases}
\dfrac{w_1 + w_2}{\dfrac{w_1}{\delta_{i-1}} + \dfrac{w_2}{\delta_i}}, & \text{se } \delta_{i-1}\cdot \delta_i > 0 \\[10pt]
0, & \text{caso contrário}
\end{cases}, \qquad w_1 = 2h_i + h_{i-1}, \quad w_2 = h_i + 2h_{i-1}$$

Para as extremidades $d_0$ e $d_{n-1}$ (fórmula não-centrada de 3 pontos com *clamping* de sinal):

$$d_0 = \frac{(2h_0 + h_1)\delta_0 - h_0\delta_1}{h_0 + h_1}$$

Se $\operatorname{sgn}(d_0) \ne \operatorname{sgn}(\delta_0)$, então $d_0 = 0$; se $\operatorname{sgn}(\delta_0) \ne \operatorname{sgn}(\delta_1)$ e $|d_0| > 3|\delta_0|$, então $d_0 = 3\delta_0$ (simétrico para $d_{n-1}$).

Avaliação em $x \in [x_k, x_{k+1}]$ com $t = \dfrac{x - x_k}{h_k}$:

$$p(x) = (2t^3 - 3t^2 + 1)y_k + (t^3 - 2t^2 + t)h_k d_k + (-2t^3 + 3t^2)y_{k+1} + (t^3 - t^2)h_k d_{k+1}$$

### 2.2. Reamostragem Uniforme por Comprimento de Arco (`stroke`)

Cada zona anatômica (`Rosto`, `Crânio`, `Tronco`, `Flancos`, `Costas`, `Pernas`) é definida por uma tabela de faixas horizontais `[y, x_0, z_0, x_1, z_1, ..., x_{R-1}, z_{R-1}]` com $R$ trilhos longitudinais:

1. Interpole todas as colunas $(x_r(y), z_r(y))$ em passo vertical $\Delta y = \text{step}$ usando **PCHIP**.
2. Em cada fatia $y$, calcule o comprimento de arco acumulado entre os $R$ trilhos:
   $$s_0 = 0, \qquad s_k = s_{k-1} + \sqrt{(x_k - x_{k-1})^2 + (z_k - z_{k-1})^2}$$
3. Reamostre uniformemente $M = \max(2, \lceil s_{R-1} / \text{step} \rceil) + 1$ pontos ao longo do arco $u_j = \frac{j}{M-1} \cdot s_{R-1}$.
   * **Vantagem:** Densidade isotrópica em toda a superfície, zero aglomeramento em quinas e zero buracos em regiões largas.

### 2.3. Fechamento Horizontal da Coroa do Crânio (Zero Pólo UV!)

No topo da cabeça ($y \in [y_{\text{crown}}, y_{\text{crown}} + 22]$), fatias horizontais têm inclinação $\frac{dr}{dy} \to \infty$, o que abriria anéis concêntricos vistos de cima.
**Solução comprovada:** gere uma grade horizontal $(x, z)$ dentro da elipse craniana superior $(x/r_x)^2 + ((z - c_z)/r_z)^2 \le 1$ com passo $0.55\text{ u}$ e eleve $y$ por uma cúpula suave **sem funções trigonométricas**:

$$r = \sqrt{\left(\frac{x}{r_x}\right)^2 + \left(\frac{z - c_z}{r_z}\right)^2}, \qquad y(x, z) = y_{\text{crown}} + \Delta y_{\text{cap}} \cdot r^{1.85}$$

Isso fecha 100% do topo da cabeça de forma lisa na vista `Topo` sem gerar nenhum pólo nem anel trigonométrico.

### 2.4. Membros Sem Costura Longitudinal (`catmullClosedPoint` + `strokeClosedSmooth`)

Para braços, antebraços, pulsos e pernas contínuas, **nunca** use `sin(theta)/cos(theta)` nem dois painéis abertos que deixam costura vertical. Use uma **curva Catmull-Rom fechada** sobre $K \ge 8$ pontos de controle anatômicos `(x_k, z_k)` por fatia $y$:

Dado $u \in [0, 1)$, seja $t = u \cdot K$, $k = \lfloor t \rfloor$, $s = t - k$, com índices cíclicos $p_0, p_1, p_2, p_3$ em módulo $K$:

$$C(s) = \frac{1}{2}\Big[2p_1 + (-p_0 + p_2)s + (2p_0 - 5p_1 + 4p_2 - p_3)s^2 + (-p_0 + 3p_1 - 3p_2 + p_3)s^3\Big]$$

1. Interpole as $K$ colunas $(x_k, z_k)$ em $y$ com **PCHIP**.
2. Avalie `catmullClosedPoint` em $80$ amostras finas para obter o perímetro exato $L(y)$ por comprimento de arco.
3. Reamostre uniformemente $N = \max(8, \lceil L(y)/\text{step} \rceil)$ pontos equidistantes em volta da seção.
4. Espelhe com `sign ∈ {+1, -1}` para os dois lados.

* **Resultado:** Seção transversal 100% anatômica (deltoide, bíceps, ulna/rádio, quadríceps, panturrilha), **zero costura longitudinal** e **100% compatível com o `verify-no-burla.mjs`**.

### 2.5. Pintura Procedural de Pele (Albedos + Oclusão Suave)

A cor $(R, G, B)$ de cada ponto é avaliada por funções analíticas contínuas sobre $(x, y, z)$ usando apenas `smoothstep` e sinos gaussianos $\text{bell}(d) = e^{-d^2}$:
* Rubor sutil de bochecha/ponta do nariz/lábios;
* Sombra suave sob queixo, clavícula, esterno, omoplatas, dobra do cotovelo, dobra infraglútea e fossa poplítea;
* **Sem ruído de alta frequência na pele do rosto**, preservando o acabamento limpo estilo animação 2D (*Kyoto Animation / ArcSys*).

---

## §3. Depósito Espacial Voxel Esparso e Formato Binário de 10 Bytes

Todos os lotes de pontos (`batches`) gerados em §2 são consolidados em uma grade espacial esparsa para eliminar duplicatas e gerar os arquivos leves em `public/experiments/`:

### 3.1. Algoritmo de Consolidação Voxel

Para cada lote (`Rosto` usa `pitch = 0.36`, demais zonas do corpo usam `pitch = 0.68`):

$$k_x = \operatorname{round}(x / \text{pitch}), \quad k_y = \operatorname{round}(y / \text{pitch}), \quad k_z = \operatorname{round}(z / \text{pitch})$$

Agrupe todos os pontos que caem na mesma chave `(kx, ky, kz)` e faça a **média aritmética** de `(x, y, z, r, g, b)`.

### 3.2. Layout Binário Exato (`<nome>-v1-pigment.bin`) — 10 Bytes Little-Endian por Ponto

| Offset (bytes) | Tipo | Fórmula de Escrita | Fórmula de Leitura (`experimentIdentityEngine.ts`) |
| :---: | :---: | :--- | :--- |
| `0..1` | `Int16LE` | `round(x_u * 16)` | `x_m = (int16 / 16) * UNIT` |
| `2..3` | `Int16LE` | `round((1092 - y_u) * 16)` | `y_m = (int16 / 16) * UNIT` |
| `4..5` | `Int16LE` | `round(z_u * 16)` | `z_m = (int16 / 16) * UNIT` |
| `6` | `Uint8` | `R` (`0..255`) | `colors[3i + 0]` |
| `7` | `Uint8` | `G` (`0..255`) | `colors[3i + 1]` |
| `8` | `Uint8` | `B` (`0..255`) | `colors[3i + 2]` |
| `9` | `Uint8` | `round(size * 100)` | Raio do splat / densidade |

### 3.3. Manifesto de Zonas (`<nome>-v1-groups.json`)

Array JSON de tuplas `[nomeDaZona, indiceInicial, indiceFinalExclusivo]`:

```json
[
  ["Rosto", 0, 14200],
  ["Crânio", 14200, 26800],
  ["Tronco", 26800, 41900],
  ["Flancos", 41900, 52100],
  ["Costas", 52100, 64500],
  ["Pernas", 64500, 91200],
  ["Braços e palmas", 91200, 108400]
]
```

> **Atenção:** Os nomes das zonas (`Rosto`, `Crânio`, `Tronco`, `Flancos`, `Costas`, `Pernas`, `Braços e palmas`) são usados diretamente pelo algoritmo de skinning em `createExperimentMotion` (§7). Mantenha essa nomenclatura canônica para ativar automaticamente toda a malha de pesos do rig de 90 ossos!

---

## §4. Extremidades 3D Independentes (`src/engine/<nome>ExtremitiesV1.ts`)

Mãos e pés **nunca** são gerados por nuvem de pontos esparsa — eles exigem malha triangulada estanque, limpa e pronta para close-up (5 dedos individuais com falanges + 10 unhas nas mãos + 5 dedos individuais com unhas e maléolos nos pés).

### 4.1. Construção da Palma por Trilhos Catmull-Rom (`evalRail`)

1. Defina 5 trilhos longitudinais da palma (`[y, x_inner, z_inner, x_outer, z_outer]` ou pares `(x, y, z)` do pulso até a linha dos nós MCP).
2. Avalie a posição 3D ao longo de cada trilho com **Catmull-Rom aberto** (`evalRail`, extremidades repetidas):
   $$q(s) = b + \frac{1}{2}s\Big((c - a) + s\big(2a - 5b + 4c - d + s(3(b - c) + d - a)\big)\Big)$$
3. Para a espessura dorso-palmar, aplique o perfil de arco `ARCH_PROFILE` (mais grosso no centro metacarpo/tênar, fino nas bordas radial e ulnar) e conecte as fatias com quad-strip triangulado `2 × (cols - 1) × (rows - 1)`.
4. **Soldagem invisível no pulso:** a primeira linha de vértices da palma (`v = 0`) deve **invadir 6 a 10 u** para dentro do antebraço (`y = wristY - 8`) com exatamente a mesma seção `(cx, cz, halfW, halfD)` da última fatia do braço em `generate-<nome>-v1-pigment.mjs`. Isso elimina qualquer degrau ou fenda ao dobrar o pulso!

### 4.2. Os 5 Dedos Individuais e Unhas Ovais

Para cada um dos 5 dedos (`Polegar`, `Indicador`, `Médio`, `Anelar`, `Mindinho`):

1. Defina um eixo central de 4 pontos de controle `[base_MCP, PIP, DIP, ponta]` no espaço local do pulso (`fingerOffset`).
2. Ao longo de $u \in [0, 1]$, calcule a tangente normalizada $\hat{T}(u)$, a normal dorsal $\hat{N}(u)$ e a binormal lateral $\hat{B}(u) = \hat{T} \times \hat{N}$.
3. Modifique os semi-eixos `(w(u), d(u))` por uma tabela de largura anatômica `WIDTH_CURVE` (leve inchaço nos nós das juntas `u ≈ 0.34` e `u ≈ 0.68`, afilamento suave na falange distal e arredondamento fechado em `u = 1` via perfil polinomial `1 - (u_tip)^2`, **sem usar `sin/cos` de círculo** — use um polígono octogonal/dodecagonal suavizado por `catmullClosedPoint` em seção normalizada!).
4. **Unhas 3D:** para $u \in [0.76, 0.99]$, gere uma lâmina convexa destacada $+0.45\text{ u}$ sobre a face dorsal $+\hat{N}$ com contorno oval parabólico, cor rosada translúcida na lúnula e ponta marfim clara.

### 4.3. Pés 3D com 5 Dedos, Arco Plantar e Maléolos

1. Comece o tornozelo **12 u acima** da linha da articulação (`y = ankleY - 12`) encaixado dentro da perna.
2. Esculpa a sola em contato rigoroso com `y = 1092.0`, elevando o **arco plantar medial** em `-4.5 u` (`y = 1087.5`) e marcando o calcanhar posterior (`-Z`), o dorso do pé (`+Z`) e os dois **maléolos** (interno mais alto, externo mais baixo e posterior).
3. Aplique uma rotação natural de abertura (`footYaw ≈ -0.06` a `-0.08 rad` em torno do eixo do tornozelo) e construa os **5 dedos do pé** (`Dedão` até `5º dedo`) como cadeias independentes com unhas dorsais.
4. Exporte `build<Nome>ExtremitiesV1()` retornando `{ hands: { rest, colors, indices }, feet: { rest, colors, indices } }` em metros Three.js.

---

## §5. Escultura Facial Viva sobre Campo de Profundidade (`sculptExperimentFace`)

Em vez de colar decalques 2D estáticos sobre o rosto, o estúdio constrói **geometria 3D viva e deformável** ancorada diretamente sobre a superfície frontal do rosto:

1. **Amostrador de Profundidade $Z(x, y)$ (`DepthSampler`)**:
   * Constrói uma grade espacial 2D sobre os pontos da zona `Rosto` com $z > 0$ e interpola $Z(x, y)$ via média ponderada por distância inversa (IDW) dos vizinhos mais próximos.
2. **Camadas Esculpidas Paramétricas (`patch(name, n, m, paint, move)`)**:
   Cada camada é uma malha $(n+1) \times (m+1)$ onde `move(u, t, state)` retorna `[x, y, z]` em função do estado vivo `FaceSculptState = { open, smile, gaze, blink }`:
   * **Esclera** em $Z(x, y) + \delta_{\text{sclera}}$ com escurecimento sutil nos cantos;
   * **Íris 3D** deslocada horizontalmente por `gaze * 3.8`, com anel límbico escuro, gradiente vertical de luz anime, pupila central e 2 brilhos especulares fixos;
   * **Pálpebra superior e inferior** que fecham continuamente com `blink ∈ [0, 1]` acompanhando a curvatura convexa do globo;
   * **Cílios e linha inferior** em fita cônica afilada nos cantos internos/externos;
   * **Sobrancelhas** em curva dupla que respondem ao sorriso/expressão;
   * **Cavidade oral + Lábio superior + Lábio inferior**: abrem verticalmente com `open ∈ [0, 1]` (fala/respiração) e elevam as comissuras com `smile ∈ [0, 1]`.
3. **Personalização para Novo Personagem:**
   * Adicione um novo `faceStyle` em `ExperimentCharacterProfile` (ex.: `'animeOriginalX'`) com seus próprios `knots` horizontais, `upperGuide`/`lowerGuide` palpebrais, `faceOffsetY` e paleta (`skin`, `lash`, `lip`, `browDark`, `browLight`, `irisDark`, `irisLight`, `irisRim`).

---

## §6. Roupas 3D Modulares (`*WardrobeV2.ts`) e Cabelo 3D em 3 Camadas (`*HairV2.ts`)

### 6.1. Anatomia das Roupas Modulares (`buildPanels`)

Toda peça de roupa (`shirt`, `blazer`/`jacket`, `skort`/`pants`, `boots`/`shoes`) é gerada como malha poligonal paramétrica **por cima do corpo V1** com folga controlada (`offset ≥ 1.8–4.5 u` para nunca ocorrer z-fighting ou *clipping* com a pele):

1. Defina tabelas de seção transversal `Array<[y, Array<[x, z]>]>` (usando `sampleSection` + `curve2D` Catmull-Rom — **zero `sin/cos`**).
2. Construa a malha com `buildPanels(slot, zone, n, rows, sides, closedLoop, pointFn)`.
3. **REGRA CRÍTICA DA COSTURA ESTANQUE EM `X = 0` (ZERO FENDA NO CENTRO!):**
   * Nunca some deslocamentos assimétricos dependentes de `sign` (como `Math.sin(t * k + sign)`) perto de `t = 0` (frente `x = 0`) ou `t = 1` (costas `x = 0`).
   * Sempre multiplique qualquer ondulação, prega ou volume de dobra por um amortecedor de costura:
     $$\text{seamSafe}(t) = \operatorname{smooth}\!\left(\frac{t}{0.025}\right) \cdot \operatorname{smooth}\!\left(\frac{1 - t}{0.025}\right)$$
   * Na malha `buildPanels`, solde vértices com $|x| < 0.01$ na tabela `welded` usando chave quantizada `(round(x*100), round(y*100), round(z*100))` para garantir continuidade $C^0$ perfeita no plano de simetria.

### 6.2. Zíper Funcional + Deformação Elástica de Tecido (Quando Houver Jaqueta/Casaco)

Para roupas com abertura frontal viva (como o zíper da Aria):
1. Defina uma **fonte única da verdade** `sampleJacketZipperCenter(y)` retornando `{ y, z, slopePitch }` e `sampleJacketZipperTabCenter(zipOpen, pullTilt)` retornando o ponto 3D exato da lingueta (`[x, y, z]` em unidades de repouso).
2. Marque os vértices da frente da jaqueta com atributos `(zipT, zipY, zipSign)` e deforme a abertura em tempo real no `pose()`:
   * Para $y < y_{\text{cursor}}(z_{01})$, abra as duas bandas lateralmente com curva suave em V (`openX`), curvando ligeiramente a lapela para fora (`+Z`).
   * Para a região imediatamente abaixo da mão puxadora, aplique **tensão elástica localizada** (gaussiana centrada na posição do cursor puxando o tecido na direção do vetor de tração da mão).
   * Mantenha a peça interna (blusa/gola alta) completamente fechada e estanque sob o zíper.

### 6.3. Cabelo 3D em 3 Camadas + Física de Pontas (`*HairV2.ts`)

Nunca faça cabelo com esferas ou tubos cilíndricos. Construa em **3 camadas complementares** de faixas trianguladas suaves:

1. **Camada 1 — Calota Craniana (`cap`)**: envolve o crânio acima da `CAP_HAIRLINE` com volume de raiz (+3 a +6 u) e risca divisória esculpida (central ou lateral).
2. **Camada 2 — Franja e Mechas Faciais (`fringe`)**: fitas com perfil transversal em "V" suave (espessura real 3D, não papel plano!) com ponta afilada a zero na extremidade, emoldurando as têmporas e a testa sem invadir os olhos.
3. **Camada 3 — Caimento e Camadas Posteriores (`waves` / `ponytail` / `bob`)**: múltiplas mechas sobrepostas com deslocamento escalonado em `Z` (camada interna escura para oclusão + camada externa iluminada com faixa de brilho anime horizontal *angel ring*).
4. **Física de Pontas (Zero Vento Artificial em Idle):**
   * O peso de movimento $w_{\text{tip}}(y) = \operatorname{smooth}((y - y_{\text{root}}) / L_{\text{hair}})^2$ mantém a raiz 100% rígida no osso `Cabeça` e aplica apenas inércia da aceleração da cabeça/tronco e leve resposta ao `walk`/`sit`.

---

## §7. Rig Universal de 90 Ossos, Skinning LBS, IK Analítico e CCD de Dedos

O motor `createExperimentMotion()` em `src/engine/experimentIdentityEngine.ts` é **universal**: ele aceita qualquer personagem original passando seu `armGuide`, `legGuide`, `maxLegAdduction` e `faceOffsetY`.

### 7.1. Hierarquia Exata de 90 Ossos (`THREE.Bone`)

* **Coluna e Cabeça (7 ossos)**: `Pelve (0)` → `Tronco (1)` → `ColunaTorácica (16)` → `Peito (17)` → `Pescoço (2)` → `Cabeça (3)` → `[TopoCabeça (18), Mandíbula (19)]`.
* **Membros Superiores × 2 lados (`+1`, `-1`)**: `Clavícula` → `Ombro (4/7)` → `Cotovelo (5/8)` → `Antebraço` → `Pulso (6/9)` → `Palma` → **5 cadeias de 4 ossos por mão** (`MCP → PIP → DIP → Ponta` = 20 ossos por mão).
* **Membros Inferiores × 2 lados (`+1`, `-1`)**: `Quadril (10/13)` → `Joelho (11/14)` → `Tornozelo (12/15)` → `BolaDoPé` → **5 cadeias de 2 ossos por pé** (`Base → Distal` = 10 ossos por pé).

### 7.2. Skinning LBS (Linear Blend Skinning) Contínuo $C^1$

Cada vértice $i$ é vinculado a até 2 ossos `(a, b)` com peso $w \in [0, 1]$ via `smoothstep`:

$$\mathbf{p}'_i = (1 - w)\,\big(\mathbf{M}_a \mathbf{B}_a^{-1} \mathbf{p}_i\big) + w\,\big(\mathbf{M}_b \mathbf{B}_b^{-1} \mathbf{p}_i\big)$$

onde $\mathbf{M}_k$ é `bones[k].matrixWorld` e $\mathbf{B}_k^{-1}$ é `skeleton.boneInverses[k]`.

* **Coluna multi-segmento ($C^1$)**:
  * $y \ge 485$: blend `Tronco (1)` ↔ `Pelve (0)` com $w = \operatorname{smooth}((y - 485)/65)$.
  * $405 \le y < 485$: blend `ColunaTorácica (16)` ↔ `Tronco (1)` com $w = \operatorname{smooth}((y - 405)/80)$.
  * $325 \le y < 405$: blend `Peito (17)` ↔ `ColunaTorácica (16)` com $w = \operatorname{smooth}((y - 325)/80)$.
* **Torção fisiológica do úmero e antebraço**: distribui o twist axial progressivamente entre ombro→cotovelo (`upperArmTwistW`) e cotovelo→pulso (`forearmW`), evitando o defeito *candy-wrapper* (estrangulamento do pulso).
* **Dedos das mãos e pés**: projeção analítica `projectChain2` / `projectChain3` de cada vértice da extremidade sobre os segmentos das 5 cadeias de dedos, vinculando automaticamente cada falange sem vazamento entre dedos vizinhos.

### 7.3. IK Analítico de 2 Ossos para Braços e Pernas (Zero Flip de Ombro!)

Para alcançar qualquer alvo 3D $\mathbf{T}$ a partir do ombro $\mathbf{S}$ com comprimentos de segmento $L_1 = \|\mathbf{v}_1\|$ e $L_2 = \|\mathbf{v}_2\|$:

1. **Clamp de distância alcançável**:
   $$d = \operatorname{clamp}\!\big(\|\mathbf{T} - \mathbf{S}\|,\; |L_1 - L_2| + 0.004,\; L_1 + L_2 - 0.003\big)$$
2. **Lei dos Cossenos para o ângulo interno do cotovelo/joelho**:
   $$\cos\alpha = \operatorname{clamp}\!\left(\frac{L_1^2 + d^2 - L_2^2}{2 L_1 d},\; -1,\; 1\right), \qquad \cos\beta = \operatorname{clamp}\!\left(\frac{L_1^2 + L_2^2 - d^2}{2 L_1 L_2},\; -1,\; 1\right)$$
3. **Base ortonormal do plano de flexão com vetor Polo $\mathbf{P}$**:
   $$\hat{\mathbf{u}} = \frac{\mathbf{T} - \mathbf{S}}{\|\mathbf{T} - \mathbf{S}\|}, \qquad \hat{\mathbf{v}} = \frac{(\mathbf{P} - \mathbf{S}) - \big((\mathbf{P} - \mathbf{S})\cdot \hat{\mathbf{u}}\big)\hat{\mathbf{u}}}{\|\dots\|}, \qquad \hat{\mathbf{w}} = \hat{\mathbf{u}} \times \hat{\mathbf{v}}$$
   * **REGRA INEGOCIÁVEL ANTI-FLIP DE BRAÇO:**
     * **NUNCA** faça `slerp` de uma pose FK de repouso diretamente para uma pose IK (o caminho geodésico pode atravessar as costas e arrancar o ombro!).
     * Em ações interativas (como pegar um zíper ou objeto), mantenha `ikWeight = 1.0` durante toda a trajetória e interpole o **alvo 3D cartesiano $\mathbf{T}(t)$ por waypoints sempre à frente do corpo (`+Z`)** (repouso ao lado → elevação frontal → aproximação do alvo → pega → arraste → soltura → retorno frontal).
     * Mantenha o vetor polo do cotovelo $\mathbf{P}$ **sempre para trás, para fora e ligeiramente abaixo (`-Z`, `±X`, `-Y`)**.

### 7.4. Solver CCD Amortecido de 3 Falanges para Dedos (`solveFingerCCD`)

Para que polegar e indicador (ou todos os 5 dedos) fechem com precisão milimétrica sobre um objeto 3D (como a lingueta de um zíper):

Para `iter = 0 .. 13`, percorrendo as juntas da distal para a proximal (`k = 2, 1, 0`):

1. Vetores unitários atuais e desejados no espaço mundo:
   $$\hat{\mathbf{c}} = \frac{\mathbf{p}_{\text{ponta}} - \mathbf{p}_k}{\|\mathbf{p}_{\text{ponta}} - \mathbf{p}_k\|}, \qquad \hat{\mathbf{g}} = \frac{\mathbf{p}_{\text{alvo}} - \mathbf{p}_k}{\|\mathbf{p}_{\text{alvo}} - \mathbf{p}_k\|}$$
2. Eixo e passo amortecido:
   $$\theta = \min\!\big(\arccos(\hat{\mathbf{c}}\cdot\hat{\mathbf{g}}) \cdot \lambda,\; 0.36\big), \quad \lambda = 0.48, \qquad \hat{\mathbf{a}} = \frac{\hat{\mathbf{c}} \times \hat{\mathbf{g}}}{\|\hat{\mathbf{c}} \times \hat{\mathbf{g}}\|}$$
3. Converta o quatérnio de rotação mundo $\mathbf{q}_{\Delta W}(\hat{\mathbf{a}}, \theta)$ para o espaço local do pai:
   $$\mathbf{q}_{\Delta L} = \mathbf{q}_{\text{pai}}^{-1} \, \mathbf{q}_{\Delta W} \, \mathbf{q}_{\text{pai}}, \qquad \mathbf{q}_k \leftarrow \operatorname{normalize}(\mathbf{q}_{\Delta L}\,\mathbf{q}_k)$$
4. **Clamp anatômico em torno da pré-pose segura $\mathbf{q}_{k,0}$**:
   * Se $\angle(\mathbf{q}_k, \mathbf{q}_{k,0}) > \theta_{\max}$ (`1.45 rad` na base MCP, `1.24 rad` nas falanges PIP/DIP), traga de volta com `slerp(q_saved, 1 - maxDev / dev)` para impedir hiperextensão ou torção invertida.

### 7.5. Retargeting 22-DOF de Animações Reais de Mãos GLB (`glbHandRetarget.ts`)

O motor já suporta aplicar dados reais de articulação extraídos de arquivos `.glb` de mãos (`22 graus de liberdade`: 3 juntas × 5 dedos + spread + oposição do polegar + flexão/desvio/pronação de pulso) diretamente nos ossos de mão de qualquer personagem original via `sampleGlbHandClip(clipId, time)`. **Zero malha externa é importada** — apenas os ângulos esqueléticos normalizados.

---

## §8. Shader Anime 2D em Tela Cheia (`createExperimentContours`)

Para alcançar acabamento ilustrado onde **não parece 3D poligonal**, o renderizador usa duas passagens:

1. **Passagem 1 (`createPigmentMesh`)**: renderiza a cena em um `WebGLRenderTarget` com `DepthTexture` (`UnsignedIntType`), gravando apenas o pigmento puro (`gl_FragColor = vec4(ink, 1.0)`), sem iluminação Gouraud/Phong que denunciaria facetas 3D.
2. **Passagem 2 (Post-Process Anime 2D em `createExperimentContours`)**:
   * **Normal suave de profundidade travada (`safeDelta`)**: estima $\mathbf{N} = \operatorname{normalize}(-\nabla Z, 1)$ usando duas escalas de raio ($r_1, r_2 = 1.85 r_1$) ignorando saltos maiores que `cap = 0.022` — **elimina 100% do facetamento 3D e do halo de silhueta**.
   * **Raymarch de Sombra Projetada em Screen-Space (7 passos)**: marcha na direção solar 2D `normalize(-0.56, 0.82)` no `depthMap` para projetar sombras nítidas de franja na testa, queixo no pescoço, dedos na jaqueta e lapelas na blusa.
   * **Cel-Shading 3-Tons com *Iro-Kage* (Desvio de Matiz na Sombra)**:
     * Proteção de rosto plano (*ArcSys flat-face*): soma `faceBias = isSkin * smoothstep(0.45, 0.88, N.z) * 0.22` ao $\mathbf{N}\cdot\mathbf{L}$ para manter bochechas e nariz limpos.
     * Sombras nunca ficam cinzentas: pele desloca para rosa-pêssego quente `vec3(0.89, 0.75, 0.74)`, tecidos e cabelo para ameixa-violeta frio `vec3(0.74, 0.69, 0.82)`.
   * **Luz de Recorte (*Backlit Rim Light / Satsuei*)**:
     $$\text{rim} = \operatorname{smoothstep}(0.42, 0.54, 1 - N_z) \cdot \operatorname{smoothstep}(-0.18, 0.42, \mathbf{N}_{xy}\cdot\hat{\mathbf{r}}) \cdot (1 - 0.65\,\text{castSh})$$
   * **Lineart Colorido (*Iro-Tore*)**: combina borda de silhueta 8-direções (`gap > 0.014`), sobreposição entre partes (`ovLo/ovHi`), linha de fronteira de cor entre materiais (`colGrad`) e vinco côncavo (`-ridge`), **suprimindo fronteira/vinco na pele facial (`1 - 0.95 * isSkin`)** e tingindo a tinta com o material local (`mix(sepiaPlum, darkSample² * tint, 0.55)`).

---

## §9. Roteiro Prático de Execução e Verificação Obrigatória (Checklist Para Modelos `latest`)

Siga exatamente esta ordem ao criar um novo personagem `<nome>`:

### Passo 1 — Gerar o Corpo V1 Independente
1. Crie `/scripts/generate-<nome>-v1-pigment.mjs` usando PCHIP (§2.1), `stroke` (§2.2), fechamento horizontal de coroa (§2.3), `strokeClosedSmooth` (§2.4) e empacotamento binário de 10 bytes (§3).
2. Execute `node scripts/generate-<nome>-v1-pigment.mjs` para gerar:
   * `/public/experiments/<nome>-v1-pigment.bin`
   * `/public/experiments/<nome>-v1-groups.json`

### Passo 2 — Criar Mãos e Pés 3D Independentes
1. Crie `/src/engine/<nome>ExtremitiesV1.ts` seguindo §4 (5 dedos + unhas + soldagem no pulso e 5 dedos dos pés + maléolos + sola em `Y = 1092`).
2. Verifique se `wristRest` e `ankleGuide` casam exatamente com as coordenadas finais de braço e perna do Passo 1.

### Passo 3 — Criar Roupas V2 e Cabelo V2 Independentes
1. Crie `/src/engine/<nome>WardrobeV2.ts` seguindo §6.1–§6.2 (`buildPanels`, `seamSafe`, folga sem clipping, zíper opcional).
2. Crie `/src/engine/<nome>HairV2.ts` seguindo §6.3 (3 camadas: `cap`, `fringe`, `waves` + inércia de pontas).

### Passo 4 — Registrar no Motor e no Palco
1. Em `/src/engine/experimentIdentityEngine.ts`:
   * Adicione `'<nome>'` em `ExperimentCharacterId`.
   * Adicione o perfil em `EXPERIMENT_PROFILES` (`pigmentUrl`, `groupsUrl`, `armGuide`, `legGuide`, `faceStyle`, paleta facial e proporções).
   * Conecte `build<Nome>ExtremitiesV1` no montador de extremidades e adicione o ramo do novo `faceStyle` em `sculptExperimentFace`.
2. Em `/src/components/ExperimentsStage.tsx`:
   * Instancie e vincule `bind<Nome>WardrobeV2` e `bind<Nome>HairV2` no ciclo de renderização e no `dispose()`.

### Passo 5 — Auditoria Obrigatória (NUNCA Entregar Sem Todos os 4 Passarem!)

1. **Auditoria Anti-Burla**:
   ```bash
   node scripts/verify-no-burla.mjs
   ```
   * Exige **0 violações** em todos os arquivos.
2. **Tipagem e Build de Produção**:
   ```bash
   npm run lint
   npm run build
   ```
   * Exige **0 erros TypeScript** e build Vite limpo.
3. **Inspeção Visual Real no Navegador (Playwright em `http://localhost:3000`)**:
   * Capture e inspecione visualmente **no mínimo 5 vistas**: `Frente`, `3/4`, `Perfil`, `Costas` e `Topo`, mais close-up de `Rosto`, `Mãos` e `Pés`.
   * Verifique se:
     * Não há fenda em `X = 0` no tronco, blusa ou costas;
     * O topo da cabeça está fechado sem buraco ou anéis;
     * Mãos e pés estão perfeitamente soldados aos pulsos/tornozelos e a sola toca o chão em `y_m = 0`;
     * Os movimentos `Andar`, `Sentar` e ações interativas (braços/dedos) não causam *flip* de ombro nem *clipping* de pele atravessando roupa.
4. **Limpeza**: apague capturas temporárias de debug antes de finalizar.
