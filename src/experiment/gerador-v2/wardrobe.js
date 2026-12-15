import {bindHair} from './hair.js'
import * as T from 'three'
import {createMotion} from '../maya-identidade/motion.js'
import {pigmentMesh} from '../maya-identidade/pigment-mesh.js'
import {arm,unit} from '../sora-manequim/body.js'

const $=id=>document.getElementById(id)
const looks={casual:['top','shorts','shoes'],dress:['dress','shoes'],base:[]}
const slots=['top','shorts','dress','shoes']
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)

// A saia é contínua na frente. O envelope acompanha a passada das duas
// pernas sem criar uma costura vertical no centro ao trocar o pé de apoio.
const lap=[
 // Altura na guia, altura e profundidade na frente e atrás (m).
 [334,.602,-.265,.600,-.475],
 [365,.560,-.20,.486,-.523],
 [389,.548,-.12,.406,-.488],
 [431,.536,-.033,.404,-.339],
 [471,.516,.055,.403,-.245],
 [498,.480,.102,.389,-.202],
 [532,.417,.125,.342,-.176],
 [595,.286,.143,.254,-.171],
 [663,.140,.17,.143,-.168],
 [709,.051,.193,.067,-.185]
]
function drape(rest,out,m){
 const reach=Math.max(m.feet[0][0],m.feet[1][0],0)
 const trail=Math.min(m.feet[0][0],m.feet[1][0],0)
 for(let i=0;i<out.length;i+=3){
  const x=rest[i],y=753-rest[i+1]/unit,z=rest[i+2]
  if(y<334)continue
  const blend=smooth(y,334,390), hem=smooth(y,355,705),front=smooth(z,-.075,.075)
  const sway=hem*(reach*front+trail*(1-front))*.8
  let depth=m.travel-m.back+z+sway
  let height=rest[i+1]-m.drop*(1-hem)
  if(m.sit>0){
   let j=1
   while(j<lap.length-1&&y>lap[j][0])j++
   const a=lap[j-1],b=lap[j],t=(y-a[0])/(b[0]-a[0])
   const at=k=>a[k]+t*(b[k]-a[k])
   const radius=unit*(52+42*smooth(y,370,710))
   const q=T.MathUtils.clamp(.5+.48*z/radius,0,1)
   const target=T.MathUtils.lerp(at(3),at(1),q)
   const along=T.MathUtils.lerp(at(4),at(2),q)
   height=T.MathUtils.lerp(rest[i+1],target,m.sit)
   depth=T.MathUtils.lerp(z,along,m.sit)
  }
  out[i]=T.MathUtils.lerp(out[i],x,blend)
  out[i+1]=T.MathUtils.lerp(out[i+1],Math.max(.006,height),blend)
  out[i+2]=T.MathUtils.lerp(out[i+2],depth,blend)
 }
}

function bind(scene,p){
 const {rest,zone,colors,indices,slot}=p
 const out=rest.slice()
 const mesh=pigmentMesh(out,colors,indices)
 mesh.name=slot+' · '+zone
 scene.add(mesh)
 const rig=createMotion(rest,[[zone,0,rest.length/3]],arm)
 function pose(state,movement){
  if(!mesh.visible)return
  rig.pose(state,rest,out,movement)
  if(zone==='Saia')drape(rest,out,movement)
  mesh.geometry.attributes.position.needsUpdate=true
 }
 return {slot,zone,mesh,pose}
}

async function save(pieces,name='pecas'){
 const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
 const outfit=new T.Group()
 for(const {mesh} of pieces){
  if(!mesh.visible)continue
  const g=mesh.geometry.clone()
  const pigment=g.attributes.pigment
  const rgb=new Float32Array(pigment.count*3)
  const c=new T.Color()
  for(let i=0;i<pigment.count;i++)c.fromBufferAttribute(pigment,i).convertSRGBToLinear().toArray(rgb,3*i)
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  g.deleteAttribute('pigment')
  const piece=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  piece.name=mesh.name
  outfit.add(piece)
 }
 const data=await new GLTFExporter().parseAsync(outfit,{binary:true})
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}))
 a.download='eliana-'+name+'.glb'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

