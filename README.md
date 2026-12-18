# Space Painted 3D

Estúdio local para criar personagens por **Pintura Espacial 3D**. A página inicial reúne Engine, Showcase e Animação sobre a mesma cena. O botão Acervo dá acesso aos estudos anteriores. A preparação das referências, a geração dos dados e o registro de revisões rodam pelo terminal.

## Abrir neste computador

Na raiz de `space-painted-3d`, execute `npm run dev` e abra [o estúdio local](http://127.0.0.1:5194/). Use Ctrl+C para encerrar. Os exemplos já incluem os dados gerados. Não é preciso executar Python para navegar.

## Áreas do estúdio

- **Showcase** permite alternar Luna e Sora, escolher visual, cores e câmera. Arraste para girar e use a roda para aproximar. Capturar baixa o quadro em PNG.
- **Engine** edita a altura e expressões das bases existentes. Ative Esqueleto na Luna para inspecionar pesos e ajustar a rotação Z de uma junta. Salvar visual grava um conjunto por personagem no navegador. Recuperar reaplica os ajustes.
- **Animação** oferece a pose de repouso, quatro ações procedurais e seis clipes da Universal Animation Library da Quaternius (CC0 1.0). Selecione Soco para alternar o lado e ajustar o alcance e o calcanhar. A Luna também tem pronação e saco de treino. A barra inferior permite pausar, escolher o instante e variar a velocidade. Pixel art reduz a resolução e amostra 16 poses por ciclo.

Mantenha novos controles, personagens e clipes em módulos do [estúdio](experiments/studio/), integrados à cena da raiz. Reserve os estudos separados para dados, geradores e provas de revisão. Registre novos recursos estáticos em `scripts/build.mjs`.

### Jaqueta da Luna

Abra [Animação → Jaqueta · Zíper](http://127.0.0.1:5194/#ziper) ou use o atalho no Showcase. A mão esquerda firma a barra e a direita pinça o puxador. O ciclo dura sete segundos. Clique em Pegar, Abrir, Pausa ou Fechar para parar em uma fase. Selecione Mãos para examinar o contato e use a barra de reprodução para retomar.

A roupa acompanha os alvos do rig por deformação procedural. O modo controla as juntas e suspende as correções manuais de pose enquanto ativo. O BVH contém os movimentos do esqueleto. A jaqueta e o cursor ficam na cena do estúdio.

- [Vídeo](experiments/studio/provas/ziper.mp4) e [20 quadros](experiments/studio/provas/ziper.jpg)
- `node scripts/test-zip.mjs` verifica os alvos de contato, a continuidade e o fechamento do ciclo.
- Com Vite em execução na porta 5195, `node scripts/capture-zip.mjs` grava a prévia. Use `--sheet` para gerar só o painel ou `--url http://127.0.0.1:5194` se o servidor de desenvolvimento estiver na porta padrão.

### Movimento e Blender

A Luna usa 58 juntas. A Sora conserva 16 juntas, com adaptação das rotações e uma forma de flexão para as mãos. Os visuais usam camadas e pigmentos da superfície, sem simulação de tecido. Os clipes externos compensam a altura dos pés, com possível deslizamento horizontal. Para recriar os clipes com a biblioteca local, execute `node experiments/studio/gerar-clipes.mjs`.

Na Luna, use **Animação → Exportar movimento · BVH**. Importe no Blender com escala 1, frente −Z, cima Y e 30 fps. O arquivo contém o esqueleto e um ciclo no tempo original com os ajustes de pose. A altura de exibição, a pintura, a expressão facial, o saco e os efeitos de reprodução permanecem no estúdio. Para aplicar o movimento em outro rig, é necessário mapear as juntas.

## Instalar em outra máquina

Use Node.js 22.12+ ou 24+, npm, Python 3.11+ e Bash em Linux. A reprodução de Sora também usa GNU coreutils. As imagens e módulos necessários estão nesta pasta.

```bash
npm ci
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
npm run dev
```

## Produzir e conferir

- [Manual de produção](experiments/README.md) com a sequência de nove etapas, as receitas e a retomada de cada personagem.
- [Regras de geometria](docs/00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md) e [reprodução da Sora](docs/18_PIPELINE_SORA_MANEQUIM_V1.md).
- `npm run personagem -- --help` lista os comandos. Um personagem novo exige medir a anatomia e adaptar o gerador escolhido.
- `npm test` testa o registro, audita os fontes e reconstrói os três exemplos para comparação sem sobrescrever os originais.
- `npm run build && npm run test:studio` testa as matrizes e os controles no Chromium em desktop e celular.
- `npm run test:gallery` compila, abre uma prévia local temporária e captura os visualizadores do acervo. Use Chromium em /usr/bin/chromium ou defina CHROMIUM para esse teste.
- `npm run build` cria a galeria estática em dist. `npm run preview` serve a versão compilada na mesma porta do servidor de desenvolvimento. Use um servidor por vez.

## Antes de publicar

O projeto está marcado como privado no npm. O diretório dist inclui folhas de referência que os visualizadores usam em tempo de execução. A publicação da galeria exporia essas imagens. Revise as permissões de redistribuição de imagens, personagens, fontes e demais recursos, defina a licença do projeto e confira os arquivos de distribuição antes de publicar. A galeria usa caminhos a partir da raiz do domínio.

## Pintura mecânica

A [oficina](experiments/mechas/README.md) aplica o método aos robôs Industrial e Atlas. Veja o [painel de 12 vistas](experiments/mechas/painel.jpg) ou abra [a versão portátil](experiments/mechas/oficina.html).
