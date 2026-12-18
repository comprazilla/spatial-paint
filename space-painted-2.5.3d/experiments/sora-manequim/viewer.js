import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {mount} from '../maya-identidade/studio.js'
import {prepare,arm,unit} from './body.js'
import {modelFace} from './face.js'

const groups=await (await fetch('./groups.json')).json()
const detail=prepare(new DataView(await (await fetch('./pigment.bin')).arrayBuffer()),groups)
const eyePigment=new Uint8Array(await (await fetch('./iris.bin')).arrayBuffer())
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
