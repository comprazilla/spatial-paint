import {groom} from './hair.js'
import * as T from 'three'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from '../sora-manequim/body.js'
import {createFeatures} from './face.js'
import {wardrobe} from './wardrobe.js'
import {build as casual} from './casual.js'
import {build as dress} from './dress.js'
import {build as shoes} from './shoes.js'

async function read(path){
 const res=await fetch(path)
 if(!res.ok)throw Error(path)
 return path.endsWith('.json')?res.json():res.arrayBuffer()
}
async function swatch(url){
 const image=new Image()
 image.src=url
 await image.decode()
 const {width,height}=image
 const canvas=new OffscreenCanvas(width,height)
 const ctx=canvas.getContext('2d')
 ctx.drawImage(image,0,0)
 const {data}=ctx.getImageData(0,0,width,height)
 return (x,y)=>{
  const i=4*(T.MathUtils.clamp(Math.round(y),0,height-1)*width+T.MathUtils.clamp(Math.round(x),0,width-1))
  return [data[i],data[i+1],data[i+2]]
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
 const [profile,rails,raw,iris,white,red]=await Promise.all([
  ...['profile.json','rails.json','body.bin','iris.bin'].map(read),
  swatch('../assets/elianafolha1.webp'),swatch('../assets/elianafolha2.webp')])
 const detail=prepare(new DataView(raw),profile.groups)
 for(let i=3*detail.start;i<detail.base.length;i+=3){
  detail.base[i+1]=Math.max(0,detail.base[i+1]-12)
  detail.base[i+2]=Math.max(0,detail.base[i+2]-16)
 }
 const features=createFeatures(detail,profile.groups,new Uint8Array(iris),profile.scales.width.head,profile.scales.depth.head)
 function section(tag,y){
  const {start,rows}=rails[tag],p=T.MathUtils.clamp(y-start,0,rows.length-1),a=Math.floor(p)
  const b=Math.min(a+1,rows.length-1)
  return rows[a].map((pair,i)=>pair.map((v,j)=>T.MathUtils.lerp(v,rows[b][i][j],p-a)))
 }
 const parts=[], hair=[]
 function add(slot,zone,xyz,rgb,indices){
  if(!xyz.length||rgb.length!==xyz.length||xyz.length%3||indices.length%3||
     !xyz.every(Number.isFinite)||!rgb.every(Number.isFinite)||
     !indices.every(i=>Number.isInteger(i)&&i>=0&&3*i<xyz.length))throw Error('Dados inválidos em '+slot)
  const rest=Float32Array.from(xyz,(v,i)=>unit*(i%3===1?753-v:v))
  const target=slot==='hair'?hair:parts
  target.push({slot,zone,rest,colors:new Uint8Array(new Uint8ClampedArray(rgb).buffer),indices:Array.from(indices)})
 }
 groom({sample:red,add:(...args)=>add('hair',...args)})
 casual({section,curve,add,sample:white})
 dress({section,curve,add,sample:red})
 shoes({section,curve,add,sample:white})
 mount({name:'Eliana',study:'Gerador · V2',unit,arm,features,detail,scale:1.68,whole:true,brows:true,floor:753,
   wardrobe:api=>wardrobe(api,parts,profile.groups,hair),mark:()=>false})
 document.querySelector('#status').remove()
}
start().catch(e=>{document.querySelector('#status').textContent='Falha ao carregar: '+e.message;console.error(e)})
