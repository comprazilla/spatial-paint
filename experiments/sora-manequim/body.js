import {details} from '../maya-identidade/extremities.js'
import {unit as local} from '../maya-pigment-rig/rig.js'
export const unit=1.68/708
// Only convert the articulation landmarks. The deposits stay in metres.
const pivot=(x,y,z)=>[x*unit/local,1092-(753-y)*unit/local,z*unit/local]
export const arm={
 shoulder:pivot(51,196,-5),elbow:pivot(87,285,-8),wrist:pivot(130,361,3),
 axis:[.54,.14],rollCenter:[47,12],inward:.29,reach:.04,flex:.679,twist:.62,hand:.145,toe:96
}
export function prepare(data,groups){
const n=data.byteLength/10
if(groups.at(-1)[2]!==n)throw Error('Dados de pigmento incompatíveis')
const rest=new Float32Array(n*3),rgb=new Uint8Array(n*3),size=new Float32Array(n)
for(let i=0;i<n;i++){
 for(let j=0;j<3;j++){
  rest[i*3+j]=data.getInt16(i*10+j*2,true)*unit/32
  rgb[i*3+j]=data.getUint8(i*10+6+j)
 }
 size[i]=data.getUint8(i*10+9)/80
}
const ends=details(),tipRest=ends.rest
for(const [tag,a,b] of ends.groups){
 const hand=tag.startsWith('Dedo')
 for(let i=3*a;i<3*b;i+=3){
  const s=Math.sign(tipRest[i]),x=Math.abs(tipRest[i])/local,y=tipRest[i+1]/local,z=tipRest[i+2]/local
  if(hand){
   const across=x-155,along=1092-y-582
   tipRest[i]=s*(130+.70*across+.14*along)*unit
   tipRest[i+1]=(392-.74*along+.14*across)*unit
   tipRest[i+2]=(3+.76*(z-26)-.05*along)*unit
  }else{
   tipRest[i]=s*(22+(x-42)*.74)*unit
   tipRest[i+1]=(y-1)*.78*unit
   tipRest[i+2]=(-9+(z+14)*.77)*unit
  }
  for(let k=0;k<3;k++)ends.base[i+k]=Math.min(255,ends.base[i+k]+[7,13,14][k])
 }
}
const labels={head:'Rosto',ear:'Orelhas',torso:'Tronco',leg:'Pernas',arm:'Braços'}
const bones=groups.map(([tag,a,b])=>[labels[tag],a,b])
for(const [tag,a,b] of ends.groups)bones.push([tag,n+a,n+b])
function join(a,b){
 const result=new a.constructor(a.length+b.length)
 result.set(a);result.set(b,a.length)
 return result
}
return {rest:join(rest,tipRest),base:join(rgb,ends.base),size:join(size,new Float32Array(tipRest.length/3).fill(1)),extra:ends,start:n,bones}
}
