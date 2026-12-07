# Rascunho Técnico — Pipeline Spatial Paint 3D, Malha de Rosto, Juntas e Rigging (Replicável)

> **Objetivo deste documento:** Registrar de forma objetiva, matemática e reproduzível (para humanos e para IAs/Antigravity) todo o pipeline construído do zero nesta abordagem: **Landmarker 2D → 3D + Fatia de 8 (45°) + Pintura por Triângulos Planos + Regras de Olho + Remesh/Rebuild Botsch-Kobbelt + Juntas Funcionais + Elevação de Braços sem Quebrar**.

---

## 0. Visão Geral Visual (Prints do Estado Atual)

### A. Rosto, Olhos, Crânio 45° ("Fatia de 8") e Rebuild Adaptativo
![Rosto, Regras de Olho, Crânio 45° e Wireframe Adaptativo](./assets/01_face_eye_and_wireframe.png)
*(Topo esq.: pintura flat por triângulo a partir da referência; Topo dir.: densidade adaptativa; Base esq.: crânio oval sem cabelo em 45° com orelha e pescoço contínuos; Base dir.: piscar 3D em arco sobre o globo ocular + sorriso com cavidade oral.)*

### B. Elevação de Braços (100%), Juntas, Joinha e Unhas em Cavidade U
![Elevação de Braços 100%, Juntas, Joinha e Mão 5 Dedos](./assets/02_joints_arms_hands_raise.png)
*(Topo: elevação escapuloumeral contínua sem degrau e sem buraco na axila; Base esq.: pose Joinha com rotação progressiva de antebraço e dobra em miolos; Base dir.: palma, polegar em portal dedicado e cavidades côncavas em U para as unhas.)*

### C. Corpo Inteiro (A-Pose), Costas Econômicas, Glúteos, Passo e Pés
![Corpo Inteiro A-Pose, Costas, Passo e Pés com 5 Dedos](./assets/03_fullbody_apose_and_feet.png)
*(Esq.: proporção cabeça/corpo `0.855x`; Centro: costas com triângulos amplos e transição lombar-glútea contínua; Dir. topo: marcha com flexão de joelho e empurre dos dedos; Dir. base: arco plantar, calcâneo e 5 dedos com unhas em U.)*

---

## 1. Regras Inegociáveis da Malha (Zero Slop / Zero Smoothing)

1. **Zero Primitivas e Zero Malha Pronta:** Proibido usar `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`, anéis empilhados ou importar/emendar malha pronta (`1650v`). Tudo é gerado por triângulos explícitos.
2. **Zero Suavização (`flatShading: true` + vértices não-compartilhados):** Cada triângulo emite **3 vértices próprios (`triCount * 3`)**, **1 normal plana por triângulo** e **1 cor RGB linear sólida por triângulo** (nenhuma interpolação Gouraud/Phong de cor ou normal).
3. **Orçamento Adaptativo ("Gastar onde precisa, economizar onde não precisa"):**
   - **Alta densidade:** pálpebras/olhos (`2.8–4.4 mm`), lábios/nariz (`2.8–4.5 mm`), orelhas (`4.2 mm`), ombro/axila (`7.4 mm`), cotovelo (`6.8 mm`), punho (`5.6 mm`), joelho (`8.6 mm`), tornozelo (`7.4 mm`) e dedos/unhas.
   - **Baixa densidade (economia):** testa/bochecha ampla (`8.4 mm`), crânio oval (`13.8 mm`), costas superiores/médias (`24.5 mm`), abdômen/cintura lateral (`14.0–20.5 mm`).
4. **Topologia Contínua e Watertight:** Todas as junções críticas (pescoço → clavícula, portal do ombro `shoulderPortal8`, punho → palma `8→12`, portal do polegar `thumbPortal8`, cintura → pelve, portal da coxa `thighPortal10`, tornozelo → pé `10→8`) casam vértice a vértice sem *T-junctions*.
5. **Simetria e Fluxo Diagonal:** Eixo central `X = 0` travado na malha e no remesher; faces estruturais em pares de triângulos com alternância diagonal (`diagAC`) acompanhando a anatomia.

