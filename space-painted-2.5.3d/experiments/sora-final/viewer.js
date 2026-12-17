import {build as hair} from './hair.js'
import {build as top} from './top.js'
import {build as shorts} from './shorts.js'
import {wardrobe} from './layers.js'
import {modelFace} from '../sora-manequim/face.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import * as T from 'three'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from '../sora-manequim/body.js'
const setStatus = (msg) => {
 const el = document.querySelector('#status')
 if (el) el.textContent = msg
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(r))

async function fetchWithTimeout(url, label, timeoutMs = 25000){
 setStatus(`Carregando ${label}…`)
 const ctrl = new AbortController()
 const timer = setTimeout(() => ctrl.abort(), timeoutMs)
 try{
  const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal })
  if(!res.ok) throw Error(`${label} (HTTP ${res.status})`)
  return res
 }catch(err){
  if(err && err.name === 'AbortError') throw Error(`Tempo esgotado em ${label} (${url})`)
  throw err
 }finally{
  clearTimeout(timer)
 }
}
async function read(path, label){
 const res = await fetchWithTimeout(path, label)
 return path.endsWith('.json') ? res.json() : res.arrayBuffer()
}
async function swatch(url, label){
 const res = await fetchWithTimeout(url, label)
 const blob = await res.blob()
 const objUrl = URL.createObjectURL(blob)
 try{
  const image = new Image()
  image.decoding = 'sync'
  await new Promise((resolve, reject) => {
   image.onload = resolve
   image.onerror = () => reject(Error(`Falha ao decodificar ${label}`))
   image.src = objUrl
  })
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  return (x, y) => {
   const i = 4 * (T.MathUtils.clamp(Math.round(y), 0, height - 1) * width + T.MathUtils.clamp(Math.round(x), 0, width - 1))
   return [data[i], data[i + 1], data[i + 2]]
  }
 }finally{
  URL.revokeObjectURL(objUrl)
 }
}
function curve(points,t,closed=false){
 const n=points.length, u=T.MathUtils.clamp(t,0,1)*(closed?n:n-1)
 const k=Math.floor(u),s=u-k
 const at=i=>points[closed?(i+n)%n:T.MathUtils.clamp(i,0,n-1)]
 return [0,1].map(j=>{
  const a=at(k-1)[j],b=at(k)[j],c=at(k+1)[j],d=at(k+2)[j]
  return b+.5*s*(c-a+s*(2*a-5*b+4*c-d+s*(3*(b-c)+d-a)))
 })
}

async function start(){
 const groups = await read('../sora-manequim/groups.json', '1/6 grupos')
 const rails = await read('./rails.json', '2/6 curvas das roupas')
 const iris = await read('../sora-manequim/iris.bin', '3/6 íris')
 const raw = await read('../sora-manequim/pigment.bin', '4/6 pigmentos (8,4 MB)')
 const bodySheet = await swatch('/space-painted/assets/sora_datasheet_3views_1797003051879.jpg', '5/6 referência corpo')
 const hairSheet = await swatch('/space-painted/assets/sora_hair_headsheet_3views_1797003054452.jpg', '6/6 referência cabelo')
 setStatus('Construindo corpo e rosto da Sora…')
 await nextFrame()
 const detail=prepare(new DataView(raw),groups)
 const eyePigment=new Uint8Array(iris)
 const face=modelFace(detail.rest,groups,unit,eyePigment)
 const xyz=face.xyz.slice()
 const mesh=pigmentMesh(xyz,face.rgb,face.indices)
 const {geometry}=mesh
 let previous=[]
 const features={mesh,xyz,colors:face.rgb,pieces:face.parts,dynamic:true,invalidate(){previous=[]},
  update({blink,gaze,brow,open,smile},head){
   const params=[blink,gaze,brow,open,smile]
   if(params.some((v,i)=>v!==previous[i])){
    face.update({blink,gaze,brow,mouth:open,smile})
    previous=params
   }
   xyz.set(face.xyz)
   geometry.attributes.position.applyMatrix4(head)
   geometry.attributes.position.needsUpdate=true
  }}

 const neutral=face.xyz.slice(),neutralRGB=face.rgb.slice()
 function section(tag,y){
  const {start,rows}=rails[tag],p=T.MathUtils.clamp(y-start,0,rows.length-1),a=Math.floor(p)
  const b=Math.min(a+1,rows.length-1)
  return rows[a].map((pair,i)=>pair.map((v,j)=>T.MathUtils.lerp(v,rows[b][i][j],p-a)))
 }
 const parts=[]
 function add(slot,zone,xyz,rgb,indices){
  if(!xyz.length||rgb.length!==xyz.length||xyz.length%3||indices.length%3||
     !xyz.every(Number.isFinite)||!rgb.every(Number.isFinite)||
     !indices.every(i=>Number.isInteger(i)&&i>=0&&3*i<xyz.length))throw Error('Dados inválidos em '+slot)
  const rest=Float32Array.from(xyz,(v,i)=>unit*(i%3===1?753-v:v))
  parts.push({slot,zone,rest,colors:new Uint8Array(new Uint8ClampedArray(rgb).buffer),indices:Array.from(indices)})
 }
 setStatus('Vestindo cabelo e roupas da Sora…')
 await nextFrame()
 const ctx={section,curve,add,sample:bodySheet}
 top(ctx)
 shorts(ctx)
 hair({...ctx,sample:hairSheet})
 setStatus('Iniciando cena 3D…')
 await nextFrame()
 mount({name:'Sora',study:'Estudo 07 · Índigo',unit,arm,features,detail,scale:1.68,whole:true,brows:true,floor:753,
  wardrobe:api=>wardrobe(api,parts,groups,detail,{neutral,neutralRGB,face}),mark:()=>false})
 document.querySelector('#status')?.remove()
}
start().catch(e=>{setStatus('Falha ao carregar: '+(e?.message||String(e)));console.error(e)})
