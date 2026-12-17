import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
const dir='experiments/mechas/'
const html=await readFile(dir+'index.html','utf8')
const {outputFiles}=await build({entryPoints:[dir+'viewer.js'],write:false,bundle:true,minify:true,format:'iife'})
const blocks=await Promise.all(['industrial','atlas'].flatMap(id=>['bin','rig'].map(async ext=>
  '<script type="application/octet-stream" id="'+ext+'-'+id+'">'+(await readFile(dir+id+'.'+ext)).toString('base64')+'</script>')))
const license=await readFile('node_modules/three/LICENSE','utf8')
await writeFile(dir+'oficina.html',html.replace('<a href="../../">← SPACE PAINTED 3D</a>','<small>SPACE PAINTED 3D</small>')
 .replace('<script type="module" src="./viewer.js"></script>',()=>blocks.join('')+'<!--'+license+'--><script>'+outputFiles[0].text+'</script>'))
