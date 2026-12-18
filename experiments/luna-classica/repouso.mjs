// Extrai somente geometria em repouso e cor. Reutiliza o fechamento estático dos dedos.
import * as T from 'three'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const html=readFileSync('../luna-leve/detalhe.html','utf8')
const b=gunzipSync(Buffer.from(html.match(/<script id="data"[^>]*>([^<]+)/)[1],'base64'))
const unit=1.68/856,n=b.length/15,xyz=new Float32Array(3*n),tags=new Uint8Array(n),ids=new Uint8Array(n)
for(let i=0;i<n;i++){
 for(let j=0;j<3;j++)xyz[i*3+j]=b.readInt16LE(i*15+2*j)*unit/16
 tags[i]=b[15*i+13];ids[i]=b[15*i+6]
}
const fingers=readFileSync('../luna-impacto/mao.js','utf8').split('let knuckle')[0]
const closeHand=Function('T','unit','xyz',fingers+'\nreturn fechar')(T,unit,xyz)
const rest=[]
for(let i=0;i<n;i++){
 const t=tags[i]
 if(t>=70&&t<100&&(t!==70||xyz[3*i+1]<40*unit))continue
 if(t>=41&&t<=45)closeHand(i,t)
 rest.push(xyz[i*3],-xyz[i*3+2],xyz[i*3+1],...b.subarray(15*i+7,15*i+10),ids[i],t)
}
mkdirSync('/tmp/luna-classica',{recursive:true})
writeFileSync('/tmp/luna-classica/rest.bin',new Float32Array(rest))
