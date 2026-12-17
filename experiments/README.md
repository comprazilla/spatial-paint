# Pintura Espacial 3D · PipelinePintura3D

Este é o processo padrão para novos personagens do Space Painted 3D. Mantenha o código, as provas e os resultados de cada personagem em uma pasta própria dentro de `experiments/`. Guarde as novas folhas em `experiments/assets/`. Os estudos históricos continuam lendo suas referências originais.

Cada passada do pincel segue uma trajetória no espaço. A referência orienta posição, profundidade e cor. Cada depósito guarda **posição XYZ, cor RGB e espaçamento**. Juntos, os depósitos formam uma **nuvem de pontos coloridos**. O visualizador pode desenhar cada amostra como uma pequena marca de tinta, técnica chamada *point splatting*. Dependendo da entrega, partes da superfície também usam triângulos com cor nos vértices.

Para ver a geração dos pontos, comece por [stroke e deposit na Maya](maya-pigment/deposit.py). Para continuar um trabalho, use o [controlador](pipeline/personagem.py). As três receitas abaixo são aplicações do mesmo processo.

Use esta ordem para produzir ou revisar humanos por projeção guiada no Space Painted 3D. As receitas vieram de Maya Identidade, Sora Manequim/Índigo e Masculino de duas folhas. O fluxo de decisão é compartilhado. Cada gerador tem medidas, formatos e testes próprios. A sequência abaixo organiza a produção e a revisão. Dentro do código, é normal depositar cor enquanto se constrói o volume.

## Comece aqui
 
Para robôs e objetos mecânicos, use a rota `mechas` e consulte a [oficina mecânica](mechas/README.md).

> Para o próximo agente — Entre em `space-painted-3d`. Leia [00](../docs/00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md). Procure `experiments/*/pipeline.json`. Se o trabalho já tiver registro, rode `npm run personagem -- status ID` e leia a última prova. Execute a etapa indicada, examine o resultado, corrija e registre. Continue até a entrega sem pedir autorização a cada etapa. Se o trabalho já existir sem registro, siga a receita de reprodução correspondente abaixo e preserve a pasta original. Para uma variante, inicie outro ID. Nunca atribua ao usuário uma aprovação que ele não deu.

Comandos a partir de `space-painted-3d`. Use Python 3.11+, NumPy, SciPy, OpenCV com WebP, Node compatível com o projeto e as dependências do lockfile (`npm ci` em instalação limpa). Testes de navegador usam Playwright Core e Chromium em `/usr/bin/chromium`.

| Preciso de | Rota | Fonte principal em experiments |
|---|---|---|
| Depósito de pigmentos, identidade facial, PLY estático | maya | maya-pigment → maya-pigment-rig → maya-identidade |
| Manequim em A, íris separada e peças vestíveis com GLB | sora | sora-manequim → sora-final |
| Corpo e visual alternáveis, HTML autônomo e GLB com três ações | masculino | masculino |

Escolha pela entrega. O nome da rota identifica a implementação de referência. Sexo, altura, proporções, mãos, pés, paleta e penteado vêm do personagem novo. Para um humano novo com duas folhas e entrega interativa autônoma, comece pela estrutura do Masculino. Não converta espontaneamente para SDF, gaiola ou outro método.

### Exemplo de sessão

```bash
npm run personagem -- verificar masculino
npm run personagem -- iniciar estudo-01 masculino experiments/assets/masculino.webp "experiments/assets/masc folha 2"
npm run personagem -- status estudo-01
# Produza e inspecione o mapa antes de executar este exemplo de registro.
npm run personagem -- concluir estudo-01 referencias "Duas folhas de 1024×1536. Costas estimadas." experiments/estudo-01/01-mapa.png
npm run personagem -- status estudo-01
# Se precisar rever o mapa já registrado
npm run personagem -- voltar estudo-01 referencias
```

`iniciar` cria uma pasta inédita em experiments e registra caminhos, dimensões e SHA-256 em pipeline.json. Guarde ali código e provas permanentes. Para adaptar o gerador masculino, copie apenas os módulos Python, palco.js e validar.mjs para a nova pasta irmã. Ajuste ler(), seleção das folhas, dimensões, marcos, URL do comparador, nomes de arquivos, câmeras, grupos e testes. Para Maya ou Sora, mantenha a árvore de dependências da receita em uma área de trabalho isolada e confira os caminhos relativos. Nunca substitua dados compartilhados para criar uma variante.

