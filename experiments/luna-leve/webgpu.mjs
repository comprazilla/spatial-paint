// Teste de cálculo local. A página é interceptada pelo Playwright, sem servidor ou requisições externas.
import { chromium } from 'playwright-core'
import { gunzipSync } from 'node:zlib'
import { readFileSync,writeFileSync } from 'node:fs'

const here=new URL('.',import.meta.url)
const raw=gunzipSync(Buffer.from(readFileSync(new URL('../luna/index.html',here),'utf8').split('type="application/octet-stream">')[1].split('<',1)[0],'base64'))
const max=300000, points=Buffer.alloc(7*max)
for(let i=0;i<max;i++){
  const k=Math.floor(i*raw.length/14/max)*14
  raw.copy(points,7*i,k,k+7)
}

async function test({points,software,timestamps}){
  const adapter=await navigator.gpu?.requestAdapter(software?{forceFallbackAdapter:true}:{powerPreference:'low-power'})
  if(!adapter)return {status:navigator.gpu?'no-adapter':'no-api'}
  const {vendor,architecture,device,description,isFallbackAdapter}=adapter.info
  const info={vendor,architecture,device,description,isFallbackAdapter}
  const isSoftware=isFallbackAdapter || /swiftshader|llvmpipe|lavapipe|software/i.test(JSON.stringify(info))
  if(software && !isSoftware)return {status:'unexpected-adapter',info}
  if(!software && isSoftware)return {status:'software-only',info}
  const stamp=timestamps && adapter.features.has('timestamp-query')
  const gpu=await adapter.requestDevice({requiredFeatures:stamp?['timestamp-query']:[]})
  const uncaptured=[]
  gpu.onuncapturederror=e=>uncaptured.push(e.error.message)
  gpu.pushErrorScope('validation')
  try{
    const bytes=new DataView(Uint8Array.from(atob(points),c=>c.charCodeAt(0)).buffer)
    const max=bytes.byteLength/7
    // Mesma entrada do wasm.mjs, compactada em 16 bytes por ponto para o shader.
    const src=new Float32Array(4*max),ids=new Uint32Array(src.buffer),mat=new Float32Array(17*12)
    const parents=[0,0,1,1,3,4,1,6,7,0,9,10,0,12,13,2,15]
    for(let j=0;j<17;j++){
      const c=Math.cos(j*.07),s=Math.sin(j*.07)
      mat.set([c,-s,0,j*.003,s,c,0,.01,0,0,1,-.02],j*12)
    }
    for(let i=0;i<max;i++){
      const j=bytes.getUint8(i*7+6)
      ids[i*4+3]=j | (parents[j]<<8) | ((1+(i*31)%253)<<16)
      for(let k=0;k<3;k++)src[i*4+k]=bytes.getInt16(7*i+2*k,true)*1.68/(856*16)
    }
    const module=gpu.createShaderModule({code:`
      struct Point { xyz:vec3f, ids:u32 }
      @group(0) @binding(0) var<storage,read> src:array<Point>;
      @group(0) @binding(1) var<storage,read> mat:array<vec4f>;
      @group(0) @binding(2) var<storage,read_write> dst:array<vec4f>;
      fn applyJoint(v:vec4f,j:u32)->vec3f {
        let a=3u*j;
        return vec3f(dot(mat[a],v),dot(mat[a+1u],v),dot(mat[a+2u],v));
      }
      @compute @workgroup_size(64)
      fn skin(@builtin(global_invocation_id) index:vec3u){
        let i=index.x;
        if(i>=arrayLength(&dst)){return;}
        let p=src[i];
        let v=vec4f(p.xyz,1.);
        let u=applyJoint(v,p.ids & 255u);
        let b=applyJoint(v,(p.ids>>8u) & 255u);
        dst[i]=vec4f(mix(u,b,f32(p.ids>>16u)/255.),1.);
      }`})
    const pipeline=await gpu.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'skin'}})
    const U=GPUBufferUsage
    function storage(data){
      const b=gpu.createBuffer({size:data.byteLength,usage:U.STORAGE|U.COPY_DST})
      gpu.queue.writeBuffer(b,0,data)
      return b
    }
    const a=storage(src),b=storage(mat)
    const results=[]
    for(const n of [100000,300000]){
      const size=n*16
      const out=gpu.createBuffer({size,usage:U.STORAGE|U.COPY_SRC})
      const mapped=gpu.createBuffer({size,usage:U.MAP_READ|U.COPY_DST})
      const group=gpu.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[a,b,out].map((buffer,binding)=>({binding,resource:{buffer}}))})
      const times=[], gpuTimesMs=[], batch=stamp?8:1
      const querySet=stamp?gpu.createQuerySet({type:'timestamp',count:24}):null
      for(let k=0;k<12;k++){
        const start=performance.now()
        const encoder=gpu.createCommandEncoder()
        const pass=encoder.beginComputePass(stamp?{timestampWrites:{querySet,beginningOfPassWriteIndex:k*2,endOfPassWriteIndex:k*2+1}}:{})
        pass.setPipeline(pipeline)
        pass.setBindGroup(0,group)
        for(let it=0;it<batch;it++)pass.dispatchWorkgroups(Math.ceil(n/64))
        pass.end()
        gpu.queue.submit([encoder.finish()])
        await gpu.queue.onSubmittedWorkDone()
        if(k>=3)times.push(performance.now()-start)
      }
      if(stamp){
        const qs=gpu.createBuffer({size:192,usage:U.QUERY_RESOLVE|U.COPY_SRC})
        const qread=gpu.createBuffer({size:192,usage:U.MAP_READ|U.COPY_DST})
        const qenc=gpu.createCommandEncoder()
        qenc.resolveQuerySet(querySet,0,24,qs,0)
        qenc.copyBufferToBuffer(qs,0,qread,0,192)
        gpu.queue.submit([qenc.finish()])
        await qread.mapAsync(GPUMapMode.READ)
        const clock=new BigUint64Array(qread.getMappedRange())
        for(let k=3;k<12;k++)gpuTimesMs.push(Number(clock[2*k+1]-clock[2*k])/(1e6*batch))
        qread.unmap();qread.destroy();qs.destroy();querySet.destroy()
      }
      const encoder=gpu.createCommandEncoder()
      encoder.copyBufferToBuffer(out,0,mapped,0,size)
      gpu.queue.submit([encoder.finish()])
      await mapped.mapAsync(GPUMapMode.READ)
      const xyz=new Float32Array(mapped.getMappedRange())
      let maxErrorM=0
      for(let i=0;i<4*n;i+=4){
        const x=src[i],y=src[i+1],z=src[i+2],j=ids[i+3]&255
        const w=(1+((i/4)*31)%253)/255
        for(let k=0;k<3;k++){
          const l=j*12+4*k,r=parents[j]*12+4*k
          const u=x*mat[l]+y*mat[l+1]+z*mat[l+2]+mat[l+3]
          const v=x*mat[r]+y*mat[r+1]+z*mat[r+2]+mat[r+3]
          maxErrorM=Math.max(maxErrorM,Math.abs(xyz[i+k]-(u+(v-u)*w)))
        }
      }
      mapped.unmap();mapped.destroy();out.destroy()
      if(!(maxErrorM<1e-6))throw Error('Erro de posição '+maxErrorM)
      results.push({n,batch,maxErrorM,medianMs:times.slice().sort((a,b)=>a-b)[4],timesMs:times,...(stamp?{gpuTimesMs,medianGpuMs:gpuTimesMs.slice().sort((a,b)=>a-b)[4]}:{})})
    }
    const err=await gpu.popErrorScope()
    if(err || uncaptured.length)throw Error(err?.message??uncaptured.join(' '))
    return {status:'ok',info,isSoftware,results}
  }finally{gpu.destroy()}
}

