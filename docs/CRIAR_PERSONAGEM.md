# Criar uma personagem e colocá-la no Studio

Trabalhe na raiz de `space-painted-3d`. Siga o [manual de revisão](../experiments/README.md) e as [regras de geometria](00_REGRA_UNICA_ANTI_BURLA_E_ENGINES.md). Consulte também [Esqueleto](ESQUELETO.md) e [Roteiro](ROTEIRO.md).

## 1. Escolher a receita e registrar as referências

| Rota | Ponto de partida |
|---|---|
| `maya` | Pintura por pontos e identidade facial. Para uma personagem articulada como Luna, estude também [Luna](../experiments/luna/README.md). |
| `sora` | Manequim, vestuário e GLB com esqueleto. |
| `masculino` | Duas folhas, HTML autônomo e GLB com três ações. A receita pode ser adaptada a outras proporções. |
| `mechas` | [Oficina de robôs](../experiments/mechas/README.md). |

Para retomar, procure `experiments/*/pipeline.json`, rode `npm run personagem -- status luna` substituindo o ID e abra a última prova. Para começar, guarde as folhas em `experiments/assets/`. O exemplo pressupõe um ID inédito `iris` e duas imagens fornecidas por você.

```bash
npm run verify
npm run personagem -- iniciar iris maya experiments/assets/iris-frente.webp experiments/assets/iris-perfil.webp
npm run personagem -- status iris
```

O controlador registra as folhas e orienta a revisão. A geração e a integração ao Studio são etapas manuais. Adapte uma cópia dos módulos da receita em `experiments/iris/`. Preserve as fontes e as provas dos estudos existentes.

## 2. Medir e construir

Marque em cada folha o centro, a coroa sem cabelo, a sola e os centros das articulações. Confira frente e perfil na mesma pose. Registre as medidas em pixels, a altura em metros e quais vistas ou profundidades foram estimadas. Para cada vista, calcule `s = altura / (sola − coroa)`. Use `X = (u − centro) × s`, `Y = (sola − v) × s` e, no perfil com nariz à esquerda, `Z = (origemPerfil − u) × s`. Inverta Z se o nariz aponta à direita. Aplique a mesma transformação aos pivôs.

Siga a ordem do controlador. Confira primeiro a silhueta sem roupa em frente, perfil, costas e três quartos. Depois revise rosto, mãos e pés, pintura em repouso, camadas e movimento. Salve a prova de cada etapa antes de registrá-la. Use o comando abaixo depois de criar e inspecionar o mapa, ajustando a nota ao que foi observado.

```bash
npm run personagem -- concluir iris referencias "Frente e perfil conferidos, costas estimadas" experiments/iris/mapa.png
npm run personagem -- status iris
```

Se mudar uma medida já aprovada, use `npm run personagem -- voltar iris marcos` e refaça as revisões afetadas. Rode `npm run verify` antes e depois de alterar geometria.

## 3. Preparar o arquivo para o Studio

**Pontos como Luna.** O nome em disco é [luna.bin](../experiments/studio/luna.bin), em minúsculas. É o conteúdo Base64 decodificado do bloco de dados de `luna-leve/detalhe.html`, ainda comprimido com gzip. O original de Luna tem 14 bytes por ponto. O [redutor](../experiments/luna-leve/reduzir.py) acrescenta o diâmetro. Adapte os caminhos, as regiões e as densidades na cópia do redutor. Para gravar a variante diretamente, use `(out.parent / 'iris.bin').write_bytes(base64.b64decode(data))` após definir `out` no perfil `detalhe`, dentro da pasta da variante.

Após descompressão, os registros são consecutivos, sem cabeçalho. Os deslocamentos começam em zero.

| Bytes | Conteúdo |
|---|---|
| 0–5 | X, Y, Z em três inteiros assinados de 16 bits, little-endian, em 1/16 de pixel da guia |
| 6 | Região corporal, 0 a 16 na Luna |
| 7–9 | RGB sRGB usado no Studio |
| 10–12 | Segundo RGB preservado no arquivo |
| 13 | Etiqueta da superfície |
| 14 | Diâmetro em 1/16 de pixel |

Cada campo após XYZ usa bytes sem sinal. Confira o pacote de referência sem alterar arquivos.

```bash
python3 - <<'PY'
import gzip
from pathlib import Path
raw = gzip.decompress(Path('experiments/studio/luna.bin').read_bytes())
assert len(raw) == 312896 * 15 and max(raw[6::15]) <= 16
print(len(raw) // 15, 'pontos')
PY
```

Adapte [luna.js](../experiments/studio/luna.js) para a nova URL, contagem esperada, escala, pesos, etiquetas, cortes de cabelo e expressões. A escala `1.68/856`, o centro 249 e a sola 890 pertencem à Luna. As regiões gravadas no arquivo não enumeram todos os controles do esqueleto.

**Malha GLB como Sora.** Adapte [sora.js](../experiments/studio/sora.js). Confira a ordem dos ossos, o mapeamento `source`, a pose de repouso, as peças e o fechamento da mão. Um GLB arbitrário exige adaptação ao rig compartilhado.

## 4. Integrar e conferir

1. Em [stage.js](../experiments/studio/stage.js), importe o carregador da variante e substitua a escolha binária Luna/Sora por uma tabela por nome. O carregador recebe o rig e entrega ao menos `object` e `update`. Confira os pivôs em [rig.js](../experiments/studio/rig.js) antes de compartilhar o mesmo rig com outra anatomia.
2. Em [app.js](../experiments/studio/app.js), acrescente a opção em Showcase, a miniatura e a numeração. Revise as condições específicas de Luna e Sora. Habilite apenas recursos testados na variante, sobretudo jaqueta, saco e exportação BVH.
3. Em [build.mjs](../scripts/build.mjs), inclua a miniatura e o binário ou GLB na lista `files`, respeitando os caminhos usados pelo carregador. A galeria em `index.html` é independente do seletor.
4. Rode `npm run dev` e abra http://127.0.0.1:5194/. Alterne entre personagens, gire a câmera e confira repouso, movimento, mãos, apoio dos pés e troca de roupa. Inclua a variante em [test-studio.mjs](../scripts/test-studio.mjs) e execute `npm run build && npm run test:studio`. O teste lê a compilação em `dist/`. Guarde capturas, medidas e arquivos reabertos antes de concluir a entrega.
