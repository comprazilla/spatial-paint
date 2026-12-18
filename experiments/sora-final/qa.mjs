import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const output=await mkdtemp(join(tmpdir(),'sora-final-'))
console.log(output)
const errors=[]
const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({viewport:{width:1300,height:900}})
 page.setDefaultTimeout(45000)
 page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error'){console.log(m.text());errors.push(m.text())}})
 await page.goto('http://127.0.0.1:5194/experiments/sora-final/')
 await page.waitForSelector('#status',{state:'detached'})
 assert(await page.locator('#top').isChecked())
 const click=s=>page.evaluate(s=>document.querySelector(s).click(),s)
 const snap=async id=>{
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await page.screenshot({path:join(output,id+'.png'),clip:id==='full'?undefined:{x:340,y:59,width:620,height:780}})
 }
 await snap('full')
 await snap('front')
 await click('#face')
 await snap('face')
 await click('[data-a="90"]')
 await snap('profile')
 await click('[data-a="40"]')
 await snap('three')
 await click('#whole')
 await click('[data-a="180"]')
 await snap('back')
 await click('#hide')
 await click('[data-a="90"]')
 await snap('side')
 await click('#hide')
 for(const action of ['walk','sit']){
  await click('#'+action)
  await page.evaluate(t=>{let s=document.querySelector('#time');s.value=t;s.dispatchEvent(new Event('input'))},action==='walk'?90:1000)
  await snap(action)
  await click('#rest')
 }
 await click('#whole')
 if(!process.argv.includes('--preview')){
  for(const id of ['wig','clothes','avatar']){
   const dl=page.waitForEvent('download')
   await click('#'+id)
   const path=join(output,id+'.glb')
   await (await dl).saveAs(path)
   const b=await readFile(path)
   assert.equal(b.readUInt32LE(8),b.length)
   const file=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
   console.log(id,file.meshes.length,file.animations?.map(a=>a.name))
   if(id==='avatar')assert.equal(file.skins[0].joints.length,16)
  }
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
