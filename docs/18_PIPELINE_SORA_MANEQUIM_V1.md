# Pipeline V1 · Sora Manequim · Estudo 07

Este é o procedimento para reproduzir a versão de 14/12/2026 em `experiments/sora-manequim/`. **V1** identifica esta receita. **07** é o número que aparece na interface. O resultado combina uma nuvem de pigmentos no corpo, superfícies trianguladas locais no rosto, nas mãos e nos pés, e um rig de 16 ossos. As medidas anatômicas foram marcadas à mão. A troca dos JPEGs sozinha não adapta a anatomia.

## Instrução curta para colar em outro modelo

> Trabalhe em `space-painted-3d`. Leia `docs/18_PIPELINE_SORA_MANEQUIM_V1.md` por etapas. Primeiro rode `bash scripts/verificar-sora-manequim-v1.sh`. Se falhar, reporte o primeiro erro e corrija a causa sem atualizar os hashes. Use `experiments/sora-manequim` como fonte. Preserve os módulos Maya compartilhados. Para criar uma variação, copie a pasta como irmã e edite somente a cópia. Execute uma etapa por vez, registre a medida obtida e avance quando passar. Compare frente, perfil e três quartos antes de ajustar cores. Entregue caminho, comandos, resultados numéricos, vistas conferidas e limitações. Não declare inspeção visual se só executou os testes.

## 1. Reproduzir sem alterar o original

A partir da pasta que contém o projeto, em Bash no Linux com GNU coreutils, Node e Python disponíveis, execute

```bash
cd "space-painted-3d"
# Em instalação limpa, instale as dependências do package-lock.json
test -x node_modules/.bin/vite || npm ci
python3 -c 'import cv2,numpy,scipy; print(cv2.__version__,numpy.__version__,scipy.__version__)'
bash scripts/verificar-sora-manequim-v1.sh
```

Ambiente conferido com Node 26.15.0, Three.js r187, Python 3.14.10, OpenCV 5.0.0, NumPy 2.5.5 e SciPy 1.18.1. Se faltar algum módulo Python, crie um ambiente isolado e repita a verificação.

```bash
python3 -m venv .venv-sora
source .venv-sora/bin/activate
python3 -m pip install numpy==2.5.5 scipy==1.18.1 opencv-python-headless==5.0.0.93
bash scripts/verificar-sora-manequim-v1.sh
```

O [verificador](../scripts/verificar-sora-manequim-v1.sh) copia as entradas para um diretório temporário dentro do projeto, gera os dados do zero, confere SHA-256 contra a V1, testa rosto e movimento e compara os três arquivos com os locais via `cmp`. A pasta temporária é removida na saída. A auditoria geral do projeto roda antes e depois. A inspeção visual da geometria é uma etapa separada. O script não abre o navegador.

Para ver a versão local, ainda em `space-painted-3d`, execute

```bash
npm run dev
```

