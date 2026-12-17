import fs from 'node:fs'
import assert from 'node:assert/strict'
import {unit} from '../maya-pigment-rig/rig.js'
import {createMotion as createRig} from './motion.js'
import {cleanPalette} from './palette.js'
import {prepare,sculpt} from './sculpt.js'
const bytes=fs.readFileSync('../maya-pigment/pigment.bin'),n=bytes.length/10
const groups=JSON.parse(fs.readFileSync('../maya-pigment-rig/groups.json'))
const rest=new Float32Array(n*3),base=new Uint8Array(n*3),size=new Float32Array(n).fill(1)
for(let i=0;i<n;i++)for(let k=0;k<3;k++){
 rest[3*i+k]=unit*bytes.readInt16LE(i*10+k*2)/16
 base[3*i+k]=bytes[10*i+6+k]
}
cleanPalette(rest,base,groups,unit)
const face=sculpt(prepare(rest,base,groups,size)),rig=createRig(rest,groups)
const out=rest.slice()
function update(t){
 const state={blink:t,open:t,smile:t,gaze:t,head:t*.5,raise:t,bend:t}
 rig.pose(state,rest,out)
 face.update(state,rig.head)
 assert(face.xyz.every(Number.isFinite))
}
update(0)
const neutral=face.xyz.slice()
console.log(face.xyz.length/3,face.mesh.geometry.index.count/3,'triangles',size.filter(v=>v===0).length,'removed')
for(const {name,start,n,m} of face.pieces){
 const z=[]
 for(let i=start;i<start+(n+1)*(m+1);i++)z.push(face.xyz[i*3+2]/unit)
 console.log(name,Math.min(...z).toFixed(1),Math.max(...z).toFixed(1))
}
update(.5);update(1);update(0);assert.deepEqual(face.xyz,neutral)
const ears=face.pieces.filter(p=>p.name==='orelha')
assert.equal(ears.length,2)
for(const [name,start,end] of groups){
 if(name==='Orelhas')assert(size.subarray(start,end).every(v=>v===0))
}
const [left,right]=ears
for(let i=0;i<(left.n+1)*(left.m+1);i++){
 const a=3*(left.start+i),b=3*(right.start+i)
 assert(Math.abs(neutral[a]+neutral[b])<1e-6)
 assert.equal(neutral[a+1],neutral[b+1])
 assert.equal(neutral[a+2],neutral[b+2])
}