`concluir ID ETAPA "observação" PROVA [PROVA...]` registra a revisão e imprime a instrução seguinte. Use arquivos próprios da etapa, como 03-perfil.png e 03-medidas.json. Preserve os anteriores. O comando verifica ordem, existência e integridade, sem interpretar as imagens. `voltar ID ETAPA` retira do histórico essa revisão e as posteriores, mantendo os arquivos. Uma troca da folha exige novo ID ou restauração da original. Se mudar código ou medidas, reabra a primeira etapa afetada mesmo quando os arquivos de prova antigos ainda estiverem intactos. Um agente coordena o registro. Divida arquivos independentes conforme AGENTS.md.

## Ordem de execução

### referencias

Abra todas as folhas em resolução nativa. Marque em uma cópia os retângulos de frente, perfil, costas e rosto, o sentido do perfil, a pose, a sola e a coroa sem cabelo. Separe pele de cabelo, roupa e acessórios. A folha de visual pode ter escala e pose diferentes. Se houver só uma vista, marque a profundidade como estimada. Use a altura informada ou declare a estimativa. Salve o mapa e a lista de vistas ocultas. Se dois desenhos não representam a mesma pose, registre cada um em separado antes de transferir cor.

### marcos

Para cada vista registre em JSON a resolução, origem, chão, coroa, altura em metros e marcos em pixels. Marque olhos, queixo, pescoço, clavículas, cotovelos, punhos, nós dos dedos, tórax, cintura, pelve, joelhos, maléolos, calcanhar e pontas. Em cada altura útil separe intervalos de braço, tronco e pernas. Leia frente e fundo no perfil sem braço. Guarde a origem de cada medida como observada, interpolada ou estimada. Use Landmarker quando confiável e confira o alinhamento sobre a folha.

Para alinhar vistas use h=(y−coroa)/(chão−coroa) em cada uma. Converta para metros por s=altura/(chão−coroa). Em Three.js X=(u−centro)·s, Y=(chão−y)·s, Z=(origemPerfil−uPerfil)·sPerfil quando o nariz aponta à esquerda. Inverta o sinal se aponta à direita. Conserve a escala própria de cada recorte. Sobreponha marcos e curvas à referência. Registre desvios em pixels. Corrija troca de lado, escala ou eixo antes de construir. Rode a auditoria do Space Painted 3D na raiz.

### volume

Construa primeiro a pose neutra sem cabelo, roupa externa ou efeitos. Siga os traços anatômicos de maya-pigment/deposit.py ou masculino/gerar.py em corpo(). Interpole curvas medidas, com mais controle em articulações e mudanças de plano. Modele a profundidade do tórax, escápula, pelve, joelho e panturrilha a partir do perfil. Separe o braço que encobre o tronco. Não infle o contorno frontal. Para malhas, confira índices, orientação, faces degeneradas, continuidade e bordas. Para pontos, confira densidade, lacunas e profundidade.

Salve frente, perfil sem braços, costas e três quartos com câmera ortográfica em argila ou relevo. Compare com a folha na mesma escala. Se só a frente funciona, retorne aos marcos do perfil. Se há furos entre peças, ajuste as transições antes de pintar. Declare sobreposições sem solda.

### rosto

Alinhe o close ao crânio pela linha dos olhos, cantos da boca e queixo. Construa testa, órbitas, nariz, lábios, mandíbula e orelhas. Posicione a íris atrás das margens móveis. Use maya-identidade/sculpt.js e identity.js, sora-manequim/face.js ou masculino/rosto.py conforme a rota. Congele a base de repouso antes de aplicar expressões. Teste perfil, três quartos, piscada, fala e retorno ao neutro. Salve closes com e sem pigmento. Se a identidade se perde ao girar, corrija profundidade e posição antes de alterar a cor.

### extremos

