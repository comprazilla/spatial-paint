# Gerador V2 · Eliana com guarda-roupa independente

O [conjunto claro](http://127.0.0.1:5194/experiments/gerador-v2/) e o [vestido](http://127.0.0.1:5194/experiments/gerador-v2/?look=dress) vestem o mesmo manequim. O atalho [base](http://127.0.0.1:5194/experiments/gerador-v2/?look=base) abre a personagem sem peças. O [cabelo ruivo em camadas](#cabelo-ruivo-em-camadas) é independente dos dois conjuntos. A tiara não está incluída.

## Executar

A partir de `studio latest`, use o servidor abaixo. O corpo já está gerado.

```bash
./node_modules/.bin/vite --host 127.0.0.1 --port 5194 --strictPort
```

Em **Eliana · Camadas**, na seção **Guarda-roupa**, escolha um conjunto ou marque as peças individuais. Blusa e shorts podem ser combinados. Selecionar o vestido substitui os dois. Os calçados são independentes. **Isolar roupa** mostra somente as peças no espaço 3D. Use os controles de órbita, perfil e costas para examinar as áreas ocultas. O modo **Ocultar braços** também oculta mangas.

**Baixar peças GLB** salva as malhas visíveis com cor de vértice na pose atual, sem corpo e sem animação. Retorne a Repouso e mostre os braços antes de exportar se precisar do conjunto completo na pose de referência. **Corpo PLY** exporta os pontos do manequim sem roupa.

## Ordem para reproduzir a partir das folhas

1. Leia [a V1](../gerador-v1/README.md). Preserve o diretório de origem. Use Python com NumPy, SciPy e OpenCV com suporte a WebP.
2. Rode `python3 experiments/gerador-v2/prepare.py`. A folha 1 determina a escala da cabeça e da panturrilha em cada eixo. O programa registra as demais medidas externas em `profile.json`. Os fatores do tórax, da cintura, do quadril, da coxa e do braço são estimativas calibradas para Eliana sobre o corpo procedural da Sora. O decote, a barra e a folga do shorts não definem o corpo. A íris e o detalhe das sardas vêm de recortes faciais da folha 1. A segunda folha nunca modifica o corpo.
3. Preserve `body.bin`, `profile.json`, `iris.bin` e `rails.json` juntos. Os marcos são interpolados a partir das curvas da Sora, com os mesmos fatores aplicados à nuvem. O rosto recebe escala após o registro das expressões. Altura e rig são herdados da V1.
4. Construa as peças em módulos separados. [casual.js](casual.js) e [shoes.js](shoes.js) amostram [a folha 1](../assets/elianafolha1.webp). [dress.js](dress.js) amostra [a folha 2](../assets/elianafolha2.webp). As duas imagens têm 1376 × 1824 px. Os moldes, recortes e pontos de correspondência foram definidos para estas folhas. Uma nova folha exige registrar as regiões visíveis e ajustar os moldes.
5. Cada módulo exporta `build(ctx)`. Consulte `ctx.section(tag,y)` para os marcos em XZ da metade positiva do tronco ou membro. `ctx.curve(points,t,closed)` percorre essa curva com t entre 0 e 1. `ctx.sample(u,v)` lê RGB na referência em pixels. Envie a malha para `ctx.add(slot,zone,xyz,rgb,indices)`. Use matrizes planas. XYZ segue a guia V1, com Y para baixo, piso 753 e Z frontal. O visualizador converte para metros e Y para cima. Cada vértice tem três canais de cor de 0 a 255.
6. Registre o slot no painel e em [wardrobe.js](wardrobe.js). Os slots atuais são top, shorts, dress e shoes. O grupo Braços segue os ombros, Tronco e Pernas recebem o movimento corporal, Pés acompanha os tornozelos e Saia usa um envelope contínuo. Para evitar pele atravessando o tecido, apenas os índices de exibição das regiões internas são ocultados. Os buffers de posição em repouso e de cor do corpo permanecem intactos durante a troca.
7. Com o servidor ativo, rode `node experiments/gerador-v2/qa.mjs`. O teste usa o playwright-core do workspace e Chromium em /usr/bin/chromium. Confere troca de peças, retorno visual à base e nomes das malhas nos dois GLBs. Guarda capturas e exportações numa pasta temporária indicada no terminal. Revise perfil, costas, roupa isolada, caminhada e assento. A auditoria geral `node scripts/verify-no-burla.mjs` tem escopo próprio e não substitui a inspeção do experimento.

## Limites

Este é o primeiro caso de reconstrução vestida da V2. A captura de cores, a adaptação aos marcos e a animação são executadas pelo código. A interpretação das peças ainda é específica das duas folhas. As costas, o lado encoberto pelo braço e trechos sob o cabelo são aproximações. O vestido usa deformação por pose calibrada para o banco do Studio. Não há simulação de tecido ou solução geral de colisão. A pose em A e as mãos são da base V1.

[Comparação das poses](comparacao.jpg) · [Conjunto branco GLB](exports/casual.glb) · [Vestido e tênis GLB](exports/dress.glb)

## Cabelo ruivo em camadas

Abra [o penteado completo](http://127.0.0.1:5194/experiments/gerador-v2/?look=dress#rosto), [a base com franja](http://127.0.0.1:5194/experiments/gerador-v2/?hair=short#rosto), [a base fixa](http://127.0.0.1:5194/experiments/gerador-v2/?hair=cap#rosto) ou [o rosto sem cabelo](http://127.0.0.1:5194/experiments/gerador-v2/?hair=off#rosto). Em **Eliana · Camadas**, selecione **Isolar cabelo** para inspecionar só a peruca. **Movimento** controla a oscilação das pontas. A fixação ao esqueleto continua ativa com essa opção desligada. **Baixar cabelo GLB** exporta as camadas visíveis na pose atual, sem esqueleto ou animação. A exportação de roupa continua separada.

### Receita reutilizável

O método da Eliana combina guias de forma 3D registradas manualmente e pigmentos RGB da segunda folha. O navegador amostra as cores na montagem e as armazena nos vértices. As camadas permanecem orientadas no espaço da personagem durante a órbita. A cor não depende da câmera. Não é necessário instalar Blender.

| Grupo | Código | Função |
|---|---|---|
| cap | [hair-cap.js](hair-cap.js) | Base fixa de 5.473 vértices com topo compartilhado, implantação frontal, têmporas e nuca. Recuo em volta da orelha. |
| fringe | [hair-front.js](hair-front.js) | Repartição, franja e costeletas. Sobreposição com a base e o início das ondas. |
| lock | [hair-front.js](hair-front.js) | Mecha que passa sobre a clavícula e segue pela frente da roupa. |
| waves | [hair-back.js](hair-back.js) | Fundo, mechas sobrepostas e pontas curvas com profundidade orientada pelo perfil. As costas são estimadas. |

1. Reutilize o contrato de [hair.js](hair.js). Cada construtor recebe `sample(x,y)` na resolução original de 1376 × 1824 e `add(zone,xyz,rgb,indices)` em pixels da guia corporal. Os construtores já incorporam as proporções da cabeça. Não aplique novamente a escala da face.
2. Para outra identidade, registre primeiro crânio e implantação, depois risca, têmporas, orelhas e nuca. Verifique a base isolada antes de modelar mechas. A folha 2 encobre parte do topo com a tiara. As faixas de amostragem usam cabelo visível vizinho.
3. Ajuste os marcos transversais de cada guia frontal e os pares XZ da superfície posterior. Confira a folga na clavícula, nos ombros e no busto em cada roupa. A máscara da pele corporal não participa da cobertura do couro cabeludo.
4. A matriz da cabeça conduz as raízes. Na mecha frontal, a influência do tronco aumenta de Y 116 a 192. Nas ondas, de Y 122 a 207. O balanço usa 49 amostras de deslocamento por camada móvel ligadas à fase da passada. A rotação da cabeça alimenta uma mola amortecida com subpassos de até 1/120 s. O retorno parte sempre da geometria de repouso. Este é um movimento procedural com folgas calibradas, sem colisão individual entre fios e roupa.
5. Rode `node experiments/gerador-v2/test-hair.mjs` em `studio latest` para conferir índices, coordenadas, ancoragem, movimento e retorno ao neutro. Com o Vite na porta 5194, execute `node experiments/gerador-v2/qa-hair.mjs` e confira as vistas, a diferença entre marcha com e sem movimento e a composição do GLB. A pasta temporária é informada no terminal.

[Inspeção do cabelo](cabelo.jpg) · [Peruca GLB em repouso](exports/eliana-cabelo.glb)
