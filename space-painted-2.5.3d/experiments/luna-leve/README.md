# Luna leve

Abra a [comparação na galeria](http://127.0.0.1:5195/experiments/luna-leve/index.html). Cada arquivo de personagem funciona offline. Use **Testar FPS** com a aba em primeiro plano, mantenha a janela no mesmo tamanho e anote a resolução indicada. O botão mede a cadência de requestAnimationFrame durante a marcha, por até 90 quadros após 10 de aquecimento. O tempo de abertura e a resolução podem variar com o navegador. A Luna original permanece em ../luna/.

## Reprodução

Na raiz de space-painted-3d, entre em experiments/luna-leve. Com as dependências do projeto, NumPy, Chromium, clang e wasm-ld instalados, execute

```sh
python3 -B reduzir.py
node medir.mjs
node medir.mjs --software
node wasm.mjs
node webgpu.mjs
node webgpu.mjs --timestamps
```

O redutor lê a nuvem do arquivo original, confere o SHA-256 e seleciona uma amostra próxima do centro de cada célula tridimensional ocupada por região anatômica e tipo de material. Preserva posição e pigmento. Adiciona o diâmetro do depósito para compensar o espaçamento. Cada perfil leva todas as camadas, inclusive as ocultas. O renderizador limita a densidade da tela a um pixel de desenho por pixel CSS nos arquivos leves. Os testes controlados usam escala 1 em todos os perfis.

## Interpretação

- webgl.json contém a marcha em WebGL2 da personagem com cabelo, conjunto e tênis, câmera de 25 graus e resolução de 1280 × 720. A contagem de desenho mede pontos enviados, inclusive os ocultos por profundidade. Há quatro quadros de aquecimento e uma sequência de 48 quadros. A leitura síncrona de um pixel inclui o custo de espera na medição. A cadência próxima a 60 FPS não indica a capacidade máxima do dispositivo. O primeiro quadro parte da navegação local e inclui a preparação do navegador e do visualizador.
- software.json é um ensaio separado e curto em SwiftShader. Não representa uma GPU integrada. Nenhum notebook físico foi medido.
- wasm.json, webgpu.json e webgpu-tempos.json medem apenas a transformação por dois pesos, com amostras da Luna e matrizes e pesos sintéticos. Os dados já estavam residentes. A medição com timestamps representa o cálculo no dispositivo, sem transferência, desenho ou espera da fila. Não serve para inferir FPS. O adaptador WebGPU só apareceu na execução configurada com Vulkan. As versões interativas continuam usando WebGL2.
- A comparação é exploratória, com uma execução curta por perfil. Não mede energia, temperatura ou desempenho sustentado. As diferenças entre os tempos dos perfis intermediários podem variar com a frequência da GPU.
- Detalhe privilegia franja, olhos e dedos. Econômico perde definição em close. A redução não preserva todos os fios, detalhes das unhas ou bordas de tecido. Os arquivos são selecionados manualmente, sem troca de resolução em tempo real.
