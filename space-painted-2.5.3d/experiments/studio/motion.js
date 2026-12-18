// Universal Animation Library [Standard], Quaternius · CC0 1.0.
// Rotações globais com pivôs de repouso locais à Luna. Interpolação em tempo contínuo.
import { Vector3, Quaternion } from 'three'
import {clips} from './clips.js'
import {parents,restPivots,legacyCount} from './skeleton.js'
import lunaRest from './luna-rest.json' with {type:'json'}

const stride=3+15*4

export async function loadMotion(rig){
 const rest=rig?.pivots??restPivots(lunaRest)
 const soles=[11,14].flatMap(j=>[-.115,.121].map(z=>[j,new Vector3(rest[j].x,0,z)]))
 return clips.map(({id,name,duration,data})=>{
   const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
   const bytes=new DataView(raw.buffer)
   const values=Float32Array.from({length:raw.length/2},(_,i)=>bytes.getInt16(i*2,true)/32767)
   const count=values.length/stride
   const a=new Quaternion(),b=new Quaternion(),pos=new Vector3(),tmp=new Vector3()
   function apply(t,matrices){
     const frame=(t-Math.floor(t))*count
     const lo=Math.floor(frame)*stride,hi=(lo+stride)%values.length,u=frame-Math.floor(frame)
     const lerp=i=>(1-u)*values[lo+i]+u*values[hi+i]
     for(let j=0;j<15;j++){
       const offset=3+j*4
       a.fromArray(values,lo+offset).normalize()
       b.fromArray(values,hi+offset).normalize()
       a.slerp(b,u)
       pos.copy(rest[j])
       if(j)pos.applyMatrix4(matrices[parents[j]])
       else {pos.x+=lerp(0);pos.z+=lerp(2)}
       matrices[j].makeRotationFromQuaternion(a).setPosition(pos.sub(tmp.copy(rest[j]).applyQuaternion(a)))
     }
     matrices[15].copy(matrices[2])
     matrices[16].copy(matrices[2])
     let floor=Infinity
     for(const [j,p] of soles)floor=Math.min(floor,tmp.copy(p).applyMatrix4(matrices[j]).y)
     for(let i=0;i<legacyCount;i++)matrices[i].elements[13]+=lerp(1)-floor
   }
   return {name,duration,apply,id}
 })
}