---

## 2. Pipeline Completo (Etapas 1 → 7)

```text
Imagem Referência (Frontal) + Pontos 45° ("Fatia de 8")
   │
   ▼  [1. Landmarker 2D → 3D]  (104+ pontos: frontal u,v -> X,Y | slice8 u -> Z)
   │
   ▼  [2. Construtor Procedural Plano]
   │   ├── Rosto + Cavidades Oculares Seladas + Globo Ocular em Triângulos Radiais
   │   ├── Nariz + Narinas + Lábios (costura separada) + Cavidade Oral
   │   ├── Crânio Oval 360° + Orelhas + Pescoço + Cabelo Chanel
   │   └── Corpo Completo (Pescoço -> Ombros -> Braços/Mãos -> Pelve/Pernas/Pés)
   │
   ▼  [3. Botsch-Kobbelt Remesh Adaptativo ("rebuildHD", 4 iterações)]
   │   └── Split cúbico PN-Hermite -> Collapse (Link Condition) -> Edge Flip -> Relax Tangencial
   │
   ▼  [4. Pintura Flat por Triângulo (SpatialPortraitSampler + Sombreamento Anatômico)]
   │   └── Média de 4 pontos na imagem com filtros semânticos (pele/olho/cabelo/queixo)
   │
   ▼  [5. Escala Proporcional Cabeça-Corpo (0.855x no Step 7, blend suave no pescoço)]
   │
   ▼  [6. Bake de Rig em TypedArrays + Grafo Elástico CSR de Ombro/Axila]
   │
   ▼  [7. Loop 60 FPS Zero-GC]
       └── Expressões Faciais + Morfologia + Braço 2-Estágios + Relaxamento Elástico + Normais Planas
```

---

## 3. Como Passou no Landmarker (2D Frontal + Fatia de 8 em 45°)

Arquivo: `src/engine/spatialFacePaintEngine.ts`

Os pontos normalizados `(u, v) ∈ [0, 1]²` da vista frontal definem `(X, Y)` e uma segunda vista lateral rotacionada a **45° (`π/4`, "Fatia de 8")** fornece a profundidade `Z` real do crânio oval e do perfil facial:

```ts
const PORTRAIT_SCALE = 240;

export function frontUtoX(u: number): number {
  return (u - 0.5) * PORTRAIT_SCALE;
}
export function frontVtoY(v: number): number {
  return (0.5 - v) * PORTRAIT_SCALE;
}

// Conversão inversa (3D -> UV da foto para pintura e gradiente)
export function xToFrontU(x: number): number { return 0.5 + x / PORTRAIT_SCALE; }
export function yToFrontV(y: number): number { return 0.5 - y / PORTRAIT_SCALE; }

// Profundidade Z a partir da vista 45° ("Fatia de 8")
export function project3DToSlice8(x: number, y: number, z: number): [number, number] {
  const ang = Math.PI * 0.25; // 45°
  const rx = z * Math.sin(ang) + x * Math.cos(ang) * 0.48;
  return [0.54 + rx / PORTRAIT_SCALE, 0.5 - y / PORTRAIT_SCALE];
}

// Extrai Z da linha média a partir do landmark s8_*
const slice8Z = (uSlice8: number): number =>
  ((uSlice8 - 0.54) * PORTRAIT_SCALE) / Math.SQRT1_2;
```

### Pintura da Imagem sem UV Mapping (`SpatialPortraitSampler`)
Cada triângulo remeshado amostra **4 pontos internos** (centroide + 3 pontos puxados a `52%` rumo aos vértices) diretamente no buffer RGBA (`maxDim = 512`) e grava **1 único RGB linear sólido** no triângulo:
- **Rejeição de vazamentos:** pixels do fundo escuro, pixels de cabelo prata invadindo a testa aberta, pixels de íris/esclera invadindo pálpebra (`avgUpLid > 0.2`), pixels de contorno cinza-escuro no queixo (`cy < -38`) e gola escura invadindo o pescoço são filtrados e redirecionados para o pixel limpo vizinho.
- **Unificação pescoço ↔ corpo:** no `part === 4`, interpola (`0.88..1.0`) com a paleta do corpo (`shadeUpperBodyTriColor`) para eliminar emenda visível.

