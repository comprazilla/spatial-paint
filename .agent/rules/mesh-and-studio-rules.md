---
trigger: always_on
---

# Regras Permanentes do Projeto (Female Base Studio V2)

Leia e siga integralmente `/AGENTS.md` e os 4 manuais em `/docs/` antes de editar código:

1. `/docs/01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md`
2. `/docs/02_HYBRID_RENDERING_AND_HAIR_2D_SKILL.md`
3. `/docs/03_UI_HONEYCOMB_AND_ISOLATION_SPEC.md`
4. `/docs/04_GAMEPLAN_E_PROXIMOS_PASSOS.md`

## Resumo Inegociável
- **Base mínima de qualidade da malha**: o pipeline atual (`refineHandRegion` / `buildSelectiveSuaveCC` em `src/engine/handRig.ts`) é o padrão mínimo.
- **PROIBIDO** repetir só tubos/cilindros ou usar esferas/bolas como atalho geométrico.
- **OBRIGATÓRIO** analisar o encaixe topológico de polígonos (malha manifold sem T-junctions, costura `X=0`, retopologia híbrida Quads + Triângulos na face/dígitos, raycast Möller–Trumbore + cavidade para encaixes como unhas, binding baricêntrico para roupas).
- **Cabelo 2D**: usar exclusivamente `StudioHair2D` em `#hairBackCanvas` + `#overlay2dCanvas` (nunca malha 3D de capacete/peruca), seguindo o plano pendente em `/docs/04_GAMEPLAN_E_PROXIMOS_PASSOS.md`.
