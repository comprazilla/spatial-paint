# Gerador de manequins V1

Cada criação entra em um catálogo local. Selecione o personagem com as proporções mais próximas, envie uma folha ou ajuste apenas as diferenças. A Sora é a referência de 100%. Atlas demonstra uma receita com tórax mais largo e cabeça menor. A base original fica em [sora-manequim](../sora-manequim/README.md).

## Abrir o gerador

Na pasta `studio latest`, com as [dependências da Sora](../../docs/18_PIPELINE_SORA_MANEQUIM_V1.md) instaladas, execute

```bash
node experiments/gerador-v1/studio.mjs
```

Abra [o Studio local](http://127.0.0.1:5193/experiments/gerador-v1/). O Vite comum permite visualizar os arquivos existentes. O comando acima também ativa o formulário e o processamento Python local. Encerre com Ctrl+C.

1. Selecione Sora, Atlas ou outra base já criada. Clique em **Criar personagem** e use um nome novo que comece com uma letra.
2. Para medir automaticamente, envie um PNG, JPEG ou WebP de até 11 MB e 24 megapixels. Use fundo claro uniforme, margens livres e duas figuras inteiras separadas. Coloque a frente em A à esquerda e o perfil à direita. Cada figura deve ocupar pelo menos 52% da altura da folha e ter pelo menos 160 px de altura. Evite grades, cabelo e roupas volumosas. Uma terceira vista é ignorada.
3. Para herdar tudo, deixe a folha vazia. Em **Ajustar proporções**, altere só as regiões necessárias. Os valores são absolutos em relação à Sora. Digitar 110 significa 110% da Sora mesmo se a base escolhida for Atlas.
4. Clique em **Gerar e abrir**. Leia **Revisar** se houver limites ou oclusões. Verifique frente, perfil sem braços, três quartos, mãos e pés. Teste fala, marcha e assento. Para polir, crie uma variação da nova base com outro nome, sem folha, e modifique os campos desejados.

## Como as decisões são tomadas

A precedência é ajuste digitado, medida da folha, valor da base, padrão Sora. Em `capture.py`, os contornos são recortados por vista e normalizados para 708 px de altura. Medianas de faixas horizontais medem cabeça, tórax, cintura, quadril, coxa, panturrilha e braço. A razão entre a medida nova e a correspondente da folha da Sora define cada fator. A profundidade do braço da Sora está oculta. O gerador mantém a relação entre profundidade e largura do braço da base quando falta esse dado.

Em `generate.py`, a nuvem procedural da V1 fornece os planos de superfície, as costas e o relevo. O ajuste de X e Z usa campos independentes interpolados por PCHIP. O encaixe da pelve compartilha o campo do tronco. Os braços são ajustados em torno de seus eixos e o efeito termina antes dos pulsos e tornozelos. A cabeça e as orelhas recebem as escalas no visualizador após a construção facial para manter os olhos e a boca registrados. Leve sempre o perfil junto com os binários.

| Região | Intervalo de largura e profundidade |
|---|---|
| Cabeça | 88–112% |
| Quadril | 92–110% |
| Coxa | 91–110% |
| Outras | 82–118% |

Esses limites são escolhas conservadoras para o rig fixo. Revise o contato da palma com a coxa e a continuidade dos ombros quando combinar extremos. Os avisos indicam medidas limitadas ou ausentes. Um contorno legível ainda pode incluir cabelo, roupa ou sobreposição.

## Receita para outro modelo

Trabalhe em `studio latest/experiments/gerador-v1`. Use um identificador novo por execução. Os comandos abaixo são exemplos independentes.

```bash
python3 generate.py heroi-01 --name "Herói 01" --sheet /caminho/folha.png
python3 generate.py heroi-02 --base atlas --recipe atlas.json
python3 generate.py heroi-03 --base sora
python3 generate.py heroi-04 --recipe personagens/atlas/recipe.json
```

Para alterar só a cintura, use uma receita parcial como `{"width":{"waist":1.05},"depth":{"waist":0.98}}`. As chaves disponíveis são `head`, `chest`, `waist`, `hip`, `thigh`, `calf` e `arm`. Na CLI os valores são fatores. Sem argumentos além do id, o gerador mede a folha da Sora. Para reconstruir um perfil sem depender da folha, use o arquivo recipe.json completo.

- `catalog.json` lista as identidades disponíveis.
- `personagens/<id>/profile.json` registra a base, medidas disponíveis, limites aplicados, hash da folha e avisos.
- `recipe.json` guarda os 14 fatores finais reutilizáveis. A biblioteca cresce por herança explícita. Não há treinamento automático.
- `pigment.bin`, `groups.json` e `iris.bin` alimentam o visualizador. Cada perfil ocupa cerca de 8,4 MB. O servidor remove a imagem temporária após processá-la. Guarde as folhas originais à parte.
- A pintura interativa do visualizador não é gravada na receita. O PLY exporta pontos da pose.

## Testes

```bash
python3 test_generator.py
node test-motion.mjs atlas
node test-motion.mjs sora
(cd ../.. && node scripts/verify-no-burla.mjs)
```

A regressão em diretório temporário confere os arquivos da Sora byte a byte, herança, reprodução por receita, ajuste independente da profundidade com medidas simuladas e entradas inválidas. Para qualquer nova identidade, rode `node test-motion.mjs ID`. Se o contato falhar, revise quadril, coxa e braço antes de aprovar.

## Alcance atual

Este protótipo varia o manequim da Sora. A altura de 1,68 m, os comprimentos dos ossos, o rosto de origem, as cores, as mãos e os pés continuam compartilhados. O perfil fornece espessuras regionais. Curvatura da coluna, assimetria e projeções locais ainda vêm da V1. Uma folha de cabeça, cabelo, calçados ou roupa isolada requer um módulo próprio. O ensaio atual usou a referência da Sora e uma variação por receita. A fidelidade com outras anatomias ainda precisa ser avaliada.

[Gerador V2 · Eliana e peças de roupa substituíveis](../gerador-v2/README.md)
