import assert from 'node:assert/strict'
import {createRig} from '../experiments/studio/rig.js'
import {createJacket} from '../experiments/studio/jacket.js'
import {createSleeves} from '../experiments/studio/sleeves.js'
const rig=createRig(), coat=createJacket(rig), sleeves=createSleeves(rig)
let start,previous,maxGrip=0,maxStep=0
for(let i=0;i<=420;i++){
 const path=rig.pose('zip',i/420)
 assert(path.open>=-1e-8&&path.open<=1.00001)
 if(i===210)assert(Math.abs(path.open-1)<1e-8)
 if(i===0||i===420)assert(Math.abs(path.open)<1e-8)
 for(const {touch,aim,pads} of path.contacts){
   if(touch<.9999)continue
   const gap=pads[0].clone().lerp(pads[1],.5).distanceTo(aim)
   maxGrip=Math.max(maxGrip,gap)
 }
 if(i%6===0)for(const item of [coat,sleeves]){
   item.update(path)
   item.object.traverse(m=>{
     if(m.isMesh)assert(m.geometry.attributes.position.array.every(Number.isFinite),m.name)
   })
 }
 const pose=rig.matrices.flatMap(m=>m.elements)
 assert(pose.every(Number.isFinite))
 if(previous)maxStep=Math.max(maxStep,...pose.map((x,k)=>Math.abs(x-previous[k])))
 if(!i)start=pose
 if(i===420)assert(pose.every((x,k)=>Math.abs(x-start[k])<1e-7))
 previous=pose
}
console.log({maxGripMM:maxGrip*1000,maxStep})
assert(maxGrip<.002)
assert(maxStep<.2)
