import {Vector3,Matrix4,Quaternion,Euler,MathUtils} from 'three'
import {pathAt} from './zip-path.js'
const V=(...p)=>new Vector3(...p),Q=()=>new Quaternion()
const rot=(...p)=>Q().setFromEuler(new Euler(...p))
const {smoothstep:s}=MathUtils
const tips=[[.3448,.8069,-.1797],[.349,.7399,-.1933]]

// Alvos das polpas medidos na mão aberta. A dobra intermediária preserva
// o comprimento das três falanges e orienta a unha para fora da pega.
function pinch({P,M,place},joints,f,side,wrist,amount){
 const [a,b,c]=joints
 const tip=V(...tips[f]);tip.x*=side
 const first=P[b].clone().sub(P[a]), last=P[c].clone().sub(P[b])
 const end=tip.sub(P[c])
 const target=P[wrist].clone().add(V(side*(f?.054:.068),-.091,.039))
 const line=target.sub(P[a])
 const l=first.length(),r=last.length()+end.length()
 const d=MathUtils.clamp(line.length(),Math.abs(l-r)+.0001,l+r-.0001)
 const u=(l*l-r*r+d*d)/(2*d)
 const pole=f?V(side*.2,-1,-.3):V(side,.1,-.35)
 const joint=line.clone().normalize().multiplyScalar(u)
   .addScaledVector(pole.sub(pole.clone().projectOnVector(line)).normalize(),Math.sqrt(Math.max(0,l*l-u*u)))
 const distal=line.normalize().multiplyScalar(d).sub(joint)
 const base=Q().setFromRotationMatrix(M[wrist])
 for(const [j,from,to,parent] of [[a,first,joint,wrist],[b,last,distal,a],[c,end,distal,b]]){
   const q=Q().setFromUnitVectors(from.clone().normalize(),to.clone().normalize())
   place(j,P[j].clone().applyMatrix4(M[parent]),base.clone().multiply(Q().slerp(q,amount)))
 }
 return V(side*tips[f][0],tips[f][1],tips[f][2]).applyMatrix4(M[c])
}
export function zipPose(t,ctx){
 const {P,M,sides,local,place,point,chain}=ctx
 const phase=(a,b,c,d)=>s(t,a,b)*(1-s(t,c,d))
 const tau=2*Math.PI*t,breath=Math.sin(tau*2-.7)
 const attention=phase(.018,.174,.783,.942)
 const brace=phase(.075,.193,.822,.963)
 const down=phase(.245,.477,.546,.8)
 const sway=.009*Math.sin(tau+.2)+.011*down
 const yaw=-.055*attention+.083*down+.018*Math.sin(tau*2)
 place(0,P[0].clone().add(V(sway,-.013-.004*down,.005*brace)),rot(0,-.045*down,-sway*.6))
 local(17,rot(.024*attention+.018*down,yaw*.4,.006*breath))
 local(1,rot(.016*attention+.034*down+.009*breath,yaw*.6,.024*attention-.04*down))
 local(18,Q())
 local(19,rot(.075*attention+.064*down,0,-.022*attention))
 local(2,rot(.11*attention+.115*down+.013*breath,-.036*attention+.046*down,-.056*attention+.066*down))
 M[15].copy(M[2])
 local(16,rot(-.10*attention-.19*phase(.27,.52,.59,.83)+.018*breath,.012*breath,.045*Math.sin(tau-.4)),2)
 const path=pathAt({matrices:M},t)
 path.contacts=[]
 for(const {arm,leg,clav,sign,twist,toe,digits} of sides){
   const pull=sign<0
   const reach=pull?phase(.038,.178,.845,.99):phase(.022,.121,.9,.983)
   const touch=pull?path.pull:path.hold
   const near=pull?phase(.135,.19,.83,.88):phase(.09,.133,.892,.94)
   local(clav,rot(.022*reach,-sign*(.19*reach+.028*path.travel),sign*(pull?.08-.17*down:-.09)*reach))
   chain(leg,P[leg+2].clone().add(V(sign*.013,0,sign*.039)),V(sign*.18,0,1),rot(0,sign*.09,0))
   M[toe].copy(M[leg+2])
   // Palma voltada ao tecido, com o cotovelo livre na lateral.
   const up=pull?.30-.91*path.open+.09*path.travel:-.66+.06*path.travel
   const face=Q().setFromRotationMatrix(new Matrix4().makeBasis(V(0,sign,0),V(sign,0,0),V(0,0,-1)))
   const grabbed=rot(-.16,sign*.14,-sign*up).multiply(face)
   const idle=rot(-.26+.06*breath,-sign*.93,sign*.06)
   const hand=idle.slerp(grabbed,reach)
   const aim=pull?path.tab:path.anchor
   const pinchOffset=V(sign*.061,-.091,.039).applyQuaternion(grabbed)
   const target=aim.clone().sub(pinchOffset)
   // Centralizar a lingueta entre as polpas, incluindo a espessura do polegar.
   target.addScaledVector(V(sign*.0018,-.0046,.0017).applyQuaternion(grabbed),touch)
   target.z+=.025*(1-near)
   target.x+=sign*.019*(1-near)
   const wrist=V(sign*(.215+.007*breath),.86+.008*breath,.043+.018*Math.sin(tau+sign))
     .lerp(target,reach)
   const arch=4*reach*(1-reach)
   wrist.z+=arch*(pull?.167:.096)
   wrist.x+=sign*arch*(pull?.044:.019)
   wrist.y+=arch*(pull?.023:.012)
   const elbow=pull?.71+.16*down+.09*path.travel:.62+.085*Math.sin(tau-.65)
   chain(arm,wrist,V(sign*elbow,-.91,-.4-.07*path.travel),hand)
   const axis=point(arm+2).sub(point(arm+1)).normalize()
   const forearm=Q().setFromRotationMatrix(M[arm+1])
   const relative=hand.clone().multiply(forearm.clone().invert())
   if(relative.w<0)relative.set(-relative.x,-relative.y,-relative.z,-relative.w)
   const proj=V(relative.x,relative.y,relative.z).dot(axis)
   const roll=2*Math.atan2(proj,relative.w)
   for(let k=0;k<2;k++){
     const q=Q().setFromAxisAngle(axis,roll*(k?.87:.42)).multiply(forearm)
     place(twist+k,P[twist+k].clone().applyMatrix4(M[arm+1]),q)
   }
   const pads=[]
   for(const [f,joints] of digits.entries()){
     if(f<2){
       pads.push(pinch(ctx,joints,f,sign,arm+2,.14+.26*reach+.60*touch))
     }else{
       const bend=.1+.045*f+.075*reach+(.36+.035*f)*touch+.018*breath
       joints.forEach((j,n)=>local(j,rot(-[.98,1.22,.78][n]*bend,0,n?0:-sign*(.18-.048*f)*bend)))
     }
   }
   path.contacts.push({touch,aim,pads})
 }
 return path
}
