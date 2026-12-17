import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from './body.js'
import {modelFace} from './face.js'

async function read(path){
 const res=await fetch(path)
 if(!res.ok)throw Error(`${path} (HTTP ${res.status})`)
 return path.endsWith('.json')?res.json():res.arrayBuffer()
}
async function start(){
 const status=document.createElement('div')
 status.id='status'
 status.style.cssText='position:fixed;top:43%;width:100%;text-align:center;color:#fff4e6;font:14px system-ui;z-index:20'
 status.textContent='Preparando Sora · Manequim…'
 document.body.style.background='#22222c'
 document.body.appendChild(status)
 const [groups,raw,iris]=await Promise.all([read('./groups.json'),read('./pigment.bin'),read('./iris.bin')])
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
 mount({name:'Sora',study:'Estudo 07 · Manequim',unit,arm,features,detail,
  scale:1.68,whole:true,brows:true,floor:753,
  mark:(x,y,z)=>(Math.abs(x-21)+Math.abs(y-128)<3.4&&z>23)||(Math.abs(y-332)<3.5&&x>90)})
 status.remove()
}
start().catch(e=>{
 const el=document.querySelector('#status')||document.body
 el.textContent='Falha ao carregar: '+(e?.message||String(e))
 console.error(e)
})
