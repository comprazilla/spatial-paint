import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {Vector3,BufferAttribute,BufferGeometry} from 'three'
import {createRig} from '../experiments/mechas/rig.js'
import {bindPigments} from '../experiments/pipeline/point-rig.js'

for (const name of ['industrial','atlas']) {
 const file='experiments/mechas/'+name
 const raw=await readFile(file+'.bin')
 const ids=await readFile(file+'.rig')
 assert.equal(ids.length*10,raw.length)
 const xyz=new Float32Array(ids.length*3)
 for(let i=0;i<ids.length;i++)for(let j=0;j<3;j++)xyz[i*3+j]=raw.readInt16LE(10*i+2*j)*.002/16
 const rest=new BufferAttribute(xyz,3)
 const geometry=new BufferGeometry().setAttribute('position',rest)
 const rig=createRig(name)
 const sample=bindPigments(geometry,ids,rig,.134)
 const p=new Vector3(),q=new Vector3()
 for(const mode of ['walk','inspect','rest']){
  rig.update(mode,.39*rig.period(mode),1)
  for(let i=1;i<rig.parents.length;i++){
   p.copy(rig.pivots[i]).applyMatrix4(rig.matrices[i])
   q.copy(rig.pivots[i]).applyMatrix4(rig.matrices[rig.parents[i]])
   assert(p.distanceTo(q)<1e-10)
  }
  let moved=0,flexed=0
  for(let i=0;i<ids.length;i++){
   sample(i,p,0)
   sample(i,q,1)
   assert(Number.isFinite(p.x+p.y+p.z+q.x+q.y+q.z))
   if(p.distanceToSquared(q)>1e-16)flexed++
   if(!p.equals(q.fromBufferAttribute(rest,i)))moved++
  }
  if(mode==='rest')assert.equal(moved+flexed,0)
  else assert(moved>0&&flexed>0)
  console.log(name,mode,ids.length,{moved,flexed})
 }
}
