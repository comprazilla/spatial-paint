# Sora · Índigo

[Abrir no Studio](http://127.0.0.1:5194/experiments/sora-final/) · [Rosto](http://127.0.0.1:5194/experiments/sora-final/#rosto) · [Inspeção](sora.jpg)

A personagem usa a terceira figura da [folha corporal](../../src/assets/images/sora_datasheet_3views_1797003051879.jpg) e a [folha do cabelo](../../src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg). O corpo e o rosto vêm do Estudo 07 em `../sora-manequim`. A pose de referência é em A, com pés descalços. A forma de trás da roupa é estimada.

Na raiz do Space Painted 3D, abra o servidor com

```bash
./node_modules/.bin/vite --host 127.0.0.1 --port 5194 --strictPort
```

O painel Camadas permite trocar a visibilidade do cabelo, regata e shorts e inspecionar cada conjunto. Os botões GLB exportam sempre a pose de referência completa do item escolhido. Corpo PLY guarda os pontos corporais da pose atual. Use Andar, Sentar, Animar fala e os controles de expressão no navegador.

## Entregas

- [Sora animada](exports/sora.glb) — oito malhas, rig de 16 ossos, ciclo Andar de 1,32 s no lugar e quatro alvos de expressão (blink, mouth, smile e brow).
- [Cabelo](exports/sora-cabelo.glb) — base, franja e pontas na pose de repouso.
- [Roupa](exports/sora-roupa.glb) — regata e shorts na pose de repouso.

A geometria do Studio usa pontos na pele, triângulos nas demais peças e cores nos vértices. A exportação triangula os traços corporais por comprimento de arco, preservando a ordem de cada lado. A pele sob a roupa é parcialmente omitida no GLB vestido. As junções usam sobreposição. No visualizador, o contorno, o balanço secundário do cabelo, o olhar e o ajuste no assento são procedurais. O GLB conserva as cores com material sem iluminação e usa os pesos do rig para a caminhada.

## Reprodução e testes

Os arquivos necessários já estão presentes. Refaça `rails.json` com `python3 experiments/sora-final/prepare.py` após mudar marcos da base. Para reconstruir o manequim, siga o [pipeline original](../../docs/18_PIPELINE_SORA_MANEQUIM_V1.md).

Com o servidor ativo, rode estes testes na raiz do Space Painted 3D. Os testes de navegador usam o Chromium do sistema e o playwright-core do workspace.

```bash
node scripts/verify-no-burla.mjs
node experiments/sora-final/qa.mjs
node experiments/sora-final/check-glb.mjs
```

O primeiro teste de navegador grava vistas e os três downloads em uma pasta temporária. O segundo reabre o GLB publicado na pasta exports, verifica os ossos, o clipe e os alvos faciais e renderiza quatro vistas. Inspecione especialmente a região entre a franja e a testa, o encaixe das alças e a barra do shorts na passada.
