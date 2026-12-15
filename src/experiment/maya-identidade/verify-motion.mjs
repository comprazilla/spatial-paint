import assert from 'node:assert/strict'
import {unit} from '../maya-pigment-rig/rig.js'
import {createMotion,sample,period,seat} from './motion.js'
export function verifyMotion({rest,bones,size,extra,start},arm){
const out=rest.slice()
const rig=createMotion(rest,bones,arm)
assert.equal(extra.parts.filter(p=>p.name.startsWith('unha')).length,20)
assert.equal(extra.parts.filter(p=>p.name.startsWith('dedo do pé')).length,20)
assert(rest.every(Number.isFinite))
const nailPairs=[]
for(let i=0;i<extra.parts.length;i++){
 const part=extra.parts[i]
 if(!part.name.startsWith('unha'))continue
 const digit=extra.parts[i-1]
 const a=start*3+3*Math.floor((part.start+part.end)/2)
 const b=start*3+3*(digit.start+Math.floor(digit.n/2)*(digit.m+1)+Math.round(digit.m*.7))
 nailPairs.push([a,b])
}
function gap(array,i,j){return Math.hypot(array[i]-array[j],array[i+1]-array[j+1],array[i+2]-array[j+2])}
const firstLeg=bones.find(g=>g[0]==='Pernas')[1]*3
const firstArm=bones.find(g=>g[0].startsWith('Braços'))[1]*3
// A single low point can hide an unsupported pelvis. Count distinct
// 5 mm cells in contact on each side and measure the occupied span.
function seatedSupport(){
 const cells=[new Set(),new Set()],height=new Map()
 const key=(x,z)=>Math.round(x*200)*1000+Math.round(z*200)
 for(let j=0;j<firstArm;j+=3){
  const x=out[j],h=out[j+1],z=out[j+2]
  if(Math.abs(z-seat.z)<seat.depth/2&&Math.abs(x)<seat.width/2&&Math.abs(h-seat.height)<.002)
   cells[x>0?1:0].add(key(x,z))
  if(j>=firstLeg&&z>-.26){
   const id=key(x,z)
   height.set(id,Math.max(h,height.get(id)??0))
  }
 }
 const wrist=arm?.wrist[1]??582
 const palm=[1,1]
 for(let j=firstArm;j<rest.length;j+=3){
  const y=1092-rest[j+1]/unit
  if(!size[j/3]||y<wrist+3||y>wrist+49)continue
  const x=out[j],z=out[j+2],k=x>0?1:0
  const h=height.get(key(x,z))
  if(h)palm[k]=Math.min(palm[k],out[j+1]-h)
 }
 for(const [side,set] of cells.entries()){
  const xs=[...set].map(k=>Math.round(k/1000))
  const width=(Math.max(...xs)-Math.min(...xs))*5
  console.log({side,cells:set.size,widthMm:width,palmGapMm:palm[side]*1000})
  assert(set.size>=150&&width>=65,'apoio insuficiente')
  assert(palm[side]>-.004&&palm[side]<.007,'palma fora da coxa')
 }
}
const state={head:0,bend:0,raise:0}

assert.equal(rig.bones.length,16)
rig.pose(state,rest,out)
const neutral=out.slice()
for(const kind of ['sit','walk']){
 let floorError=0,seatGap=Infinity,drift=0
 const positions=[]
 for(let i=0;i<=80;i++){
  const t=i/80*(kind==='walk'?period:2)
  const s=sample(kind,t,arm)
  rig.pose(state,rest,out,s)
  for(const [a,b] of nailPairs)assert(Math.abs(gap(out,a,b)-gap(rest,a,b))<1e-6,'unha deslizou')
  let topGap=Infinity
  const feet=[1,1]
  for(let j=0;j<out.length;j+=3){
   const h=out[j+1],y=1092-rest[j+1]/unit
   assert(Number.isFinite(h))
   if(size[j/3]&&y>1052){
    const k=rest[j]>0?0:1
    feet[k]=Math.min(feet[k],h)
   }
   if(kind==='sit'&&Math.abs(out[j])<=seat.width/2&&Math.abs(out[j+2]-seat.z)<=seat.depth/2)
    topGap=Math.min(topGap,h-seat.height)
  }
  assert(Math.min(...feet)>-.001,'pé abaixo do piso')
  floorError=Math.max(floorError,Math.abs(Math.min(...feet)))
  if(kind==='sit'){
   assert(Math.max(...feet)<.002,'pé suspenso ao sentar')
   seatGap=Math.min(seatGap,topGap)
   if(i===80)seatedSupport()
   if(i===80)assert(Math.abs(topGap)<.002,'sem contato no assento')
  }else{
   // Compare ankle world Z over the stationary part of each stance.
   for(const k of [0,1]){
    const p=(i/80+.5*k)%1
    const z=rig.bones[12+3*k].matrixWorld.elements[14]
    if(p<.43&&positions[k]!=null)drift=Math.max(drift,Math.abs(z-positions[k]))
    positions[k]=p<.43?z:null
   }
  }
 }
 assert(floorError<.002)
 if(kind==='sit')assert(seatGap>-.002,'penetração do banco')
 else assert(drift<.001,'deslizamento no apoio')
 console.log(kind,{floorErrorMm:floorError*1000,seatGapMm:Number.isFinite(seatGap)?seatGap*1000:null,driftMm:drift*1000})
}
rig.pose(state,rest,out)
assert.deepEqual(out,neutral)

}
