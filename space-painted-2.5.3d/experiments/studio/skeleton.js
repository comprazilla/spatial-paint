// O índice de uma junta é sua posição no contrato. A hierarquia pode
// apontar para uma posição posterior, pois os 17 primeiros slots são históricos.
import {Vector3} from 'three'
import spec from './skeleton.json' with {type:'json'}

export const {version,legacyCount}=spec
export const joints=Object.freeze(spec.joints.map(j=>Object.freeze(j)))
export const joint=Object.freeze(Object.fromEntries(joints.map(({id},i)=>[id,i])))
export const names=Object.freeze(joints.map(j=>j.label))
export const hierarchy=Object.freeze(joints.map(j=>j.parent===null?-1:joint[j.parent]))
// Interromper a carga se um contrato editado tiver um ciclo ou um pai ausente.
for(const [i,j] of joints.entries()){
 let n=i
 for(let k=0;n!==-1;k++){
   if(k>=joints.length||!Number.isInteger(n))throw Error('Hierarquia inválida em '+j.id)
   n=hierarchy[n]
 }
}
export const parents=Object.freeze(hierarchy.map((p,i)=>{
 if(i<legacyCount)while(p>=legacyCount)p=hierarchy[p]
 return p
}))

export function restPivots(profile){
 if(profile?.skeleton!==version)throw Error('Versão de esqueleto incompatível')
 const data=profile.pivots
 for(const id of Object.keys(data??{})){
   if(!Object.hasOwn(joint,id))throw Error('Junta desconhecida: '+id)
 }
 const pivots=joints.map(({id})=>{
   const xyz=data?.[id]
   if(!Array.isArray(xyz)||xyz.length!==3||!xyz.every(Number.isFinite))
     throw Error('Pivô ausente ou inválido: '+id)
   return new Vector3(...xyz)
 })
 for(const [i,p] of hierarchy.entries()){
   if(p>=0&&i!==joint.hair&&pivots[i].distanceToSquared(pivots[p])<1e-12)
     throw Error('Segmento sem comprimento: '+joints[i].id)
 }
 return pivots
}

export const sides=Object.freeze(['R','L'].map((side,index)=>{
 const get=key=>joint[key+'.'+side]
 const digits=['thumb','index','middle','ring','little'].map(f=>
   Object.freeze([1,2,3].map(n=>get(f+n))))
 return Object.freeze({arm:get('upperArm'),leg:get('thigh'),clav:get('clavicle'),
   twist:get('twist1'),toe:get('toe'),digits:Object.freeze(digits),sign:index?1:-1})
}))
