import {Vector3} from 'three'
const $=id=>document.getElementById(id)
const jointNames=['Ombro','Cotovelo','Pulso','Quadril','Joelho','Tornozelo']
const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag)

export function createEditor(camera,uniforms,render,schedule){
 let rig,names,mode='rest',t=0,paused=false,selected=4,angles,frames,mold=false
 const panel=$('links'),select=$('part'),angle=$('angle')
 const circles=[],lines=[]
 const moving=()=>['inspect','walk','blend'].includes(mode)
 const period=()=>mode==='blend'?4:rig.period(mode)
 function setMode(next){
  if(!rig)return
  if(next==='manual' && mode==='blend')angles=interpolate()
  mode=next;t=0;paused=false
  if(mode==='rest')angles.fill(0)
  document.querySelectorAll('[data-mode]').forEach(el=>el.classList.toggle('on',el.dataset.mode===mode))
  $('editor').hidden=mode!=='manual'&&mode!=='blend'
  $('timeline').hidden=!moving()
  $('pause').disabled=!moving()
  $('pause').textContent='Pausar'
  $('blend').textContent=mode==='blend'?'Editar pose':'Animar A ↔ B'
  if(mode==='manual')showMold(true)
  else showMold(false)
  refresh();evaluate();schedule()
 }
 function showMold(on){
  mold=on
  panel.style.display=on?'block':'none'
  $('mold').classList.toggle('on',on)
  $('mold').setAttribute('aria-pressed',on)
  uniforms.selected.value=on&&mode==='manual'?selected:-1
 }
 function interpolate(){
  const f=.5-.5*Math.cos(2*Math.PI*t/period())
  return frames[0].map((v,i)=>v+(frames[1][i]-v)*f)
 }
 function refresh(){
  const [min,max]=rig.limits[selected]
  select.value=selected
  angle.min=min;angle.max=max;angle.value=angles[selected]
  $('angleValue').textContent=angle.value+'°'
  $('blend').disabled=!frames.every(Boolean)
  for(const id of ['storeA','storeB','angle','part'])$(id).disabled=mode==='blend'
 }
 function evaluate(){
  if(moving())$('phase').value=Math.round(1000*t/period())
  rig.update(mode==='blend'?'manual':mode,t,1,mode==='blend'?interpolate():angles)
  render()
 }
 function pause(value){
  paused=value
  $('pause').textContent=value?'Continuar':'Pausar'
  schedule()
 }
 function choose(i){
  selected=i
  setMode('manual')
 }
 function init(model,id){
  rig=model
  uniforms.joints.value=rig.matrices
  angles=new Array(rig.matrices.length).fill(0)
  frames=[null,null]
  selected=4
  names=['Base','Tronco',id==='atlas'?'Cabeça':'Torre',...['E','D'].flatMap(s=>jointNames.map(n=>n+' · '+s))]
  select.replaceChildren();panel.replaceChildren()
  for(const button of ['storeA','storeB'])$(button).classList.remove('on')
  for(const [i,name] of names.entries()){
   const locked=rig.limits[i][0]===rig.limits[i][1]
   if(!locked)select.add(new Option(name,i))
   const line=svg('line'),circle=svg('circle'),title=svg('title')
   title.textContent=name
   circle.append(title)
   circle.setAttribute('r',6)
   if(locked)circle.style.display='none'
   circle.onclick=()=>choose(i)
   lines[i]=line;circles[i]=circle
  }
  panel.append(...lines,...circles)
  setMode('rest')
 }
 function draw(){
  if(!rig||!mold)return
  const width=panel.clientWidth,height=panel.clientHeight
  const screen=rig.pivots.map((v,i)=>{
   const p=new Vector3().copy(v).applyMatrix4(rig.matrices[i]).project(camera)
   return [(p.x+1)*width/2,(1-p.y)*height/2]
  })
  screen.forEach(([x,y],i)=>{
   const [a,b]=screen[rig.parents[i]]||screen[i]
   const line=lines[i],circle=circles[i]
   line.setAttribute('x1',a);line.setAttribute('y1',b)
   line.setAttribute('x2',x);line.setAttribute('y2',y)
   circle.setAttribute('cx',x);circle.setAttribute('cy',y)
   circle.classList.toggle('active',mode==='manual'&&selected===i)
  })
 }
 document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>setMode(el.dataset.mode))
 select.onchange=()=>choose(Number(select.value))
 angle.oninput=()=>{
  angles[selected]=Number(angle.value)
  $('angleValue').textContent=angle.value+'°'
  evaluate()
 }
 $('phase').oninput=()=>{
  pause(true)
  t=Number($('phase').value)*period()/1000
  evaluate()
 }
 $('pause').onclick=()=>pause(!paused)
 $('mold').onclick=()=>{if(rig){showMold(!mold);render()}}
 $('soft').onclick=()=>{
  const v=uniforms.softness
  v.value=1-v.value
  $('soft').classList.toggle('on',!!v.value)
  $('soft').setAttribute('aria-pressed',!!v.value)
  render()
 }
 ;['storeA','storeB'].forEach((key,i)=>$(key).onclick=()=>{
  frames[i]=angles.slice()
  $(key).classList.add('on')
  refresh()
 })
 $('blend').onclick=()=>setMode(mode==='blend'?'manual':'blend')
 function active(){return moving()&&!paused}
 return {init,draw,active,tick(dt){
  if(!active())return
  t=(t+dt)%period()
  evaluate()
 }}
}
