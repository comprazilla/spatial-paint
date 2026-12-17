import { build } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

// Somente a galeria e os recursos consumidos pelos visualizadores.
const studies = ['maya-pigment','maya-pigment-rig','maya-identidade','sora-manequim','sora-final','masculino','mechas']
const files = [
  'index.html',
  'experiments/mechas/industrial.rig','experiments/mechas/atlas.rig',
  'experiments/mechas/industrial.bin','experiments/mechas/atlas.bin',
  'experiments/mechas/dupla.jpg','experiments/mechas/painel.jpg',
  'experiments/maya-identidade/comparacao.jpg',
  'experiments/maya-pigment/pigment.bin',
  'experiments/maya-pigment-rig/groups.json',
  'experiments/sora-manequim/groups.json',
  'experiments/sora-manequim/pigment.bin',
  'experiments/sora-manequim/iris.bin',
  'experiments/sora-final/rails.json',
  'experiments/sora-final/sora.jpg',
  'experiments/masculino/painel.jpg',
  'experiments/assets/masculino.webp',
  'experiments/assets/masc folha 2',
  'src/assets/images/sora_datasheet_3views_1797003051879.jpg',
  'src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg',
  ...studies.map(id => 'experiments/'+id+'/index.html')
]
for (const path of files) {
  await mkdir(dirname('dist/'+path), {recursive:true})
  await cp(path,'dist/'+path)
}
await cp('node_modules/three/LICENSE','dist/THREE-LICENSE.txt')
await build({
  entryPoints:studies.filter(id=>id!=='masculino').map(id=>'experiments/'+id+'/viewer.js'),
  outbase:'.',outdir:'dist',format:'esm',splitting:true,bundle:true,minify:true
})
