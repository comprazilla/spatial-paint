import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {contours} from './contour.js'
import {createMotion,sample,period} from './motion.js'
import {stage} from './stage.js'
import {panel} from './panel.js'

export function mount(profile){
const {unit,detail,features,arm,scale=1}=profile
panel(profile)
const $=s=>document.querySelector(s)
const scene=new T.Scene(),r=new T.WebGLRenderer({antialias:true})
r.setClearColor(0x22222c)
document.body.appendChild(r.domElement)
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,20)
const draw=contours(r,scene,camera)
let showEdges=true,clay=false
$('#clay').onclick=()=>{
 clay=!clay
 $('#clay').classList.toggle('on',clay)
 if(clay&&lines.visible)$('#wire').click()
 dirty=true
}
$('#edges').onclick=()=>{
 if(clay)$('#clay').click()
 showEdges=!showEdges
 $('#edges').classList.toggle('on',showEdges)
 dirty=true
}
const controls=new OrbitControls(camera,r.domElement)
controls.minZoom=.4
controls.maxZoom=7
const mat=new T.ShaderMaterial({
 uniforms:{scale:{value:1}},
 vertexShader:`attribute float diameter; attribute vec3 pigment; uniform float scale; varying vec3 ink;
 void main(){
   ink=pigment;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   gl_PointSize=max(1.8,diameter*scale+0.65);
 }`,
 fragmentShader:`varying vec3 ink;
 void main(){
   vec2 uv=gl_PointCoord-.5;
   if(dot(uv,uv)>.25) discard;
   gl_FragColor=vec4(ink,1.);
 }`
})
// RGB is stored and emitted in display space. No lights, texture or normals.
function cloud(xyz,rgb,size){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('pigment',new T.BufferAttribute(rgb,3,true))
 g.setAttribute('diameter',new T.BufferAttribute(size,1))
 const points=new T.Points(g,mat)
 points.frustumCulled=false
 scene.add(points)
 return points
}
const showStage=stage(scene)
const {rest,base,size}=detail
const n=detail.start
scene.add(features.mesh)
const fingers=new T.BufferGeometry()
fingers.setIndex(detail.extra.indices)
const xyz=rest.slice(),rgb=base.slice()
const body=cloud(xyz,rgb,size),rig=createMotion(rest,detail.bones,arm)
fingers.setAttribute('position',new T.BufferAttribute(xyz.subarray(3*n),3))
fingers.setAttribute('pigment',new T.BufferAttribute(rgb.subarray(3*n),3,true))
const extremities=new T.Mesh(fingers,features.mesh.material.clone())
extremities.frustumCulled=false
scene.add(extremities)
const visible=Uint32Array.from(size.keys()).filter(i=>size[i]>0)
const isArm=new Uint8Array(size.length)
for(const [tag,a,b] of detail.bones)if(/^(Braços|Dedo)/.test(tag))isArm.fill(1,a,b)
const allPoints=new T.BufferAttribute(visible.filter(i=>i<n),1)
const noArms=new T.BufferAttribute(allPoints.array.filter(i=>!isArm[i]),1)
const allTips=fingers.index
const noHands=new T.BufferAttribute(allTips.array.filter(i=>!isArm[n+i]),1)
let hidden=false
body.geometry.setIndex(allPoints)
$('#hide').onclick=()=>{
 hidden=!hidden
 body.geometry.setIndex(hidden?noArms:allPoints)
 fingers.setIndex(hidden?noHands:allTips)
 wardrobe?.visibility(hidden)
 $('#hide').classList.toggle('on',hidden)
 dirty=true
}
// Draw selected edges of the indexed patches to keep the eyelid and
// lip folds legible, even when the full grid is finer than the display.
const indices=[]
for(const {start,n,m} of features.pieces){
 const dx=Math.ceil(n/17),dy=Math.ceil(m/6)
 for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
  const p=start+i*(m+1)+j
  if(i<n&&(j%dy===0||j===m))indices.push(p,p+m+1)
  if(j<m&&(i%dx===0||i===n))indices.push(p,p+1)
 }
}
const grid=new T.BufferGeometry()
grid.setAttribute('position',features.mesh.geometry.attributes.position)
grid.setIndex(indices)
const lines=new T.LineSegments(grid,new T.LineBasicMaterial({color:0x275362,transparent:true,opacity:.72}))
lines.frustumCulled=false
lines.visible=false
scene.add(lines)
features.mesh.material.polygonOffset=true
features.mesh.material.polygonOffsetFactor=1
features.mesh.material.polygonOffsetUnits=1
$('#wire').onclick=()=>{
 if(clay)$('#clay').click()
 lines.visible=!lines.visible
 $('#wire').classList.toggle('on',lines.visible)
 dirty=true
}
scene.add(rig.bones[0])
const helper=new T.SkeletonHelper(rig.bones[0])
helper.material.depthTest=false
helper.renderOrder=10
helper.visible=false
scene.add(helper)
let handSide=1,detailView=null,face=true,spin=false,paint=false,dirty=true,playing=false,start=0
const state={blink:0,gaze:0,open:0,smile:0,head:0,raise:0,bend:0}
if(profile.brows)state.brow=0
const names=Object.keys(state)
const faceKeys=names.filter(k=>!['head','raise','bend'].includes(k))
let talking=false,voiceTime=0
const facePaint=new Map()
const pivot=rig.bones[3].getWorldPosition(new T.Vector3())
const factor=k=>['head','raise','bend'].includes(k)?Math.PI/180:.01
let action='idle',seconds=0,rate=1,trackZ=0,trackY=0
const duration=()=>action==='walk'?period*4:2
function track(z,y){
 const dz=z-trackZ,dy=y-trackY
 camera.position.z+=dz;controls.target.z+=dz
 camera.position.y+=dy;controls.target.y+=dy
 trackZ=z;trackY=y
}
const wardrobe=profile.wardrobe?.({scene,body,fingers,extremities,features,lines,allPoints,noArms,allTips,noHands,rest,
 refresh:()=>{wardrobe.visibility(hidden);apply()}})
