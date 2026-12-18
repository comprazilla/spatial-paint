// Com o Vite ativo: node scripts/capture-zip.mjs [--sheet] [--url http://127.0.0.1:5195]
import { chromium } from 'playwright-core'
import { parseArgs } from 'node:util'
import { mkdir, mkdtemp, writeFile, link } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const {values:{sheet,url}} = parseArgs({options:{
  sheet:{type:'boolean',default:false},
  url:{type:'string',default:'http://127.0.0.1:5195'}
}})
const width=800,height=900,fps=24,duration=7,total=fps*duration
const samples=Array.from({length:20},(_,i)=>Math.round(i*(total-1)/19))
const frames=sheet?samples:Array.from({length:total},(_,i)=>i)
const out=fileURLToPath(new URL('../experiments/studio/provas/',import.meta.url))
await mkdir(out,{recursive:true})
const tmp=await mkdtemp('/tmp/studio-zip-')
console.log('PNGs em',tmp)

const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader']
})
try {
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  const target=new URL('/capture-zip',url).href
  await page.route(target,route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0}main{width:100vw;height:100vh}</style><main></main>'}))
  await page.goto(target)
  await page.evaluate(async ({width,height,duration})=>{
    const {sceneView}=await import('/experiments/studio/stage.js')
    const host=document.querySelector('main')
    const view=sceneView(host,{
      mode:'zip',person:'Luna',height:1,angles:{},hair:'long',outfit:'sport',
      style:'anime',blink:0,grip:0,spin:false,skeleton:false
    })
    await view.load('Luna')
    view.frame('zip')
    const source=host.querySelector('canvas')
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=height
    const ctx=canvas.getContext('2d',{alpha:false})
    const action={id:'zip',duration}
    window.renderZip=phase=>{
      view.draw(phase,action)
      ctx.fillStyle='#f5f3ed'
      ctx.fillRect(0,0,width,height)
      ctx.drawImage(source,0,0,width,height)
      return canvas.toDataURL('image/png').split(',')[1]
    }
  },{width,height,duration})
  for(const [index,frame] of frames.entries()){
    // A pose depende apenas da fase. O painel usa os mesmos instantes que o vídeo.
    const data=await page.evaluate(t=>window.renderZip(t),frame/total)
    if(errors.length)throw new Error(errors.join('\n'))
    const path=tmp+'/frame-'+frame+'.png'
    await writeFile(path,Buffer.from(data,'base64'))
    const sample=samples.indexOf(frame)
    if(sample>=0)await link(path,tmp+'/sheet-'+sample+'.png')
    if((index+1)%12===0||index===frames.length-1)console.log(index+1,'/',frames.length)
  }
}finally{
  await browser.close()
}

function encode(prefix,args,output){
  execFileSync('ffmpeg',['-y','-v','error','-framerate',String(fps),'-start_number','0',
    '-i',tmp+'/'+prefix+'-%d.png',...args,out+output],{stdio:'inherit'})
  console.log(out+output)
}
encode('sheet',['-vf','scale=320:360:flags=lanczos,tile=5x4:padding=2:color=0xd8d6cf',
  '-frames:v','1','-q:v','2'],'ziper.jpg')
if(!sheet)encode('frame',['-an','-c:v','libx264','-crf','16','-pix_fmt','yuv420p',
  '-vf','scale=out_color_matrix=bt709','-colorspace','bt709','-color_primaries','bt709',
  '-color_trc','bt709','-movflags','+faststart'],'ziper.mp4')
