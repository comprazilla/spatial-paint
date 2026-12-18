import {chromium} from 'playwright-core'
import {writeFile} from 'node:fs/promises'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-gpu','--use-angle=gl']})
try {
 const p=await b.newPage({viewport:{width:943,height:640},offline:true})
 const session=await b.newBrowserCDPSession()
 const cpu=async()=> (await session.send('SystemInfo.getProcessInfo')).processInfo.reduce((sum,x)=>sum+x.cpuTime,0)
 await p.addInitScript(()=>{
   window.draws=0
   const gl=WebGL2RenderingContext.prototype,draw=gl.drawElements
   gl.drawElements=function(mode,...args){
     if(mode===this.POINTS)window.draws++
     return draw.call(this,mode,...args)
   }
 })
 p.on('pageerror',e=>console.log(e.stack));p.on('console',m=>console.log(m.text().slice(0,100)))
 await p.goto(new URL('index.html',import.meta.url).href)
 await p.waitForTimeout(1500); console.log(await p.evaluate(()=>[window.draws,play.textContent,total.textContent,fase.value]));await p.waitForFunction(()=>window.draws>10,null,{timeout:1500})
 const results=[]
 for(const limit of [true,false,false,true]){
   await p.locator('#limit').setChecked(limit)
   await p.waitForTimeout(350)
   const start=await cpu()
   const [frames,seconds]=await p.evaluate(async()=>{
     const t=performance.now(),n=window.draws
     await new Promise(r=>setTimeout(r,3000))
     return [window.draws-n,(performance.now()-t)/1000]
   })
   const cpuMs=1000*((await cpu())-start)/seconds
   results.push({limit,frames,seconds,fps:frames/seconds,cpuMsPerSecond:cpuMs})
 }
 console.log(results)
 await p.locator('#play').click()
 await p.waitForTimeout(100)
 const n=await p.evaluate(()=>window.draws)
 await p.waitForTimeout(250)
 if(await p.evaluate(()=>window.draws)!==n)throw Error('Pausa')
 await p.screenshot({path:'/tmp/luna-mov/panel.png'})
 await writeFile(new URL('playback.json',import.meta.url),JSON.stringify(results,null,2)+'\n')
}finally{await b.close()}