export function wardrobe(api,parts,groups,hair){
 const {rest,body,fingers,features,extremities,allTips,noHands,allPoints,noArms,scene}=api
 const pieces=parts.map(p=>bind(scene,p))
 const wig=bindHair(scene,hair)
 const preferred=new URLSearchParams(location.search).get('hair')
 if(['cap','short','off','full'].includes(preferred))$('hair').value=preferred
 $('saveHair').onclick=()=>save(wig.pieces,'cabelo')
 $('hair').onchange=$('flow').onchange=api.refresh
 $('hairOnly').onchange=()=>{$('isolate').checked=false;api.refresh()}
 const start=groups.at(-1)[2]
 const mask=new Uint8Array(start)
 for(const [tag,a,b] of groups){
  for(let i=a;i<b;i++){
   const y=753-rest[i*3+1]/unit,z=rest[i*3+2]/unit
   if(tag==='torso'&&y>(z>27?214:229)&&y<335)mask[i]|=1
   if((tag==='torso'||tag==='leg')&&y>=333&&y<=410)mask[i]|=2
   if((tag==='torso'&&y>=223)||(tag==='leg'&&y<=685)||(tag==='arm'&&y>=190&&y<=241))mask[i]|=4
  }
 }
 const cut=(attr)=>{
  const tri=attr.array, kept=[]
  for(let j=0;j<tri.length;j+=3){
   const below=k=>rest[3*(start+tri[j+k])+1]<(753-715)*unit
   if(!below(0)||!below(1)||!below(2))kept.push(tri[j],tri[j+1],tri[j+2])
  }
  return new T.BufferAttribute(new Uint32Array(kept),1)
 }
 const withShoes=[cut(allTips),cut(noHands)]
 function visibility(hidden){
  let flags=0
  for(const [i,k] of slots.entries())if($(k).checked)flags|=1<<i
  const clothesOnly=$('isolate').checked&&flags!==0
  const mode=$('hair').value
  $('hairOnly').disabled=$('saveHair').disabled=mode==='off'||clothesOnly
  $('flow').disabled=mode!=='full'
  if($('hairOnly').disabled)$('hairOnly').checked=false
  const hairOnly=$('hairOnly').checked
  wig.show(clothesOnly?'off':mode,$('flow').checked)
  const isolate=clothesOnly||hairOnly
  $('isolate').checked=clothesOnly
  $('isolate').disabled=$('export').disabled=!flags
  if(hairOnly)$('export').disabled=true
  for(const p of pieces)p.mesh.visible=!hairOnly&&$(p.slot).checked&&!(hidden&&p.zone==='Braços')
  body.visible=extremities.visible=features.mesh.visible=!isolate
  if(isolate&&api.lines.visible)$('wire').click()
  $('wire').disabled=isolate
  const points=hidden?noArms:allPoints
  body.geometry.setIndex((flags&7)?new T.BufferAttribute(points.array.filter(i=>!(mask[i]&flags)),1):points)
  fingers.setIndex($('shoes').checked?withShoes[+hidden]:hidden?noHands:allTips)
  for(const b of document.querySelectorAll('[data-look]')){
   const selected=looks[b.dataset.look]
   b.classList.toggle('on',slots.every(k=>$(k).checked===selected.includes(k)))
  }
 }
 function look(name){
  for(const k of slots)$(k).checked=looks[name].includes(k)
  $('isolate').checked=$('hairOnly').checked=false
 }
 for(const b of document.querySelectorAll('[data-look]'))b.onclick=()=>{look(b.dataset.look);api.refresh()}
 for(const k of slots)$(k).onchange=()=>{
  if(k==='dress'&&$('dress').checked)$('top').checked=$('shorts').checked=false
  if(['top','shorts'].includes(k)&&$(k).checked)$('dress').checked=false
  api.refresh()
 }
 $('isolate').onchange=api.refresh
 $('export').onclick=()=>save(pieces)
 $('closet').open=innerWidth>750
 $('save').textContent='Corpo PLY'
 $('mark').hidden=true
 $('brush').hidden=true
 const preset=new URLSearchParams(location.search).get('look')
 look(Object.hasOwn(looks,preset)?preset:'casual')
 visibility(false)
 return {visibility,tick:wig.tick,pose(state,movement,rig){
  for(const p of pieces)p.pose(state,movement)
  wig.pose(state,movement,rig)
 }}
}
