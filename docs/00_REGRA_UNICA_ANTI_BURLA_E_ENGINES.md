# Space Painted 3D · Regras de geometria e pintura

Leia estas regras antes de criar ou modificar personagens, roupa, cabelo ou rig. Consulte o [manual de produção](../experiments/README.md) para executar o processo completo.

## Construção e auditoria

1. **Verificador Obrigatório Antes e Depois:** Executar `node scripts/verify-no-burla.mjs` antes e depois de qualquer edição geométrica. Se falhar, **descartar imediatamente e nunca exibir ao usuário**.
2. **100% 3D Procedural Real em 360° no Three.js:**
   - **PROIBIDO** usar primitivas prontas (`SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`).
   - **PROIBIDO** empilhar anéis/tubos trigonométricos (`2 * PI` + `sin`/`cos` em grade), fazer grade polar UV-Sphere (`phi`/`theta`), ou colar bolas/esferas em cabeça, ombro, cotovelo, joelho, dedos ou cabelo.
   - **PROIBIDO** recortar imagem 2D e inflar como almofada/balão (`sqrt(1 - u*u)` / *visual hull* / cartão 2.5D / *billboard*). Imagem é **apenas referência**, nunca a malha final.
   - **PROIBIDO** puxar ou deformar escondido a malha pronta (`1650v` / `1100v` / `650v`) dentro de motores procedurais do zero.
3. **Topologia Limpa de Indústria:** Polígonos eficientes triangulados ao longo das curvas anatômicas (amplos em áreas lisas, densos apenas em curvas de detalhe e articulações), **100% manifold** e **zero T-junctions**.

## Inspeção

- Confirme a forma em frente, perfil, costas e três quartos. Registre quais áreas foram estimadas. Projete os pigmentos em repouso para que acompanhem o movimento.
- Para nuvens de pontos confira densidade, continuidade e regiões sem cobertura. Em malhas confira as bordas e a orientação das faces. Registre junções por sobreposição e peças abertas. Não declare uma malha fechada sem verificar.
- Preserve os formatos de cada estudo. A Sora usa módulos da Maya. Alterações nesses módulos pedem testes das duas personagens. A receita de duas folhas tem leitor e rig próprios.
- O verificador faz análise estática. Complete a revisão com testes de movimento, comparação visual e reabertura do formato entregue.
