import fs from 'node:fs'
import {unit} from '../maya-pigment-rig/rig.js'
import {verifyMotion} from './verify-motion.mjs'
const data=fs.readFileSync('../maya-pigment/pigment.bin')
import {attach} from './extremities.js'
const raw=new Float32Array(data.length/10*3)
for(let i=0;i<raw.length;i++)raw[i]=data.readInt16LE(Math.floor(i/3)*10+(i%3)*2)*unit/16
const groups=JSON.parse(fs.readFileSync('../maya-pigment-rig/groups.json'))
verifyMotion(attach(raw,new Uint8Array(raw.length),new Float32Array(raw.length/3).fill(1),groups))
