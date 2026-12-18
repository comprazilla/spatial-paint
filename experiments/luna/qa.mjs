import {chromium} from 'playwright-core'
import {writeFile,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const dir=await mkdtemp('/tmp/luna-test-')
console.log(dir)
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
const page=await browser.newPage({viewport:{width:390,height:510}})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text())}})
await page.context().setOffline(true)
await page.goto(new URL('./index.html#qa',import.meta.url).href)
await page.waitForFunction(()=>window.shot!==undefined)
const files={}
async function shot(name,deg=0,zoom=1,y=.85,o={}){
 const args=[deg,o.mode??0,o.t??0,zoom,y,o.paint??0,o.hair??true,o.j??-1,o]
 // A câmera precisa manter as duas figuras separadas nas vistas ortogonais.
 const data=await page.evaluate(a=>{
   if(!window.shot(...a))throw Error('Sem pontos')
   const c=document.querySelector('canvas'),r=document.createElement('canvas')
   r.width=c.width;r.height=c.height
   const ctx=r.getContext('2d',{willReadFrequently:true})
   ctx.fillStyle='#f3f1ec';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(c,0,0)
   if(a[8].checkAnkle){
     // A janela de perfil atravessa a canela e o cabedal. Uma fileira
     // inteira de fundo aqui denuncia a interrupção na gola.
     const w=c.width, pixels=ctx.getImageData(0,180,w,120).data
     for(let row=0;row<120;row++){
       let covered=0
       for(let x=0;x<w;x++){
         const k=4*(row*w+x)
         if(Math.abs(pixels[k]-243)+Math.abs(pixels[k+1]-241)+Math.abs(pixels[k+2]-236)>24)covered++
       }
       if(covered<10)throw Error('Corte no tornozelo na linha '+(180+row))
     }
   }
   if(a[5]===2){
     const pixels=ctx.getImageData(0,0,c.width,c.height).data
     const count=[0,0]
     for(let i=0;i<pixels.length;i+=4){
       if(pixels[i]<190)count[+(i/4%c.width>=c.width/2)]++
     }
     if(Math.min(...count)<3000)throw Error('Comparação sobreposta')
   }
   return r.toDataURL('image/jpeg',.96).split(',')[1]
 },args)
 assert.equal(errors.length,0)
 files[name]=dir+'/'+name+'.jpg'
 await writeFile(files[name],Buffer.from(data,'base64'))
 console.log(name)
 return data
}
function panel(name,names,cols=4){
 execFileSync('montage',[...names.split(' ').map(k=>files[k]),'-tile',cols+'x','-geometry','+2+2',name+'.jpg'])
}
if(!process.argv.includes('--anatomia')&&!process.argv.includes('--comparar')){
 const views=[
   ['frontal',0,3.85,.125,{}],['lateral',-90,5,.125,{x:-.12,z:0,checkAnkle:true}],
   ['tras',180,3.85,.125,{}],['alto',-36,4.6,.128,{x:-.12,elevation:.48}],
   ['passo',0,3.6,.125,{mode:1,t:.25}],['volta',0,3.6,.125,{mode:1,t:.75}],
   ['apoio',-76,2.15,.16,{mode:1,t:.25}],['descalco',0,3.85,.125,{shoes:false}]
 ]
 for(const args of views)await shot(...args)
 panel('encaixe-tenis',views.map(v=>v[0]).join(' '),4)
}
if(process.argv.includes('--anatomia')){
 const plain={hair:false,shoes:false}
 for(const [name,angle,opts] of [['nuca',160,{}],['orelha',90,{}],['labios',0,{}],['sorrindo',0,{talk:.65,smile:.74}]]){
   const close=angle===0
   await shot(name,angle,close?11:5.9,close?1.463:1.526,{...plain,...opts})
 }
 for(const [name,angle,mode,t] of [['ombro',0,0,0],['deltoide',66,2,.5],['escapula',145,1,.25],['axila',-36,2,.5]]){
   await shot(name,angle,3.6,1.29,{...plain,mode,t})
 }
 for(const [name,angle,grip] of [['palma',0,0],['dorso',180,0],['polegar',-50,.35],['fechada',-20,1]]){
   await shot(name,angle,7,.816,{...plain,x:-.292,z:-.2,grip})
 }
 for(const [name,angle,elevation] of [['frente',0,.54],['calcaneo',180,.18],['lateral',-90,0],['tornozelo',35,.47]]){
   await shot(name,angle,5.3,.10,{...plain,x:-.127,elevation})
 }
 panel('anatomia','nuca orelha labios sorrindo ombro deltoide escapula axila palma dorso polegar fechada frente calcaneo lateral tornozelo')
} else if(!process.argv.includes('--tenis')){
if(!process.argv.includes('--comparar')){
const face=(k,o={},d=0)=>shot(k,d,6.4,1.52,o)
const hand=(k,d=0,grip=0)=>shot(k,d,8,.801,{x:-.29,z:-.202,grip})
const foot=(k,d,elevation,toes=0)=>shot(k,d,6.2,.072,{x:-.13,z:0,shoes:false,elevation,toes})
await shot('cabelo',-32,2.55,1.41,{solo:1,x:.086,z:-.09})
await shot('costasCabelo',158,2.55,1.41,{solo:1,x:.086,z:-.09})
await shot('top',28,2.65,1.095,{solo:2})
await shot('nadador',161,2.65,1.095,{solo:2})
await shot('calcado',-53,5.8,.085,{x:-.13,elevation:.34,solo:3})
await shot('lacos',0,5.8,.085,{x:-.13,elevation:.46,solo:3})
await shot('mao',0,8,.801,{x:-.29,z:-.202,solo:4})
await shot('unhas',180,8,.801,{x:-.29,z:-.202,solo:4})
panel('pecas','cabelo costasCabelo top nadador calcado lacos mao unhas')
const rest=await face('neutro')
for(const key of ['blink','talk','smile','gaze'])assert.notEqual(rest,await face(key,{[key]:1}))
await face('fala',{talk:.85,smile:.9,gaze:-.55},32)
await face('perfil',{},90)
await face('argila',{paint:3,hair:false},35)
panel('rosto','neutro blink talk smile gaze fala perfil argila')
await hand('palma');await hand('dorso',180);await hand('lado',80);await hand('punho',-38,1)
await foot('pe',-30,.62);await foot('planta',0,-1.56);await foot('arco',90,0);await foot('dedos',-30,.62,1)
panel('extremos','palma dorso lado punho pe planta arco dedos')
const base={hair:false,wear:false,shoes:false}
for(const deg of [0,90,180,40])await shot('v'+deg,deg,1,.85,{...base,arms:deg!==90,paint:3})
panel('volume','v0 v90 v180 v40')
await shot('base',0,1,.85,base)
await shot('conjunto',0,1,.85,{hair:false,shoes:false})
await shot('tenis',0,1,.85,{hair:false})
await shot('frente');await shot('costas',180);await shot('lateral',90);await shot('tres',32)
await shot('alto',35,1.25,.85,{elevation:1.15})
panel('camadas','base conjunto tenis frente')
await shot('passo',-65,1,.85,{mode:1,t:.25})
await shot('bracos',25,1,.85,{mode:2,t:.5,grip:.8})
await shot('olhar',0,3,1.4,{mode:3,t:.25})
await shot('sorriso',15,5,1.5,{mode:4,t:.5})
panel('movimento','passo bracos olhar sorriso')
assert.equal(rest,await face('retorno'))
panel('painel','frente lateral costas tres alto neutro blink fala sorriso perfil palma dorso punho pe planta base conjunto passo bracos olhar',5)
const poses=await page.evaluate(()=>window.measure())
assert(poses.every(p=>Math.abs(p.minY)<.002))
await writeFile('teste.json',JSON.stringify({errors,poses,retornoIdentico:true},null,2))
}
if(!process.argv.includes('--painel')){
await page.setViewportSize({width:820,height:540})
await page.waitForFunction(()=>document.querySelector("canvas").width===820)
for(const angle of [0,90,180])await shot('dupla'+angle,angle,1,.85,{paint:2})
panel('comparacao','dupla0 dupla90 dupla180',1)
}
}
}finally{await browser.close()}
