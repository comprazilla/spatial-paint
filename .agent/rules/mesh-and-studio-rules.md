---
trigger: always_on
---

# Regras Permanentes do Projeto (Female Base Studio V2)

## PASSO 1 OBRIGATÓRIO (ANTES DE ESCREVER QUALQUER CÓDIGO DE PERSONAGEM)

1. **CARREGAR E EXECUTAR `node scripts/verify-no-burla.mjs` ANTES DE ESCREVER QUALQUER LINHA DE GEOMETRIA.**
2. **TRAVA PÓS-CONSTRUÇÃO OBRIGATÓRIA (NUNCA MOSTRAR VIOLAÇÃO AO USUÁRIO):**
   - Rodar `node scripts/verify-no-burla.mjs` (que agora varre **automaticamente** todos os arquivos novos em `src/engine/` e `*Stage.tsx` / `*Viewport.tsx` e bloqueia tanto por nome quanto por **detecção estrutural**).
   - Se o verificador acusar erro **OU** se o wireframe gerado mostrar tubos retos, anéis empilhados (`sin`/`cos` em fileiras verticais), cabeça em grade polar UV-Sphere, balão inflado de recorte 2D ou mechas espetadas primitivas: **ABORTAR E DESCARTAR IMEDIATAMENTE. NUNCA entregar nem mostrar esse resultado ao usuário.**

## Documentação Obrigatória
Leia e siga integralmente `/AGENTS.md` e os manuais em `/docs/` antes de editar código:
1. `/docs/01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md`
2. `/docs/05_MALHA_GERADA_E_PROIBICAO_DE_BURLA.md`
3. `/docs/07_PERSONAGEM_ANIME_CASUAL_3D_COMO_FAZER.md`
4. `/docs/08_11A_VIOLACAO_MAYA_PROCEDURAL_360_PROIBIDO.md`
5. `/docs/09_MAYA_V1_PROCEDURAL_PROCESSO_3D.md`

## Resumo Inegociável
- **PROIBIDO** empilhar anéis/círculos/elipses trigonométricos (`2*PI` + `sin`/`cos` em grade linha-a-linha, com qualquer nome de função) para pernas, braços, tronco, pescoço, cabeça, saias ou mangas.
- **PROIBIDO** construir cabeça ou corpo com grade polar UV-Sphere (`phi`/`theta`), esferas/bolas, cilindros, cones ou recortes 2D inflados como balão (`sqrt(1 - u*u)`).
- **OBRIGATÓRIO** construir personagens novos seguindo o pipeline aprovado (silhueta/pintura contínua -> triangulação isotrópica Delaunay/curvas sem T-junctions -> escultura 3D orgânica), validando a trava anti-burla antes e depois.