---

## 4. Como Gerou a Malha no Rosto & As Regras de Olho

Arquivo: `src/engine/spatialFacePaintEngine.ts`

### A. Malha Facial por Planos Escultóricos
Cada região é montada via `paintFacet(a, b, c, d, hex1, hex2, part, diagAC, outHint)` garantindo:
- Orientação consistente (`dot(normal, outwardHint) >= 0`).
- **Separação explícita da costura labial:** `mouthSeamUp` (`upperLipW = 1.0`) e `mouthSeamLo` (`lowerLipW = 1.0`, `y - 0.35`) recebem `lipSeamTag = 1` vs `2` no soldador do remesher para que a boca nunca seja soldada fechada ao abrir/sorrir.
- **Contornos em triângulos (`paintContourRibbon`):** cílios, vinco orbital, asa nasal e franja usam fitas finas de triângulos no próprio 3D.

### B. Regras Obrigatórias do Olho (Zero Buraco + Zero Esfera)
1. **Órbita 100% selada (sem buraco para o fundo):**
   - O anel interno da pálpebra (`lidLoop`, 8 pontos: `eyeIn -> eyeUpIn -> eyeUpMid -> eyeUpOut -> eyeOut -> eyeLoOut -> eyeLoMid -> eyeLoIn`) projeta-se para trás (`sockLoop`, `z - 3.6`, contraído `10%–16%` rumo a `ec`) e fecha em um ápice posterior (`sockBackApex` em `ec.z - 4.5`).
   - O canto medial recebe uma cunha de carúncula rosada (`caruncleTip`) selando o encontro lacrimal.
2. **Globo ocular em triângulos radiais planos (sem `SphereGeometry`):**
   - Assentado dentro da órbita (`eyeCenterZ = zGlabella - 18.0`, `eyeRadius = 10.4`).
   - Superfície gerada por projeção esférica direta sobre anéis concêntricos (`SECS = 16` em HD): pupila (`2.4`) → íris interna (`4.35`) → íris externa (`5.85`) → anel limbal (`6.5`) → esclera (`9.8`) → **colar envolvente `rScleraWrap = 11.7`**, que ultrapassa os cantos lateral e medial garantindo zero fresta em qualquer ângulo.

```ts
const eyePt = (uOff: number, vOff: number, rBoost = 0): SpatialPoint => {
  const r = eyeRadius + rBoost;
  const d2 = uOff * uOff + vOff * vOff;
  const zLocal =
    d2 < r * r
      ? Math.sqrt(r * r - d2)
      : -Math.sqrt(Math.min(18, d2 - r * r)) * 0.55; // envolve além da borda sem buraco!
  return pt(ec[0] + uOff, ec[1] + vOff, ec[2] - 1.6 + zLocal, { sideSign: sgn });
};
```

3. **Pálpebra em 2 níveis + Piscar em Arco:**
   - Camadas `crease` (`upperLidW ~ 0.36`) → `lidFold` (`~ 0.74`) → `eyeUp` (`1.0`).
   - Ao piscar (`effBlink`), a pálpebra desce em `-Y` e **avança em `+Z` em arco senoidal** sobre a curvatura da córnea para nunca atravessar o globo ocular:

```ts
if (ulw > 0.001 && effBlink > 0.001) {
  y -= ulw * effBlink * 12.2;
  z += ulw * Math.sin(effBlink * Math.PI) * 3.8 + ulw * effBlink * 3.8;
}
```

---

## 5. Rebuild (Botsch-Kobbelt Adaptativo + Deformação 60 FPS)

Arquivo: `src/engine/spatialFacePaintEngine.ts` (`remeshContiguousShell`, `evalAdaptiveTargetEdgeLen`)

