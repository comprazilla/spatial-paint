#!/usr/bin/env bash
# Reconstrução isolada. A pasta temporária herda o package.json e node_modules do Studio.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/verify-no-burla.mjs
tmp=$(mktemp -d "$PWD/.sora-v1.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
src=experiments/sora-manequim
mkdir -p "$tmp/$src" "$tmp/src/assets/images"
cp src/assets/images/sora_{datasheet_3views_1797003051879,hair_headsheet_3views_1797003054452}.jpg "$tmp/src/assets/images/"
cp "$src"/{deposit.py,body.js,face.js,test-face.mjs,test-motion.mjs} "$tmp/$src/"
for mod in maya-identidade maya-pigment-rig; do
  mkdir "$tmp/experiments/$mod"
  cp "experiments/$mod/"*.js "$tmp/experiments/$mod/"
done
cp experiments/maya-identidade/verify-motion.mjs "$tmp/experiments/maya-identidade/"
(
  cd "$tmp/$src"
  python3 deposit.py
  sha256sum -c <<'HASH'
59285c87b1db4fc648b6d91a343ebb014d7416d272545f04951f2fe5d2dee1e9  pigment.bin
9c2c352464b6913afa1259b9fea89c625e3182b064ba9c24ace3900a819398fe  iris.bin
d4c455fe417bcdf0989c99cbb2c7df867f8c331871f969b89470d6826038ee22  groups.json
HASH
  node test-face.mjs
  node test-motion.mjs
)
for file in pigment.bin iris.bin groups.json; do
  cmp "$tmp/$src/$file" "$src/$file"
done
node scripts/verify-no-burla.mjs
echo 'Sora Manequim V1 reproduzida. Confira as vistas no navegador.'
