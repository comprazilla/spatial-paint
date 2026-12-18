import assert from 'node:assert/strict'
import {details} from './extremities.js'
const {rest,parts,indices}=details()
assert(rest.every(Number.isFinite))
assert(indices.every(i=>i>=0&&3*i<rest.length))
let largest=0
for(const p of parts){
 if(!p.name.startsWith('unha'))continue
 const surface=parts[parts.indexOf(p)-1]
 assert(surface.name.startsWith('dedo'))
 let max=0
 for(let j=3*p.start;j<3*p.end;j+=3){
  let nearest=Infinity
  for(let i=3*surface.start;i<3*surface.end;i+=3){
   const d=(rest[j]-rest[i])**2+(rest[j+1]-rest[i+1])**2+(rest[j+2]-rest[i+2])**2
   nearest=Math.min(nearest,d)
  }
  max=Math.max(max,Math.sqrt(nearest))
 }
 largest=Math.max(max,largest)
}
console.log(rest.length/3,'vertices',indices.length/3,'triangles. Max nail to nearest digit vertex (mm)',largest*1000)
assert(largest<.002)
for(const side of [1,-1]){
 const a=parts.find(p=>p.side===side&&p.name==='peito do pé')
 const b=parts.find(p=>p.side===side&&p.name==='planta')
 for(const u of [0,a.n])for(let j=0;j<=a.m;j++){
  const k=u*(a.m+1)+j
  for(let d=0;d<3;d++)assert.equal(rest[3*(a.start+k)+d],rest[3*(b.start+k)+d])
 }
}

// Compare facing margins at the same depth, excluding the web and tip.
function margin(part,outer,z){
 const first=3*(part.start+(outer?part.n*(part.m+1):0))
 for(let k=first;k<first+3*part.m;k+=3){
  if(rest[k+2]<=z && z<=rest[k+5]){
   const t=(z-rest[k+2])/(rest[k+5]-rest[k+2])
   return part.side*(rest[k]+t*(rest[k+3]-rest[k]))
  }
 }
 assert.fail('Missing toe margin')
}
for(const side of [1,-1]){
 const toes=parts.filter(p=>p.side===side&&p.name.startsWith('dedo do pé')).filter((_,i)=>i%2===0)
 assert.equal(toes.length,5)
 for(let i=1;i<5;i++){
  for(const depth of [98,100,102]){
   const z=depth/1000
   const gap=1000*(margin(toes[i],false,z)-margin(toes[i-1],true,z))
   assert(i===1?gap>1:gap>.2&&gap<.8,`toe gap ${i} at ${depth} mm = ${gap}`)
  }
 }
}
