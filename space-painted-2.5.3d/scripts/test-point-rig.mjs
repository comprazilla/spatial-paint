import {chromium} from 'playwright-core'
import {mkdtemp,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=await mkdtemp(join(tmpdir(),'rig-'))
console.log(dir)
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
 const page=await browser.newPage({viewport:{width:1000,height:890},offline:true})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
 await page.goto(new URL('../experiments/mechas/oficina.html',import.meta.url).href)
 async function save(){
  const file=page.waitForEvent('download')
  await page.click('#save')
  const bytes=await readFile(await (await file).path())
  const start=bytes.indexOf('end_header\n')+11
  assert.equal(bytes.length-start,15*Number(bytes.subarray(0,start).toString().match(/vertex (\d+)/)[1]))
  return bytes.subarray(start)
 }
 for(const id of ['industrial','atlas']){
  if(id==='atlas')await page.click('[data-id=atlas]')
  await page.waitForFunction(id=>document.body.dataset.ready===id,id)
  const shot=name=>page.screenshot({path:join(dir,id+'-'+name+'.jpg'),quality:94})
  const mode=mode=>page.click('[data-mode='+mode+']')
  await page.fill('#amount','9')
  const rest=await save()
  await mode('manual')
  await page.click('#storeA')
  await page.fill('#angle','68')
  await page.click('#storeB')
  const b=await save()
  assert(!rest.equals(b))
  await page.click('#soft')
  const soft=await save()
  assert(!soft.equals(b))
  await page.click('#soft')
  await page.fill('#amount','100')
  await shot('molde')
  await page.fill('#amount','9')
  await page.click('#blend')
  await page.fill('#phase','500')
  assert(b.equals(await save()))
  await page.fill('#phase','0')
  assert(rest.equals(await save()))
  await page.fill('#amount','100')
  for(const m of ['walk','inspect']){
   await mode(m)
   await page.fill('#phase','300')
   await shot(m)
  }
  await mode('rest')
  await page.fill('#amount','9')
  assert(rest.equals(await save()))
  await page.fill('#amount','100')
  assert.deepEqual(errors,[])
  console.log(id,'ok')
 }
}finally{await browser.close()}
