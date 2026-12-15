# Maya · escultura facial

Abra /experiments/maya-pigment-sculpt/index.html no servidor do Studio. A versão usa os depósitos originais de maya-pigment e a classificação dos traços e os nove ossos de maya-pigment-rig. Ambos os estudos anteriores permanecem disponíveis.

## Inspeção

- Selecione **Rosto**, gire a câmera e mova **Olhar**, **Piscar** ou **Abrir a boca**. **Virar a cabeça** muda a pose sem deslocar a câmera.
- **Malha facial** revela as linhas principais das áreas reconstruídas. **Relevo** mostra a inclinação local da superfície em cinza, calculada com o buffer de profundidade. É uma visualização de diagnóstico.
- **Contorno** realça as mudanças de profundidade conforme a câmera gira. Desative para examinar só as cores. Não há luzes de cena nem imagem projetada.
- Use **Corpo** para comparar as vistas frontal e traseira. **Pintar** modifica as cores dos pontos e dos vértices na pose atual. O pincel atua em um raio 3D e pode atingir mais de uma camada próxima.
- **Salvar pose PLY** salva uma nuvem de pontos estática com cores, incluindo os vértices faciais. Os índices de triângulos, os ossos, o efeito de contorno e a animação pertencem ao visualizador.

## Construção e limites

A função prepare mede o Z dos depósitos do rosto e exclui da renderização as janelas dos olhos e dos lábios. As superfícies locais de sculpt.js seguem a curvatura medida. Elas têm bordas de retorno e se sobrepõem à pele nas junções. Não formam uma malha única fechada com o corpo. O olhar move as íris na horizontal. Pálpebras, cílios e lábios mudam de posição a cada expressão. Dentes e língua são superfícies simplificadas. A pose original do corpo continua baseada em pontos e as pernas são fixas.

Execute node check.mjs nesta pasta para conferir coordenadas finitas, profundidades e retorno ao repouso. A presença de peças sobrepostas pode produzir pequenas irregularidades em vistas rasantes.
