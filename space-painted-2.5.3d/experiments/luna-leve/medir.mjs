import {chromium} from 'playwright-core'
import {writeFile,stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const soft=process.argv.includes('--software')
const args=soft?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:['--enable-gpu','--use-angle=gl']
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args})
const result={browser:browser.version(),width:1280,height:720,perfis:{}}
try{
for(const name of soft?['eco','medio']:['eco','medio','alto','detalhe','original']){
 const path=new URL((name==='original'?'../luna/index':name)+'.html#qa',import.meta.url)
 const p=await browser.newPage({viewport:{width:1280,height:720}})
 const errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await p.context().setOffline(true)
 await p.goto(path.href)
 await p.waitForFunction(()=>!!window.shot)
 const m=await p.evaluate(async soft=>{
   const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
   const gpu=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
   if(!soft&&/software|swiftshader|llvmpipe/i.test(gpu))throw Error(gpu)
   const px=new Uint8Array(4)
   const frame=i=>{
     const count=window.shot(25,1,(i%48)/48)
     gl.readPixels(640,360,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
     return count
   }
   const drawn=frame(0),loadMs=performance.now()
   const next=()=>new Promise(r=>requestAnimationFrame(()=>r()))
   for(let i=0;i<4;i++){await next();frame(i)}
   const duration=[],interval=[]
   let last=performance.now()
   for(let i=0;i<(soft?12:48);i++){
     await next()
     const start=performance.now()
     frame(soft?i*4:i)
     const end=performance.now()
     interval.push(end-last);duration.push(end-start);last=end
     if(end-start>500)break
   }
   if(gl.isContextLost()||gl.getError())throw Error('WebGL')
   const pct=(arr,q)=>arr.slice().sort((a,b)=>a-b)[Math.ceil(q*arr.length)-1]
   const round=x=>Math.round(x*100)/100
   return {gpu,drawn,loadMs:round(loadMs),frames:interval.length,fps:round(1000*interval.length/interval.reduce((a,b)=>a+b)),frameP95:round(pct(interval,.95)),workMedian:round(pct(duration,.5)),workP95:round(pct(duration,.95)),interval:interval.map(round),work:duration.map(round)}
 },soft)
 m.bytes=(await stat(path)).size
 console.log(name,m.gpu,m.drawn,m.loadMs,m.fps,m.workMedian,m.workP95)
 result.perfis[name]=m
 if(!soft){
   await p.setViewportSize({width:440,height:680})
   await p.waitForFunction(()=>document.querySelector('canvas').width===440)
   for(const [kind,a] of [['corpo',[20]],['rosto',[12,0,0,5.6,1.52]],['mao',[180,0,0,7,.81,0,true,-1,{x:-.29,z:-.2}]]]){
     await p.evaluate(a=>window.shot(...a),a)
     await p.screenshot({path:name+'-'+kind+'.png'})
   }
 }
 assert.deepEqual(errors,[])
 await p.close()
 await writeFile(soft?'software.json':'webgl.json',JSON.stringify(result,null,2))
}
}finally{await browser.close()}
