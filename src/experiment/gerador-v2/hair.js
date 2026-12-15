import * as T from 'three'
import {unit} from '../sora-manequim/body.js'
import {stride} from '../maya-identidade/motion.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {build as cap} from './hair-cap.js'
import {build as front} from './hair-front.js'
import {build as back} from './hair-back.js'

export function groom(ctx){
 cap(ctx)
 back(ctx)
 front(ctx)
}

// Rooted strands follow the skull, then transition to the shoulder frame.
// Interpolate a small set of displacement guides along the hanging length.
const steps=48
function layer(scene,{zone,colors,indices,rest}){
 const mesh=pigmentMesh(rest.slice(),colors,indices)
 mesh.name='hair · '+zone
 scene.add(mesh)
 const fixed=zone==='cap'||zone==='fringe'
 const front=zone==='lock'
 const guide=new Float32Array((steps+1)*3)
 const weights=new Float32Array(rest.length)
 for(let i=0;i<rest.length;i+=3){
  const y=753-rest[i+1]/unit
  weights[i]=T.MathUtils.smoothstep(y,front?116:122,front?192:207)
  weights[i+1]=Math.min(.999999,Math.max(0,(y-125)/(front?166:243)))*steps
  weights[i+2]=T.MathUtils.clamp(rest[i]/(.20),-1,1)
 }
 function deform(head,torso,phase,walk,lag,lean){
  const position=mesh.geometry.attributes.position
  const a=head.elements,b=torso.elements,out=position.array
  if(fixed){
   out.set(rest)
   position.applyMatrix4(head)
   position.needsUpdate=true
   return
  }
  for(let j=0;j<=steps;j++){
   const t=j/steps,w=t*t*(2-t),offset=front?1.35:0
   const rhythm=phase-2.4*t+offset
   guide[3*j]=w*((front?-1:1)*lag*.085+walk*.023*Math.sin(rhythm))
   guide[3*j+1]=w*(walk*.008*(1+Math.cos(2*rhythm))+Math.abs(lag)*.009)
   guide[3*j+2]=w*(walk*.018*Math.cos(2*rhythm)+lean*(front?.065:-.033))
  }
  for(let i=0;i<rest.length;i+=3){
   const x=rest[i],y=rest[i+1],z=rest[i+2]
   const w=weights[i],t=weights[i+1],k=Math.floor(t),u=t-k
   const amplitude=1+.18*weights[i+2]
   for(let d=0;d<3;d++){
    const root=a[d]*x+a[4+d]*y+a[8+d]*z+a[12+d]
    const ends=b[d]*x+b[4+d]*y+b[8+d]*z+b[12+d]
    const g=k*3+d
    out[i+d]=root+w*(ends-root)+amplitude*(guide[g]+u*(guide[g+3]-guide[g]))
   }
  }
  position.needsUpdate=true
 }
 return {zone,mesh,deform}
}

export function bindHair(scene,parts){
 const pieces=parts.map(p=>layer(scene,p))
 const torso=new T.Matrix4(),head=new T.Matrix4()
 let moving=true,target=0,angle=0,speed=0,phase=0,walk=0,lean=0
 function show(mode,flow){
  moving=flow&&mode==='full'
  for(const p of pieces)p.mesh.visible=mode==='full'||(mode!=='off'&&p.zone==='cap')||(mode==='short'&&p.zone==='fringe')
 }
 function draw(dynamicOnly=false){
  const lag=T.MathUtils.clamp(angle-target,-.35,.35)
  for(const p of pieces){
   if(!p.mesh.visible||dynamicOnly&&(p.zone==='cap'||p.zone==='fringe'))continue
   p.deform(head,torso,phase,walk,lag,lean)
  }
 }
 function pose(state,m,rig){
  head.copy(rig.head)
  torso.multiplyMatrices(rig.bones[1].matrixWorld,rig.skeleton.boneInverses[1])
  target=state.head
  if(!moving){angle=target;speed=0}
  phase=2*Math.PI*m.travel/stride
  walk=moving&&m.feet.some(([z,lift,pitch])=>z||lift||pitch)?1:0
  lean=moving?m.lean:0
  draw()
 }
 function tick(dt){
  if(!moving||angle===target&&speed===0)return false
  let remaining=Math.min(.08,dt)
  while(remaining>0){
   const h=Math.min(1/120,remaining)
   speed+=((target-angle)*100-13*speed)*h
   angle+=speed*h
   remaining-=h
  }
  if(Math.abs(angle-target)<.0002&&Math.abs(speed)<.001){angle=target;speed=0}
  draw(true)
  return true
 }
 return {pieces,show,pose,tick}
}
