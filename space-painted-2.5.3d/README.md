# Space Painted 3D

Estúdio local para criar personagens por **Pintura Espacial 3D**. A galeria reúne sete visualizadores de Maya, Sora, Masculino e dois robôs. A preparação das referências, a geração dos dados e o registro de revisões rodam pelo terminal.

## Abrir neste computador

Na raiz de `space-painted-3d`, execute `npm run dev` e abra [a galeria local](http://127.0.0.1:5194/). Use Ctrl+C para encerrar. Os exemplos já incluem os dados gerados. Não é preciso executar Python para navegar.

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
- `npm run test:gallery` compila, abre uma prévia local temporária e captura os sete visualizadores. Use Chromium em /usr/bin/chromium ou defina CHROMIUM para esse teste.
- `npm run build` cria a galeria estática em dist. `npm run preview` serve a versão compilada na mesma porta do servidor de desenvolvimento. Use um servidor por vez.

## Antes de publicar

O projeto está marcado como privado no npm. O diretório dist inclui folhas de referência que os visualizadores usam em tempo de execução. A publicação da galeria exporia essas imagens. Revise as permissões de redistribuição de imagens, personagens, fontes e demais recursos, defina a licença do projeto e confira os arquivos de distribuição antes de publicar. A galeria usa caminhos a partir da raiz do domínio.

## Pintura mecânica

A [oficina](experiments/mechas/README.md) aplica o método aos robôs Industrial e Atlas. Veja o [painel de 12 vistas](experiments/mechas/painel.jpg) ou abra [a versão portátil](experiments/mechas/oficina.html).
