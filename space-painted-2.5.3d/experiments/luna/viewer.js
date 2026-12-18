import faceShader from './face.glsl'
import extremityShader from './extremos.glsl'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {bindPigments,pointVertex} from '../pipeline/point-rig.js'
const $=id=>document.getElementById(id), stage=document.querySelector('main')
const unit=1.68/856
const parents=[-1,0,1,1,3,4,1,6,7,0,9,10,0,12,13,2,15]
const pivots=[[249,412,-11],[249,330,6],[249,154,-20],[184,211,-32],[164,328,-60],[119,445,-96],[314,211,-32],[334,328,-60],[379,445,-96],[202,432,-12],[198,630,-15],[188,811,-31],[296,432,-12],[300,630,-15],[310,811,-31],[249,154,-20],[261,40,-44]].map(([x,y,z])=>new T.Vector3(x-249,890-y,z).multiplyScalar(unit))
const matrices=pivots.map(()=>new T.Matrix4()), rig={parents,pivots,matrices}
const rot=pivots.map(()=>new T.Euler())
const soles=[]
function pose(mode,t){
 rot.forEach(r=>r.set(0,0,0))
 const a=t*2*Math.PI,s=Math.sin(a),b=(1-Math.cos(a))/2
 if(mode===1){
   rot[1].y=.09*s
   for(const j of [9,12]){
     const f=j===9?1:-1,k=.36*Math.max(0,f*Math.cos(a))
     rot[j].x=.24*s*f-k*.45
     rot[j+1].x=k
     rot[j+2].x=-rot[j].x-k
     rot[j-6].x=-.28*s*f
     rot[j-5].x=-.14*(1+s*f)
   }
   rot[16].x=.07*Math.sin(2*a)
 }else if(mode===2){
   rot[3].z=-.32*b;rot[6].z=.32*b
   rot[4].x=rot[7].x=-1.12*b
   rot[5].z=rot[8].z=.12*s
 }else if(mode===3){
   rot[2].y=.59*s;rot[1].y=.16*s;rot[16].z=.13*Math.sin(a-.4)
 }
 matrices.forEach((m,i)=>{
   const p=pivots[i]
   m.makeRotationFromEuler(rot[i]).setPosition(p).multiply(new T.Matrix4().makeTranslation(-p.x,-p.y,-p.z))
   if(i)m.premultiply(matrices[parents[i]])
 })
 if(mode===1){
   let floor=Infinity
   const v=new T.Vector3()
   for(const [j,p] of soles)floor=Math.min(floor,v.copy(p).applyMatrix4(matrices[j]).y)
   for(const m of matrices)m.elements[13]-=floor
 }
}
async function run(){
 const raw=Uint8Array.from(atob($('data').textContent),c=>c.charCodeAt(0))
 const buffer=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 const bytes=new Uint8Array(buffer),d=new DataView(buffer),n=buffer.byteLength/14
 const xyz=new Float32Array(3*n),ids=new Uint8Array(n),colors=[new Uint8Array(3*n),new Uint8Array(3*n)]
 const tags=new Uint8Array(n),diameter=new Float32Array(n)
 for(let i=0;i<n;i++){
   const o=i*14
   ids[i]=bytes[o+6]
   const tag=tags[i]=bytes[o+13]
   diameter[i]=unit*(tag>=2&&tag<=13&&tag!==12?.73:tag===100?.88:tag>=40&&tag<70?.72:tag===70?1.25:tag>70&&tag<100?.91:ids[i]>=15?1.04:tag===1?1.15:1.38)
   for(let k=0;k<3;k++){
     xyz[3*i+k]=d.getInt16(o+2*k,true)*unit/16
     colors[0][3*i+k]=bytes[o+7+k];colors[1][3*i+k]=bytes[o+10+k]
   }
 }
 $('total').textContent=n.toLocaleString('pt-BR')+' pontos'
 for(let i=0;i<n;i++)if(xyz[3*i+1]<.0001)soles.push([ids[i],new T.Vector3().fromArray(xyz,3*i)])
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('diameter',new T.BufferAttribute(diameter,1))
 g.setAttribute('tag',new T.BufferAttribute(tags,1))
 const sample=bindPigments(g,ids,rig,.115)
 // Um mesmo campo atravessa cada junção. O peso de pontos vizinhos
 // depende da posição de repouso, inclusive nos recortes sobrepostos.
 const links=g.attributes.linkData.array
 const smooth=T.MathUtils.smoothstep
 function pair(i,child,w){
   links[i*3]=child
   links[i*3+1]=parents[child]
   links[i*3+2]=Math.round(255*(1-w))
 }
 for(let i=0;i<n;i++){
   const j=ids[i],y=890-xyz[3*i+1]/unit
   const x=xyz[3*i]/unit,dx=Math.abs(x)
   if(j===1||j===0){
     if(y<187)pair(i,2,1-smooth(y,144,187))
     else if(y<270 && dx>42){
       const side=smooth(dx,42,67)
       pair(i,x<0?3:6,side*smooth(y,189,235)*(1-smooth(y,238,270)))
     }else pair(i,1,1-smooth(y,296,366))
   }else if(j===2||j===15){
     // O crânio e a boca mantêm a mesma transformação do rosto.
     links[3*i+2]=0
   }else if(j>=3&&j<=8){
     const arm=j<6?3:6
     if(y<278){
       const outer=smooth(dx,42,67)
       const w=outer+(1-outer)*smooth(y,238,264)
       pair(i,arm,w*smooth(y,189,235))
     }else if(y<395)pair(i,arm+1,smooth(y,294,362))
     else pair(i,arm+2,smooth(y,423,456))
   }else if(j>=9&&j<=14){
     const hip=j<12?9:12
     if(y<530)pair(i,hip,smooth(y,408,472))
     else if(y<730)pair(i,hip+1,smooth(y,596,664))
     else pair(i,hip+2,smooth(y,787,819))
   }
 }
 const uniforms={scale:{value:1},selected:{value:-1},softness:{value:1},joints:{value:matrices}}
 const controls={blink:'Fechar olhos',gaze:'Olhar',talk:'Abrir boca',smile:'Sorriso',grip:'Fechar mãos',toes:'Artelhos'}
 for(const [key,name] of Object.entries(controls)){
   uniforms[key]={value:0}
   $('sliders').insertAdjacentHTML('beforeend',`<label>${name}<input type="range" id="${key}" min="${key==='gaze'?-100:0}" max="100" value="0"></label>`)
 }
 const vertexShader=`attribute float tag;
 uniform float blink,gaze,talk,smile,grip,toes;
 ${faceShader}
 ${extremityShader}
 `+pointVertex(17).replace('vec4 source=vec4(position,1.);',`
 vec3 loc=position/float(${unit});
 loc=vec3(loc.x+249.,890.-loc.y,loc.z);
 if(tag>0.5 && tag<39.5)face(loc,tag);
 if(tag>39.5 && tag<99.5)extremos(loc,tag);
 vec4 source=vec4(vec3(loc.x-249.,890.-loc.y,loc.z)*float(${unit}),1.);`)
 const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:`varying vec3 ink;void main(){
 vec2 q=gl_PointCoord-.5;if(dot(q,q)>.25)discard;gl_FragColor=vec4(ink,1.);}`})
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,30),renderer=new T.WebGLRenderer({alpha:true,antialias:true})
 const views=colors.map(c=>{
   const geo=new T.BufferGeometry()
   for(const [key,a] of Object.entries(g.attributes))geo.setAttribute(key,a)
   geo.setAttribute('pigment',new T.BufferAttribute(c,3,true))
   return new T.Points(geo,mat)
 })
 stage.append(renderer.domElement)
 const orbit=new OrbitControls(cam,renderer.domElement)
 orbit.minZoom=.4;orbit.maxZoom=24
 let playing=false,time=0,last=0,hair=true,wear=true,shoes=true,mask=-1,arms=true
 const depth=new T.WebGLRenderTarget(1,1)
 depth.depthTexture=new T.DepthTexture(1,1)
 const display=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
 display.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms:{clay:{value:false},painted:{value:depth.texture},buf:{value:depth.depthTexture},px:{value:new T.Vector2()}},
   vertexShader:`varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`varying vec2 v;uniform sampler2D buf,painted;uniform bool clay;uniform vec2 px;
   void main(){
     float d=texture2D(buf,v).x;if(d>.999)discard;
     vec2 g=vec2(0.);float ao=0.;float edge=0.;
     for(int k=1;k<=5;k++){
       vec2 u=px*float(k);
       vec4 s=vec4(texture2D(buf,v+vec2(u.x,0)).x,texture2D(buf,v-vec2(u.x,0)).x,texture2D(buf,v+vec2(0,u.y)).x,texture2D(buf,v-vec2(0,u.y)).x)-d;
       if(k==1)edge=max(max(s.x,s.y),max(s.z,s.w));
       if(!clay)break;
       s=clamp(s,-.001,.001);
       g+=vec2(s.x-s.y,s.z-s.w)/float(k);
       ao+=dot(min(s,vec4(0)),vec4(-10.));
     }
     if(!clay){
       vec3 ink=texture2D(painted,v).rgb;
       float outline=smoothstep(.00045,.0022,edge);
       gl_FragColor=vec4(mix(ink,ink*vec3(.38,.22,.19),outline*.61),1.);
       return;
     }
     float light=dot(normalize(vec3(g*2200.,1.)),normalize(vec3(-.5,.7,.65)));
     gl_FragColor=vec4(vec3(.82,.72,.62)*(.72+.34*light-ao),1.);
   }`
 })))
 function visibility(){
   const solo=$('solo').selectedIndex
   const key=+hair+2*wear+4*shoes+8*arms+16*solo
   if(mask===key)return
   mask=key
   // A canela termina em y=810 e a gola chega a y=837 na guia.
   // Manter o tornozelo até y=850 dá folga para a rotação do pé.
   const ankleLimit=(890-850)*unit
   const indices=new Uint32Array(n)
   let count=0
   for(let i=0;i<n;i++){
     const t=tags[i]
     if(solo){
       if(solo===1&&ids[i]<15||solo===2&&t!==101||solo===3&&t!==100||solo===4&&ids[i]!==5)continue
     }else{
       if((!hair&&ids[i]>=15)||(!wear&&t===101)||(!arms&&ids[i]>=3&&ids[i]<=8))continue
       if(!shoes&&t===100)continue
       if(shoes&&t>=70&&t<100&&(t!==70||xyz[3*i+1]<ankleLimit))continue
     }
     indices[count++]=i
   }
   for(const v of views){
     if(!v.geometry.index)v.geometry.setIndex(new T.BufferAttribute(new Uint32Array(n),1))
     v.geometry.index.array.set(indices)
     v.geometry.index.needsUpdate=true
     v.geometry.setDrawRange(0,count)
   }
 }
 function animateControls(mode,t){
   for(const k of Object.keys(controls))uniforms[k].value=+$(k).value/100
   const a=t*2*Math.PI,b=(1-Math.cos(a))/2
   if(mode===4){
     uniforms.talk.value=b*(.18+.82*Math.sin(a*3.5)**2)
     uniforms.blink.value=Math.max(0,1-Math.abs(t-.28)*22)
     uniforms.smile.value=.83*b
     uniforms.gaze.value=.5*Math.sin(a)
   }
   if(mode===5)uniforms.grip.value=b
   if(mode===6)uniforms.toes.value=b
 }
 const select=id=>$(id).selectedIndex
 function render(){
   const w=stage.clientWidth,h=stage.clientHeight,mode=select('tinta'),split=mode===2
   const span=Math.max(1.9,(split?1.65:.88)*h/w)
   cam.left=-span*w/h/2;cam.right=-cam.left;cam.top=span/2;cam.bottom=-cam.top
   cam.updateProjectionMatrix()
   uniforms.scale.value=h*cam.zoom/span*renderer.getPixelRatio()
   uniforms.selected.value=select('joint')-1
   visibility()
   animateControls(select('acao'),time)
   pose(select('acao'),time)
   cam.updateMatrixWorld()
   const right=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,0)
   views.forEach((v,i)=>{
     
     v.visible=split||mode===i||(mode===3&&i===0)
     v.position.copy(right).multiplyScalar(split?(i?-.235:.235)*span*w/h/cam.zoom:0)
   })
   $('legenda').textContent=split?'Frente projetada　 /　 Repintura 3D':''
   {
     display.children[0].material.uniforms.clay.value=mode===3
     const size=renderer.getDrawingBufferSize(new T.Vector2())
     depth.setSize(size.x,size.y)
     display.children[0].material.uniforms.px.value.set(1/size.x,1/size.y)
     renderer.setRenderTarget(depth)
     renderer.render(scene,cam)
     renderer.setRenderTarget(null)
     renderer.render(display,flat)
   }
 }
 scene.add(...views)
 function look(deg=0,zoom=1,y=.85,x=0,z=0,elevation=0){
   cam.zoom=zoom;orbit.target.set(x,y,z)
   cam.position.set(x+4*Math.sin(deg*Math.PI/180)*Math.cos(elevation),y+4*Math.sin(elevation),z+4*Math.cos(deg*Math.PI/180)*Math.cos(elevation))
   orbit.update();render()
 }
 function resize(){
   renderer.setPixelRatio(location.hash==='#qa'?1:Math.min(Math.max(devicePixelRatio,1.5),2))
   renderer.setSize(stage.clientWidth,stage.clientHeight,false);render()
 }
 $('joint').replaceChildren(...'Nenhuma|Pelve|Tronco|Cabeça|Braço D|Cotovelo D|Punho D|Braço E|Cotovelo E|Punho E|Quadril D|Joelho D|Tornozelo D|Quadril E|Joelho E|Tornozelo E|Cabelo|Rabo de cavalo'.split('|').map(x=>new Option(x)))
 function tick(now){
   if(!playing)return
   time=(time+(now-last)/2900)%1;last=now;$('fase').value=time*1000;render();requestAnimationFrame(tick)
 }
 function play(on){
   if(on===playing)return
   playing=on;$('play').textContent=on?'Pausar':'Reproduzir'
   if(on){last=performance.now();requestAnimationFrame(tick)}
 }
 $('play').onclick=()=>{if(!select('acao'))$('acao').selectedIndex=1;play(!playing)}
 $('acao').onchange=()=>{if(select('acao')===6&&shoes)$('shoes').click();time=0;$('fase').value=0;play(!!select('acao'));render()}
 $('fase').oninput=()=>{play(false);time=$('fase').value/1000;render()}
 for(const key of Object.keys(controls))$(key).oninput=()=>{
   if(select('acao')>=4){play(false);$('acao').selectedIndex=0}
   if(key==='toes'&&shoes)$('shoes').click()
   render()
 }
 $('clear').onclick=()=>{
   play(false);time=0;$('fase').value=0;$('acao').selectedIndex=0;$('joint').selectedIndex=0
   for(const key of Object.keys(controls))$(key).value=0
   render()
 }
 $('wear').onclick=()=>{wear=!wear;$('wear').classList.toggle('on',wear);render()}
 $('shoes').onclick=()=>{shoes=!shoes;$('shoes').classList.toggle('on',shoes);render()}
 $('solo').onchange=()=>{
   const presets=[[0],[32,2.45,1.405,.083,-.09],[25,2.65,1.095],[30,4,.084,0,0,.32],[0,8,.80,-.29,-.20]]
   look(...presets[select('solo')])
 }
 for(const id of ['hair','wear','shoes','face','hand','foot','reset']){
   $(id).addEventListener('click',()=>{
     if(select('solo')){
       $('solo').selectedIndex=0
       if(['hair','wear','shoes'].includes(id))look()
     }
   })
 }
 $('face').onclick=()=>look(0,5,1.535,0,0)
 $('hand').onclick=()=>look(0,8,.80,-.29,-.20)
 $('foot').onclick=()=>{if(shoes)$('shoes').click();look(-40,6,.076,-.13,0,.55)}
 $('hair').onclick=()=>{hair=!hair;$('hair').classList.toggle('on',hair);render()}
 $('joint').onchange=$('tinta').onchange=render
 $('reset').onclick=()=>look()
 document.querySelectorAll('[data-a]').forEach(el=>el.onclick=()=>look(+el.dataset.a,cam.zoom,orbit.target.y,orbit.target.x,orbit.target.z))
 if(location.hash!=='#qa')orbit.addEventListener('change',render)
 new ResizeObserver(resize).observe(stage)
 if(location.hash==='#qa'){
   document.body.classList.add('qa')
   window.shot=(deg,mode=0,t=0,zoom=1,y=.85,paint=0,show=true,j=-1,opt={})=>{
     $('acao').selectedIndex=mode;$('tinta').selectedIndex=paint;$('joint').selectedIndex=j+1
     $('solo').selectedIndex=opt.solo??0;time=t;hair=show;wear=opt.wear??true;shoes=opt.shoes??true;arms=opt.arms??true
     for(const key of Object.keys(controls))$(key).value=100*(opt[key]??0)
     look(deg,zoom,y,opt.x,opt.z,opt.elevation)
     return views[0].geometry.drawRange.count
   }
   window.measure=()=>{
     const out=[],v=new T.Vector3(),rest=new T.Vector3()
     for(const m of [1,2,3,0])for(const t of [0,.25,.5,.75,1]){
       pose(m,t)
       let max=0,minY=9
       for(let i=0;i<n;i+=5){
         sample(i,v,1);minY=Math.min(minY,v.y)
         max=Math.max(max,v.distanceTo(rest.fromArray(xyz,i*3)))
       }
       if(!Number.isFinite(max)||m===0&&max>1e-6)throw Error('Falha na pose')
       out.push({m,t,max,minY})
     }
     return out
   }
 }
 resize();look()
}
run().catch(e=>{$('total').textContent=e.message;console.error(e)})
