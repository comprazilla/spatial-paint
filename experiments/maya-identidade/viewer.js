import {mount} from './studio.js'
import {unit} from '../maya-pigment-rig/rig.js'
import {prepare,sculpt} from './sculpt.js'
import {cleanPalette} from './palette.js'
const groups=await (await fetch('../maya-pigment-rig/groups.json')).json()
const raw=new DataView(await (await fetch('../maya-pigment/pigment.bin')).arrayBuffer())
import {attach} from './extremities.js'
const n=raw.byteLength/10
let rest=new Float32Array(n*3),base=new Uint8Array(n*3),size=new Float32Array(n)
if(n!==groups.at(-1)[2])throw Error('Registro de pigmentos incompatível')
for(let i=0;i<n;i++){
 for(let j=0;j<3;j++){
  rest[3*i+j]=raw.getInt16(i*10+j*2,true)*unit/16
  base[3*i+j]=raw.getUint8(i*10+6+j)
 }
 size[i]=raw.getUint8(i*10+9)*.023
}
cleanPalette(rest,base,groups,unit)
const features=sculpt(prepare(rest,base,groups,size))
const detail=attach(rest,base,size,groups)
mount({name:'Maya',study:'Estudo 05 · Identidade',unit,features,detail})
