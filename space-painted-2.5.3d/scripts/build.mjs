import { build } from 'esbuild'
import { cp, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'

// Somente a galeria e os recursos consumidos pelos visualizadores.
const studies = ['maya-pigment','maya-pigment-rig','maya-identidade','sora-manequim','sora-final','masculino','mechas']
const files = [
  'experiments/sora-final/exports/sora.glb',
  ...['studio.css','Luna.jpg','Sora.jpg','luna.bin'].map(f=>'experiments/studio/'+f),
  'experiments/luna-impacto/index.html','experiments/luna-impacto/impacto.mp4',
  'experiments/luna-movimento/index.html','experiments/luna-movimento/caminhada.mp4',
  'experiments/luna-leve/index.html','experiments/luna-leve/webgl.json',
  ...['eco','medio','alto','detalhe','original'].flatMap(id=>[...['corpo','rosto','mao'].map(view=>'experiments/luna-leve/'+id+'-'+view+'.png'),...(id==='original'?[]:['experiments/luna-leve/'+id+'.html'])]),
  'experiments/luna/index.html','experiments/luna/anatomia.jpg','experiments/luna/rosto.jpg','experiments/luna/pecas.jpg','experiments/luna/extremos.jpg','experiments/luna/painel.jpg',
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
  entryPoints:['experiments/studio/app.js',...studies.filter(id=>id!=='masculino').map(id=>'experiments/'+id+'/viewer.js')],
  loader:{'.glsl':'text'},
  outbase:'.',outdir:'dist',format:'esm',splitting:true,bundle:true,minify:true
})
