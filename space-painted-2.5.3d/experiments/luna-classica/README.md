# Luna · Direto no Blender 5.3

Abra Luna.blend e pressione Espaço. A cena abre no impacto, quadro 13. O ciclo usa os quadros 1 a 30 a 30 fps. A chave 31 repete a guarda. Para editar, habilite as sobreposições e selecione Luna · FK. Os controles Apoio.R e Apoio.L fixam os pés. A reação do saco usa duas chaves de forma e rotação animada. O contato foi ajustado para este golpe e precisa ser revisto ao mudar a pose.

A prévia Luna.mp4 repete três ciclos e mostra o último a 25% da velocidade, repetindo quadros. O arquivo Blender contém as malhas, cores de vértice e ações. Não depende de scripts para tocar.

## Reprodução a partir desta pasta

```bash
node repouso.mjs
python3 malha.py
blender -b --factory-startup --python-exit-code 1 -P montar.py
blender -b Luna.blend --python-exit-code 1 -P conferir.py
bash video.sh
```

A reconstrução usa o repouso de luna-leve e o fechamento dos dedos de luna-impacto. Requer NumPy, SciPy e scikit-image. O vídeo usa Cycles em CPU, ImageMagick e FFmpeg. Os intermediários ficam em /tmp/luna-classica.

controle.json mede em milímetros a altura mínima do corpo, o maior deslocamento dos vértices com peso integral nos pés em relação ao primeiro quadro e o erro de fechamento do corpo. Nos quadros 10 a 16 mede também a menor distância assinada dos vértices de peso integral do punho direito à superfície do saco. Valores negativos indicam penetração. O teste amostra quadros inteiros.
