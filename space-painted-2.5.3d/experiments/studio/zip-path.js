import {Vector3,MathUtils} from 'three'
const {smoothstep:s,lerp}=MathUtils
const profile=[
 // altura, frente no centro, frente sobre as laterais
 [.94,.101,.101],[1,.106,.106],[1.08,.099,.099],[1.16,.113,.111],
 [1.20,.125,.124],[1.24,.135,.130],[1.28,.118,.116],
 [1.32,.087,.078],[1.36,.062,.056],[1.39,.056,.048]
]
function depth(y,x){
 y=MathUtils.clamp(y,.94,1.39)
 const i=Math.max(1,profile.findIndex(row=>row[0]>=y))
 const a=profile[i-1],b=profile[i]
 const v=(y-a[0])/(b[0]-a[0])
 return lerp(lerp(a[1],b[1],v),lerp(a[2],b[2],v),s(Math.abs(x),.01,.065))
    -.034*s(Math.abs(x),.064,.125)
}
export function pathAt(rig,t){
 const phase=(a,b,c,d)=>s(t,a,b)*(1-s(t,c,d))
 const hold=phase(.114,.18,.839,.915)
 const pull=phase(.169,.226,.796,.85)
 // Pequena tomada de folga antes do curso longo, hesitação na volta.
 const open=.065*phase(.227,.269,.754,.794)+.935*s(t,.269,.456)
    -.40*s(t,.539,.653)-.535*s(t,.647,.754)
 const y=1.365-.389*open
 const travel=phase(.218,.248,.422,.484)-phase(.511,.561,.764,.807)
 const tension=hold*(.003+.007*open+.004*travel)
 const M=rig.matrices
 function world(x,h,z){
   const p=new Vector3(x,h,z)
   if(h>1.08)return p.applyMatrix4(M[1])
   const b=h<1.015?0:17,a=b===0?17:1
   return p.clone().applyMatrix4(M[b]).lerp(p.applyMatrix4(M[a]),
     b===0?s(h,.94,1.015):s(h,1.015,1.08))
 }
 function local(side,h){
   const spread=s(h-y,0,.135)*(.045+.048*s(h,1.03,1.195)-.029*s(h,1.25,1.38))
   const drag=tension*(1-s(h,.98,1.15))
   const x=side*(.0036+spread)+drag-.005*pull*Math.exp(-((h-y)**2)/.006)
   const z=depth(h,x)+.016*spread/.093+.009*pull*Math.exp(-((h-y)**2)/.003)
   return new Vector3(x,h,z)
 }
 function edge(side,h){
   const p=local(side,h)
   return world(p.x,p.y,p.z)
 }
 const center=local(0,y)
 const slider=world(center.x,y,center.z+.005)
 const tab=world(center.x-.011*pull,y-.028+pull*(.021-.011*travel),center.z+.014+.025*pull)
 const anchor=world(.077+tension,.969-.006*hold,.096+.013*hold)
 return {t,hold,pull,open,y,world,local,edge,slider,tab,anchor,travel}
}
