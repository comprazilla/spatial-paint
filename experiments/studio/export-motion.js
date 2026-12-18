// BVH em metros, +Y para cima, +Z frontal. As translações locais preservam
// os alvos de IK e a diferença entre os pivôs do tórax e da clavícula.
import {Quaternion,Euler,MathUtils} from 'three'

export function motionBVH(rig,action,sample){
 const {joints,matrices,hierarchy}=rig
 const pivots=rig.pivots.slice()
 // A raiz do cabelo e a cabeça coincidem no shader. Separar para definir o osso no BVH.
 pivots[15]=pivots[2].clone()
 pivots[15].y+=.11
 const lines=['HIERARCHY'], order=[]
 const fmt=x=>Math.abs(x)<1e-7?'0':x.toFixed(7)
 const vec=v=>v.toArray().map(fmt).join(' ')
 function visit(i,indent){
   const name=joints[i].bvh
   const parent=hierarchy[i],offset=pivots[i].clone()
   if(parent>=0)offset.sub(pivots[parent])
   lines.push(indent+(i?'JOINT ':'ROOT ')+name,indent+'{',indent+'  OFFSET '+vec(offset),
     indent+'  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation')
   order.push({i,parent})
   let leaf=true
   hierarchy.forEach((p,j)=>{if(p===i){visit(j,indent+'  ');leaf=false}})
   if(leaf){
     const tip=offset.clone().normalize().multiplyScalar(.02)
     lines.push(indent+'  End Site',indent+'  {',indent+'    OFFSET '+vec(tip),indent+'  }')
   }
   lines.push(indent+'}')
 }
 visit(0,'')
 const frames=Math.round(action.duration*30)
 lines.push('MOTION','Frames: '+frames,'Frame Time: 0.0333333333')
 const previous=[]
 for(let frame=0;frame<frames;frame++){
   sample(frame/frames)
   const positions=pivots.map((v,i)=>v.clone().applyMatrix4(matrices[i]))
   const rotations=matrices.map(m=>new Quaternion().setFromRotationMatrix(m))
   const row=[]
   for(const {i,parent} of order){
     const local=positions[i].clone(),q=rotations[i].clone()
     if(parent>=0){
       const inv=rotations[parent].clone().invert()
       local.sub(positions[parent]).applyQuaternion(inv)
       q.premultiply(inv)
     }
     const e=new Euler().setFromQuaternion(q,'ZXY')
     const angles=[e.z,e.x,e.y].map((angle,k)=>{
       const deg=MathUtils.radToDeg(angle)
       return deg+360*Math.round(((previous[i]?.[k]??deg)-deg)/360)
     })
     previous[i]=angles
     row.push(vec(local),...angles.map(fmt))
   }
   lines.push(row.join(' '))
 }
 return lines.join('\n')+'\n'
}