Meça a largura do punho, palma, leque dos metacarpos, oposição do polegar, comprimentos e flexão de cada dedo. Meça tornozelo, maléolos, arco, calcanhar, antepé e apoio de cada artelho. Recalibre inclusive quando o módulo já existe em outro personagem. Confira escala e proporções em relação ao antebraço e à canela. Para o fluxo de duas folhas, maos.py e pes.py definem os marcos e extremos.py calcula trajetórias, unhas e movimento.

Salve dorso, palma, perfil da mão, planta e perfil do pé descalço, além do corpo inteiro. Confira cinco dedos distintos por lado, implantação, unha aderida, ausência de ruptura no punho e contato no piso. Se a câmera esconde um dedo, gire e inspecione antes de editar. Se o erro aparece apenas na flexão, revise curvas e pesos na etapa movimento.

### pintura

Projete RGB na posição de repouso. Separe máscaras de pele, linha, tecido e fundo. Filtre amostras válidas antes de misturar vistas. Em áreas ocultas use amostras próximas do próprio personagem e registre a estimativa. Para pele veja skin() em masculino/extremos.py. Para identidade veja cleanPalette e identity.js em maya-identidade. Atribua a cor uma vez e preserve-a na animação. Registre a conversão sRGB para linear no leitor. Evite dupla conversão.

Inspecione sob luz neutra e com o acabamento final. Amplie olhos, orelhas, unhas, dedos, tendões, punho e tornozelo. Compare tons com a folha. Faixa escura alongada pede revisão da máscara e da projeção. Cor que desliza pede revisão das coordenadas de repouso. Silhueta incorreta pede retorno ao volume. Salve comparativos de frente e perfil e closes pintados.

### camadas

Registre a folha vestida sobre o corpo por ombros, pelve e apoio. Meça folgas, decote, barras, calçados e massas de cabelo. Construa as peças em módulos separados, derive a paleta do tecido e modele as partes ocultas. Confira couro cabeludo, franja, orelhas, axilas, cintura e sola. Alterne cada camada e confirme que desligá-la restaura a base. Se a entrega é só manequim, registre a opção e uma vista da base final. Salve vistas isoladas e vestidas. Se roupa altera o corpo, separe a máscara de exibição dos dados de repouso.

### movimento

Converta pivôs e vértices com a mesma escala. Ligue pesos por região, mantenha a soma por vértice em 1 e confira cada lado. Ao adaptar uma receita, recalibre o rig com os marcos medidos. Ao reproduzir um estudo preserve o rig local. Teste repouso, andar, falar e braços quando suportados, incluindo retorno à origem. Teste sentar nas receitas que incluem banco. Observe contato, deslizamento, unhas, tecido e penetrações em instantes intermediários. Salve métricas e quadros. Falha só em movimento pede revisão de pivô, pesos ou interpolação. Falha neutra pede revisão de forma.

### entrega

Rode novamente node scripts/verify-no-burla.mjs na raiz do Space Painted 3D. O verificador faz análise estática dos experimentos. Revise também código local, malha e vistas. Recrie a saída a partir das entradas, abra no navegador e confira o console. Monte painel 5×4 com frente, perfil, costas, três quartos, topo, rosto, expressões, mãos, pés, camadas e ações. Reabra cada arquivo prometido em leitor independente. Em GLB confira escala, cores, malhas, skin, clipes e alvos. Em PLY confira a pose estática e quantidade de pontos. Para HTML autônomo teste offline.

Registre painel, relatório, caminhos permanentes e limitações. Separe o que rodou do que foi inspecionado visualmente. Se o arquivo exportado divergir do navegador, revise o exportador e valide o mesmo arquivo entregue. Não atribua animação ao PLY ou efeitos exclusivos do palco ao GLB.

## Receitas verificáveis dos estudos

`npm run personagem -- verificar maya`, `npm run personagem -- verificar sora` e `npm run personagem -- verificar masculino` reconstroem dados em pasta temporária e comparam com os originais. Para uma variante crie testes próprios. Um resultado novo não deve ter o hash do personagem anterior. Para abrir os estudos servidos execute em outro terminal

```bash
npm run dev
```

### Maya Identidade · estudo 05

