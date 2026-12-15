import * as T from 'three'
import assert from 'node:assert/strict'
import {arm,unit} from '../sora-manequim/body.js'
import {createMotion,sample,period} from '../maya-identidade/motion.js'
import {bindHair,groom} from './hair.js'

const parts=[]
groom({sample:()=>[165,53,21],add(zone,xyz,rgb,indices){
 assert.equal(xyz.length,rgb.length)
 assert(xyz.every(Number.isFinite)&&rgb.every(Number.isFinite))
 assert(indices.every(i=>Number.isInteger(i)&&i>=0&&i<xyz.length/3))
 const rest=Float32Array.from(xyz,(v,i)=>unit*(i%3===1?753-v:v))
 parts.push({zone,rest,indices,colors:new Uint8Array(rgb)})
 console.log(zone,rest.length/3,'vertices',indices.length/3,'triangles')
}})
const wig=bindHair(new T.Scene(),parts)
const empty=new Float32Array(0),rig=createMotion(empty,[],arm)
const vector=new T.Vector3()
function pose(action,time,head=0){
 const state={head,bend:0,raise:0}
 const movement=sample(action,time,arm)
 rig.pose(state,empty,empty,movement)
 wig.pose(state,movement,rig)
}
function verify(){
 for(const [i,{mesh,zone}] of wig.pieces.entries()){
  const {rest}=parts[i],points=mesh.geometry.attributes.position.array
  assert(points.every(Number.isFinite))
  for(let k=0;k<rest.length;k+=3){
   if((zone==='lock'||zone==='waves')&&753-rest[k+1]/unit>115)continue
   vector.fromArray(rest,k).applyMatrix4(rig.head)
   assert(Math.hypot(points[k]-vector.x,points[k+1]-vector.y,points[k+2]-vector.z)<1e-6)
  }
 }
}
wig.show('full',true)
const positions=()=>wig.pieces.map(p=>p.mesh.geometry.attributes.position.array.slice())
pose('idle',0)
const original=positions()
for(const action of ['walk','sit']){
 for(let i=0;i<=12;i++){
  pose(action,(action==='walk'?period:2)*i/12,.55*Math.sin(i))
  wig.tick(1/30)
  verify()
 }
}
pose('idle',0,.58)
const start=positions()
for(let i=0;i<120;i++)wig.tick(1/60)
const end=positions()
for(const [i,{zone}] of parts.entries()){
 const moving=['waves','lock'].includes(zone)
 assert.equal(start[i].some((v,j)=>Math.abs(end[i][j]-v)>.001),moving)
}
pose('idle',0)
for(let i=0;i<180;i++)wig.tick(1/60)
assert.deepEqual(positions(),original)
console.log('Raízes fixas, pontas móveis e retorno ao repouso OK')
