# Luna em movimento

O painel abre offline em index.html. A opção Economizar limita o desenho a 30 fps. O tempo da caminhada acompanha o relógio, com interpolação das rotações entre amostras. O ciclo no lugar usa índices 73 a 104, com suavização da emenda e ajuste vertical pela sola mais baixa. Não há trava horizontal dos pés. Os dedos e as expressões continuam manuais.

Movimento adaptado do [Dataset 1 da Bandai Namco Research Inc.](https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset), walk_normal_001, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Uso não comercial.

## Medições locais

Radeon RX 5500 XT, 640 × 640, mesma câmera, 302.119 pontos visíveis, 17 matrizes por quadro, 32 quadros. Os pontos carregam a cor pintada. Não há uma luz dinâmica por ponto.

| Etapa | Mediana em ms | P95 em ms |
|---|---:|---:|
| Chromium, pose e ajuste de altura | 0,21 | 0,23 |
| Chromium, pose e transformação de todos os pontos em JS, sem desenho | 12,40 | 18,20 |
| Chromium, pose e desenho WebGL2 com contorno e leitura síncrona de um pixel | 3,10 | 5,30 |
| Blender 5.3, deformação NumPy com matrizes prontas e atualização da geometria | 9,97 | 11,07 |
| Blender, render EEVEE em lote após aquecimento | 40,23 | — |

As linhas do Chromium são caminhos independentes. O desenho usa a GPU para transformar os pontos. No Blender, o EEVEE usa uma amostra sem contorno e soma-se à atualização. Foram quatro renders, o primeiro levou 282,5 ms e os três seguintes deram a mediana. Isso não mede a reprodução na interface do Blender nem um rig tradicional de malha. No navegador, desenho e codificação PNG em memória levaram 15,8 ms. No Blender, salvar em disco após o render levou mais 46,7 ms na mediana quente.

Em duas janelas de três segundos por configuração, o Chromium passou de 533 para 288 ms de CPU agregada por segundo ao limitar de 60 para 30 fps. A contagem observa chamadas de desenho dos pontos. O RSS somado dos processos passou de 791 MiB com aba vazia para 963 MiB carregado. Essa soma pode contar páginas compartilhadas várias vezes. O Blender chegou a 447 MiB antes do render e 843 MiB de pico. Os métodos diferem e não permitem classificar o consumo de RAM entre aplicativos. Energia e VRAM não foram medidas.

## Reprodução nesta pasta

Com o dataset local, Python com SciPy e NumPy, dependências npm do projeto, Chromium, Blender, ImageMagick e FFmpeg instalados, execute na ordem abaixo. Os testes usam /tmp/luna-mov como pasta de intercâmbio. O arquivo walk.json já acompanha o teste para dispensar a primeira etapa.

```sh
python3 -B retarget.py
python3 -B gerar.py
node teste.mjs
node playback.mjs
bash video.sh
blender -b --factory-startup --python-exit-code 1 -P blender.py -- --render
```

Para abrir a linha do tempo após a exportação do teste, use `blender --factory-startup -P blender.py`. A validação do Blender foi feita em lote. Os valores brutos estão em web.json, playback.json e blender.json.
