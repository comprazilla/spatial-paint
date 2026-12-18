import assert from 'node:assert/strict'
import fs from 'node:fs'
import {modelFace} from './face.js'
const unit=1.68/708
const groups=JSON.parse(fs.readFileSync('groups.json'))
const raw=fs.readFileSync('pigment.bin')
const xyz=new Float32Array(3*raw.length/10)
for(let i=0;i<xyz.length;i++)xyz[i]=raw.readInt16LE(Math.floor(i/3)*10+i%3*2)*unit/32
const original=xyz.slice()
const model=modelFace(xyz,groups,unit,fs.readFileSync("iris.bin"))
for(let k=0;k<xyz.length;k+=3){
 assert.equal(xyz[k],original[k])
 assert.equal(xyz[k+1],original[k+1])
 if(753-xyz[k+1]/unit>147)assert.equal(xyz[k+2],original[k+2])
}
assert(model.indices.every(i=>i>=0&&3*i<model.xyz.length))
const neutral=model.xyz.slice(),paint=model.rgb.slice()
function height(p){
 const c=3*(p.start+Math.floor(p.n/2)*(p.m+1))
 return Math.abs(model.xyz[c+1]-model.xyz[c+3*p.m+1])/unit
}
const eyes=model.parts.filter(p=>p.name==='olho')
const lips=model.parts.find(p=>p.name==='cavidade oral')
assert.equal(eyes.length,2)
for(const blink of [0,.25,.5,.75,1])for(const mouth of [0,.5,1])for(const gaze of [-1,1]){
 model.update({blink,mouth,gaze,brow:gaze})
 assert(model.xyz.every(Number.isFinite))
 for(const eye of eyes)assert(Math.abs(height(eye)-(411-371.6)*19.85/68.3*(1-blink))<.01)
 assert(Math.abs(height(lips)-7.5*mouth)<.01)
}
model.update({smile:1})
assert(height(lips)>3,'sorriso sem abertura')
const corner=lips.start*3
assert(model.xyz[corner+1]>neutral[corner+1]+.003,'canto sem elevação')
assert(model.xyz[corner]<neutral[corner]-.004,'sorriso estreito')
model.update({smile:1,mouth:1,blink:1})
assert(model.xyz.every(Number.isFinite))
for(const eye of eyes)assert(height(eye)<.001)
model.update()
assert.deepEqual(model.xyz,neutral)
assert.deepEqual(model.rgb,paint)
console.log(model.xyz.length/3,'vertices',model.indices.length/3,'triangles, 32 poses, neutral restored')
