import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=await mkdtemp(join(tmpdir(),'mechas-'))
console.log(dir)
const offline=process.argv.includes('--offline')
const server=offline?null:await preview({preview:{host:'127.0.0.1',port:0}})
let browser
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const page=await browser.newPage({viewport:{width:1024,height:840}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.route('**/favicon.ico',route=>route.fulfill({status:204}))
 if(offline) await page.context().setOffline(true)
 await page.goto(offline?new URL('../experiments/mechas/oficina.html',import.meta.url).href:'http://127.0.0.1:'+server.httpServer.address().port+'/experiments/mechas/')
 for(const id of ['industrial','atlas']){
  if(id==='atlas')await page.click('[data-id=atlas]')
  await page.waitForFunction(id=>document.body.dataset.ready===id,id)
  for(const view of ['front','side','three','rear','detail','points']){
   if(view==='points'){
    await page.fill('#amount','7')
   }else await page.click('[data-view='+view+']')
   await page.locator('main').screenshot({path:join(dir,id+'-'+view+'.jpg'),quality:96})
  }
  const download=page.waitForEvent('download')
  await page.click('#save')
  const data=await readFile(await (await download).path())
  const start=data.indexOf('end_header\n')+11
  const count=Number(data.subarray(0,start).toString().match(/vertex (\d+)/)[1])
  assert(count>1000 && data.length===start+15*count)
  console.log(id,count)
  await page.fill('#amount','100')
  assert.deepEqual(errors,[])
 }
}finally{await browser?.close();await server?.close()}
