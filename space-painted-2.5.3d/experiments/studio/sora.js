import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Ordem glTF do Sora. Pescoço interpola entre o tronco e a cabeça.
const mapping={
 Pelve:'hips',Tronco:'chest','Pescoço':'chest','Cabeça':'head',
 Ombro1:'upperArm.L',Cotovelo1:'forearm.L',Pulso1:'hand.L',
 'Ombro-1':'upperArm.R','Cotovelo-1':'forearm.R','Pulso-1':'hand.R',
 Quadril1:'thigh.L',Joelho1:'shin.L',Tornozelo1:'foot.L',
 'Quadril-1':'thigh.R','Joelho-1':'shin.R','Tornozelo-1':'foot.R'
}
const V=()=>new T.Vector3(), Q=()=>new T.Quaternion()

// Inversão da guia de sora-manequim/body.js. Fechamento como alvo de
// forma antes do skin, conservando unhas e polpas da mesma malha.
function prepareGrip(mesh){
 const g=mesh.geometry, pos=g.attributes.position
 const delta=new Float32Array(pos.count*3), unit=1.68/708
 for(let i=0;i<pos.count;i++){
   const p=V().fromBufferAttribute(pos,i)
   if(p.y<.55)continue
   const u=Math.abs(p.x)/unit-130, v=p.y/unit-392
   let x=155+(.74*u+.14*v)/.5376, y=582+(.14*u-.70*v)/.5376
   let z=26+(p.z/unit-3+.05*(y-582))/.76
   const start=y
   if(x>182&&y<623){
     const a=T.MathUtils.smoothstep(x,182,206)
     x-=34*a
     z+=15*a
     y+=7*a
   }else if(y>619){
     x-=(x-165)*.57*T.MathUtils.smoothstep(y,623,665)
     for(const [pivot,height,angle] of [[655,40,.97],[643,37,1.37],[626,36,1.29]]){
       const t=angle*T.MathUtils.smoothstep(start,pivot-5,pivot+5)
       const dy=y-pivot,dz=z-height
       y=pivot+dy*Math.cos(t)-dz*Math.sin(t)
       z=height+dz*Math.cos(t)+dy*Math.sin(t)
     }
   }else continue
   delta[i*3]=Math.sign(p.x)*(130+.70*(x-155)+.14*(y-582))*unit-p.x
   delta[i*3+1]=(392-.74*(y-582)+.14*(x-155))*unit-p.y
   delta[i*3+2]=(3+.76*(z-26)-.05*(y-582))*unit-p.z
 }
 g.morphTargetsRelative=true
 g.morphAttributes.position=[new T.BufferAttribute(delta,3)]
 mesh.updateMorphTargets()
}

