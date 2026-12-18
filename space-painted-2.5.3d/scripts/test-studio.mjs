import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdtemp} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createRig} from '../experiments/studio/rig.js'
import {loadMotion} from '../experiments/studio/motion.js'

const rig=createRig()
assert.equal(rig.names.length,58)
for(const left of [true,false]){
 const j=left?8:5
 rig.pose('punch',.4,{left})
 const contact=rig.pivots[j].clone().applyMatrix4(rig.matrices[j])
 assert(Math.abs(contact.x-(left?.12:-.12))<.001&&Math.abs(contact.z-.534)<.001)
 const angle=rig.matrices[j].clone()
 rig.pose('punch',.4,{left,twist:0})
 assert(!rig.matrices[j].equals(angle))
}
for(const clip of await loadMotion()){
 for(let k=0;k<=100;k++){
   rig.pose('clip',k/100,{clip:clip.apply})
   assert(rig.matrices.every(m=>m.elements.every(Number.isFinite)))
 }
}
const server=await preview({preview:{host:'127.0.0.1',port:0}})
const dir=await mkdtemp('/tmp/space-studio-')
console.log(dir)
let browser
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const p=await browser.newPage({viewport:{width:1280,height:820}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
 await p.goto('http://127.0.0.1:'+server.httpServer.address().port)
 await p.waitForSelector('#loading',{state:'hidden'})
 const shot=async name=>{
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
   await p.screenshot({path:dir+'/'+name+'.jpg'})
   assert.deepEqual(errors,[])
   console.log(name)
 }
 const click=s=>p.locator(s).first().click()
 await click('#play')
 await shot('showcase')
 await click('[data-tab=Engine]')
 await click('[data-key=skeleton][data-value=true]')
 await p.selectOption('[data-change=joint]','4')
 await p.fill('[data-setting=adjust]','22')
 await click('[data-key=weights][data-value=true]')
 await shot('rig')
 await click('[data-tool=reset]')
 await click('[data-tab=Animação]')
 await click('[data-value=punch]')
 await click('[data-tool=impact]')
 await shot('impact')
 const bvh=p.waitForEvent("download")
 await click("[data-tool=bvh]")
 await (await bvh).saveAs(dir+"/Luna.bvh")
 await click('[data-key=left][data-value=true]')
 await click('[data-tool=full]')
 await shot('left')
 await click('[data-value=pixel]')
 await click('[data-value=Dance_Loop]')
 await shot('pixel')
 await click('[data-value=anime]')
 await click('[data-tab=Showcase]')
 await click('[data-person=Sora]')
 await p.waitForFunction(()=>document.querySelector('h1').textContent==='Sora')
 await click('[data-value=contrast]')
 await click('[data-value=short]')
 await shot('sora')
 await p.setViewportSize({width:390,height:844})
 await shot('mobile')
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await click('#archive')
 assert.equal(await p.locator('dialog[open]').count(),1)
 await p.keyboard.press('Escape')
 const download=p.waitForEvent('download')
 await click('#capture')
 assert.equal((await download).suggestedFilename(),'Sora-Dance_Loop.png')
 assert.deepEqual(errors,[])
}finally{await browser?.close();await server.close()}
