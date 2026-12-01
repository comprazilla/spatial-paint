# 03 — Interface Espacial em Colméia (`HoneycombNav`), Isolamento Anatômico e Regras de UI

Este documento especifica a arquitetura de interface implementada em `src/components/HoneycombNav.tsx` e `src/App.tsx`, garantindo coerência visual, canvas limpo e zero poluição de menus.

---

## 1. Princípio de Navegação Dentro do Canvas

Em vez de barras laterais fixas cheias de acordeões, toda a navegação principal vive **flutuando dentro do próprio canvas à esquerda** como uma **colméia hexagonal conectada** (`HoneycombNav`), mantendo no máximo **1 card inspetor contextual à direita** (`max-w-[300px]`).

### Zonas da Tela
1. **Top Bar (3 zonas enxutas, altura fixa compacta)**:
   - Esquerda: Título do estúdio + selo de malha ativa (`1.650v base` / nome importado) + botão sutil `Análise` (abre `AnalysisDrawer`).
   - Centro: Seletores rápidos de Modo de Render (`WebGL` / `2D`) e Layout (`Único` / `Folha 6×`).
   - Direita: Alternador de Paleta de Tema/Luz (`Claro`, `Fortiche`, `Zaun`) + chip `Ref. 2D` (abre/fecha folha de referência `character_hair_ref_1796142065326.jpg`).
2. **Esquerda (Sobre o Canvas)**: `HoneycombNav` (recolhível para um único hexágono `Colméia` caso o usuário queira viewport 100% livre).
3. **Direita (Flutuante Contextual)**: **Um único card inspetor** correspondente à célula selecionada (`INSPECTOR_TITLE`), com rolagem interna suave se necessário e botão fechar (`X`).
4. **Rodapé Central**: Barra compacta de presets de câmera (`0°`, `3/4`, `90°`, `180°`, `Cima`, `Baixo`), botões de giro rápido (`-15°` / `+15°` / `Auto`) e reset de câmera.

---

## 2. Matemática da Colméia Hexagonal (`HoneycombNav.tsx`)

Grade hexagonal *pointy-top* com encaixe de borda uniforme:
- `HEX_R = 35`, `HEX_W = Math.sqrt(3) * HEX_R` (~60.62 px), `HEX_H = 70` px, `HEX_GAP = 4.5` px.
- Passo axial: `STEP_X = HEX_W + HEX_GAP`, `STEP_Y = 1.5 * HEX_R + HEX_GAP * 0.866`.
- Conversão axial `(q, r)` para pixel:
  - `x = STEP_X * (q + r * 0.5)`
  - `y = STEP_Y * r`

### Nível 1 — Coluna Raiz (5 células sempre acessíveis)
| Célula | `(q, r)` | Ação / Inspetor |
| :--- | :--- | :--- |
| `Estilo` | `(1, -1)` | Abre inspetor `estilo` (Modo de pele, Tom, Cor dos olhos, Sardas, Ângulo de luz) |
| `Corpo` | `(0, 0)` | Abre/fecha sub-colméia anatômica de nível 2 |
| `Roupas` | `(0, 1)` | Abre inspetor `roupas` (Regata + decote + folga + Shorts + comprimento + cintura) |
| `Ações` | `(-1, 2)` | Abre inspetor `acoes` (Parada, Andar, Sentar, Pular, Deitar, Velocidade, Respiração) |
| `Estúdio` | `(-1, 3)` | Abre inspetor `estudio` (Qualidade da malha, Contorno Ink, Rim, Quads, Rebuild Heat, Importar GLB/JSON) |

### Nível 2 — Sub-Colméia de `Corpo` (Floresce ao clicar em `Corpo`)
| Célula | `(q, r)` | Isolamento no Canvas (`IsolationPart`) | Inspetor Aberto |
| :--- | :--- | :--- | :--- |
| `Inteiro` | `(2, -1)` | `'full'` | `null` (ou mantém visualização limpa) |
| `Rosto` | `(1, 0)` | `'head'` | `'rosto'` (abas `Cabelo 2D` e `Expressão Facial`) |
| `Mãos` | `(1, 1)` | `'handR'` / `'handL'` / `'hands'` | `'maos'` (`HandControlsPanel` + alternar Direita/Esquerda/Ambas) |
| `Braços` | `(2, 0)` | `'arms'` | `'bracos'` (ajustes rápidos de pose + ombros) |
| `Pernas` | `(2, 1)` | `'legs'` | `'pernas'` (coxa, quadril e ação de dobra) |
| `Pés` | `(1, 2)` | `'feet'` | `'pes'` (detalhe de tornozelos/dedos/unhas + vista) |
| `Medidas` | `(0, 2)` | mantém parte atual | `'medidas'` (morphs: Cabeça, Ombros, Busto, Cintura, Quadril, Coxas) |

---

## 3. Como Funciona o Isolamento Real no Canvas (`IsolationPart`)

Quando o usuário escolhe uma parte na colméia:
1. **Filtragem idêntica nos dois renderizadores (`faceMatchesIsolation` em `src/engine/meshEngine.ts`)**:
   - `'full'`: todas as faces.
   - `'head'`: faces com `avgY >= 83`.
   - `'hands' | 'handR' | 'handL'`: faces com `avgWristW >= 0.08 || avgForeW >= 0.62 || nailTag > 0` (filtradas por lado `-X`/`+X` quando `handR`/`handL`).
   - `'arms'`: `avgArmW >= 0.12 || avgForeW >= 0.05 || avgWristW >= 0.05 || nailTag > 0`.
   - `'legs'`: `(avgLegW >= 0.08 || avgY <= -95) && avgArmW < 0.12`.
   - `'feet'`: `(avgAnkleW >= 0.05 || avgY <= -355) && avgArmW < 0.12`.
2. **Troca instantânea de buffers na GPU (`StudioRenderer3D`)**:
   - `bodyPartIndices[part]` e `bodyPartWireIndices[part]` são pré-calculados uma única vez no `ensureBodyGeometry`.
   - Trocar a parte isolada apenas aponta o `IndexBuffer` do Three.js (`setIndex`) sem recriar `Float32Array` nem vazar memória.
   - Roupas (`cloth`, `shorts`) só aparecem quando `isolationPart === 'full'`.
   - Camada 2D facial e `StudioHair2D` só desenham quando `isolationPart === 'full' || isolationPart === 'head'`.
3. **Reenquadramento Automático (`computePartCamera` em `src/App.tsx`)**:
   - Cada parte define `{ tx, ty, tz, zoom, yaw, pitch }` ideais (ex.: `'head'` -> `ty: 142, zoom: 5.6`; `'handR'`/`'handL'` usa `palm + handFwd * 10`, `zoom: 6.8`; `'feet'` -> `ty: -386, zoom: 4.5`).
   - A câmera interpola suavemente (`camRef`) até o novo alvo.

---

## 4. Regras Visuais Obrigatórias (Dual Theme + Clean UI)

- **Suporte Dual-Theme (`Claro` vs `Fortiche`/`Zaun`)**: `App.tsx` adiciona/remove `.dark` em `document.documentElement` conforme `paletteKey !== 'paper'`. **Todo** componente UI deve usar pares explícitos `light ... dark:...` (nunca assumir fundo apenas escuro ou apenas claro).
- **Zero Pills Estáticos / Decorativos**: nunca adicionar crachás decorativos com pontinhos coloridos (`• Pronto`), tags não-clicáveis parecidas com botões, ou contadores/telemetrias falsas de sistema.
- **Todo controle visível tem efeito real imediato** no modelo 3D/2D.
