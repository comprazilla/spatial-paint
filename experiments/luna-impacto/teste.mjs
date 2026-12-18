import {chromium} from 'playwright-core'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
const dir='/tmp/luna-hit/'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-gpu','--use-angle=gl']})
try{
 const page=await browser.newPage({viewport:{width:720,height:640},offline:true})
 page.on('pageerror',e=>console.error(e.stack))
 page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,250))})
 await page.goto(new URL('index.html#qa',import.meta.url).href)
 await page.waitForFunction(()=>!!window.motion,null,{timeout:4000})
 const save=async(k,file)=>writeFile(dir+file+'.png',Buffer.from(await page.evaluate(k=>motion.frame(k,true),k),'base64'))
 for(const i of [0,12,16])await save(i,'check'+i)
 await page.evaluate(()=>document.getElementById("closeup").click());await save(12,"close");await page.evaluate(()=>document.getElementById("wide").click())
 const data=await page.evaluate(()=>motion.measure())
 console.log(data)
 await writeFile('web.json',JSON.stringify(data,null,2)+'\n')
 await writeFile(dir+'points.bin',Buffer.from(await page.evaluate(()=>motion.pack()),'base64'))
 const mats=[],frames=[]
 for(let k=-1;k<30;k++){
   const [b,m]=await page.evaluate(k=>motion.export(k),k)
   if(k<0)await writeFile(dir+'bag.bin',Buffer.from(b,'base64'))
   else{
     mats.push(m);frames.push(Buffer.from(b,'base64'))
     await save(k,'web'+String(k).padStart(3,'0'))
   }
 }
 await writeFile(dir+'bagframes.bin',Buffer.concat(frames))
 await writeFile(dir+'matrices.json',JSON.stringify(mats))
}finally{await browser.close()}
