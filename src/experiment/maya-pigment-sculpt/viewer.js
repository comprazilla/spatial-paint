import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
const $=s=>document.querySelector(s)
const scene=new T.Scene(),r=new T.WebGLRenderer({antialias:true})
r.setClearColor(0x22222c)
document.body.appendChild(r.domElement)
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,20)
import {contours} from './contour.js'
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
const unit=1.68/971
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
import {createRig} from '../maya-pigment-rig/rig.js'
import {prepare,sculpt} from './sculpt.js'
import {cleanPalette} from './palette.js'
const groups=await (await fetch('../maya-pigment-rig/groups.json')).json()
const raw=new DataView(await (await fetch('../maya-pigment/pigment.bin')).arrayBuffer())
const n=raw.byteLength/10,rest=new Float32Array(n*3),base=new Uint8Array(n*3),size=new Float32Array(n)
if(n!==groups.at(-1)[2])throw Error('Registro de pigmentos incompatível')
for(let i=0;i<n;i++){
 for(let j=0;j<3;j++){
  rest[3*i+j]=raw.getInt16(i*10+j*2,true)*unit/16
  base[3*i+j]=raw.getUint8(i*10+6+j)
 }
 size[i]=raw.getUint8(i*10+9)*.023
}
cleanPalette(rest,base,groups,unit)
const features=sculpt(prepare(rest,base,groups,size))
scene.add(features.mesh)
const local=rest.slice(),xyz=rest.slice(),rgb=base.slice()
const maya=cloud(xyz,rgb,size),rig=createRig(rest,groups)
const visible=Uint32Array.from(size.keys()).filter(i=>size[i]>0)
maya.geometry.setIndex(new T.BufferAttribute(visible,1))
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
let face=true,spin=false,paint=false,dirty=true,playing=false,start=0
const state={blink:0,gaze:0,open:0,smile:0,head:0,raise:0,bend:0}
const names=Object.keys(state)
const factor=k=>['head','raise','bend'].includes(k)?Math.PI/180:.01
function apply(){

 rig.pose(state,local,xyz)
 features.update(state,rig.head)
 for(const a of [maya.geometry.attributes.position,maya.geometry.attributes.pigment,features.mesh.geometry.attributes.pigment])a.needsUpdate=true
 dirty=true
}
function pause(){playing=false;$('#play').textContent='Animar'}
function sliders(){
 pause()
 for(const k of names)state[k]=+$('#'+k).value*factor(k)
 apply()
}
for(const k of names)$('#'+k).oninput=sliders
$('#rest').onclick=()=>{for(const k of names)$('#'+k).value=0;sliders()}
$('#play').onclick=()=>{
 if(playing)return pause()
 setBrush(false)
 playing=true;start=performance.now();$('#play').textContent='Pausar'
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
 const aspect=innerWidth/innerHeight,h=face?Math.max(.215,.165/aspect):Math.max(1.04,.46/aspect)
 camera.clearViewOffset()
 Object.assign(camera,{left:-h*aspect,right:h*aspect,top:h,bottom:-h})
 if(innerWidth<=750){
  const space=Math.max(110,innerHeight-305)
  const span=h*innerHeight/space
  const offset=span*135/innerHeight
  Object.assign(camera,{top:span-offset,bottom:-span-offset,left:-span*aspect,right:span*aspect})
 }
 camera.updateProjectionMatrix()
 dirty=true
}
function view(deg){
 const a=deg*Math.PI/180
 controls.target.set(0,face?1.543:.84,0)
 camera.position.copy(controls.target).add(new T.Vector3(4*Math.sin(a),0,4*Math.cos(a)))
 camera.zoom=1
 controls.update();resize()
}
function focus(v){
 face=v
 $('#whole').classList.toggle('on',!v);$('#face').classList.toggle('on',v)
 view(0)
}
$('#face').onclick=()=>focus(true)
$('#whole').onclick=()=>focus(false)
for(const b of document.querySelectorAll('[data-a]'))b.onclick=()=>{rotate(false);view(+b.dataset.a)}
function rotate(v){spin=v;$('#spin').classList.toggle('on',spin)}
$('#spin').onclick=()=>{setBrush(false);rotate(!spin)}
window.onresize=resize
controls.addEventListener('change',()=>dirty=true)
const history=[]
function setBrush(on){
 paint=on
 if(on){pause();rotate(false)}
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
 if(!edits)return
 for(const [i,original] of edits){
  if(i>=base.length)features.colors.set(original,i-base.length)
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
  if(!size[i/3])continue
  const x=xyz[i]-o.x,y=xyz[i+1]-o.y,z=xyz[i+2]-o.z
  const t=x*d.x+y*d.y+z*d.z
  const dist=x*x+y*y+z*z-t*t
  if(dist>.000009)continue
  const score=t+dist*1500
  if(score<best){best=score;depth=t}
 }
 const hit=ray.intersectObject(features.mesh)[0]
 if(hit)depth=Math.min(depth,hit.distance)
 if(!Number.isFinite(depth))return
 const p=ray.ray.at(depth,new T.Vector3())
 const c=parseInt($('#ink').value.slice(1),16),ink=[c>>16,c>>8&255,c&255]
 for(let i=0;i<xyz.length;i+=3){
  const dist=(xyz[i]-p.x)**2+(xyz[i+1]-p.y)**2+(xyz[i+2]-p.z)**2
  if(dist<radius*radius)tint(i,.84*(1-dist/(radius*radius)),ink)
 }
 const points=features.xyz,col=features.colors,edits=history.at(-1)
 for(let i=0;i<points.length;i+=3){
  const w=1-((points[i]-p.x)**2+(points[i+1]-p.y)**2+(points[i+2]-p.z)**2)/(radius*radius)
  if(w<=0)continue
  if(!edits.has(i+base.length))edits.set(i+base.length,col.slice(i,i+3))
  for(let j=0;j<3;j++)col[i+j]+=(ink[j]-col[i+j])*.84*w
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
  const x=rest[i]/unit,y=1092-rest[i+1]/unit,z=rest[i+2]/unit
  if((Math.abs(x-26)+Math.abs(y-222)<4.4&&z>38)||(Math.abs(y-533)<5&&x>100))tint(i,.95,[33,125,137])
 }
 apply()
 $('#info').textContent='A marca na bochecha e a faixa no braço acompanham a pose. Desfaça em Pintar.'
}
$('#save').onclick=()=>{
 const count=visible.length+features.xyz.length/3
 const header=['ply','format binary_little_endian 1.0','element vertex '+count,'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',''].join('\n')
 const bytes=new DataView(new ArrayBuffer(15*count))
 for(let i=0;i<count;i++)for(let k=0;k<3;k++){
  const body=i<visible.length,j=(body?visible[i]:i-visible.length)*3+k
  bytes.setFloat32(i*15+k*4,(body?xyz:features.xyz)[j],true)
  bytes.setUint8(i*15+12+k,(body?rgb:features.colors)[j])
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([header,bytes.buffer]));a.download='maya-pose.ply';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
focus(true);apply()
let prev=0
r.setAnimationLoop(t=>{
 if(playing)animate(Math.max(0,t-start)*.001)
 if(spin){
  camera.position.sub(controls.target).applyAxisAngle(camera.up,Math.min(60,t-prev)*.00055).add(controls.target)
  controls.update()
 }
 prev=t
 if(!dirty)return
 mat.uniforms.scale.value=unit*r.domElement.height*camera.zoom/(camera.top-camera.bottom)
 if((showEdges||clay)&&!lines.visible)draw(clay)
 else r.render(scene,camera)
 dirty=false
})
