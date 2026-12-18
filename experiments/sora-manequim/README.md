# Sora · teste do manequim

[Sora finalizada · Visualizador, roupa, cabelo e GLB animado](../sora-final/README.md)

[Pipeline técnico V1, reprodução isolada e critérios de aceitação](../../docs/18_PIPELINE_SORA_MANEQUIM_V1.md)

Na raiz do Studio, execute `bash scripts/verificar-sora-manequim-v1.sh` para regenerar em pasta temporária e testar rosto e movimento.

Abra /experiments/sora-manequim/index.html. A referência é a folha sora_datasheet_3views_1797003051879.jpg limitada às primeiras 800 colunas. As medidas das duas primeiras figuras guiam as curvas de deposit.py. A frente define a largura e o pigmento dos olhos, sobrancelhas, nariz e boca. A profundidade segue os marcos do perfil medidos manualmente. As costas e as superfícies ocultas são aproximações.

Execute `python3 deposit.py` com NumPy, SciPy e OpenCV. O binário contém XYZ em unidades de 1/32 de pixel, RGB e espaçamento. O visualizador usa altura de 1,68 m por convenção e adapta o pincel de mãos e pés da Maya. Os braços giram nos ombros para inspeção. Use Ocultar braços para ver o tronco de perfil. As peças se sobrepõem e não estão soldadas. 

## Modelagem facial

Acesse index.html#rosto. O gerador usa marcos da folha para o perfil nasal, a órbita, as maçãs do rosto e a orelha. Em face.js, superfícies trianguladas seguem a profundidade da nuvem original. As margens das pálpebras acompanham o piscar. As cores das íris mudam de posição sobre a superfície ocular. Os lábios se afastam para expor o interior da boca. A expressão não desloca a mandíbula. O botão Animar fala demonstra as deformações sem áudio ou sincronização fonética.

Execute `node test-face.mjs` após gerar os depósitos. O teste verifica os índices, 32 poses, a abertura central dos olhos e da boca e o retorno à expressão neutra.

## Referência ampliada do rosto

A folha sora_hair_headsheet_3views_1797003054452.jpg complementa as medidas do manequim. O eixo frontal da nova folha é X 256,5. O intervalo da linha média ao centro da íris mede 68,3 pixels e corresponde a 19,85 na guia do manequim. O lado direito da imagem mostra a pálpebra inteira. Seus marcos definem os dois olhos, preservando a mesma direção para os reflexos. deposit.py grava em iris.bin os pigmentos dentro da íris visível. face.js interpola essas cores em coordenadas locais do olho, sem amostrar cabelo. A boca em repouso segue a curva do sorriso da folha ampliada. A testa e o queixo em V seguem a guia sem cabelo.

[Gerador de manequins V1 — criar e reutilizar proporções](../gerador-v1/README.md)
