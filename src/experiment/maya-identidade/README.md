# Maya · identidade

Acesse /experiments/maya-identidade/index.html no Studio. O estudo 05 preserva os controles, o rig e a paleta corporal do estudo 04. O arquivo identity.js lê as cores dos depósitos da primeira Maya em repouso. Atribui as cores aos vértices das peças faciais uma única vez, antes da animação. A câmera não participa dessa atribuição.

A abertura ocular segue duas curvas de controle, com a íris móvel atrás das margens. A dobra superior, as sobrancelhas, o tom dos lábios e a transição do queixo foram recalibrados pela folha. As cores móveis e os contornos são uma interpretação da referência. O lado de trás continua estimado.

Para inspecionar, use Rosto, Repouso, Frente. Mude Olhar e Piscar. Relevo mostra a profundidade e Malha facial mostra as linhas principais das peças faciais. O corpo continua formado por pontos. As peças locais se sobrepõem nas junções e o PLY exporta pontos estáticos. O teste node check.mjs verifica as coordenadas e o retorno à pose inicial.

As orelhas em ears.js usam uma superfície própria em cada lado, com trago, concha, dobra externa e retorno posterior para dentro da cabeça. A cor vem da paleta de pele e das dobras locais. Os pontos auriculares da folha estão fora da renderização e da exportação. As raízes entram na nuvem do crânio, sem soldagem topológica. O teste também confere a simetria e a exclusão dos pontos antigos.

## Andar e sentar

**Andar** reproduz quatro ciclos de dois passos em repetição. A câmera acompanha 3,52 m de deslocamento. **Sentar** faz a transição em dois segundos e mantém a pose no banco de 40 cm. O botão muda para **Levantar**. Arraste a linha do tempo para inspecionar uma pose. **Repouso** encerra o teste. A exportação continua sendo a pose estática da personagem.

O arquivo motion.js usa 16 ossos, com pelve, quadris, joelhos e tornozelos. A posição do tornozelo determina a flexão do joelho em cada lado. A pronação é distribuída ao longo do antebraço. O contato foi calibrado para este banco e este piso. A postura das mãos é aproximada e não há solução geral de colisão com a roupa ou objetos.

Execute node test-motion.mjs para testar 81 instantes por ação, incluindo distância ao piso e ao banco, estabilidade do apoio e retorno ao repouso. O teste mede os centros dos pontos, com tolerância de dois milímetros nos contatos. O deslocamento horizontal é verificado no trecho de apoio plano.

Na descida, a deformação do quadril distribui o contato no banco e arredonda a região lateral. A rotação do antebraço acompanha sua linha central, com flexão localizada no pulso. O teste sentado conta células distintas de 5 mm no plano do assento, com até 2 mm de folga, e verifica a largura de apoio em cada metade. Também estima a distância mínima entre cada palma e a superfície superior da coxa nessa grade. Essas medidas são geométricas e não simulam forças.

## Mãos, pés e unhas

O botão Mãos alterna entre os lados. Pés enquadra os dois pés. Use a câmera para examinar o dorso, o perfil e a planta. Relevo permite inspecionar as curvas sem pigmento. O modo Pintar também alcança os novos vértices.

O módulo extremities.js substitui os depósitos das extremidades por superfícies locais com cinco dedos por lado e unhas curvas. As cores das unhas são uma escolha de acabamento, sem textura de imagem. O tornozelo e o pulso comandam os detalhes. Não há ossos individuais para cada dedo. A junção com a nuvem se dá por sobreposição, sem solda topológica. O PLY inclui os pontos novos na pose escolhida, sem triângulos ou animação.

Execute node test-details.mjs para conferir a proximidade das unhas e as bordas entre a planta e o peito do pé. O arquivo test-motion.mjs usa as superfícies novas na verificação de piso e palmas. Também compara uma distância entre cada unha e seu dedo ao longo das duas ações.
