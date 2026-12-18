import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const dir=await mkdtemp(join(tmpdir(),'space-painted-'))
console.log(dir)
const server=await preview({preview:{host:'127.0.0.1',port:0}})
const url='http://127.0.0.1:'+server.httpServer.address().port
let browser
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:1180,height:850}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await page.goto(url)
  await page.screenshot({path:join(dir,'home.jpg')})
  const links=await page.locator('a').evaluateAll(as=>[...new Set(as.map(a=>a.href).filter(x=>x.endsWith('/')))])
  assert.equal(links.length,8)
  assert(links.includes(url+'experiments/luna/'))
  for (const link of links) {
    await page.goto(link,{waitUntil:'networkidle'})
    await page.locator('canvas:visible').first().waitFor()
    await page.waitForTimeout(800)
    await page.screenshot({path:join(dir,link.split('/').at(-2)+'.jpg')})
    assert.deepEqual(errors,[])
    console.log(link)
  }
} finally {
  await browser?.close()
  await server.close()
}