// --timestamps registra em arquivo separado e preserva a primeira execução.
const timestamps=process.argv.includes('--timestamps')
const report={timestamps,method:'XYZ e regiões de Luna com pesos e poses sintéticos de wasm.mjs. Latência no relógio do navegador do início da codificação até a confirmação da fila. Mediana de 9 execuções após 3 aquecimentos, dados residentes. Leitura de validação fora do tempo. medianMs por lote. medianGpuMs por execução, quando disponível. Sem renderização.',sourcePoints:raw.length/14,attempts:[]}
for(const [mode,args] of [
  ['default',[]],
  ['vulkan',['--enable-gpu','--use-angle=vulkan','--enable-features=Vulkan']],
  ['swiftshader',['--use-angle=swiftshader','--use-webgpu-adapter=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu']]
]){
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args,ignoreDefaultArgs:['--enable-unsafe-swiftshader']})
  try{
    report.chromium=browser.version()
    const page=await browser.newPage()
    const messages=[]
    page.on('console',m=>messages.push(m.text()))
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
    await page.goto('http://localhost/')
    const result=await page.evaluate(test,{points:points.toString('base64'),timestamps,software:mode==='swiftshader'})
    report.attempts.push({mode,args,messages,...result})
    console.log(mode,result)
    if(result.status==='ok')break
  }finally{await browser.close()}
}
writeFileSync(new URL(timestamps?'webgpu-tempos.json':'webgpu.json',here),JSON.stringify(report,null,2)+'\n')
