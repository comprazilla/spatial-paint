#!/usr/bin/env bash
# Reproduz os dados sem substituir resultados publicados.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${1:-}" in
  sora) exec bash scripts/verificar-sora-manequim-v1.sh ;;
  maya|masculino|mechas) ;;
  *) echo 'Uso: bash experiments/pipeline/verificar-personagem.sh maya|sora|masculino|mechas' >&2; exit 2 ;;
esac
node scripts/verify-no-burla.mjs
tmp=$(mktemp -d "$PWD/.personagem.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if [[ $1 == mechas ]]; then
  OPENBLAS_NUM_THREADS=1 python3 -B experiments/mechas/deposit.py --out "$tmp"
  for id in industrial atlas; do
    for ext in bin rig; do cmp "$tmp/$id.$ext" "experiments/mechas/$id.$ext"; done
  done
elif [[ $1 == maya ]]; then
  sheet=src/assets/images/maya_v2_sheet1_mannequin_vertical.png
  mkdir -p "$tmp/src/assets/images" "$tmp/experiments"/{maya-pigment,maya-pigment-rig}
  cp "$sheet" "$tmp/$sheet"
  cp experiments/maya-pigment/deposit.py "$tmp/experiments/maya-pigment/"
  cp experiments/maya-pigment-rig/classify.py "$tmp/experiments/maya-pigment-rig/"
  (cd "$tmp/experiments/maya-pigment" && python3 deposit.py)
  (cd "$tmp/experiments/maya-pigment-rig" && python3 classify.py)
  for f in experiments/{maya-pigment/pigment.bin,maya-pigment-rig/groups.json}; do
    cmp "$tmp/$f" "$f"
  done
  (cd experiments/maya-identidade
   node check.mjs
   node test-details.mjs
   node test-motion.mjs)
else
  python3 experiments/masculino/gerar.py --corpo --saida "$tmp/corpo.html"
  python3 experiments/masculino/gerar.py --saida "$tmp/index.html"
  cmp "$tmp/index.html" experiments/masculino/index.html
fi
node scripts/verify-no-burla.mjs
echo "$1 reproduzido. Falta a inspeção visual no navegador."