### A. Rebuild de Topologia (`rebuildHD`, 4 iterações)
Os triângulos de rosto (`0`), crânio (`2`), orelhas (`3`), pescoço (`4`) e corpo/braços/pernas (`7`) são soldados em uma **única malha contígua indexada**, preservando bordas de costura, *noFairing* (pálpebras/lábios/ponta do nariz/orelha) e borda travada do punho (`isCorner`). Em cada iteração:
1. **Split Simultâneo com PN-Hermite (Zero *T-junctions*):** toda aresta com `len > 1.32 * targetL` é dividida. Triângulos com 3, 2 ou 1 arestas divididas são re-triangulados (nos casos de 2 arestas, escolhe-se a **diagonal mais curta**). O ponto médio usa curvatura cúbica pelas normais dos extremos (`damp = 0.42`).
2. **Collapse Seguro (`len < 0.70 * targetL`):** verifica **Link Condition** (`sharedTris.length === sharedNbrs`), impede inversão de normal (`dot >= minDot`, sendo `0.72` em membros finos e `0.35` no resto) e bloqueia colapso através do eixo `X = 0`.
3. **Edge Flip Equilátero:** compara a qualidade mínima `Q = (2 * sqrt(3) * area2) / (l1² + l2² + l3²)` antes e depois do flip (só aplica se `newMinQ > oldMinQ + 0.035` e ângulo diedro seguro `dot >= 0.32`).
4. **Relaxamento Tangencial + Fairing Mínimo:** desliza vértices no plano tangente (`tangWeight = 0.44`) e aplica fairing normal apenas em zonas suaves (`0.14` no rosto/tórax, **`0.0` em braços, antebraços, pelve e pernas** para não encolher volumes curvos).

```ts
// Exemplo do Split PN-Hermite e do Campo de Densidade Adaptativa
const mx = (pu[0] + pv[0]) * 0.5 - damp * (wu * nu[0] + wv * nv[0]) * 0.18;
const my = (pu[1] + pv[1]) * 0.5 - damp * (wu * nu[1] + wv * nv[1]) * 0.18;
const mz = (pu[2] + pv[2]) * 0.5 - damp * (wu * nu[2] + wv * nv[2]) * 0.18;

// Rosto: mistura peso anatômico + gradiente da imagem de referência
if (lipW > 0.1) baseL = Math.min(baseL, lerp(5.0, 2.8, clamp(lipW, 0, 1)));
if (sampler && z > 18) baseL *= 1.0 - computePortraitGradient(sampler, u, v) * 0.34;
```

### B. Rebuild em Tempo Real (60 FPS, Zero Alocação)
Pesos pré-assados em `Float32Array` (`upperLidW`, `jawW`, `shoulderW`, `fingerMcpW/PipW/DipW`, etc.) transformam `restPos -> livePos` e recalculam as normais planas por triângulo no final sem alocar objetos no heap.

---

## 6. Como Fez as Juntas (Ombro, Cotovelo, Antebraço, Mãos/Unhas, Quadril/Joelho/Pés)

Arquivos: `src/engine/spatialUpperBodyEngine.ts` e `src/engine/spatialLowerBodyBuilder.ts`

1. **Portal Convexo do Ombro (`shoulderPortal8`) — Fim do Buraco na Axila:**
   - Regra crítica: os vértices anteriores do portal (`R1[3]` em `Z = +4` e `R2[3]` em `Z = +5`) **não podem avançar muito além de `shoulderPivot.z = -21`**, senão o encaixe `shoulderPortal8 -> armRings[1]` dobra para dentro da caixa torácica e gera triângulos invertidos (buraco preto na axila).
   - O anel de saída `armRings[1]` sai convexo e alinhado em ordem horária exata com os 8 vértices de `shoulderPortal8`.

