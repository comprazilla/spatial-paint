import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {criarSaco} from '../luna-impacto/saco.js'
import {motionBVH} from './export-motion.js'
import {createJacket} from './jacket.js'
import {createSleeves} from './sleeves.js'
import {createRig} from './rig.js'
import {loadLuna} from './luna.js'
import {loadSora} from './sora.js'

export function sceneView(host,state){
 const actors=new T.Group()
 const scene=new T.Scene(), rig=createRig(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,50)
 scene.add(actors)
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
 const canvas=renderer.domElement
 host.append(canvas)
 const orbit=new OrbitControls(camera,canvas)
 orbit.minZoom=.55; orbit.maxZoom=8
 orbit.maxPolarAngle=Math.PI*.85
 orbit.enablePan=true
 const cache={}, bag=criarSaco(T,actors)
 let coat,sleeves,zip
 let current,request=0,focus='full',size=''
 async function load(name){
   const id=++request
   cache[name]??=(name==='Luna'?loadLuna:loadSora)(rig)
   const avatar=await cache[name]
   if(request!==id)return false
   if(current)actors.remove(current.object)
   current=avatar
   actors.add(current.object)
   return true
 }
 const base=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`varying vec2 v;void main(){
     float r=length(v);
     float shadow=.18*exp(-dot(v*vec2(3.,5.),v*vec2(3.,5.)));
     float edge=1.-smoothstep(.001,.001+fwidth(r),abs(r-.65));
     float line=1.-smoothstep(.0005,.0005+fwidth(r),abs(r-.69));
     gl_FragColor=vec4(.27,.23,.17,shadow+.22*edge+.09*line);
   }`
 }))
 base.rotation.x=-Math.PI/2; base.position.y=-.006;scene.add(base)
 const bones=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x097885,depthTest:false,transparent:true}))
 const dots=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({size:6,sizeAttenuation:false,color:0xff6331,depthTest:false,transparent:true}))
 for(const [item,n] of [[bones,2],[dots,1]]){
   item.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*n*rig.names.length),3))
   item.frustumCulled=false;item.renderOrder=n===2?8:9
   actors.add(item)
 }
 function frame(view='full'){
   focus=view
   const punch=state.mode==='punch',side=state.left?1:-1
   orbit.target.set(0,.78,punch?.31:0)
   camera.zoom=1
   const angle=punch?side*1.38:-.38
   camera.position.set(Math.sin(angle)*4,1.36,Math.cos(angle)*4).add(new T.Vector3(0,0,orbit.target.z))
   if(view==='zip'||view==='zipDetail'){
     const close=view==='zipDetail'
     orbit.target.set(0,(close?1.161:1.246)*state.height,.035)
     camera.position.set(close?1.38:.72,1.59,4.2)
     camera.zoom=(close?3.18:2.04)/Math.max(1,state.height)
   }else if(view==='face'){
     orbit.target.set(0,1.49*state.height,0);camera.position.set(-1,1.62,4);camera.zoom=2.85
   }else if(view==='hand'){
     orbit.target.set(0,1.23*state.height,punch?.32:0);camera.position.set(side*4,1.8,-.44);camera.zoom=1.9
   }else if(view==='back')camera.position.set(0,1.24,-4)
   else if(view==='front')camera.position.set(0,1,4)
   orbit.update();camera.updateProjectionMatrix()
 }
 function sample(t,action){
   if(state.mode==='zip'){
     zip=rig.pose('zip',t)
     return
   }
   rig.pose(action.apply?'clip':state.mode,t,{...state,clip:action.apply,grip:action.id.startsWith('Punch')?1:state.grip})
   if(state.person==='Luna'){
     for(const [key,degrees] of Object.entries(state.angles)){
       if(!degrees)continue
       const j=Number(key),pivot=rig.pivots[j],world=rig.matrices[j]
       const delta=world.clone().multiply(new T.Matrix4().makeTranslation(pivot))
         .multiply(new T.Matrix4().makeRotationZ(degrees*Math.PI/180))
         .multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z))
         .multiply(world.clone().invert())
       for(let i=0;i<rig.matrices.length;i++){
         let parent=i
         while(parent>=0&&parent!==j)parent=rig.hierarchy[parent]
         if(parent===j)rig.matrices[i].premultiply(delta)
       }
     }
   }
 }
 function exportMotion(action){
   const data=motionBVH(rig,action,t=>sample(t,action))
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
   a.download='Luna-'+action.id+'.bvh'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 function draw(phase,action){
   if(!current)return
   const width=host.clientWidth,height=host.clientHeight,pixel=state.style==='pixel'
   const ratio=pixel?Math.min(.55,210/height):Math.min(window.devicePixelRatio,2)
   actors.scale.y=state.height
   const key=[width,height,ratio,state.height,focus].join(',')
   if(size!==key){
     renderer.setPixelRatio(ratio);renderer.setSize(width,height,false)
     canvas.style.imageRendering=pixel?'pixelated':'auto'
     const h=Math.max(2.18,1.42*height/width)+(focus==="face"||focus==="hand"?0:Math.max(0,state.height-1)*3.45)
     camera.top=h/2;camera.bottom=-h/2;camera.right=h*width/height/2;camera.left=-camera.right
     camera.updateProjectionMatrix();size=key
   }
   const scale=canvas.height*camera.zoom/(camera.top-camera.bottom)
   const punch=state.mode==='punch',t=pixel?Math.floor(phase*16)/16:phase
   sample(t,action)
   const dressing=state.mode==='zip'
   if(dressing&&!coat){
     coat=createJacket(rig);sleeves=createSleeves(rig)
     actors.add(coat.object,sleeves.object)
   }
   if(coat)coat.object.visible=sleeves.object.visible=dressing
   if(dressing){coat.update(zip);sleeves.update(zip)}
   const blink=dressing?Math.max(...[.096,.477,.862].map(p=>1-Math.abs(t-p)*62)):1-Math.abs(t-.84)*48
   current.update({...state,scale,selected:state.skeleton&&state.weights?state.joint:-1,
     blink:Math.max(state.blink,blink,0)})
   bag.points.visible=punch&&state.person==='Luna'&&state.bag
   if(bag.points.visible){
     const i=state.left?8:5
     const wrist=rig.pivots[i].clone().applyMatrix4(rig.matrices[i])
     bag.points.position.x=state.left?.24:0
     bag.points.material.uniforms.scale.value=scale
     bag.update(t,Math.max(0,wrist.z+.10125-.58),state.force)
   }
   bones.visible=dots.visible=state.skeleton
   if(state.skeleton){
     const points=current.joints?.()??rig.pivots.map((p,i)=>p.clone().applyMatrix4(rig.matrices[i]))
     const parents=current.parents??rig.hierarchy
     let k=0
     points.forEach((v,i)=>{
       dots.geometry.attributes.position.setXYZ(i,v.x,v.y,v.z)
       if(parents[i]<0)return
       for(const p of [v,points[parents[i]]])bones.geometry.attributes.position.setXYZ(k++,p.x,p.y,p.z)
     })
     for(const item of [bones,dots]){
       item.geometry.setDrawRange(0,item===bones?k:points.length)
       item.geometry.attributes.position.needsUpdate=true
     }
   }
   orbit.update()
   renderer.render(scene,camera)
 }
 function rotate(dt){
   camera.position.sub(orbit.target).applyAxisAngle(camera.up,dt*.64).add(orbit.target)
 }
 function capture(){
   const image=document.createElement('canvas')
   image.width=canvas.width;image.height=canvas.height
   const ctx=image.getContext('2d')
   ctx.fillStyle='#f5f3ed';ctx.fillRect(0,0,image.width,image.height);ctx.drawImage(canvas,0,0)
   const a=document.createElement('a')
   a.download=state.person+'-'+state.mode+'.png';a.href=image.toDataURL();a.click()
 }
 return {exportMotion,draw,load,frame,rotate,capture,rig,get names(){return current?.names??rig.names},get focus(){return focus}}
}
