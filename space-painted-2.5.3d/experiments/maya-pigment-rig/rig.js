import * as T from 'three'
export const unit=1.68/971
export const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
export function createRig(rest,groups){
 const bones=[],origin=[]
 function add(name,parent,x,y,z){
  const b=new T.Bone()
  b.name=name
  const pos=new T.Vector3(x,1092-y,z).multiplyScalar(unit)
  b.position.copy(pos)
  if(parent>=0){bones[parent].add(b);b.position.sub(origin[parent])}
  bones.push(b);origin.push(pos)
 }
 add('Torso',-1,0,459,0)
 add('Pescoço',0,0,282,0)
 add('Cabeça',1,0,252,2)
 for(const s of [1,-1]){
  add('Ombro'+s,0,76*s,326,-5)
  add('Cotovelo'+s,bones.length-1,108*s,457,-4)
  add('Pulso'+s,bones.length-1,155*s,582,24)
 }
 bones[0].updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const links=[]
 for(const [zone,start,end] of groups){
  if(zone.startsWith('Pernas'))continue
  for(let i=start*3;i<end*3;i+=3){
   const x=rest[i]/unit,y=1092-rest[i+1]/unit
   if(['Rosto','Crânio','Orelhas'].includes(zone))links.push([i,2,2,1])
   else if(zone.startsWith('Braços')||zone.startsWith('Dedo')){
    const arm=x>0?3:6
    if(y<356)links.push([i,0,arm,smooth((y-300)/53)])
    else if(y<531)links.push([i,arm,arm+1,smooth((y-434)/46)])
    else links.push([i,arm+1,arm+2,smooth((y-567)/30)])
   }else if(y<305)links.push([i,0,1,smooth((305-y)/42)])
  }
 }
 const matrices=bones.map(()=>new T.Matrix4())
 const p=new T.Vector3(),q=new T.Vector3()
 function pose(state,local,out){
  bones[1].rotation.y=state.head*.32
  bones[2].rotation.y=state.head*.68
  for(const j of [3,6]){
   const side=j===3?1:-1
   bones[j].rotation.z=side*state.raise
   bones[j+1].rotation.x=-state.bend
   bones[j+2].rotation.z=side*state.bend*.16
  }
  bones[0].updateMatrixWorld(true)
  for(let i=0;i<bones.length;i++)matrices[i].multiplyMatrices(bones[i].matrixWorld,skeleton.boneInverses[i])
  for(let k=0;k<links.length;k++){
   const [i,a,b,w]=links[k]
   p.fromArray(local,i)
   if(a===b)p.applyMatrix4(matrices[a])
   else{
    q.copy(p).applyMatrix4(matrices[b])
    p.applyMatrix4(matrices[a]).lerp(q,w)
   }
   p.toArray(out,i)
  }
 }
 return {bones,skeleton,pose,head:matrices[2]}
}