2. **Quebras Articulares de 3 Anéis ("Ponto de Quebrar a Repetição"):**
   - **Cotovelo:** `armRings[5]` (pré-cotovelo) → `armRings[6]` (núcleo com projeção do olécrano + recesso cubital) → `armRings[7]` (pós-cotovelo).
   - **Joelho (`legStationSpecs` 4, 5, 6):** 3 anéis colineares em `X/Z` (`patellaBoost = 1.4`, `poplitealRecess = 1.8`) alinhados diretamente sobre a tíbia e panturrilha para evitar desvio em "S" em vista 3/4.
   - **Dedos com "Miolos" (`buildFinger`):** cada junta (`MCP`, `PIP`, `DIP`) possui trinca de anéis (pré-dobra, miolo dorsal elevado + vinco palmar recuado, pós-dobra) com **pivô deslocado para o lado palmar (`zDorsal = -baseRz * 0.25`)**, fazendo a pele dorsal envolver a junta ao fechar a mão ou fazer Joinha sem rasgar.

3. **Antebraço Curto (`0.83x`) e Torção Progressiva (`forearmT`):**
   - Comprimento `127 mm` vs braço `153 mm`, com curva anatômica do braquiorradial (`fPt(0.25, 4.2, 3.2)`).
   - A rotação de pronação/supinação distribui-se linearmente de `0` (cotovelo) até `1` (punho e mão):
     ```ts
     const twistRad = sp.forearmTwist * forearmT[vi] * 1.48 * sgn;
     rotatePointAroundAxis(x, y, z, el[0], el[1], el[2], forearmAxis[0], forearmAxis[1], forearmAxis[2], twistRad);
     ```

4. **Cavidade Côncava em U para Unhas (Mãos e Pés):**
   - Em vez de colar placa coplanar sobre a pele (que causa *z-fighting*), a falange distal abre um anel de borda em U (`rimU = [tipDL, midDL, cutRimL, cutRimC, cutRimR, midDR, tipDR]`) conectado por paredes inclinadas de cutícula a um leito rebaixado (`bedU` com `bedDepth = 0.85..1.05`), acomodando a placa da unha dentro da cavidade.

5. **Quadril, Glúteos S-Curve e Pés:**
   - `makePelvisRows` faz transição contínua da cintura (`R6 = 60 mm`) ao quadril (`72 -> 82 -> 86 -> 83 mm`), com vinco glúteo puxado para fora (`cleftCohesion = 0.74` em `gluteW`) para não formar dois blocos separados.
   - `thighPortal10` distribui 10 azimutes contínuos (`0°..324°`) sem torção; o pé fecha `ankleRing8` watertight, ergue o arco plantar medial (`archLiftMed = 12.2 mm`) e articula os 5 dedos via `legToeW` no metatarso (`toePivot`).

---

## 7. Como Levanta o Braço a 100% Sem Quebrar

Arquivo: `src/engine/spatialUpperBodyEngine.ts` (`applySpatialBodyAndHandPose`, linhas 2475–2634)

A elevação usa **Ritmo Escapuloumeral 2:1 em 3 estágios + Relaxamento Elástico em Grafo Soldado (Zero-GC)**:

1. **Estágio 6A — Rotação Glenoumeral (`~79°`):**
   - Gira o braço em torno de `shoulderPivot = [sgn * 83, -130, -21]` com `raiseRad = armRaise * 1.38`.
   - **Regra anti-degrau / anti-dobra no acrômio:** pontos logo acima do pivô (`dyAbove > 0` com `|x| < 110`) são comprimidos verticalmente antes da rotação (`dyAbove * armRaise * 0.52 * capFactor`), impedindo que o acrômio rode para trás de `R0[3]` (`x = 79`) e forme um vale/degrau horizontal.
   - A transição suave `shoulderW` no topo sobe monotonicamente de `ax = 78` (`sw = 0`) até `ax = 101` (`sw = 1`).
2. **Estágio 6B — Elevação Escapuloumeral Unificada (`~22°`):**
   - Gira clavícula + trapézio + ombro + braço juntos em torno da articulação esternoclavicular (`[sgn * 16, -112, 0]`) por `scAngle = armRaise * girdleW * 0.38`, mantendo a linha do pescoço até o braço erguido em rampa contínua (`~101°` total).
