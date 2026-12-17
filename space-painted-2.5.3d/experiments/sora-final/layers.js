import * as T from 'three'
import {arm,unit} from '../sora-manequim/body.js'
import {createMotion,stride} from '../maya-identidade/motion.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
const $=id=>document.getElementById(id)

function bind(scene,part){
 const {zone,rest,colors,indices,slot}=part
 const mesh=pigmentMesh(rest.slice(),colors,indices)
 mesh.name=slot+' · '+zone
 scene.add(mesh)
 const rig=slot==='hair'?null:createMotion(rest,[[zone,0,rest.length/3]],arm)
 const position=mesh.geometry.attributes.position
 const weights=zone==='bob'?Float32Array.from({length:rest.length/3},(_,i)=>
  T.MathUtils.smoothstep(753-rest[i*3+1]/unit,108,171)):null
 function pose(state,m,head,lag,flow){
  if(!mesh.visible)return
  const xyz=position.array
  if(rig)rig.pose(state,rest,xyz,m)
  else{
   xyz.set(rest)
   if(weights&&flow){
    const phase=2*Math.PI*m.travel/stride
    const walk=m.feet.some(([z,y,r])=>z||y||r)
    for(let k=0;k<weights.length;k++){
     const w=weights[k]
     if(!w)continue
     const i=3*k,side=Math.sign(rest[i])
     const pulse=phase-1.1*w+.29*side
     xyz[i]+=w*(lag*.032+(walk?.008*Math.sin(pulse):0))
     xyz[i+1]+=w*(.002*Math.abs(lag)+(walk?.002*(1+Math.cos(2*pulse)):0))
     xyz[i+2]+=w*(.013*m.lean-lag*rest[i]*.19+(walk?.005*Math.cos(pulse):0))
    }
   }
   position.applyMatrix4(head)
  }
  position.needsUpdate=true
 }
 return {mesh,slot,zone,pose}
}

export function wardrobe(api,parts,groups,detail,face){
 const pieces=parts.map(p=>bind(api.scene,p))
 const mask=new Uint8Array(detail.start)
 for(const [tag,a,b] of groups){
  if(!['torso','leg'].includes(tag))continue
  for(let i=a;i<b;i++){
   const x=Math.abs(detail.rest[3*i])/unit,y=753-detail.rest[3*i+1]/unit
   if(tag==='torso'&&y>204&&y<284&&(y>231||x<34))mask[i]|=1
   if(y>=332-5*Math.min(1,x/54)**2&&y<=409-7*Math.min(1,x/67)**3)mask[i]|=2
  }
 }
 const head=new T.Matrix4()
 let angle=0,velocity=0,target=0,movement,state,flow=true
 function visibility(hidden){
  const view=$('show').value,showBody=view==='all'||view==='base'
  for(const {mesh,slot} of pieces){
   mesh.visible=view==='all'?$(slot).checked:view===(slot==='hair'?'hair':'outfit')
   $(slot).disabled=view!=='all'
  }
  $('flow').disabled=!pieces.some(p=>p.slot==='hair'&&p.mesh.visible)
  flow=$('flow').checked&&!$('flow').disabled
  api.body.visible=api.features.mesh.visible=api.extremities.visible=showBody
  if(!showBody&&api.lines.visible)$('wire').click()
  $('wire').disabled=!showBody
  const points=hidden?api.noArms:api.allPoints
  const bits=view==='all'?(+$('top').checked+2*$('shorts').checked):0
  api.body.geometry.setIndex(bits?new T.BufferAttribute(points.array.filter(i=>!(mask[i]&bits)),1):points)
 }
 function draw(tipsOnly){
  const lag=T.MathUtils.clamp(angle-target,-.4,.4)
  for(const p of pieces)if(!tipsOnly||p.zone==='bob')p.pose(state,movement,head,lag,flow)
 }
 function pose(s,m,rig){
  movement=m;state=s;head.copy(rig.head);target=s.head
  if(!flow){angle=target;velocity=0}
  draw(false)
 }
 function tick(dt){
  if(!flow||angle===target&&velocity===0)return false
  for(let remain=Math.min(dt,.08);remain>0;){
   const h=Math.min(1/120,remain)
   velocity+=((target-angle)*160-17*velocity)*h
   angle+=velocity*h;remain-=h
  }
  if(Math.abs(angle-target)<.0002&&Math.abs(velocity)<.001){angle=target;velocity=0}
  draw(true)
  return true
 }
 for(const id of ['hair','flow','top','shorts','show'])$(id).onchange=api.refresh
 $('layers').open=innerWidth>750
 $('mark').hidden=$('brush').hidden=true
 $('save').textContent='Corpo PLY'
 const options=['avatar','wig','clothes']
 for(const key of options)$(key).onclick=async()=>{
  for(const id of options)$(id).disabled=true
  $('progress').textContent='Preparando arquivo…'
  try{
   const {save}=await import('./export.js')
   await save(key,{parts,detail,groups,face,mask})
   $('progress').textContent='Arquivo gerado.'
  }catch(error){$('progress').textContent=error.message;console.error(error)}
  finally{for(const id of options)$(id).disabled=false}
 }
 visibility(false)
 return {visibility,pose,tick}
}