Abra [corpo](http://127.0.0.1:5194/experiments/sora-manequim/index.html) ou [rosto](http://127.0.0.1:5194/experiments/sora-manequim/index.html#rosto). Mantenha a raiz do Vite no projeto para resolver `three` e os imports entre pastas.

## 2. Reconstruir por partes

Para economizar contexto, abra apenas os arquivos indicados em cada etapa. Todos os caminhos abaixo partem de `experiments/sora-manequim/`. Preserve `../maya-identidade/` e `../maya-pigment-rig/` na mesma árvore. As tabelas completas de marcos estão em [deposit.py](../experiments/sora-manequim/deposit.py). Copie essas tabelas literalmente para repetir a Sora.

### A. Registrar as folhas e fixar a escala

| Entrada em `../../src/assets/images/` | Operação exata |
|---|---|
| `sora_datasheet_3views_1797003051879.jpg` | Ler via OpenCV, manter colunas 0 a 799, inverter BGR para RGB. Resultado 768 × 800 × 3 em ordem HWC. Cor de pele pela mediana de `[70:90,250:281]`. |
| `sora_hair_headsheet_3views_1797003054452.jpg` | RGB 768 × 1376 × 3. Extrair `[367:412,305:346]`, corrigir cílio e borda conforme as duas máscaras iniciais do gerador. Gravar 45 × 41 × 3 bytes. |

Three.js usa Y para cima, +Z para a frente da personagem e metros. A folha usa Y para baixo. Para medir um novo marco, use a coluna frontal menos 265,5 para X e 690 menos a coluna do perfil para Z. O perfil olha para a esquerda. Alinhe alturas por marco, pois há uma diferença de 4 a 5 px no rosto. As tabelas já guardam X e Z locais.

```text
unit = 1.68 / (753 - 45) = 1.68 / 708  m/px
posição em metros = (x, 753 - y, z) * unit
```

Controle rápido — o topo em y=45 chega a 1,68 m e o piso em y=753 chega a zero. Aplique a inversão vertical uma vez. O arquivo binário já tem Y para cima.

### B. Depositar o corpo

Em `paint(name, keys, step)`, cada linha contém `[y, x0,z0, x1,z1, ...]`. Os pares seguem as mudanças de plano da superfície. Por exemplo, na altura dos olhos, a linha da cabeça é

```text
[114, 0,45, 18,43, 32,30, 38,4, 32,-22, 17,-35, 0,-40]
```

1. Interpole cada coluna X/Z por altura com PCHIP. Preserve a ordem dos marcos, a densidade extra entre 45 e 51 e as 221 amostras de 117 até o queixo em 157,65.
2. Para cada altura, use CubicSpline natural da linha média frontal até a posterior na cabeça e no tronco. Nos membros, repita o primeiro par no fim e use condição periódica. Avalie 9 subdivisões por intervalo.
3. Acumule a distância entre amostras no plano XZ e reamostre por comprimento de arco. Entre y=117 e 145 na cabeça, use 0,21 px no arco. O passo nominal gravado continua 0,36.
4. Aplique os relevos de `paint` antes de emitir os lados +1 e −1. No rosto, preserve a curva central `mid` e as correções de órbita, arco da sobrancelha, maçã, asa nasal e filtro labial. No tronco, mantenha os ajustes de clavícula, umbigo e coluna. A orelha usa duas superfícies por lado de 90 × 74 amostras cada.
5. Emita na ordem abaixo. Não reordene pontos nem elimine duplicatas da linha central ao reproduzir a V1. A geração é determinística e dispensa sorteio.

| Grupo | Passo nominal em px | Início incluso | Fim exclusivo |
|---|---:|---:|---:|
| head | 0,36 | 0 | 324606 |
| ear | 0,44 | 324606 | 351246 |
| torso | 0,65 | 351246 | 511942 |
| leg | 0,69 | 511942 | 734890 |
| arm | 0,58 | 734890 | 840608 |

`pigment.bin` tem **8.406.080 bytes** sem cabeçalho. Cada registro de 10 bytes guarda XYZ em três int16 little-endian nos offsets 0, 2 e 4, arredondados após multiplicar por 32. RGB ocupa os bytes 6–8 em uint8 e o byte 9 guarda `round(step*80)`. `groups.json` contém triplas de nome, início e fim em pontos. `iris.bin` tem **5.535 bytes** RGB sem cabeçalho.

### C. Montar corpo e extremidades

Leia [body.js](../experiments/sora-manequim/body.js). `prepare(data,groups)` recebe um DataView, lê XYZ com `getInt16(offset,true)*unit/32` e recupera o passo dividindo por 80. Verifique `groups.at(-1)[2] === data.byteLength/10`.

Chame `details()` de `../maya-identidade/extremities.js`. Preserve as transformações separadas de mãos e pés, o ajuste RGB [+7,+13,+14] e o deslocamento dos índices dos grupos por `n`. O campo `start` vale 840608 e separa o corpo das extremidades. Mantenha os nomes `Braços` e o prefixo `Dedo` usados para ocultação.

A escala de Maya é `local=1.68/971`. Converta só os marcos do braço por `[x*unit/local,1092-(753-y)*unit/local,z*unit/local]`. Ombro (51,196,−5), cotovelo (87,285,−8) e pulso (130,361,3) são entradas dessa função. Copie o objeto `arm` inteiro para manter os ajustes de alcance e torção.

### D. Construir e animar o rosto

Em [face.js](../experiments/sora-manequim/face.js), execute `modelFace(detail.rest,groups,unit,eyePigment)` **uma vez por corpo recém-decodificado**. A função modifica o Z de repouso para abrir espaço atrás dos olhos e da boca. Repetir na mesma matriz aprofunda as cavidades.

1. `surface` filtra o grupo head por y=89…149, z≥19 e |x|≤41. Acumula a profundidade original por pesos bilineares numa grade 90 × 123 a cada meio pixel. Recua a nuvem localmente até 1,6 px nos olhos e 2,55 px na boca.
2. Registre o rosto ampliado com eixo X=256,5, fator `19.85/68.3` e `eyeY(y)=114.55+(y-389)*scale`. Espelhe as margens do olho visível. Mantenha a direção dos reflexos nos dois olhos. A íris é amostrada em coordenadas locais com interpolação bilinear.
3. Preserve as chamadas de `patch` na ordem original. Uma grade n × m produz (n+1)(m+1) vértices e 2nm triângulos. Cada olho usa 148 × 72 divisões, cada pálpebra 58 × 14, cada lábio 50 × 18 e a cavidade oral 50 × 22. A posição Z final é `unit*(depth(x,y)+d)`.
4. Use blink, mouth e smile de 0 a 1, gaze e brow de −1 a 1. A abertura efetiva vale `mouth+smile*(1-mouth)*0.50`. A interface chama a abertura de `open`. Converta para `mouth` em `face.update`.

### E. Integrar sem acumular movimento

Siga [viewer.js](../experiments/sora-manequim/viewer.js) e [studio.js](../experiments/maya-identidade/studio.js). A ordem mínima é

```text
groups.json + pigment.bin → prepare → detail
detail.rest + groups + unit + iris.bin → modelFace → face
face.xyz.slice() → xyz
pigmentMesh(xyz, face.rgb, face.indices) → mesh
mount({name, study, unit, arm, features, detail, scale:1.68,
       whole:true, brows:true, floor:753, mark})
```

Copie `features` e `mark` do viewer. Em cada pose, calcule o movimento corporal, atualize a expressão se os controles mudaram, copie `xyz.set(face.xyz)` e só então aplique `rig.head` à posição. Marque posição e pigmento para atualização. Se a cabeça deriva mesmo com expressão fixa, confira a cópia antes da matriz.

O visualizador usa câmera ortográfica, pontos com diâmetro `max(1.8,diameter*scale+0.65)` e descarte fora do disco. Os triângulos locais usam pigmento RGB normalizado e material dupla face. As cores já estão em espaço de exibição. Uma segunda conversão de cor altera a pele. A marcha usa período de 1,32 s e avanço de 0,88 m por ciclo. Sentar leva 2 s e usa banco de 0,40 m.

## 3. Critérios de aceitação

| Conferência | Resultado de referência |
|---|---|
| `node test-face.mjs` | 34.577 vértices faciais, 64.848 triângulos, 30 combinações e 2 poses com sorriso. Posições e RGB retornam exatamente ao neutro. |
| Aberturas centrais sem sorriso | Olho em px = `(411-371.6)*19.85/68.3*(1-blink)`. Boca = `7.5*mouth`. Erro absoluto abaixo de 0,01 px. |
| `node test-motion.mjs` | 16 ossos, 81 instantes por ação, erro de piso abaixo de 2 mm e deslizamento no apoio abaixo de 1 mm. Marcha observada com erro de piso de 0,1242 mm. |
| Sentada | Cada lado com pelo menos 150 células e 65 mm de largura. V1 mediu 307 células, 70 mm e distância assinada palma–coxa de −0,681 mm por lado. |

No navegador, use [vistas](../experiments/sora-manequim/vistas.jpg), [comparação facial](../experiments/sora-manequim/comparacao-rosto.jpg) e [expressões](../experiments/sora-manequim/expressoes.jpg) como referências de inspeção. Confira o queixo de frente, profundidade nasal de perfil com braços ocultos, encaixe dos olhos em três quartos, fechamento das pálpebras e sorriso. Em Relevo, procure espaços entre superfícies. Pause Andar no apoio e Sentar no final. Confirme o retorno ao repouso. Registre o que foi visto separadamente dos resultados numéricos.

## 4. Adaptar sem perder a V1

Na raiz do projeto, para uma nova tentativa com nome ainda livre, execute

```bash
(
  set -eu
  node scripts/verify-no-burla.mjs
  destino=experiments/sora-manequim-v1-copia
  test ! -e "$destino"
  cp -R experiments/sora-manequim "$destino"
  cd "$destino"
  python3 deposit.py
  node test-face.mjs
  node test-motion.mjs
  cd ../..
  node scripts/verify-no-burla.mjs
)
```

Abra a URL com o novo nome da pasta. Faça uma alteração por rodada e repita geração e testes dentro da cópia. Para outra identidade, meça novamente eixo, piso, topo, perfis e pivôs. Depois ajuste tabelas, máscaras locais, recorte da íris, margens, expressões e testes dimensionais. Procure também as constantes 753 e 708 nos consumidores. Compare com as novas folhas antes de definir novos valores esperados. Os hashes fixos pertencem apenas à Sora original.

**Limites da V1.** Costas e áreas ocultas são estimativas. As superfícies se sobrepõem nas junções. O PLY salva pontos coloridos da pose sem triângulos ou animação. A fala demonstrativa não tem áudio, sincronização fonética nem movimento mandibular. Os testes medem contatos locais e não simulam colisões gerais.
