import * as T from 'three'
import {seat} from './motion.js'
export function stage(scene){
 const bench=new T.Group(),floor=new T.Group()
 scene.add(bench,floor)
 const {width:w,depth:d,z,height:h}=seat
 const block=(x,y,z,w,h,d,color)=>{
  const item=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color}))
  item.position.set(x,y,z)
  bench.add(item)
 }
 block(0,h-.023,z,w,.046,d,0xd09770)
 block(0,h-.06,z,w-.04,.03,d-.035,0x936148)
 for(const s of [-1,1])for(const t of [-1,1])
  block(s*(w/2-.048),(h-.073)/2,z+t*(d/2-.041),.043,h-.073,.043,0x83543c)
 const points=[]
 for(let i=-8;i<=24;i++){
  points.push(new T.Vector3(-1.6,0,i*.22),new T.Vector3(1.6,0,i*.22))
 }
 for(let i=-7;i<=7;i++){
  points.push(new T.Vector3(i*.22,0,-1.76),new T.Vector3(i*.22,0,5.28))
 }
 floor.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0x777883,transparent:true,opacity:.48})))
 return action=>{
  bench.visible=action==='sit'
  floor.visible=action!=='idle'
 }
}
