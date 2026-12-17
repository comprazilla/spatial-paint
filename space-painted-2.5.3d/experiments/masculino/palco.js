import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const {partes,escala:E,unit:U,completo}=JSON.parse($('#meta').textContent)
const bytes=Uint8Array.from(atob($('#pigmentos').textContent),c=>c.charCodeAt(0))
$('#pigmentos').remove()
const smooth=T.MathUtils.smoothstep
let folha=completo?2:1,modo='cor',acao='repouso',vista='corpo',tempo=0,giro=false,pausa=false
const humano=new T.Group(),nuvem=new T.Group(),scene=new T.Scene()
scene.add(humano,nuvem)
const os=[],map={}
function junta(nome,pai,x,y,z){
 const b=new T.Bone()
 b.name=nome
 b.position.set(x*E,(1464-y)*E,z*E)
 if(pai)b.position.sub(map[pai].getWorldPosition(new T.Vector3()))
 ;(map[pai]||humano).add(b)
 b.idRig=os.length
 map[nome]=b;os.push(b)
}
junta('Quadril',null,0,749,5)
junta('Tronco','Quadril',0,614,7)
junta('Peito','Tronco',0,474,0)
junta('Pescoco','Peito',0,325,-7)
junta('Cabeca','Pescoco',0,247,-7)
for(const s of [-1,1]){
 junta('Braco'+s,'Peito',134*s,397,0)
 junta('Cotovelo'+s,'Braco'+s,155*s,555,8)
 junta('Pulso'+s,'Cotovelo'+s,178*s,761,43)
 junta('Coxa'+s,'Quadril',65*s,761,3)
 junta('Joelho'+s,'Coxa'+s,74*s,1040,7)
 junta('Pe'+s,'Joelho'+s,90*s,1350,-16)
}
humano.updateMatrixWorld(true)
const rig=new T.Skeleton(os)
function pesos(g,zona){
 const p=g.attributes.position,idx=new Uint16Array(p.count*4),val=new Float32Array(idx.length)
 for(let i=0;i<p.count;i++){
  const x=p.getX(i)/E,y=1464-p.getY(i)/E,s=x<0?-1:1
  let a='Quadril',b=a,t=0
  if(['cabeca','cabelo'].includes(zona))a='Cabeca'
  else if(zona==='colo'){
   if(y<290){a='Cabeca';b='Pescoco';t=smooth(y,241,290)}
   else{a='Pescoco';b='Peito';t=smooth(y,290,347)}
  }else if(['ombro','braco','mao','manga'].includes(zona)){
   if(y<490){a='Peito';b='Braco'+s;t=smooth(y,353,434)}
   else if(y<680){a='Braco'+s;b='Cotovelo'+s;t=smooth(y,523,596)}
   else{a='Cotovelo'+s;b='Pulso'+s;t=smooth(y,740,789)}
  }else if(['perna','jeans','pe','tenis'].includes(zona)){
   if(y<949){b='Coxa'+s;t=smooth(y,703,848)*smooth(Math.abs(x)+Math.max(0,y-808),0,54)}
   else if(y<1220){a='Coxa'+s;b='Joelho'+s;t=smooth(y,994,1080)}
   else{a='Joelho'+s;b='Pe'+s;t=smooth(y,1310,1374)}
  }else if(y>557){b='Tronco';t=1-smooth(y,557,698)}
  else{a='Tronco';b='Peito';t=1-smooth(y,426,557)}
  idx[4*i]=map[a].idRig;idx[4*i+1]=map[b].idRig
  val[4*i]=1-t;val[4*i+1]=t
 }
 g.setAttribute('skinIndex',new T.BufferAttribute(idx,4))
 g.setAttribute('skinWeight',new T.BufferAttribute(val,4))
}
const tinta=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})
tinta.onBeforeCompile=sh=>{
 sh.vertexShader='varying vec3 plano;\n'+sh.vertexShader.replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nplano=transformedNormal;')
 sh.fragmentShader='varying vec3 plano;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
  #include <color_fragment>
  vec3 n=normalize(plano);
  if(n.z<0.) n=-n;
  float v=dot(n,normalize(vec3(-.58,.76,.59)));
  diffuseColor.rgb*=mix(vec3(.75,.655,.62),vec3(1.025),smoothstep(-.14,.05,v));
  diffuseColor.rgb*=mix(.50,1.,smoothstep(.02,.225,n.z));
 `)
}
const clay=new T.MeshStandardMaterial({side:T.DoubleSide,color:0xc5b8a7,roughness:.78})
const sol=new T.DirectionalLight(0xfff1da,2.1)
sol.position.set(-3,4,3);scene.add(sol,new T.HemisphereLight(0xf3f6ff,0xe1c8b7,1.42))
const pixels={value:1}
const spray=new T.ShaderMaterial({uniforms:{pixels},vertexColors:true,
 vertexShader:`
 #include <common>
 #include <morphtarget_pars_vertex>
 #include <skinning_pars_vertex>
 attribute float diameter;
 uniform float pixels;
 varying vec3 ink;
 void main(){
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  ink=color;
  gl_PointSize=max(1.,diameter*pixels+.58);
 }`,fragmentShader:`
 varying vec3 ink;
 void main(){
  vec2 d=gl_PointCoord-.5;
  if(dot(d,d)>.25)discard;
  gl_FragColor=vec4(ink,1.);
  #include <colorspace_fragment>
 }`})
const entries=[]
function ler(buffer){
 const dv=new DataView(buffer)
 let j=0
 const lin=Array.from({length:256},(_,i)=>new T.Color().setRGB(i/255,0,0,T.SRGBColorSpace).r)
 for(const {nome,n,w,indices,poses} of partes){
  const zona=nome.split('.')[0],g=new T.BufferGeometry()
  const p=new Float32Array(n*3),c=new Float32Array(n*3),d=new Float32Array(n)
  for(let i=0;i<n;i++,j+=10){
   for(let k=0;k<3;k++){p[i*3+k]=dv.getInt16(j+2*k,true)*U/16;c[i*3+k]=lin[dv.getUint8(j+6+k)]}
   d[i]=dv.getUint8(j+9)*U/100
  }
  const idx=new Uint32Array(indices)
  if(!w)for(let i=0;i<indices;i++,j+=4)idx[i]=dv.getUint32(j,true)
  else for(let k=0,l=0;k<n-w;k++)if(k%w!==w-1){
   idx[l++]=k;idx[l++]=k+w;idx[l++]=k+1
   idx[l++]=k+1;idx[l++]=k+w;idx[l++]=k+w+1
  }
  g.setIndex(new T.BufferAttribute(idx,1))
  g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('color',new T.BufferAttribute(c,3))
  g.computeVertexNormals()
  g.morphTargetsRelative=true
  for(const key of poses){
   const shift=new Float32Array(3*n)
   for(let i=0;i<shift.length;i++,j+=2)shift[i]=dv.getInt16(j,true)*E/64
   const attr=new T.BufferAttribute(shift,3)
   attr.name=key
   ;(g.morphAttributes.position??=[]).push(attr)
  }
  pesos(g,zona)
  const m=new T.SkinnedMesh(g,tinta)
  m.bind(rig,new T.Matrix4());m.name=nome.replaceAll('.','_');m.frustumCulled=false
  humano.add(m)
  const cloud=new T.BufferGeometry()
  for(const key of ['position','color','skinIndex','skinWeight'])cloud.setAttribute(key,g.attributes[key])
  cloud.setAttribute('diameter',new T.BufferAttribute(d,1))
  cloud.morphAttributes=g.morphAttributes;cloud.morphTargetsRelative=true
  const pontos=new T.Points(cloud,spray)
  Object.assign(pontos,{isSkinnedMesh:true,skeleton:rig,bindMatrix:m.bindMatrix,bindMatrixInverse:m.bindMatrixInverse,frustumCulled:false,morphTargetInfluences:m.morphTargetInfluences})
  nuvem.add(pontos)
  entries.push({m,pontos,zona,poses,n})
 }
 if(j!==dv.byteLength)throw Error('Cursor não coincide com o fim do lote')
}
function visible(z){
 return folha===1?!['manga','camisa','jeans','tenis','cabelo'].includes(z):!['ombro','tronco','perna','pe'].includes(z)
}
function animate(){
 const wave=tempo*Math.PI*1.5,walk=acao==='andar'?1:0,arms=acao==='bracos'?1:0
 const f={piscar:Math.exp(-(((tempo%3.7-1.1)/.084)**2)),vestir:folha-1,
  falar:acao==='falar'?.12+.88*Math.sin(tempo*6.5)**2:0,fechar:arms*(.5-.5*Math.cos(tempo*3))}
 map.Quadril.position.y=(1464-749)*E-walk*.033*Math.sin(wave)**2
 map.Quadril.rotation.y=.061*Math.sin(wave)*walk
 map.Peito.rotation.y=-.123*Math.sin(wave)*walk
 map.Cabeca.rotation.y=(acao==='falar'?.13*Math.sin(tempo*1.9):0)+.043*Math.sin(wave)*walk
 map.Cabeca.rotation.x=acao==='falar'?.037*Math.sin(tempo*3.9):0
 for(const s of [-1,1]){
  const a=s*Math.sin(wave)
  map['Braco'+s].rotation.set(walk*.36*a,0,s*(.093*(folha-1)+arms*(.44-.40*Math.cos(tempo*2.1))))
  map['Cotovelo'+s].rotation.x=-.21*walk-.57*arms
  map['Coxa'+s].rotation.x=-.34*walk*a
  map['Joelho'+s].rotation.x=walk*(.09+.63*Math.max(0,-s*Math.cos(wave))**2)
  map['Pe'+s].rotation.x=-(map['Coxa'+s].rotation.x+map['Joelho'+s].rotation.x)*.85
 }
 for(const {m,poses} of entries)for(let i=0;i<poses.length;i++)m.morphTargetInfluences[i]=f[poses[i]]
}
// Salva as mesmas curvas de pose do palco no arquivo portátil.
function clips(){
 const current=acao,clock=tempo
 const result=[]
 for(const [key,duration] of [['andar',8/3],['falar',3.7],['bracos',2*Math.PI/2.1]]){
  const times=Array.from({length:91},(_,i)=>duration*i/90)
  const moves=entries.filter(e=>e.m.visible&&e.poses.length)
  const rotations=os.map(()=>[]),values=moves.map(()=>[]),hip=[]
  acao=key
  for(tempo of times){
   animate()
   os.forEach((b,i)=>rotations[i].push(...b.quaternion.toArray()))
   hip.push(...map.Quadril.position.toArray())
   moves.forEach(({m},i)=>values[i].push(...m.morphTargetInfluences))
  }
  const tracks=os.map((b,i)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,rotations[i]))
  tracks.push(new T.VectorKeyframeTrack('Quadril.position',times,hip))
  moves.forEach(({m},i)=>tracks.push(new T.NumberKeyframeTrack(m.name+'.morphTargetInfluences',times,values[i])))
  result.push(new T.AnimationClip(key,duration,tracks))
 }
 acao=current;tempo=clock;animate()
 return result
}
const css=`
*{box-sizing:border-box}body{font:14px system-ui;color:#272e31;overflow:hidden}#stage{position:absolute;inset:0 0 0 244px;background:radial-gradient(ellipse at 54% 40%,#fffcf6,#e7e5df 75%,#d6d6d0)}
canvas{filter:drop-shadow(0px 1px .45px #33292760);display:block;cursor:grab;touch-action:none}canvas:active{cursor:grabbing}
aside{position:absolute;inset:0 auto 0 0;width:244px;padding:26px 19px;background:#faf9f5;overflow:auto;border-right:1px solid #23282d1c}
header{font:700 10px monospace;letter-spacing:2px;color:#925238}h1{font-size:24px;margin:7px 0 21px;letter-spacing:-1px}h2{font-size:11px;font-weight:600;color:#686c6c;letter-spacing:.6px;margin:22px 0 7px}
section{display:flex;gap:4px;flex-wrap:wrap}
button{flex:1 0 auto;font:500 12px system-ui;padding:9px 8px;cursor:pointer;border:1px solid #252a301a;color:inherit;border-radius:7px;background:transparent}
button:hover{background:#ece9e2}button.on{background:#253038;color:#fff}#folhas button.on{background:#994e36}
#info{font:11px monospace;color:#656560;margin:22px 0 9px}
#ref{position:absolute;top:3%;bottom:3%;left:250px;width:35%;pointer-events:none;object-fit:contain}
#stage.duo{left:55%}#tools{margin-top:20px}#loading{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%)}
@media(max-width:720px){
aside{inset:auto 0 0;width:100%;height:202px;padding:8px;display:flex;gap:4px;align-content:flex-start;flex-wrap:wrap}
section{flex:1 1 auto}section#folhas{flex-grow:2}section#tools{margin:0}button{padding:6px;font-size:11px}header,h1,h2,#info{display:none}
#stage{inset:0 0 202px}#ref{left:0;width:48%;height:calc(100dvh - 205px);top:0}#stage.duo{left:48%}}
`
async function start(){
 const buffer=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 ler(buffer)
 document.body.innerHTML=`<style>${css}</style><div id="stage"></div><img id="ref" alt="Folha original" hidden><aside>
 <header>ESTUDO 01 / ANIME</header><h1>Masculino</h1>
 <section id="folhas"></section>
 <h2>Superfície</h2><section id="materiais"></section>
 <h2>Câmera</h2><section id="vistas"></section>
 <h2>Movimento</h2><section id="acoes"></section>
 <section id="tools"><button id="giro">Girar 360°</button><button id="play">Pausar</button><button id="comparar">Comparar com a folha</button></section>
 <div id="info"></div><section><button id="save">Baixar GLB</button></section></aside>`
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 const host=$('#stage'),cam=new T.OrthographicCamera(-1,1,1,-1,.01,12)
 host.append(renderer.domElement)
 const orbit=new OrbitControls(cam,renderer.domElement)
 orbit.minZoom=.28;orbit.maxZoom=12
 const targets={corpo:[0,.91,0,2.04],rosto:[0,1.648,.02,.42],mao:[.235,.85,.058,.31],pe:[0,.105,.046,.59],costas:[0,.91,0,2.04],perfil:[0,.91,0,2.04],topo:[0,.91,0,.88]}
 function resize(){
  const w=host.clientWidth,h=host.clientHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7,1920/Math.max(w,h)))
  renderer.setSize(w,h)
  const height=targets[vista][3]*Math.max(1,(vista==='corpo'||vista==='costas'?.395:.84)*h/w)
  cam.top=height/2;cam.bottom=-cam.top;cam.right=cam.top*w/h;cam.left=-cam.right;cam.updateProjectionMatrix()
 }
 function camera(yaw){
  resize()
  const [x,y,z]=targets[vista]
  cam.zoom=1;cam.updateProjectionMatrix()
  orbit.target.set(x+(vista==='mao'&&folha===2?.047:0),y,z)
  cam.position.copy(orbit.target).add(new T.Vector3(0,vista==='topo'?3:vista==='pe'?1.05:0,vista==='topo'?.001:3).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw??({perfil:1.57,costas:Math.PI,pe:.39,mao:1.19}[vista]||0)))
  orbit.update()
 }
 function draw(){
  animate()
  pixels.value=renderer.domElement.height*cam.zoom/(cam.top-cam.bottom)
  renderer.render(scene,cam)
 }
 function update(){
  let total=0
  for(const {m,pontos,zona,n} of entries){
   const show=visible(zona)
   if(show)total+=n
   m.visible=show&&modo!=='nuvem';pontos.visible=show&&!m.visible
   m.material=modo==='argila'?clay:tinta
  }
  $('#info').textContent=total.toLocaleString('pt-BR')+' pigmentos ativos'
  for(const b of all('button[data-id]'))b.classList.toggle('on',b.dataset.id===String(({folhas:folha,materiais:modo,vistas:vista,acoes:acao})[b.parentNode.id]))
  $('#play').textContent=pausa?'Reproduzir':'Pausar'
  $('#giro').classList.toggle('on',giro)
  if(!$('#ref').hidden)$('#ref').src=folha===1?'../assets/masculino.webp':'../assets/masc%20folha%202'
  draw()
 }
 function buttons(id,items,change){
  for(const [key,label] of Object.entries(items)){
   const b=document.createElement('button');b.dataset.id=key;b.textContent=label
   b.onclick=()=>{change(key);update()};$('#'+id).append(b)
  }
 }
 buttons('folhas',completo?{1:'01 · Corpo',2:'02 · Visual'}:{1:'01 · Corpo'},v=>{folha=Number(v);if(vista==='mao')camera()})
 buttons('materiais',{cor:'Cor',nuvem:'Pigmentos',argila:'Argila'},v=>modo=v)
 buttons('vistas',{corpo:'Frente',perfil:'Perfil',costas:'Costas',rosto:'Rosto',mao:'Mão',pe:'Pés',topo:'Topo'},v=>{vista=v;giro=false;camera()})
 buttons('acoes',{repouso:'Repouso',andar:'Andar',falar:'Falar',bracos:'Braços e dedos'},v=>{acao=v;tempo=0;pausa=false})
 $('#play').onclick=()=>{pausa=!pausa;update()}
 $('#giro').onclick=()=>{giro=!giro;update()}
 $('#comparar').onclick=()=>{
  const ref=$('#ref');ref.hidden=!ref.hidden
  host.classList.toggle('duo',!ref.hidden);$('#comparar').classList.toggle('on',!ref.hidden)
  resize();update()
 }
 $('#save').onclick=async()=>{
  const button=$('#save');button.disabled=true;button.textContent='Exportando…'
  const prev=modo;modo='cor';update()
  try{
   const animations=clips()
   const bin=await new GLTFExporter().parseAsync(humano,{binary:true,onlyVisible:true,animations})
   const link=document.createElement('a')
   link.download='Masculino-0'+folha+'.glb'
   link.href=URL.createObjectURL(new Blob([bin],{type:'model/gltf-binary'}));link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }finally{modo=prev;update();button.disabled=false;button.textContent='Baixar GLB'}
 }
 orbit.addEventListener('change',()=>{if(pausa)draw()})
 orbit.addEventListener('start',()=>{giro=false;$('#giro').classList.remove('on')})
 window.onresize=()=>{resize();draw()}
 camera();update()
 let last=0
 function frame(now){
  const dt=Math.min(.08,(now-last)/1000);last=now
  if(!pausa)tempo+=dt
  if(giro){cam.position.sub(orbit.target).applyAxisAngle(T.Object3D.DEFAULT_UP,.62*dt).add(orbit.target);orbit.update()}
  if(!pausa||giro)draw()
  requestAnimationFrame(frame)
 }
 if(location.hash==='#qa'){
  window.estudo=(f=2,v='corpo',a='repouso',t=0,mat='cor',yaw)=>{
   folha=f;vista=v;acao=a;tempo=t;modo=mat;camera(yaw);update()
   return [renderer.info.render.triangles,renderer.info.render.points]
  }
 }else requestAnimationFrame(frame)
 document.body.dataset.ready='1'
}
start().catch(e=>{console.error(e);document.body.textContent=e.message})
