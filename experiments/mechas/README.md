# Oficina mecânica · Pintura Espacial 3D

Abra [oficina.html](oficina.html) diretamente em um navegador com WebGL 2 ou acesse [a oficina](http://127.0.0.1:5194/experiments/mechas/) com o servidor ativo. A densidade controla a quantidade de pontos exibidos e exportados. Use 100% para salvar a nuvem inteira em PLY binário com RGB.

## Guia das duas vistas

As folhas foram vistas na conversa e os marcos transcritos à mão. Os arquivos das imagens não estavam no projeto. A pintura usa uma paleta aproximada, oclusão, iluminação fixa e grão. As articulações usam pivôs medidos na guia. O lado de trás e as superfícies encobertas são interpretações.

| Estudo | X frontal | Z de perfil | Piso Y | Peças | Depósitos |
|---|---|---|---|---|---|
| Industrial | coluna − 600 | 1580 − coluna | 1020 | 287 | 1.389.999 |
| Atlas | coluna − 561 | coluna − 1710 | 1053 | 464 | 1.246.978 |

Escala de exibição adotada de 2 mm por pixel. O gerador inverte Y em torno do piso. Os planos de cada peça vêm das guias em industrial.py, atlas_top.py e atlas_legs.py. O pincel percorre os planos em faixas paralelas. Catorze mapas de profundidade estimam a exposição e descartam depósitos internos. O registro de dez bytes segue Maya, com três coordenadas int16 em 1/16 de pixel, RGB e espaçamento em centésimos de pixel. A ordem pseudoaleatória fixa permite baixar a densidade sem apagar peças inteiras. O visualizador desenha apenas pontos.

## Reproduzir na raiz do projeto

1. Confira as referências, o perfil e os eixos. Rode `npm run verify`.
2. Para regenerar os dois binários depois de editar as peças, execute `OPENBLAS_NUM_THREADS=1 python3 -B experiments/mechas/deposit.py`. Para conferir os binários atuais sem sobrescrever, execute `npm run personagem -- verificar mechas`.
3. Execute `npm run test:mechas` e confira as 12 capturas na pasta temporária impressa. Compare com o [painel](painel.jpg). O teste também verifica a estrutura e a contagem dos dois PLY a 7%.
4. Regere a cópia portátil com `node scripts/mechas-offline.mjs` e teste com `node scripts/test-mechas.mjs --offline`. A galeria servida carrega os binários sob demanda e dispensa essa cópia.

Para outro objeto, use a rota mechas no controlador com as imagens locais. Interprete as etapas humanas pelo equivalente mecânico. Em rosto confira visor e sensores. Em extremos confira garras e apoios. Em camadas confira blindagem e juntas. Em movimento teste o apoio e as juntas em repouso e nos extremos da rotação.

## Space Painted Rig

Abra [a oficina portátil](oficina.html) e selecione **Marcha** ou **Inspeção**. A marcha é no lugar. Pause ou arraste o ciclo para conferir a pose. **Molde** exibe as juntas sobre a nuvem.

1. Entre em **Ajustar** e clique em uma junta ou use a lista. O azul indica a influência direta sobre a pintura. As peças filhas acompanham a transformação.
2. Ajuste um ou mais ângulos e clique em **Marcar A**. Modifique os ângulos e clique em **Marcar B**. Use **Animar A ↔ B** para interpolar as duas poses. **Editar pose** recupera a posição do ciclo.
3. O padrão rígido preserva cada peça. **Flexível** mistura a matriz da junta com a do pai usando distância ao pivô. É uma demonstração para material maleável e pode distorcer placas de metal.
4. **Repouso** restaura a pintura. As marcações A e B ficam em memória até trocar de modelo ou recarregar. **Baixar pose PLY** salva as posições e as cores originais dos pontos da pose exibida, sem as linhas do molde ou a animação.

O [gerador](deposit.py) registra a região de cada peça antes da amostragem. O arquivo .rig contém um byte por ponto, na mesma ordem do .bin. Regenere e distribua os dois juntos. O [módulo compartilhado](../pipeline/point-rig.js) calcula os pesos no repouso com raio de 13,4 cm e aplica as matrizes na GPU. A exportação usa a mesma mistura na CPU. [rig.js](rig.js) define os pivôs, hierarquia e limites dos robôs. São 15 posições de controle no Atlas e 13 ativas no Industrial, que tem as pernas rígidas. O ajuste manual não resolve colisões entre peças.

Execute `npm run test:rig` para verificar os dados completos, gerar o HTML portátil e testar a edição e os downloads em Chromium offline. Veja o [painel das poses](rig.jpg).
