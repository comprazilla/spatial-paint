# Maya · movimento da pintura

Abra /experiments/maya-pigment-rig/index.html no servidor do Studio. Esta experiência lê o pigment.bin original de maya-pigment e groups.json. Não altera a versão anterior.

- **Animar** reproduz um ciclo de seis segundos com piscadas, fala simulada, sorriso e movimento da parte superior do corpo. Pausar conserva a pose.
- **Corpo** e **Ossos** mostram a hierarquia de nove ossos. Os pivôs dos ombros, cotovelos e pulsos foram estimados. As pernas estão fixas.
- **Pintar** pausa a cena e permite retocar pontos existentes na pose atual. Desative para girar a câmera. O botão **Testar marca** pinta um losango na bochecha e uma faixa no antebraço. Desfazer fica dentro de Pintar. **Repouso** zera a expressão e o movimento e preserva as cores.
- **Salvar pose PLY** salva posições e cores do instante exibido. O arquivo é estático. O rig, os controles faciais e a animação ficam no visualizador. Os retoques ficam na memória até recarregar.

## Como funciona

classify.py reexecuta o gerador original em pasta temporária, exige pigment.bin idêntico byte a byte e recupera os intervalos dos traços. Rode com python classify.py se regenerar a pintura. Para verificar o retorno da pose e a persistência da tinta, execute node check.mjs.

rig.js aplica as transformações relativas ao repouso por ponto com mistura de pesos nas articulações. Os ossos são Three.js Bone e Skeleton. Não há malha sob os pontos. O controle facial combina relevo de menos de 2,1 mm, cobertura de cor e deslocamento dos pontos. A boca tem uma camada interna adicional. O pescoço usa a cor da sombra para evitar duplicar a linha do queixo ao girar. Não há luz dinâmica. O pincel seleciona os pontos em coordenadas da pose e grava as cores pelos índices originais. Esta etapa pressupõe pontos presentes. Um esqueleto vazio não define o volume nem a distância até a pele.

O perfil e as partes ocultas seguem as aproximações de maya-pigment. De perto podem aparecer descontinuidades nos cantos da boca, sob o queixo e nas dobras. O controle de fala não recebe áudio.
