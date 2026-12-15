import fs from 'node:fs'
import {verifyMotion} from '../maya-identidade/verify-motion.mjs'
import {prepare,arm,unit} from '../sora-manequim/body.js'
import {modelFace} from '../sora-manequim/face.js'

const id=process.argv[2]||'atlas'
if(!/^[a-z][a-z0-9_-]{0,47}$/.test(id))throw Error('Id inválido')
const load=file=>fs.readFileSync(new URL('./personagens/'+id+'/'+file,import.meta.url))
const raw=load('pigment.bin')
const groups=JSON.parse(load('groups.json'))
const {scales}=JSON.parse(load('profile.json'))
const detail=prepare(new DataView(raw.buffer,raw.byteOffset,raw.byteLength),groups)
modelFace(detail.rest,groups,unit,load('iris.bin'))
for(const [tag,a,b] of groups){
 if(tag!=='head'&&tag!=='ear')continue
 for(let i=3*a;i<3*b;i+=3){
   detail.rest[i]*=scales.width.head
   detail.rest[i+2]*=scales.depth.head
 }
}
verifyMotion(detail,arm)