function apply(){
 const movement=sample(action,seconds,arm)
 showStage(action)
 rig.pose(state,rest,xyz,movement)
 wardrobe?.pose(state,movement,rig)
 const neck=rig.bones[3].matrixWorld.elements
 if(detailView){
  const center=detailCenter()
  const delta=center.sub(tracked)
  controls.target.add(delta);camera.position.add(delta);tracked.add(delta)
 }else if(face)track(neck[14]-pivot.z,neck[13]-pivot.y)
 else track(movement.travel-movement.back*.5,0)
 $('#time').value=seconds*1000/duration()
 $('#clock').textContent=seconds.toFixed(2)+' s'
 $('#sit').textContent=action==='sit'&&seconds>=2?'Levantar':'Sentar'
 $('#play').hidden=action==='sit'&&!playing&&(seconds>=2||seconds<=0)
 const pose=talking?{...state,open:.07+.89*Math.sin(voiceTime*10)**2*(.61+.39*Math.cos(voiceTime*3)**2),
   blink:Math.max(0,1-Math.abs(voiceTime%3.1-2.45)/.14),brow:.45*Math.sin(voiceTime*3)}:state
 features.update(pose,rig.head)
 for(const [i,c] of facePaint)features.colors.set(c,i)
 for(const a of [body.geometry.attributes.position,body.geometry.attributes.pigment,features.mesh.geometry.attributes.pigment,fingers.attributes.position,fingers.attributes.pigment])a.needsUpdate=true
 dirty=true
}
function pause(){playing=false;$('#play').textContent=action==='idle'?'Animar':'Continuar'}
function speak(v){
 if(v&&action==='idle')pause()
 talking=v
 voiceTime=0
 $('#talk').classList.toggle('on',v)
}
$('#talk').onclick=()=>{setBrush(false);speak(!talking);apply()}
$('#neutral').onclick=()=>{
 speak(false)
 if(action==='idle')pause()
 for(const k of faceKeys){state[k]=0;$('#'+k).value=0}
 apply()
}
function sliders(){
 speak(false)
 if(action==='idle')pause()
 for(const k of names)state[k]=+$('#'+k).value*factor(k)
 apply()
}
function choose(next){
 action=next
 $('#timeline').hidden=next==='idle'
 $('#walk').classList.toggle('on',next==='walk')
 $('#sit').classList.toggle('on',next==='sit')
}
function begin(){
 setBrush(false);playing=true;$('#play').hidden=false
 start=performance.now()-rate*seconds*1000
 $('#play').textContent='Pausar'
}
function motion(next){
 const reverse=next==='sit'&&action==='sit'&&seconds>=2
 choose(next)
 rate=reverse?-1:1
 seconds=reverse?2:0
 rotate(false)
 if(!reverse){
  for(const k of ['raise','bend']){state[k]=0;$('#'+k).value=0}
  focus(false);view(67)
 }
 apply();begin()
}
$('#walk').onclick=()=>motion('walk')
$('#sit').onclick=()=>motion('sit')
$('#time').oninput=e=>{
 seconds=duration()*Number(e.target.value)/1000
 pause();apply()
}
for(const k of names)$('#'+k).oninput=sliders
$('#rest').onclick=()=>{
 choose('idle');seconds=0;rate=1
 for(const k of names)$('#'+k).value=0
 sliders()
}
$('#play').onclick=()=>{
 if(playing)return pause()
 if(action==='idle'){speak(false);seconds=0;rate=1}
 if(seconds>=duration())rate=-1
 if(seconds<=0)rate=1
 begin()
}
$('#reset').onclick=()=>{
 if(hidden)$('#hide').click()
 if(lines.visible)$('#wire').click()
 if(clay)$('#clay').click()
 if(!showEdges)$('#edges').click()
 if(helper.visible)$('#bones').click()
 rotate(false);setBrush(false);$('#rest').click();focus(false)
}
$('#bones').onclick=()=>{
 helper.visible=!helper.visible;$('#bones').classList.toggle('on',helper.visible);dirty=true
}
function animate(t){
 const phase=(t%6)*Math.PI/3
 const pulse=(center,w)=>Math.exp(-Math.pow(((t%6)-center)/w,2))
 state.gaze=.55*Math.sin(phase+.5)
 state.head=.39*Math.sin(phase)
 state.blink=Math.min(1,1.22*(pulse(1.2,.112)+pulse(4.37,.12)))
 state.smile=.8*pulse(3.8,1.15)
 state.open=(.28+.64*Math.sin(10*t)**2)*(pulse(1,.6)+pulse(2.1,.42)+pulse(4.8,.48))
 state.raise=.82*(1-Math.cos(phase))*.5
 state.bend=1.2*(1-Math.cos(phase*2))*.5
 for(const k of names)$('#'+k).value=state[k]/factor(k)
 apply()
}
function resize(){
 r.setPixelRatio(Math.min(devicePixelRatio,2))
 r.setSize(innerWidth,innerHeight)
 const aspect=innerWidth/innerHeight,h=detailView==="hands"?Math.max(.132,.123/aspect):detailView==="feet"?Math.max(.184,.216/aspect):face?Math.max(.215,.165/aspect):Math.max(1.04,.46/aspect)
 camera.clearViewOffset()
 Object.assign(camera,{left:-h*aspect,right:h*aspect,top:h,bottom:-h})
 if(innerWidth<=750){
  const space=Math.max(110,innerHeight-340)
  const span=h*innerHeight/space
  const offset=span*140/innerHeight
  Object.assign(camera,{top:span-offset,bottom:-span-offset,left:-span*aspect,right:span*aspect})
 }
 camera.updateProjectionMatrix()
 dirty=true
}
const tracked=new T.Vector3()
function detailCenter(){
 if(detailView==='hands'){
  const part=detail.extra.parts.find(part=>part.side===handSide&&part.name==='palma')
  const i=3*(n+part.start+Math.floor((part.end-part.start)/2)+8)
  return new T.Vector3(xyz[i],xyz[i+1],xyz[i+2])
 }
 const a=rig.bones[12].matrixWorld.elements,b=rig.bones[15].matrixWorld.elements
 return new T.Vector3(0,.056,(a[14]+b[14])/2+.053)
}
function view(deg){
 const a=deg*Math.PI/180
 trackZ=trackY=0
 controls.target.set(0,face?1.543:.84,0)
 if(detailView)controls.target.copy(tracked.copy(detailCenter()))
 const up=detailView==='feet'?2.75:detailView==='hands'?(action==='sit'&&seconds>1?5:.38):0
 camera.position.copy(controls.target).add(new T.Vector3(4*Math.sin(a),up,4*Math.cos(a)))
 camera.zoom=1
 controls.update();resize();apply()
}
function focus(v,part=null){
 detailView=part
 face=v
 for(const name of ['hands','feet'])$('#'+name).classList.toggle('on',name===part)
 $('#whole').classList.toggle('on',!v&&!part);$('#face').classList.toggle('on',v)
 view(part==='hands'?(action==='sit'&&seconds>1?12:180):part==='feet'?24:0)
}
$('#hands').onclick=()=>{
 if(hidden)$('#hide').click()
 rotate(false)
 if(detailView==='hands')handSide*=-1
 focus(false,'hands')
 $('#info').textContent='Toque em Mãos outra vez para alternar o lado.'
}
$('#feet').onclick=()=>{rotate(false);focus(false,'feet')}
$('#face').onclick=()=>focus(true)
$('#whole').onclick=()=>focus(false)
for(const b of document.querySelectorAll('[data-a]'))b.onclick=()=>{rotate(false);view(+b.dataset.a)}
function rotate(v){spin=v;$('#spin').classList.toggle('on',spin)}
$('#spin').onclick=()=>{setBrush(false);rotate(!spin)}
window.onresize=resize
controls.addEventListener('change',()=>{
 for(const el of document.querySelectorAll('[data-a]'))el.classList.toggle('on',Math.cos(controls.getAzimuthalAngle()-el.dataset.a*Math.PI/180)>.999)
 dirty=true
})
const history=[]
function setBrush(on){
 paint=on
 if(on){pause();speak(false);rotate(false)}
 controls.enabled=!on
 $('#brush').classList.toggle('on',on)
 $('#tools').hidden=!on
 $('#info').textContent=on?'Pinte na pose atual e depois anime. A cor fica ligada aos pontos.':'Arraste para girar a câmera. Use os controles para ajustar a pose.'
 r.domElement.style.cursor=on?'crosshair':'grab'
}
$('#brush').onclick=()=>setBrush(!paint)
function stroke(){
 history.push(new Map())
 if(history.length>20)history.shift()
}
function tint(i,w,c){
 const edits=history.at(-1)
 if(!edits.has(i))edits.set(i,base.slice(i,i+3))
 for(let j=0;j<3;j++)rgb[i+j]=base[i+j]=Math.round(base[i+j]*(1-w)+w*c[j])
}
$('#undo').onclick=()=>{
 const edits=history.pop()
 features.invalidate?.()
 if(!edits)return
 for(const [i,original] of edits){
  if(i>=base.length){
   if(original)facePaint.set(i-base.length,original)
   else facePaint.delete(i-base.length)
   if(original)features.colors.set(original,i-base.length)
  }
  else{base.set(original,i);rgb.set(original,i)}
 }
 apply()
}
// Select by current position, store by the persistent pigment ID.
// No inverse transform or nearest-bone reassignment is needed.
function dab(e){
 const ray=new T.Raycaster()
 ray.setFromCamera({x:e.clientX*2/innerWidth-1,y:1-e.clientY*2/innerHeight},camera)
 const {origin:o,direction:d}=ray.ray
 let depth=Infinity,best=Infinity
 const radius=+$('#radius').value*.001
 for(let i=0;i<xyz.length;i+=3){
  if(!size[i/3]||(hidden&&isArm[i/3]))continue
  const x=xyz[i]-o.x,y=xyz[i+1]-o.y,z=xyz[i+2]-o.z
  const t=x*d.x+y*d.y+z*d.z
  const dist=x*x+y*y+z*z-t*t
  if(dist>.000009)continue
  const score=t+dist*1500
  if(score<best){best=score;depth=t}
 }
 fingers.boundingSphere=null
 features.mesh.geometry.boundingSphere=null
 const hit=ray.intersectObjects([features.mesh,extremities],false)[0]
 if(hit)depth=Math.min(depth,hit.distance)
 if(!Number.isFinite(depth))return
 const p=ray.ray.at(depth,new T.Vector3())
 const c=parseInt($('#ink').value.slice(1),16),ink=[c>>16,c>>8&255,c&255]
 for(let i=0;i<xyz.length;i+=3){
  const dist=(xyz[i]-p.x)**2+(xyz[i+1]-p.y)**2+(xyz[i+2]-p.z)**2
  if(!(hidden&&isArm[i/3])&&dist<radius*radius)tint(i,.84*(1-dist/(radius*radius)),ink)
 }
 const points=features.xyz,col=features.colors,edits=history.at(-1)
 for(let i=0;i<points.length;i+=3){
  const w=1-((points[i]-p.x)**2+(points[i+1]-p.y)**2+(points[i+2]-p.z)**2)/(radius*radius)
  if(w<=0)continue
  if(!edits.has(i+base.length))edits.set(i+base.length,facePaint.get(i)??(features.dynamic?null:col.slice(i,i+3)))
  for(let j=0;j<3;j++)col[i+j]+=(ink[j]-col[i+j])*.84*w
  facePaint.set(i,col.slice(i,i+3))
 }
 apply()
}
let drag=false
r.domElement.onpointerdown=e=>{
 if(!paint)return
 pause();stroke();drag=true;r.domElement.setPointerCapture(e.pointerId);dab(e)
}
r.domElement.onpointermove=e=>{if(drag&&paint)dab(e)}
r.domElement.onlostpointercapture=r.domElement.onpointerup=r.domElement.onpointercancel=()=>drag=false
$('#mark').onclick=()=>{
 stroke()
 for(let i=0;i<rest.length;i+=3){
  const x=rest[i]/unit,y=(profile.floor??1092)-rest[i+1]/unit,z=rest[i+2]/unit
  if(profile.mark?profile.mark(x,y,z):(Math.abs(x-26)+Math.abs(y-222)<4.4&&z>38)||(Math.abs(y-533)<5&&x>100))tint(i,.95,[33,125,137])
 }
 apply()
 $('#info').textContent='A marca na bochecha e a faixa no braço acompanham a pose. Desfaça em Pintar.'
}
$('#save').onclick=()=>{
 const selected=hidden?visible.filter(i=>!isArm[i]):visible
 const count=selected.length+features.xyz.length/3
 const header=['ply','format binary_little_endian 1.0','element vertex '+count,'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',''].join('\n')
 const bytes=new DataView(new ArrayBuffer(15*count))
 for(let i=0;i<count;i++)for(let k=0;k<3;k++){
  const body=i<selected.length,j=(body?selected[i]:i-selected.length)*3+k
  bytes.setFloat32(i*15+k*4,(body?xyz:features.xyz)[j],true)
  bytes.setUint8(i*15+12+k,(body?rgb:features.colors)[j])
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([header,bytes.buffer]));a.download=profile.name.toLowerCase()+'-pose.ply';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const portrait=()=>location.hash==='#rosto'
window.addEventListener('hashchange',()=>{if(portrait())focus(true)})
controls.addEventListener('start',()=>rotate(false))
focus(portrait()||profile.whole!==true);apply()
let prev=0
r.setAnimationLoop(t=>{
 if(talking){voiceTime+=Math.min(.1,(t-prev)*.001);if(!playing)apply()}
 if(playing){
  if(action==='idle')animate(Math.max(0,t-start)*.001)
  else{
   const d=duration()
   seconds=(t-start)*rate*.001
   if(action==='walk'&&seconds>=d){seconds%=d;start=t-seconds*1000}
   if(action==='sit'&&(seconds>=d&&rate>0||seconds<=0&&rate<0)){
    seconds=rate>0?d:0
    pause()
    $('#play').textContent=rate>0?'Levantar':'Sentar'
   }
   seconds=Math.max(0,Math.min(d,seconds))
   apply()
  }
 }
 if(spin){
  camera.position.sub(controls.target).applyAxisAngle(camera.up,Math.min(60,t-prev)*.00055).add(controls.target)
  controls.update()
 }
 if(wardrobe?.tick?.((t-prev)*.001))dirty=true
 prev=t
 if(!dirty)return
 mat.uniforms.scale.value=scale*unit*r.domElement.height*camera.zoom/(camera.top-camera.bottom)
 if((showEdges||clay)&&!lines.visible)draw(clay)
 else r.render(scene,camera)
 dirty=false
})
}
