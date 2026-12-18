# Luna · Personagem articulada em pintura espacial

Abra [index.html](index.html) em um navegador com WebGL 2, inclusive offline. O arquivo contém o programa, o rig e os depósitos XYZ com duas pinturas RGB. As folhas originais só são necessárias para reconstruir os dados.

Use **Rosto** e **Fala e sorriso** para avaliar olhos, sobrancelhas, pálpebras, lábios, dentes e língua. Pause e mova os controles para combinar expressões. **Mão** aproxima a mão direita. **Pé** retira os tênis. Arraste para girar ou escolha um ângulo. **Voltar ao neutro** zera os controles de atuação. **Corpo** restaura o enquadramento. A roupa alterna entre o conjunto preto e uma base esportiva lisa.

[Peças isoladas](pecas.jpg) · [Antes acima e depois abaixo](antes-depois.jpg) · [Anatomia](anatomia.jpg) · [Revisão](revisao/contraste.jpg) · [20 vistas](painel.jpg) · [Relevo](volume.jpg) · [Rosto](rosto.jpg) · [Mãos e pés](extremos.jpg) · [Camadas](camadas.jpg) · [Movimento](movimento.jpg) · [Pintura](comparacao.jpg)

## Leitura das quatro vistas

O [mapa](mapa.jpg) e os [marcos](marcos.json) documentam a frente sem cabelo, a frente com cabelo, as costas e o perfil. A altura adotada é 1,68 m sem o penteado. O chão de trabalho foi arredondado para 890 e a coroa para 34 na guia de 498 × 896. A frente sem cabelo e as costas têm 1600 × 2880, as demais 498 × 896. Os tornozelos na vista traseira estão mais afastados e o short termina mais abaixo. O corte da roupa e o desenho das mechas usam a guia em coordenadas de repouso.

Para inspecionar o volume, abra a lista sob Camadas e escolha Só cabelo, Só conjunto, Só tênis ou Só mão direita. A comparação no visualizador usa uma projeção frontal de controle à esquerda e a repintura à direita. Os olhos, as mãos e os pés usam a mesma cor nas duas colunas. Veja antes-depois.jpg para comparar as versões reais.

cabelo.py pinta as mechas pela direção de crescimento e usa amostras douradas das três vistas com cabelo. roupa.py calcula recortes, alças, bainhas e folga sobre o volume da base. tenis.py separa sola, forro, língua, painéis de couro e cadarços. extremos.py cria as dobras da palma e orienta as unhas pelas falanges. O visor traça contornos por descontinuidade de profundidade.

## Reprodução e verificação

Na raiz de space-painted-3d execute `python3 -B experiments/luna/verificar.py`. O teste roda o verificador estático e o teste do controlador, refaz as guias e a geração em pasta temporária, reabre o pacote comprimido, valida as articulações, os dez dedos das mãos, o apoio dos dez artelhos e a igualdade do HTML byte a byte. Acrescente `--browser` para repetir as capturas no Chromium isolado. Requer as dependências do projeto, Chromium e ImageMagick.

Para editar a personagem, reabra a primeira revisão afetada no controlador antes de alterar provas. Em experiments/luna, gerar.py monta index.html com esbuild e grava depositos.json. qa.mjs captura os painéis e teste.json. anterior.tgz guarda a versão anterior à repintura. ensaio.tar.gz preserva o primeiro estudo, anterior à articulação facial.

Os 3.208.454 depósitos incluem camadas alternativas. Cada registro leva XYZ int16 em 1/16 de pixel, índice de articulação, duas cores RGB em espaço de exibição e etiqueta de superfície. As 17 matrizes do rig são compartilhadas entre as duas pinturas. Os shaders face.glsl e extremos.glsl articulam os pontos em coordenadas locais antes da transformação corporal. A pintura acompanha a posição de repouso. O modo de relevo usa diferenças de profundidade.

O teste visual mede a volta exata da imagem neutra e a mudança em cada expressão. Em teste.json, m indica repouso (0), marcha (1), braços (2) ou giro (3), t é a fase, max é o maior deslocamento e minY a menor altura em metros. As métricas em CPU amostram um ponto a cada cinco do rig corporal. As deformações locais são verificadas nas capturas do navegador.

## Limites

Pés descalços, dorso das mãos, parte das orelhas, interior da boca e regiões ocultas são reconstruções estimadas. Há sobreposições nas juntas, mudanças de tom e algum grão nos closes. A marcha é no lugar, sem resolução de colisão ou trava horizontal dos pés. A fala é um ciclo visual sem áudio. A atuação dos dedos usa um controle de flexão conjunto por tipo de extremidade. O arquivo interativo é uma nuvem de pontos, sem malha GLB.

## Revisão anatômica

A ligação da clavícula com o braço compartilha um traço até a divisão da axila. Os pesos de ombro e pescoço são calculados na posição de repouso. As orelhas e extremidades adaptam os marcos da Maya à escala e à pose da Luna. A boca recebe pigmentos próprios, inclusive nas paredes internas.

Na pasta da Luna, use `node qa.mjs --anatomia` e `python3 revisar.py` para repetir as mesmas câmeras e comparar a faixa de cor na nuca. A primeira e a terceira linhas de revisao/contraste.jpg mostram a versão anterior. A segunda e a quarta mostram a revisão. Os dados em revisao/medidas.json medem a diferença de cor entre linhas adjacentes no centro da nuca e a posição vertical mediana dos pixels avermelhados em cinco partes da boca. Essas medidas complementam a inspeção visual.

Em fala com giro de 82°, ainda aparece uma linha escura no canto da boca. Veja [perfil da fala](revisao/fala-perfil.jpg). A comparação [Maya e Luna](maya-luna.jpg) usa o painel de detalhes da Maya e capturas da Luna atual sem cabelo e sem calçados.

## Encaixe do tênis

A canela termina em y=810 na guia. Com o tênis ligado, a máscara preserva a parte do pé até y=850 para atravessar a gola e esconde os artelhos. O modo isolado exibe somente o calçado. Execute `node qa.mjs --tenis` para repetir o [painel de encaixe](encaixe-tenis.jpg) e verificar a continuidade da silhueta na vista lateral.