3. **Estágio 6C — Compressão Clavicular & Expansão da Dorsal:**
   - Quando `armRaise > 0`: `clavCompressW` ergue/comprime perto da clavícula (`y += 5.0`, `|x| -= 2.0`) e `latExpandW` expande a dorsal (`|x| += 10.0`, `y += 9.0`).
4. **Passo 7 — Relaxamento Elástico em Grafo CSR (8 iterações, Zero-GC):**
   - No bake, a faixa ombro/axila (`|X| ∈ [34, 138]`, `Y ∈ [-202, -90]`) é soldada por posição em nós topológicos com vizinhança em CSR (`elasticNodeNbrOffsets`, `elasticNodeNbrs`). Quando o braço sobe, 8 passes laplacianos ponderados por `elasticNodeWeight[i] * lift` relaxam a pele da axila e do deltoide preservando 100% da costura:

```ts
// Núcleo completo da elevação sem quebrar (Stage 6A + 6B + Relaxamento Elástico)
if (sp.armRaise > 0.001) {
  const dyAbove = ayRot - arm.shoulderPivot[1];
  if (dyAbove > 0.0 && rx0 < 110.0) {
    const capFactor = (1.0 - smoothstep(86.0, 110.0, rx0)) * smoothstep(-132.0, -114.0, ry0);
    ayRot -= dyAbove * sp.armRaise * 0.52 * capFactor;
  }
  rotatePointAroundAxis(axRot, ayRot, azRot, ...arm.shoulderPivot, ...arm.raiseAxis, sp.armRaise * 1.38);
}
x = lerp(x, axRot, sw); y = lerp(y, ayRot, sw); z = lerp(z, azRot, sw);

// Stage 6B: Elevação conjunta clavícula + ombro (~22°)
const girdleW = Math.max(sw, smoothstep(14, 72, rx0) * smoothstep(-225, -115, ry0));
if (girdleW > 0.001) {
  rotatePointAroundAxis(x, y, z, sgn * 16, -112, 0, 0, 0, sgn, sp.armRaise * girdleW * 0.38);
}

// Passo 7: 8 passes de relaxamento elástico no grafo soldado CSR (0 alocações/frame)
for (let pass = 0; pass < 8; pass++) {
  for (let i = 0; i < elasticNodeCount; i++) {
    const alpha = clamp(elasticNodeWeight[i] * lift * 0.62, 0, 0.62);
    // média dos vizinhos em elasticNodeNbrs[start..end] -> elasticTmp = lerp(pos, avg, alpha)
  }
  elasticPosX.set(elasticTmpX); elasticPosY.set(elasticTmpY); elasticPosZ.set(elasticTmpZ);
}
```

---

## 8. Mapa de Arquivos para Replicação Direta

| Módulo | Responsabilidade Principal |
| :--- | :--- |
| `src/engine/spatialFacePaintEngine.ts` | Landmarks (`createDefaultSpatialFaceLandmarks`), projeção 2D/`slice8Z`, rosto/olhos/crânio/cabelo/pescoço, sampler da imagem, `remeshContiguousShell` (Botsch-Kobbelt), escala `0.855x` e `applySpatialFaceExpression`. |
| `src/engine/spatialUpperBodyEngine.ts` | Torso, busto separado, ombro `shoulderPortal8`, braço/cotovelo/antebraço curto, mão 5 dedos + miolos + unhas em U, `bakeSpatialBodyRigMeta` (pesos + grafo CSR) e `applySpatialBodyAndHandPose`. |
| `src/engine/spatialLowerBodyBuilder.ts` | Pelve contínua (`makePelvisRows`), glúteos com `gluteW`, `thighPortal10`, pernas/joelho 3-anéis/panturrilha/tornozelo e pé com arco plantar + 5 dedos + unhas em U. |
| `src/components/ProceduralHeadMiniStudio.tsx` | Integração Three.js (`flatShading: true`, `vertexColors: true`), carregamento de `SpatialPortraitSampler` e painel interativo de Landmarker + Poses. |
