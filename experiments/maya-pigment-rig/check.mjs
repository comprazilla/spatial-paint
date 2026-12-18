import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createRig,unit} from './rig.js'
import {createFace} from './face.js'
const bytes=fs.readFileSync('../maya-pigment/pigment.bin'),n=bytes.length/10
const groups=JSON.parse(fs.readFileSync('./groups.json'))
const rest=new Float32Array(n*3),base=new Uint8Array(n*3)
for(let i=0;i<n;i++)for(let k=0;k<3;k++){
 rest[3*i+k]=unit*bytes.readInt16LE(i*10+k*2)/16
 base[3*i+k]=bytes[10*i+6+k]
}
const rig=createRig(rest,groups),face=createFace(rest,groups)
const local=rest.slice(),out=rest.slice(),rgb=base.slice()
function update(amount){
 const state={blink:amount,open:amount,smile:amount,head:.45*amount,bend:1.4*amount,raise:.92*amount}
 face.deform(state,local,base,rgb);rig.pose(state,local,out);face.interior(state,rig.head)
 assert(out.every(Number.isFinite)&&face.innerXYZ.every(Number.isFinite))
}
update(0)
const neutral=out.slice()
const finger=groups.find(([s])=>s==='Dedo 2')[1]*3
const dist=i=>Math.hypot(out[i]-neutral[i],out[i+1]-neutral[i+1],out[i+2]-neutral[i+2])
update(1)
assert(dist(finger)>.18)
assert(dist(groups.find(([s])=>s==='Pernas')[1]*3)===0)
base.set([40,80,120],finger)
rgb.set(base.subarray(finger,finger+3),finger)
update(.4);update(0)
assert.deepEqual(out,neutral)
assert.deepEqual(rgb,base)
console.log('OK',n,rig.bones.length,'bones, pose and pigment round-trip')