[Folha 1](../src/assets/images/maya_v2_sheet1_mannequin_vertical.png) de 864×1152. Em experiments/maya-pigment, deposit.py interpola trilhos XZ por altura, amostra RGB e agrupa depósitos. Piso 1092, unidade 1,68/971 m. pigment.bin usa 10 bytes por ponto, XYZ int16 little-endian ×16 com Y invertido, RGB uint8 e passo ×100. classify.py reconstrói a ordem, exige igualdade e grava os intervalos de groups.json. Após alterar trilhos, refaça os dois. Comandos de regeneração na árvore de trabalho, que escrevem resultados locais

```bash
(cd experiments/maya-pigment && python3 deposit.py && python3 audit.py)
(cd experiments/maya-pigment-rig && python3 classify.py && node check.mjs)
(cd experiments/maya-identidade && node check.mjs && node test-details.mjs && node test-motion.mjs)
```

[viewer.js](./maya-identidade/viewer.js) confere contagem, limpa paleta, prepara e esculpe, anexa extremidades e monta o palco. [Abrir Maya](http://127.0.0.1:5194/experiments/maya-identidade/). O rig de movimento tem 16 ossos. O PLY guarda pontos da pose.

### Sora Manequim · estudo 07 → Sora Índigo

Siga a [receita 18](../docs/18_PIPELINE_SORA_MANEQUIM_V1.md) para os nomes das duas folhas, marcos e testes de referência. deposit.py usa frente e perfil da folha corporal e íris da folha da cabeça. Centro frontal 265,5, perfil 690−u, piso 753, unidade 1,68/708 m. XYZ ×32 e passo ×80. O leitor da Maya não serve diretamente. body.js adapta as extremidades da Maya. Confira a escala antes de usar os pivôs. modelFace altera a base em Z e deve rodar uma vez por repouso. Mantenha os módulos Maya compartilhados intactos.

```bash
(cd experiments/sora-manequim && python3 deposit.py && node test-face.mjs && node test-motion.mjs)
python3 experiments/sora-final/prepare.py
# Com o servidor ativo
node experiments/sora-final/qa.mjs
node experiments/sora-final/check-glb.mjs
```

[Inspecione o manequim](http://127.0.0.1:5194/experiments/sora-manequim/) antes de gerar rails.json para a [versão vestida](http://127.0.0.1:5194/experiments/sora-final/). A terceira figura guia a roupa. layers.js organiza as peças e export.js triangula os traços. qa.mjs baixa arquivos temporários. check-glb.mjs lê o arquivo publicado em exports. Compare os dois antes de atribuir o teste ao download. O GLB completo usa 16 ossos, caminhada e quatro alvos faciais. Veja [limites da exportação](./sora-final/README.md).

### Masculino · duas folhas

Entradas em experiments/assets, masculino.webp e `masc folha 2` sem extensão, ambas 1024×1536. Centro 290, perfil 765−z, piso 1464, coroa 97 e escala 1,80/1367 m. [gerar.py](./masculino/gerar.py) executa corpo, extremos, rosto e, com a segunda folha, roupa. A segunda folha também orienta cabelo e tênis.

```bash
cd experiments/masculino
python3 gerar.py --corpo
# Abra corpo.html e revise a primeira folha antes de vestir.
python3 gerar.py
node validar.mjs
```

O contrato emit(nome, xyz, rgb, tri=None, **poses) recebe pontos em pixels da guia, RGB 0–255 e deltas por pose. Grade regular usa índices implícitos. Malha livre envia triângulos explícitos. XYZ é reescalado para a unidade 1,68/971 e quantizado ×16, passo ×114, deltas ×64. Preserve ordem e prefixos das zonas ao alterar o leitor de palco.js. O HTML embute os dados comprimidos e o código empacotado por esbuild. O rig local tem 17 ossos.

[validar.mjs](./masculino/validar.mjs) abre index.html#qa offline, captura 20 vistas e verifica estrutura do download GLB com três animações. Não abre corpo.html nem salva um GLB permanente. Guarde o download final e reabra-o se a entrega incluir GLB. Exemplo de painel, substituindo DIR pela pasta impressa pelo teste

```bash
montage "$DIR"/*.jpg -tile 5x4 -geometry 305x390+2+2 painel.jpg
```
