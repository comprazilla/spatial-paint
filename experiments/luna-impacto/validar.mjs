import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-gpu','--use-angle=gl']})
try{
 const p=await b.newPage({viewport:{width:1010,height:720}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const url=process.argv[2]||new URL('index.html',import.meta.url).href
 await p.goto(url)
 await p.waitForFunction(()=>document.querySelector('#phase').value>0,null,{timeout:5000})
 await p.click('#hit')
 await p.waitForTimeout(100)
 assert.equal(await p.inputValue('#phase'),'400')
 await p.screenshot({path:'/tmp/luna-hit/painel.png'})
 await p.click('#wave')
 assert.equal(await p.inputValue('#phase'),'530')
 await p.click('#rest')
 assert.equal(await p.inputValue('#phase'),'0')
 await p.goto(url.split('#')[0]+'?test=1#qa')
 await p.waitForFunction(()=>window.motion!==undefined,null,{timeout:5000})
 const variants=await p.evaluate(()=>{
   const results=[]
   for(const speed of [30,60,90])for(const force of [10,35,55])for(const delay of [0,85]){
     for(const [key,val] of Object.entries({speed,force,delay})){
       const input=document.getElementById(key)
       input.value=val;input.dispatchEvent(new Event('input'))
     }
     const a=motion.export(0),b=motion.export(30)
     if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Emenda')
     const hit=motion.export(12)[0],wave=motion.export(16)[0]
     if(hit===a[0]||((wave===a[0])!==(delay===0)))throw Error('Reação')
     results.push([speed,force,delay])
   }
   return results.length
 })
 assert.deepEqual(errors,[])
 console.log(variants,'combinações com retorno exato à guarda')
}finally{await b.close()}
