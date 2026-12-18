import {version,joints,joint,names,hierarchy,parents,restPivots,sides,legacyCount} from './skeleton.js'
import lunaRest from './luna-rest.json' with {type:'json'}
import {zipPose} from "./zip-pose.js"
import {Vector3, Quaternion, Matrix4, Euler, MathUtils} from 'three'

const V=(...a)=>new Vector3(...a), Q=()=>new Quaternion()
const e=(...a)=>Q().setFromEuler(new Euler(...a))
const unit=1.68/856, smooth=MathUtils.smoothstep

export function createRig(profile=lunaRest){
 const P=restPivots(profile)
 const {lumbar,upperChest:spine,neck}=joint
 const M=P.map(()=>new Matrix4())
 function weights(g,ids,tags){
   const links=g.attributes.linkData, pos=g.attributes.position
   for(let i=0;i<ids.length;i++){
     const id=ids[i], tag=tags[i], x=pos.getX(i)/unit,y=890-pos.getY(i)/unit,z=pos.getZ(i)/unit
     const {arm,leg,clav,twist,toe,digits}=sides[+(x>0)]
     const blend=(a,b,w)=>links.setXYZ(i,a,b,Math.round(255*w))
     if(tag>=41&&tag<=45){
       const d=digits[tag-41], row=k=>890-P[d[k]].y/unit
       const n=y>=row(2)-4?2:y>=row(1)-4?1:0
       blend(n?d[n-1]:arm+2,d[n],smooth(y,row(n)-4,row(n)+4))
     }else if(id===arm+1||id===arm+2){
       if(y>=423)blend(twist+1,arm+2,smooth(y,423,456))
       else if(y>=374)blend(twist,twist+1,smooth(y,374,423))
       else if(y>=357)blend(arm+1,twist,smooth(y,357,374))
     }else if(id===leg+2&&z>19)blend(leg+2,toe,smooth(z,19,43))
     else if(id===0||id===1){
       const dx=Math.abs(x)
       if(y>=330&&y<367)blend(1,lumbar,smooth(y,330,367))
       if(y>=367&&y<405)blend(lumbar,0,smooth(y,367,405))
       if(y>=265&&y<330)blend(spine,1,smooth(y,265,330))
       if(y>=187&&y<265){
         if(dx<40)blend(spine,neck,1-smooth(y,187,211))
         else if(dx<57)blend(spine,clav,smooth(dx,40,57))
         else blend(clav,arm,smooth(dx,57,73)*(1-smooth(y,239,265)))
       }
       if(y<187)blend(2,neck,smooth(y,144,187))
     }
   }
   links.needsUpdate=true
 }
 const point=i=>P[i].clone().applyMatrix4(M[i])
 function place(i,at,q){
   M[i].makeRotationFromQuaternion(q).setPosition(at.clone().sub(P[i].clone().applyQuaternion(q)))
 }
 function local(i,q,parent=hierarchy[i]){
   place(i,P[i],q)
   if(parent>=0)M[i].premultiply(M[parent])
 }
 // Solução de dois segmentos adaptada de luna-impacto, com orientação de cotovelo ou joelho.
 function chain(i,target,pole,endRotation){
   const base=P[i].clone().applyMatrix4(M[hierarchy[i]]),d=target.clone().sub(base)
   const a=P[i].distanceTo(P[i+1]), b=P[i+1].distanceTo(P[i+2])
   const L=MathUtils.clamp(d.length(),Math.abs(a-b)+.001,a+b-.0001)
   d.normalize()
   const along=(L*L+a*a-b*b)/(2*L)
   const mid=base.clone().addScaledVector(d,along).addScaledVector(
     pole.addScaledVector(d,-pole.dot(d)).normalize(),Math.sqrt(Math.max(0,a*a-along*along)))
   const end=base.clone().addScaledVector(d,L)
   const aim=(j,p,q)=>place(j,p,Q().setFromUnitVectors(
     P[j+1].clone().sub(P[j]).normalize(),q.clone().sub(p).normalize()))
   aim(i,base,mid); aim(i+1,mid,end); place(i+2,end,endRotation)
 }
 function pose(mode,t,{left=false,twist=1,heel=1,grip=0,force=1,clip}={}){
   const a=2*Math.PI*t,s=Math.sin(a),c=Math.cos(a),dir=left?1:-1
   const phase=(a,b,c,d)=>smooth(t,a,b)*(1-smooth(t,c,d))
   const punch=mode==='punch',walk=mode==='walk',wave=mode==='wave'
   const hit=punch?phase(.17,.4,.4,.7):0,load=punch?phase(0,.16,.16,.34):0
   const push=punch?phase(.11,.39,.41,.78):0
   const roll=twist*phase(.23,.4,.43,.68)*Math.PI/2
   M.forEach(m=>m.identity())
   if(mode==="zip")return zipPose(t,{P,M,sides,local,place,point,chain})
   if(mode==='clip'&&clip){
     clip(t,M.slice(0,legacyCount))
     for(const j of [lumbar,spine,neck,...sides.map(v=>v.clav)])M[j].copy(M[parents[j]])
   }else if(mode!=='rest'){
     if(punch){
       const yaw=-dir*(-.31+.79*push-.12*load), hip=-dir*(-.18+.45*push)
       place(0,P[0].clone().add(V(-dir*.018*push,-.065-.024*load+.012*push,-.056+.034*push-.03*load)),e(0,hip,0))
       local(lumbar,e(0,(yaw-hip)*.38,0))
       local(1,e(.09+.09*push,(yaw-hip)*.62,0))
       local(spine,e(0,0,0));local(neck,e(0,-yaw*.52,0));local(2,e(0,-yaw*.4,0))
       local(16,e(.12+.28*(phase(.22,.49,.49,.87)-push),0,0),2)
     }else{
       local(0,e(0,walk?-.08*s:0,0))
       local(lumbar,e(.015*s,0,0));local(1,e(0,walk?.16*s:.05*s,0))
       local(spine,e(-.023*s,0,0));local(neck,e(0,-.04*s,0));local(2,e(.03*c,.04*s,0))
       local(16,e(.045*s,0,.03*c),2)
     }
     M[15].copy(M[2])
     for(const {arm,leg,sign,clav,toe} of sides){
       const strike=sign===dir
       if(punch){
         local(clav,e(0,-sign*(strike?.26*push:.035),0))
         const lift=strike?.38*heel*push:0
         const base=e(0,sign*(strike?.37:-.09),0)
         const foot=base.clone().multiply(e(0,strike?-.48*sign*heel*push:0,0))
         const raised=foot.clone().multiply(e(lift,0,0))
         const anchor=V(sign*(strike?.169:.153),P[leg+2].y,strike?-.24:.035)
         const lever=P[toe].clone().sub(P[leg+2])
         anchor.add(lever.clone().applyQuaternion(base)).sub(lever.applyQuaternion(raised))
         chain(leg,anchor,V(sign*.13,0,1),raised)
         place(toe,P[toe].clone().applyMatrix4(M[leg+2]),foot)
         const target=strike?V(sign*.16,1.31,.079-.04*load).lerp(V(sign*.12,1.29,.479+.055*force),hit):V(sign*.126,1.314,.117+.035*push)
         const hand=e(strike?-2.69+1.119*hit:-2.72,0,0)
         hand.premultiply(Q().setFromAxisAngle(V(0,-1,0).applyQuaternion(hand),sign*(Math.PI/2+(strike?roll:0))))
         chain(arm,target,V(sign*.4,-1,-.2),hand)
         if(strike&&hit>0){
           // Alinhar os nós centrais da mão à direção real do antebraço.
           const wrist=point(arm+2)
           const direction=wrist.clone().sub(point(arm+1)).normalize()
           const knuckles=V(sign*.37,-1,0).normalize().applyQuaternion(hand)
           hand.premultiply(Q().slerp(Q().setFromUnitVectors(knuckles,direction),hit))
           place(arm+2,wrist,hand)
         }
       }else{
         local(clav,e(0,0,wave&&sign<0?-.16:0))
         local(arm,e(walk?.28*s*sign:0,0,wave&&sign<0?-.89:0))
         local(arm+1,e(walk?-.14*(1-s*sign):0,0,wave&&sign<0?-1.32+.15*s:0))
         local(arm+2,e(0,0,wave&&sign<0?.34*Math.sin(2*a):0),arm+1)
         const knee=walk?.36*Math.max(0,-sign*c):0, thigh=walk?-.24*s*sign-knee*.45:0
         local(leg,e(thigh,0,0));local(leg+1,e(knee,0,0)); local(leg+2,e(-thigh-knee,0,0))
         M[toe].copy(M[leg+2])
       }
     }
     if(walk){
       const floor=Math.min(...sides.map(({leg})=>point(leg+2).y-P[leg+2].y))
       for(const m of M)m.elements[13]-=floor
     }
   }
   for(const {arm,leg,sign,twist:j,toe,digits} of sides){
     if(mode==='clip')M[toe].copy(M[leg+2])
     const axis=point(arm+2).sub(point(arm+1)).normalize()
     // Projeção da rotação relativa da mão sobre o eixo cotovelo–punho.
     let pronation=punch&&sign===dir?roll*sign:0
     if(mode==='clip'){
       const diff=Q().setFromRotationMatrix(M[arm+2]).multiply(Q().setFromRotationMatrix(M[arm+1]).invert())
       if(diff.w<0)diff.set(-diff.x,-diff.y,-diff.z,-diff.w)
       pronation=MathUtils.clamp(2*Math.atan2(V(diff.x,diff.y,diff.z).dot(axis),diff.w),-1.57,1.57)
     }
     for(let k=0;k<2;k++){
       const angle=pronation*(k?.87:.38)
       const q=Q().setFromAxisAngle(axis,angle).multiply(Q().setFromRotationMatrix(M[arm+1]))
       place(j+k,P[j+k].clone().applyMatrix4(M[arm+1]),q)
     }
     const curl=punch?1:grip
     digits.forEach((joints,f)=>joints.forEach((i,n)=>{
       const q=f===0?e(-.29*curl,0,-sign*curl*[.67,.68,.18][n]):
         e(-[1.3,1.46,.88][n]*curl,0,n===0?-sign*curl*[0,.48,.28,.13,-.024][f]:0)
       local(i,q)
     }))
   }
   return M
 }
 return {version,joints,joint,pivots:P,parents,hierarchy,matrices:M,names,pose,weights}
}
