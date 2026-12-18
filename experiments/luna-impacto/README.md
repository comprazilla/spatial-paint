# Luna · Impacto

Abra index.html offline. Para observar o contato, selecione Impacto e Punho. Depois selecione Reação e altere Atraso da tinta. Em zero, permanece só a compressão direta. O controle varia a amplitude da resposta atrasada. A duração varia com o ritmo.

## Autoria

O corpo e o rig de 17 juntas vêm da Luna. O movimento novo usa cinemática inversa de dois segmentos, uma curva de alcance e um ciclo de carga e recuperação. Não requer BVH, keyframes manuais nem geração por IA durante o uso. Os dedos são fechados uma vez ao carregar. O alvo do punho determina a compressão na direção Z de uma região fixa do saco. A expansão local e o balanço são funções amortecidas da fase. O contato é aproximado, sem colisão geral ou simulação de tecido. Para outros alvos é necessário ajustar a direção e a área de contato.

O golpe tem 47 linhas em golpe.js, o fechamento da mão 28 em mao.js e a criação e deformação do saco 106 em saco.js. Isso exclui visualizador herdado, painel, exportação e testes. A adaptação de blender.py reaproveitou a caminhada e depende dos dados do navegador. Não há contagem comparável de tokens ou tempo de autoria de uma versão independente em rig clássico.

validar.mjs exercita 18 combinações de ritmo, compressão e atraso, compara as matrizes e os pontos entre fases 0 e 1 e verifica a reação com e sem atraso. A validação dos diferentes ritmos usa fases fixas. ciclo.jpg mostra 20 fases e comparacao.jpg mostra o mesmo golpe no Chromium à esquerda e no Blender à direita.

## Medições locais

Radeon RX 5500 XT, 720 × 640, 302.119 pontos na Luna e 31.226 no saco. Em web.json, cada cenário inclui 60 quadros após aquecimento. A mediana com o saco fixo foi 2,50 ms por quadro e com resposta elástica foi 4,40 ms incluindo leitura síncrona de um pixel. A pose com deformação isolada levou 0,59 ms, já incluída no custo completo. O cenário fixo ignora a colisão para medir o custo base.

O Blender 5.3 lê matrizes e 10,72 MiB de posições do saco por ciclo amostrado de 30 quadros. Em blender.json, a mediana de atualização foi 10,20 ms. O EEVEE acrescentou 41,74 ms na mediana de três renders quentes, sem o contorno do navegador. Esses tempos não medem o viewport nem o custo de desenvolver a animação. A linha do tempo usa o script carregado na sessão e a captura padrão exportada, sem os controles ao vivo.

## Reproduzir nesta pasta

Com as dependências do projeto, Chromium, Blender, ImageMagick e FFmpeg disponíveis, execute em ordem. teste.mjs recria os arquivos de intercâmbio em /tmp/luna-hit. O painel funciona sem esses arquivos.

```sh
python3 gerar.py
node validar.mjs
node teste.mjs
bash video.sh
blender -b --factory-startup --python-exit-code 1 -P blender.py -- --render
```

Para abrir a linha do tempo após a exportação, execute `blender --factory-startup -P blender.py`.
