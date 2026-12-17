import {build as hair} from './hair.js'
import {build as top} from './top.js'
import {build as shorts} from './shorts.js'
import {wardrobe} from './layers.js'
import {modelFace} from '../sora-manequim/face.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import * as T from 'three'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from '../sora-manequim/body.js'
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
 const [groups,rails,raw,iris,bodySheet,hairSheet]=await Promise.all([
  ...['../sora-manequim/groups.json','rails.json','../sora-manequim/pigment.bin','../sora-manequim/iris.bin'].map(read),
  swatch('/src/assets/images/sora_datasheet_3views_1797003051879.jpg'),
  swatch('/src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg')])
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
 const ctx={section,curve,add,sample:bodySheet}
 top(ctx)
 shorts(ctx)
 hair({...ctx,sample:hairSheet})
 mount({name:'Sora',study:'Estudo 07 · Índigo',unit,arm,features,detail,scale:1.68,whole:true,brows:true,floor:753,
  wardrobe:api=>wardrobe(api,parts,groups,detail,{neutral,neutralRGB,face}),mark:()=>false})
 document.querySelector('#status').remove()
}
start().catch(e=>{document.querySelector('#status').textContent='Falha ao carregar: '+e.message;console.error(e)})
