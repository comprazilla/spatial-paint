// Execute node experiments/luna-leve/wasm.mjs. Sem desenho, rede ou cópias por quadro.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const bin='wasm-'+process.pid+'.wasm'
execFileSync('clang',['--target=wasm32','-O3','-nostdlib','-Wl,--no-entry','-Wl,--export=skin','-Wl,--export=__heap_base','-Wl,--strip-all','wasm.c','-o',bin])
const code=readFileSync(bin)
unlinkSync(bin)
const packed=readFileSync('../luna/index.html','utf8').split('type="application/octet-stream">')[1].split('<',1)[0]
const raw=gunzipSync(Buffer.from(packed,'base64'))
const sizes=[500,3000,50000,100000,300000], points=Buffer.alloc(7*sizes.at(-1))
for(let k=0;k<points.length/7;k++) {
 const index=Math.floor(k*raw.length/14/(points.length/7))
 raw.copy(points,7*k,14*index,14*index+7)
}
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']})
try {
 const page=await b.newPage()
 const report=await page.evaluate(async({sizes,code,points})=>{
   const decode=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0))
   const bytes=decode(code), data=new DataView(decode(points).buffer)
   const {instance:{exports:{skin,memory,__heap_base}}}=await WebAssembly.instantiate(bytes)
   const max=sizes.at(-1), start=+__heap_base
   memory.grow(Math.ceil((start+27*max+17*48)/65536))
   const xyz=new Float32Array(memory.buffer,start,max*3)
   const matrix=new Float32Array(memory.buffer,start+12*max,17*12)
   const out=new Float32Array(memory.buffer,start+12*max+17*48,max*3)
   const link=new Uint8Array(memory.buffer,start+24*max+17*48,max*3)
   const parents=[0,0,1,1,3,4,1,6,7,0,9,10,0,12,13,2,15]
   for(let j=0;j<17;j++) {
     const c=Math.cos(j*.07),s=Math.sin(j*.07)
     matrix.set([c,-s,0,j*.003,s,c,0,.01,0,0,1,-.02],12*j)
   }
   for(let i=0;i<max;i++) {
     const j=data.getUint8(7*i+6)
     link.set([j,parents[j],1+(i*31)%253],3*i)
     for(let k=0;k<3;k++)xyz[i*3+k]=data.getInt16(7*i+2*k,true)*1.68/(856*16)
   }
   const wasm=n=>skin(n,xyz.byteOffset,link.byteOffset,matrix.byteOffset,out.byteOffset)
   function js(n) {
     for(let i=0;i<3*n;i+=3) {
       const x=xyz[i],y=xyz[i+1],z=xyz[i+2],w=link[i+2]/255
       let a=12*link[i],b=12*link[i+1]
       for(let k=0;k<3;k++,a+=4,b+=4) {
         const u=x*matrix[a]+y*matrix[a+1]+z*matrix[a+2]+matrix[a+3]
         const v=x*matrix[b]+y*matrix[b+1]+z*matrix[b+2]+matrix[b+3]
         out[i+k]=u+(v-u)*w
       }
     }
   }
   js(max)
   const ref=out.slice()
   out.fill(NaN)
   wasm(max)
   let maxErrorM=0
   for(let i=0;i<ref.length;i++)maxErrorM=Math.max(maxErrorM,Math.abs(ref[i]-out[i]))
   if(!(maxErrorM<1e-6))throw Error('Falha de equivalência: '+maxErrorM)
   const results=[]
   for(const n of sizes) {
     const batch=Math.ceil(600000/n),times={js:[],wasm:[]}
     for(let r=0;r<13;r++)for(const key of r%2?['js','wasm']:['wasm','js']){
       const fn=key==='js'?js:wasm
       const start=performance.now()
       for(let j=0;j<batch;j++)fn(n)
       if(r>=4)times[key].push((performance.now()-start)/batch)
     }
     const med=a=>a.sort((a,b)=>a-b)[4]
     results.push({n,batch,jsMs:med(times.js),wasmMs:med(times.wasm)})
   }
   return {kernelBytes:bytes.length,maxErrorM,results}
 },{sizes,code:code.toString('base64'),points:points.toString('base64')})
 const result={chromium:b.version(),sourcePoints:raw.length/14,method:'CPU, mediana de 9 lotes após 4 aquecimentos. XYZ e região da Luna. Pesos de duas juntas e rotações sintéticos. Sem desenho ou transferência por quadro.',...report}
 writeFileSync('wasm.json',JSON.stringify(result,null,2)+'\n')
 console.log(result)
} finally { await b.close() }
