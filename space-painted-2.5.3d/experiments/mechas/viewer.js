import {createRig} from './rig.js'
import {createEditor} from './editor.js'
import {bindPigments,pointVertex} from '../pipeline/point-rig.js'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
const $=s=>document.querySelector(s)
const stage=$('main'),camera=new T.OrthographicCamera(-1,1,1,-1,.01,30)
const scene=new T.Scene(),renderer=new T.WebGLRenderer({alpha:true,antialias:true})
stage.append(renderer.domElement)
const orbit=new OrbitControls(camera,renderer.domElement)
orbit.minZoom=.5
orbit.maxZoom=7
const unit=.002
// O mesmo pincel circular em RGB de exibição do estudo Maya.
const mat=new T.ShaderMaterial({
 uniforms:{scale:{value:1},selected:{value:-1},softness:{value:0},joints:{value:[]}},
 vertexShader:pointVertex(15),
 fragmentShader:`varying vec3 ink;
 void main(){
   vec2 uv=gl_PointCoord-.5;
   if(dot(uv,uv)>.25) discard;
   gl_FragColor=vec4(ink,1.);
 }`
})
let sample,previous=0
const editor=createEditor(camera,mat.uniforms,render,schedule)
function schedule(){
 previous=0
 renderer.setAnimationLoop(orbit.autoRotate||editor.active()?tick:null)
}
function tick(now){
 const dt=previous?Math.min(.1,(now-previous)/1000):0
 previous=now
 if(orbit.autoRotate)orbit.update(dt)
 editor.tick(dt)
}
let points,id,request=0,view='three'
function render(){
 const scale=renderer.domElement.height*camera.zoom/(camera.top-camera.bottom)
 mat.uniforms.scale.value=scale
 const base=new T.Vector3().project(camera)
 const shadow=$('#shadow')
 shadow.style.left=(base.x+1)*50+'%'
 shadow.style.top=(1-base.y)*50+'%'
 shadow.style.transform='translate(-50%,-50%)'
 shadow.style.width=scale*1.35/renderer.getPixelRatio()+'px'
 renderer.render(scene,camera)
 editor.draw()
}
function resize(){
 const w=stage.clientWidth,h=stage.clientHeight
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
 renderer.setSize(w,h)
 const height=Math.max(2.32,1.54*h/w)
 camera.top=height/2;camera.bottom=-camera.top
 camera.right=height*w/(2*h);camera.left=-camera.right
 camera.updateProjectionMatrix()
 render()
}
function spin(on){
 orbit.autoRotate=on
 $('#spin').classList.toggle('on',on)
 schedule()
}
function pose(name){
 spin(false)
 view=name
 const side=id==='atlas'?-1:1
 const yaw={front:0,side:side*Math.PI/2,rear:Math.PI,three:side*.56,detail:side*.31}[name]
 const detail=name==='detail'
 orbit.target.set(detail&&id==='industrial'?.095:0,detail?1.59:1.01,0)
 camera.position.copy(orbit.target).add(new T.Vector3(5*Math.sin(yaw),detail||name==='three'?.47:0,5*Math.cos(yaw)))
 camera.zoom=detail?2.05:1
 camera.updateProjectionMatrix()
 orbit.update()
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===name))
 render()
}
function density(){
 if(!points)return
 const percent=Number($('#amount').value)
 const n=Math.round(points.geometry.attributes.position.count*percent/100)
 points.geometry.setDrawRange(0,n)
 $('label span').textContent=percent+'%'
 $('output').textContent=n.toLocaleString('pt-BR')+' pontos visíveis'
 render()
}
async function asset(name,ext){
 const embedded=$('#'+ext+'-'+name)
 if(embedded)return Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0)).buffer
 const response=await fetch('./'+name+'.'+ext)
 if(!response.ok)throw Error('Dados indisponíveis')
 return response.arrayBuffer()
}
async function load(name){
 const ticket=++request
 $('#save').disabled=true
 $('output').textContent='Carregando…'
 document.body.dataset.ready=''
 try{
  const [paint,links]=await Promise.all([asset(name,'bin'),asset(name,'rig')])
  const data=new DataView(paint),n=data.byteLength/10
  if(ticket!==request)return
  if(!Number.isInteger(n)||n<100000)throw Error('Dados inválidos')
  const xyz=new Float32Array(n*3),rgb=new Uint8Array(n*3),diameter=new Float32Array(n)
  for(let i=0;i<n;i++){
   for(let j=0;j<3;j++){
    xyz[3*i+j]=data.getInt16(i*10+j*2,true)*unit/16
    rgb[3*i+j]=data.getUint8(i*10+6+j)
   }
   diameter[i]=data.getUint8(i*10+9)*unit*.018
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(xyz,3))
  g.setAttribute('pigment',new T.BufferAttribute(rgb,3,true))
  g.setAttribute('diameter',new T.BufferAttribute(diameter,1))
  const rig=createRig(name)
  sample=bindPigments(g,new Uint8Array(links),rig,.134)
  if(points){scene.remove(points);points.geometry.dispose()}
  points=new T.Points(g,mat)
  points.frustumCulled=false
  scene.add(points)
  editor.init(rig,name)
  id=name
  document.querySelectorAll('[data-id]').forEach(b=>b.classList.toggle('on',b.dataset.id===id))
  pose(view);density()
  $('#save').disabled=false
  document.body.dataset.ready=id
 }catch(err){if(ticket===request)$('output').textContent=err.message;console.error(err)}
}
$('#save').onclick=()=>{
 const {pigment}=points.geometry.attributes,n=points.geometry.drawRange.count
 const header=['ply','format binary_little_endian 1.0','element vertex '+n,'property float x','property float y','property float z','property uchar red','property uchar green','property uchar blue','end_header',''].join('\n')
 const bytes=new DataView(new ArrayBuffer(15*n))
 const vertex=new T.Vector3()
 for(let i=0;i<n;i++){
  sample(i,vertex,mat.uniforms.softness.value)
  for(let j=0;j<3;j++){
   bytes.setFloat32(i*15+j*4,vertex.getComponent(j),true)
   bytes.setUint8(i*15+12+j,pigment.array[i*3+j])
  }
 }
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([header,bytes]))
 a.download=id+'-'+n+'.ply'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('#amount').oninput=density
$('#spin').onclick=()=>spin(!orbit.autoRotate)
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>pose(b.dataset.view))
document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>load(b.dataset.id))
orbit.addEventListener('change',render)
orbit.addEventListener('start',()=>spin(false))
new ResizeObserver(resize).observe(stage)
resize()
const initialModel = () =>
 location.hash === '#atlas' || new URLSearchParams(location.search).get('model') === 'atlas'
  ? 'atlas'
  : 'industrial'
window.addEventListener('hashchange', () => {
 const next = initialModel()
 if (next !== id) load(next)
})
load(initialModel())
