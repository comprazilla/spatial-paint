// Quaternius, Universal Animation Library [Standard], CC0 1.0.
import { readFileSync, writeFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimationMixer, Vector3, Quaternion } from 'three'

import {restPivots} from './skeleton.js'
import lunaRest from './luna-rest.json' with {type:'json'}

const file = rel => new URL(rel, import.meta.url)
const source=readFileSync(file('../../../ideia de anime rpg/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb'))
const {scene, animations}=await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.length),'')
const mixer=new AnimationMixer(scene)
const point=name=>scene.getObjectByName(name).getWorldPosition(new Vector3())
const dir=(a,b)=>point(b).sub(point(a)).normalize()
const pivots=restPivots(lunaRest)
const bones=['pelvis','spine_03','Head','upperarm_r','lowerarm_r','hand_r','upperarm_l','lowerarm_l','hand_l','thigh_r','calf_r','foot_r','thigh_l','calf_l','foot_l']
const rotation=name=>scene.getObjectByName(name).getWorldQuaternion(new Quaternion())
const rest=bones.map(name=>rotation(name).invert())
const center=point('pelvis')
const tracks={
 Walk_Loop:'Caminhada',Dance_Loop:'Dança',Punch_Cross:'Direto',Punch_Jab:'Jab',Jog_Fwd_Loop:'Corrida',Idle_Talking_Loop:'Conversa'
}
const clips=[]
for(const [id,name] of Object.entries(tracks)){
 const clip=animations.find(a=>a.name===id)
 const action=mixer.clipAction(clip).play()
 const frames=[]
 const count=Math.round(clip.duration*30)
 for(let i=0;i<count;i++){
   mixer.setTime(clip.duration*i/count)
   const q=bones.map((b,j)=>rotation(b).multiply(rest[j]))
   // Manter o comprimento dos segmentos da Luna. A direção vem da pose do GLB.
   for(const j of [3,4,6,7,9,10,12,13]){
     const axis=pivots[j+1].clone().sub(pivots[j]).normalize()
     const goal=dir(bones[j],bones[j+1])
     if(j<9){
       const sign=j<6?-1:1
       goal.x=sign*Math.max(sign*goal.x,(j===3||j===6) ? .14 : -.8)
       goal.normalize()
     }
     if(j===4||j===7){
       // Resolver no espaço do braço evita o giro de 180° ao levantar a guarda.
       const upper=q[j-1]
       q[j].setFromUnitVectors(axis.applyQuaternion(upper),goal).multiply(upper)
     }else q[j].setFromUnitVectors(axis,goal)
   }
   for(const j of [5,8]){
     const distal=dir(bones[j],j===5?'middle_01_r':'middle_01_l')
     const forearm=q[j-1]
     q[j].setFromUnitVectors(new Vector3(0,-1,0).applyQuaternion(forearm),distal).multiply(forearm)
   }
   const pelvis=point('pelvis').sub(center)
   const clearance=Math.max(0,Math.min(...['l','r'].flatMap(s=>[point('foot_'+s).y-.105,point('ball_'+s).y-.025])))
   frames.push(pelvis.x,clearance,pelvis.z,...q.flatMap(v=>v.toArray()))
 }
 action.stop()
 const buffer=Buffer.alloc(frames.length*2)
 frames.forEach((v,j)=>buffer.writeInt16LE(Math.round(v*32767),2*j))
 clips.push({id,name,duration:count/30,data:buffer.toString('base64')})
}
writeFileSync(file('./clips.js'),'// Universal Animation Library [Standard] — Quaternius, CC0 1.0. Gerado por gerar-clipes.mjs.\nexport const clips='+JSON.stringify(clips)+'\n')