export async function loadSora(rig){
 const {scene:object}=await new GLTFLoader().loadAsync('/experiments/sora-final/exports/sora.glb')
 const meshes=[]
 let count=0
 object.traverse(m=>{
   if(!m.isSkinnedMesh)return
   meshes.push(m)
   count+=m.geometry.attributes.position.count
   m.frustumCulled=false
 })
 const [top,shorts,cap,fringe,bob,,feet,face]=meshes
 prepareGrip(feet)
 const actual=top.skeleton.bones
 const bones=Object.keys(mapping).map(name=>actual.find(b=>b.name===name))
 const source=Object.values(mapping).map(id=>rig.joint[id])
 if(bones.length!==actual.length||bones.includes(undefined)||source.includes(undefined))throw Error('Esqueleto da Sora incompatível')
 const names=bones.map(b=>b.name.replace(/-1$/,' D').replace(/1$/,' E'))
 const parents=bones.map(b=>bones.indexOf(b.parent))
 object.updateMatrixWorld(true)
 const rest=bones.map(b=>b.getWorldPosition(V()))
 const rotations=bones.map(Q)
 const {pivots,matrices}=rig
 const ratio=rest[0].y/pivots[0].y
 // Corrigir os ângulos da pose A nos dois elos de cada braço e perna.
 const correction=bones.map(Q)
 for(const i of [4,5,7,8,10,11,13,14]){
   const j=source[i]
   const from=V().subVectors(rest[i+1],rest[i]).normalize()
   const to=V().subVectors(pivots[j+1],pivots[j]).normalize()
   correction[i].setFromUnitVectors(from,to)
 }
 correction[6].copy(correction[5])
 correction[9].copy(correction[8])
 // Pontos extremos das solas no espaço de cada tornozelo.
 const soles=[]
 const attr=feet.geometry.attributes.position
 for(const side of [12,15]){
   const grid=new Map()
   for(let i=0;i<attr.count;i++){
     const p=V().fromBufferAttribute(attr,i)
     if(p.y>.085||Math.sign(p.x)!==Math.sign(rest[side].x))continue
     const cell=Math.round(p.z*100)*100+Math.round(p.x*100)
     if(!grid.has(cell)||grid.get(cell).y>p.y)grid.set(cell,p)
   }
   for(const point of grid.values())soles.push([side,point.sub(rest[side])])
 }
 const jointsLocal=bones.map(V)
 const tmp=V()
 function animate(){
   bones[0].position.copy(pivots[0]).applyMatrix4(matrices[0]).sub(pivots[0]).multiplyScalar(ratio).add(rest[0])
   bones.forEach((bone,i)=>{
     const world=rotations[i].setFromRotationMatrix(matrices[source[i]])
     if(i===2)world.slerp(Q().setFromRotationMatrix(matrices[rig.joint.head]),.55)
     world.multiply(correction[i]).normalize()
     const parent=parents[i]
     if(parent<0){
       bone.quaternion.copy(world)
       jointsLocal[i].copy(bone.position)
     }else{
       bone.quaternion.copy(rotations[parent]).invert().multiply(world)
       jointsLocal[i].copy(bone.position).applyQuaternion(rotations[parent]).add(jointsLocal[parent])
     }
   })
   let floor=Infinity
   for(const [i,p] of soles)floor=Math.min(floor,tmp.copy(p).applyQuaternion(rotations[i]).y+jointsLocal[i].y)
   bones[0].position.y-=floor
   for(const p of jointsLocal)p.y-=floor
 }
 // A cor de vértice do glTF é linear. Reaplicar a paleta sobre a pintura
 // original a cada mudança evita acumular matizes entre trocas.
 const layers=[top,shorts,cap,fringe,bob]
 const originals=layers.map(m=>m.geometry.attributes.color.array.slice())
 const levels=[.078,.062,.09,.09,.09]
 function tint(index,hex){
   const attr=layers[index].geometry.attributes.color, src=originals[index]
   if(!hex)attr.array.set(src)
   else{
     const c=new T.Color(hex)
     for(let i=0;i<src.length;i+=3){
       const l=.2126*src[i]+.7152*src[i+1]+.0722*src[i+2]
       const shade=(l/levels[index])**.76,shine=Math.max(0,l-.16)*.45
       attr.array[i]=c.r*shade+shine
       attr.array[i+1]=c.g*shade+shine
       attr.array[i+2]=c.b*shade+shine
     }
   }
   attr.needsUpdate=true
 }
 let palette
 function update(opts={}){
   animate()
   feet.morphTargetInfluences[0]=opts.mode==='punch'||opts.mode?.startsWith('Punch')?1:opts.grip??0
   cap.visible=fringe.visible=opts.hair!=='none'
   bob.visible=(opts.hair??'long')==='long'
   const {hairColor,outfitColor,outfit}=opts
   const key=[hairColor,outfitColor,outfit].join('|')
   if(palette!==key){
     palette=key
     const base=outfitColor||(outfit==='mono'?'#394257':outfit==='contrast'?'#d64432':'')
     tint(0,base)
     tint(1,outfit==='mono'?base:outfit==='contrast'?'#e8dbbe':'')
     for(const i of [2,3,4])tint(i,hairColor)
   }
   const expressions={blink:opts.blink,mouth:opts.talk,smile:opts.smile,brow:opts.brow}
   for(const [name,val] of Object.entries(expressions))
     face.morphTargetInfluences[face.morphTargetDictionary[name]]=val??0
 }
 update()
 return {object,count,names,parents,joints:()=>jointsLocal.map(p=>p.clone()),update}
}
