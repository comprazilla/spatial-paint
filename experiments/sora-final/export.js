import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {createMotion,period,sample} from '../maya-identidade/motion.js'
import {arm} from '../sora-manequim/body.js'

// Connect the measured strokes by normalized arc length, retaining the
// edges of each stroke. Limbs and the two sides of the face stay separate.
function surface(detail,groups,mask){
 const ids=[],indices=[],zones=[]
 for(const [tag,start,end] of groups){
  const before=ids.length
  const strips=tag==='ear'?4:2
  const step=tag==='ear'?2:tag==='head'?3:4
  for(let part=0;part<strips;part++){
   const length=(end-start)/strips
   const first=start+part*length,last=first+length
   let previous=[],row=0
   for(let a=first,b;a<last;a=b){
    b=a+1
    while(b<last&&detail.rest[3*b+1]===detail.rest[3*a+1])b++
    if(row++%step&&b!==last)continue
    const line=[]
    const count=Math.max(1,Math.ceil((b-a-1)/step))
    for(let j=0;j<=count;j++){
     const id=a+Math.round(j*(b-a-1)/count)
     line.push(mask[id]?-1:ids.length)
     if(!mask[id])ids.push(id)
    }
    let i=0,j=0
    while(previous.length&&(i<previous.length-1||j<line.length-1)){
     const x=previous[i],y=line[j]
     const next=(i+1)/(previous.length-1)<=(j+1)/(line.length-1)
     const z=next?previous[++i]:line[++j]
     if(x>=0&&y>=0&&z>=0){
      if(part%2)indices.push(x,y,z)
      else indices.push(x,z,y)
     }
    }
    previous=line
   }
  }
  zones.push([detail.bones[groups.findIndex(g=>g[0]===tag)][0],before,ids.length])
 }
 const rest=new Float32Array(ids.length*3),colors=new Uint8Array(rest.length)
 ids.forEach((id,i)=>{
  for(let k=0;k<3;k++){
   rest[3*i+k]=detail.rest[3*id+k]
   colors[3*i+k]=detail.base[3*id+k]
  }
 })
 return {rest,colors,indices,zones,name:'Sora · Corpo'}
}

function animation(rig){
 const times=[],positions=[],rotations=rig.bones.map(()=>[])
 const blank=new Float32Array(0)
 for(let i=0;i<=60;i++){
  const t=i*period/60
  times.push(t)
  const move=sample('walk',t,arm)
  move.travel=0
  rig.pose({head:0,bend:0,raise:0},blank,blank,move)
  positions.push(...rig.bones[0].position.toArray())
  rig.bones.forEach((b,k)=>rotations[k].push(...b.quaternion.toArray()))
 }
 rig.pose({head:0,bend:0,raise:0},blank,blank)
 return new T.AnimationClip('Andar',period,[
  new T.VectorKeyframeTrack('Pelve.position',times,positions),
  ...rig.bones.map((b,i)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,rotations[i]))
 ])
}

function geometry(part,skinned){
 const {rest,colors,indices,zones,slot,zone}=part
 const g=new T.BufferGeometry(),n=rest.length/3
 g.setAttribute('position',new T.BufferAttribute(rest.slice(),3))
 g.setIndex(indices)
 const rgb=new Float32Array(colors.length)
 const linear=Array.from({length:256},(_,i)=>new T.Color(i/255,0,0).convertSRGBToLinear().r)
 for(let i=0;i<colors.length;i++)rgb[i]=linear[colors[i]]
 g.setAttribute('color',new T.BufferAttribute(rgb,3))
 if(skinned){
  const {skin}=createMotion(rest,zones??[[slot==='hair'?'Crânio':zone,0,n]],arm)
  const joints=new Uint16Array(n*4),weights=new Float32Array(n*4)
  for(let i=0;i<n;i++){
   joints[4*i]=skin.from[i];joints[4*i+1]=skin.to[i]
   weights[4*i]=1-skin.weight[i];weights[4*i+1]=skin.weight[i]
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
 }
 return g
}

export async function save(key,{parts,detail,groups,face,mask}){
 const full=key==='avatar',root=new T.Group(),animations=[]
 const rig=createMotion(new Float32Array(0),[],arm)
 const shapes=parts.filter(p=>full||(key==='wig')===(p.slot==='hair'))
 if(full){
  const n=detail.start
  shapes.push(surface(detail,groups,mask),
   {rest:detail.rest.slice(n*3),colors:detail.base.slice(n*3),indices:detail.extra.indices,
    zones:detail.bones.slice(groups.length).map(([zone,a,b])=>[zone,a-n,b-n]),name:'Sora · Extremidades'},
   {rest:face.neutral,colors:face.neutralRGB,indices:face.face.indices,zone:'Rosto',name:'Sora · Expressões'})
  root.add(rig.bones[0])
  animations.push(animation(rig))
 }
 const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
 for(const part of shapes){
  const g=geometry(part,full)
  if(part.zone==='Rosto'){
   const before=face.face.xyz.slice(),ink=face.face.rgb.slice()
   g.morphTargetsRelative=true
   g.morphAttributes.position=['blink','mouth','smile','brow'].map(name=>{
    face.face.update({[name]:1})
    const delta=Float32Array.from(face.face.xyz,(x,i)=>x-face.neutral[i])
    const attribute=new T.BufferAttribute(delta,3)
    attribute.name=name
    return attribute
   })
   face.face.xyz.set(before);face.face.rgb.set(ink)
  }
  const mesh=full?new T.SkinnedMesh(g,material):new T.Mesh(g,material)
  mesh.name=part.name??part.slot+' · '+part.zone
  if(full)mesh.bind(rig.skeleton,new T.Matrix4())
  root.add(mesh)
 }
 const data=await new GLTFExporter().parseAsync(root,{binary:true,animations})
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}))
 link.download={avatar:'sora.glb',wig:'sora-cabelo.glb',clothes:'sora-roupa.glb'}[key]
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
