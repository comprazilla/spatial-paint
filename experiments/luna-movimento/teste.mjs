import {chromium} from 'playwright-core'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
const dir='/tmp/luna-mov/'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-gpu','--use-angle=gl']})
try{
 const page=await browser.newPage({viewport:{width:640,height:640},offline:true})
 page.on('pageerror',e=>console.error(e.message))
 const session=await browser.newBrowserCDPSession()
 async function memory(){
   const {processInfo}=await session.send('SystemInfo.getProcessInfo')
   let rss=0
   for(const {id} of processInfo){
     const status=await readFile('/proc/'+id+'/status','utf8').catch(()=>'')
     rss+=Number(status.match(/VmRSS:\s+(\d+)/)?.[1]||0)
   }
   return Math.round(rss/1024)
 }
 const blank=await memory()
 await page.goto(new URL('./index.html#qa',import.meta.url).href)
 await page.waitForFunction(()=>!!window.motion,null,{timeout:6000})
 const result=await page.evaluate(async()=>{
   const {count,length,gpu}=motion
   const {width,height}=document.querySelector('canvas')
   if(acao.selectedIndex!==7||width!==640||height!==640)throw Error([acao.selectedIndex,width,height])
   const measure=async(fn,n,reps=1)=>{
     const times=[]
     for(let i=-5;i<n;i++){
       await new Promise(requestAnimationFrame)
       const t=performance.now()
       for(let j=0;j<reps;j++)fn((i+length+j)%length)
       if(i>=0)times.push((performance.now()-t)/reps)
     }
     times.sort((a,b)=>a-b)
     return {n,median:times[n>>1],p95:times[Math.ceil(n*.95)-1]}
   }
   const joints_ms=await measure(motion.joints,length,20)
   const draw_ms=await measure(motion.draw,3*length)
   const cpu_ms=await measure(motion.cpu,length)
   return {count,length,gpu,width,height,joints_ms,draw_ms,cpu_ms}
 })
 result.blank_rss_MiB=blank
 result.loaded_rss_MiB=await memory()
 console.log(result)
 const times=[]
 for(let k=0;k<result.length;k++){
   const [png,ms]=await page.evaluate(k=>{
      const t=performance.now(),png=motion.draw(k,true)
      return [png,performance.now()-t]
   },k)
   await writeFile(dir+'web'+String(k).padStart(3,'0')+'.png',Buffer.from(png,'base64'))
   times.push(ms)
 }
 result.draw_png_median_ms=times.sort((a,b)=>a-b)[times.length>>1]
 await writeFile(dir+'points.bin',Buffer.from(await page.evaluate(()=>motion.pack()),'base64'))
 await writeFile(dir+'matrices.json',JSON.stringify(await page.evaluate(()=>motion.matrices())))
 await writeFile(new URL('web.json',import.meta.url),JSON.stringify(result,null,2)+'\n')
}finally{await browser.close()}
