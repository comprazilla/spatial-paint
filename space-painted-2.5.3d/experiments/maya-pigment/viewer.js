import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
const $=s=>document.querySelector(s)
const scene=new T.Scene(),r=new T.WebGLRenderer({antialias:true})
r.setClearColor(0x22222c)
document.body.appendChild(r.domElement)
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,20)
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
let seed=173
function random(){
 let t=seed=(seed+0x6D2B79F5)|0
 t=Math.imul(t^t>>>15,t|1)
 t^=t+Math.imul(t^t>>>7,t|61)
 return ((t^t>>>14)>>>0)/4294967296
}
const response=await fetch('./pigment.bin')
if(!response.ok)throw Error('Arquivo de pigmento indisponível')
const raw=new DataView(await response.arrayBuffer()),n=raw.byteLength/10
const xyz=new Float32Array(n*3),rgb=new Uint8Array(n*3),size=new Float32Array(n)
const order=Uint32Array.from({length:n},(_,i)=>i)
for(let i=n-1;i>0;i--){
 const j=Math.floor(random()*(i+1)),k=order[i]
 order[i]=order[j];order[j]=k
}
for(let i=0;i<n;i++){
 const o=10*order[i]
 for(let j=0;j<3;j++){
  xyz[i*3+j]=raw.getInt16(o+2*j,true)*unit/16
  rgb[i*3+j]=raw.getUint8(o+6+j)
 }
 size[i]=raw.getUint8(o+9)*.023
}
const maya=cloud(xyz,rgb,size)
let face=false,spin=false,grow=null,paint=false,drag=false,dirty=true
let handCount=0,hand,undo=[]
function amount(v){
 $('#amount').value=v
 const count=Math.round(n*(v/1000)**2)
 maya.geometry.setDrawRange(0,count)
 $('#read').textContent=(count+handCount).toLocaleString('pt-BR')+' pontos'
 dirty=true
}
function resize(){
 r.setPixelRatio(Math.min(devicePixelRatio,2))
 r.setSize(innerWidth,innerHeight)
 const aspect=innerWidth/innerHeight,h=face?Math.max(.215,.165/aspect):Math.max(1.04,.46/aspect)
 Object.assign(camera,{left:-h*aspect,right:h*aspect,top:h,bottom:-h})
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
$('#spin').onclick=()=>rotate(!spin)
$('#amount').oninput=e=>{grow=null;amount(+e.target.value)}
$('#empty').onclick=()=>{grow=null;amount(0)}
$('#all').onclick=()=>{grow=null;amount(1000)}
$('#grow').onclick=()=>{grow=performance.now();amount(0)}
window.onresize=resize
controls.addEventListener('change',()=>dirty=true)
const max=250000
const pos=new Float32Array(max*3),colors=new Uint8Array(max*3),width=new Float32Array(max)
function updateHand(){
 if(handCount&&!hand)hand=cloud(pos,colors,width)
 if(hand){
  for(const a of Object.values(hand.geometry.attributes))a.needsUpdate=true
  hand.geometry.setDrawRange(0,handCount)
 }
 amount(+$('#amount').value)
}
$('#brush').onclick=()=>{
 paint=!paint;rotate(false)
 controls.enabled=!paint
 $('#brush').classList.toggle('on',paint)
 $('#tools').hidden=!paint;$('#hint').hidden=paint
 r.domElement.style.cursor=paint?'crosshair':'grab'
}
$('#undo').onclick=()=>{
 if(!undo.length)return
 ;[handCount,seed]=undo.pop()
 updateHand()
}
const ray=new T.Raycaster(),p=new T.Vector3()
function dab(e){
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera)
 const radius=+$('#radius').value*unit
 const center=ray.ray.at(camera.position.distanceTo(controls.target)-$('#depth').value*unit,new T.Vector3())
 const c=parseInt($('#ink').value.slice(1),16)
 for(let i=0;i<120&&handCount<max;i++){
  p.set(random()-.5,random()-.5,random()-.5).add(new T.Vector3(random()-.5,random()-.5,random()-.5))
  p.multiplyScalar(radius).add(center).toArray(pos,3*handCount)
  colors.set([c>>16,c>>8&255,c&255],3*handCount)
  width[handCount++]=radius/unit*.38
 }
 updateHand()
}
r.domElement.onpointerdown=e=>{
 if(!paint)return
 r.domElement.setPointerCapture(e.pointerId)
 undo.push([handCount,seed]);drag=true;dab(e)
}
r.domElement.onpointermove=e=>{if(drag)dab(e)}
r.domElement.onlostpointercapture=r.domElement.onpointerup=r.domElement.onpointercancel=()=>drag=false
$('#save').onclick=()=>{
 const count=maya.geometry.drawRange.count
 const header=['ply','format binary_little_endian 1.0','element vertex '+(count+handCount),'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',''].join('\n')
 const bytes=new DataView(new ArrayBuffer(15*(count+handCount)))
 for(let i=0;i<count+handCount;i++){
  const j=i<count?i:i-count
  for(let k=0;k<3;k++){
   bytes.setFloat32(15*i+4*k,(i<count?xyz:pos)[3*j+k],true)
   bytes.setUint8(15*i+12+k,(i<count?rgb:colors)[3*j+k])
  }
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([header,bytes.buffer]))
 a.download='maya-pigmento.ply';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
amount(1000);view(0)
let prev=0
r.setAnimationLoop(t=>{
 if(grow!==null){
  const f=Math.min(1,Math.max(0,(t-grow)/5800))
  amount(Math.round(f*1000));if(f===1)grow=null
 }
 if(spin){
  camera.position.sub(controls.target).applyAxisAngle(camera.up,Math.min(60,t-prev)*.00055).add(controls.target)
  controls.update()
 }
 prev=t
 if(!dirty)return
 mat.uniforms.scale.value=unit*r.domElement.height*camera.zoom/(2*camera.top)
 r.render(scene,camera);dirty=false
})
