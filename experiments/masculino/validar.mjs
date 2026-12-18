import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp,readFile} from 'node:fs/promises'
const dir=await mkdtemp('/tmp/masculino-')
console.log(dir)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({viewport:{width:854,height:780},offline:true})
 page.setDefaultTimeout(90000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,1200))}})
 await page.goto(new URL('index.html#qa',import.meta.url).href)
 await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#loading'))
 assert.deepEqual(errors,[])
 for(const [name,...args] of [
  ['vestido',2],['frente',1],['rosto',2,'rosto'],['perfil',2,'perfil'],['costas',2,'costas'],
  ['tres',2,'corpo','repouso',0,'cor',.73],['topo',2,'topo'],
  ['pes',2,'pe'],['mao',1,'mao'],['fala',2,'rosto','falar',.28],['nuvem',1,'corpo','repouso',0,'nuvem'],
  ['estrutura',1,'corpo','repouso',0,'argila',.58],['andar',2,'corpo','andar',.33,'cor',1.05],
  ['bracos',2,'corpo','bracos',1.36],['dedos',1,'pe'],['nuca',1,'costas'],['careca',1,'rosto'],['piscar',2,'rosto','repouso',1.1],
  ['fechar',2,'corpo','bracos',1.04,'nuvem'],['final',2,'corpo','repouso',0,'cor',-.4]
 ]){
  const result=await page.evaluate(k=>window.estudo(...k),args)
  console.log(name,result)
  assert(result[args[4]==='nuvem'?1:0]>150000)
  await page.screenshot({path:dir+'/'+name+'.jpg',quality:94,clip:{x:244,y:0,width:610,height:780}})
 }
 assert.equal(await page.evaluate(()=>document.querySelector('#ref').hasAttribute('src')),false)
 await page.click('#comparar')
 await page.waitForFunction(()=>document.querySelector('#ref').naturalWidth===1024)
 await page.click('#comparar')
 const download=page.waitForEvent('download')
 await page.click('#save')
 const bin=await readFile(await (await download).path())
 const doc=JSON.parse(bin.subarray(20,20+bin.readUInt32LE(12)))
 assert.equal(doc.animations.length,3)
 assert(!doc.images&&!doc.textures&&doc.skins.length&&doc.meshes.length>50)
 assert.deepEqual(errors,[])
 console.log('OK',doc.meshes.length,'malhas exportadas')
}finally{await browser.close()}
