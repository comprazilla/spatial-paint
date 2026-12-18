import {sceneView} from './stage.js'
import {loadMotion} from './motion.js'

const $=id=>document.getElementById(id)
const paths={
 Engine:'M4 6h6m4 0h6M4 18h10m4 0h2M4 12h2m4 0h10M10 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z',
 Showcase:'M12 2 22 7v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10',
 Animação:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M11 10l3 2-3 2z',
 archive:'M3 5h18v4H3zM5 9v11h14V9M10 13h4',
 capture:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 full:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 face:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
 spin:'M3 10c2-5 18-5 18 1S6 17 3 14m4-1-4 1 2 4M12 3v18',
 rig:'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M3 8l9 3 9-3m-9 3v4l-5 7m5-7 5 7',
 reset:'M4 5v6h6M4 11a8 8 0 1 1 2 7',
 pause:'M8 5v14m8-14v14',play:'M7 4v16l12-8z',arrow:'M6 9l6 6 6-6'
}
const icon=(key,w=18)=>`<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="${key==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${key==='pause'?4:1.8}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[key]}"/></svg>`
const defaults={hair:'long',outfit:'sport',hairColor:'',outfitColor:'',smile:0,blink:0,talk:0,gaze:0,grip:0,height:1,angles:{}}
const state={...defaults,person:'Luna',mode:'idle',style:'anime',spin:false,skeleton:false,weights:false,joint:1,bag:true,left:false,heel:1,twist:1,force:1}
const looks={}
let tab='Showcase',phase=0,speed=1,playing=true,view,actions=[],ready=false
const tabs=['Engine','Showcase','Animação']
const selected=()=>actions.find(a=>a.id===state.mode)
const choice=(key,items)=>'<div class="grid">'+Object.entries(items).map(([id,text])=>
 `<button class="choice ${String(state[key])===id?'active':''}" data-key="${key}" data-value="${id}">${text}</button>`).join('')+'</div>'
const group=(title,body,note='')=>`<div class="block"><div class="between"><h3>${title}</h3><small>${note}</small></div>${body}</div>`
function slider(key,label,min=0,max=100){
 const n=key==='adjust'?state.angles[state.joint]??0:Math.round(state[key]*100)
 return `<label><span class="between">${label}<output>${n}${key==="adjust"?"°":"%"}</output></span><input aria-label="${label}" type="range" data-setting="${key}" value="${n}" min="${min}" max="${max}" style="--p:${(n-min)/(max-min)*100}%"></label>`
}
function colors(key,list){
 return '<div class="pal">'+['',...list].map((c,i)=>`<button title="${c||'Cor original'}" aria-label="${c||'Cor original'}" data-key="${key}" data-value="${c}" class="${state[key]===c?'active':''}" style="--c:${c||'linear-gradient(135deg,white 46%,#c25944 47% 53%,white 54%)'}"></button>`).join('')+`<input type="color" data-setting="${key}" aria-label="Cor personalizada" value="${state[key]||list[0]}"></div>`
}
function select(key,items){
 return `<select aria-label="${key==='joint'?'Junta':'Movimento'}" data-change="${key}">${items.map(([id,name])=>`<option value="${id}" ${state[key]===id?'selected':''}>${name}</option>`).join('')}</select>`
}
function panel(){
 const luna=state.person==='Luna',zip=state.mode==='zip',engine=tab==='Engine',show=tab==='Showcase'
 $('title').textContent=state.person
 $('number').textContent='Personagem 0'+(luna?1:2)
 $('tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" class="${tab===t?'active':''}">${icon(t)}${t}</button>`).join('')
 $('tools').innerHTML=Object.entries({full:'Corpo inteiro',face:'Rosto',spin:'Girar 360°',rig:'Mostrar esqueleto'}).map(([id,label])=>
 `<button title="${label}" aria-label="${label}" data-tool="${id}" class="${(id==='spin'?state.spin:id==='rig'?state.skeleton:id===view.focus)?'active':''}">${icon(id,20)}</button>`).join('')
 let html=`<div class="between"><h2>${show?'Apresentação':engine?'Criação':'Animação'}</h2><button title="Restaurar ajustes" aria-label="Restaurar ajustes" data-tool="reset">${icon('reset')}</button></div>`
 if(show)html+=group('Personagem','<div class="grid">'+['Luna','Sora'].map(name=>`<button data-person="${name}" class="card ${state.person===name?'active':''}"><img alt="" src="/experiments/studio/${name}.jpg"><span>${name}</span></button>`).join('')+'</div>','02')
 if(engine)html+=group('Proporções',slider('height','Altura',85,115)+slider('smile','Sorriso')+slider('blink','Fechar olhos')+slider('talk','Abrir boca')+(luna?slider('gaze','Olhar',-100):''))
 if(engine||show){
   html+=group('Outfit',choice('outfit',luna?{sport:'Sport',mono:'Macacão',contrast:'Faixas'}:{sport:'Índigo',mono:'Mono',contrast:'Contraste'})+colors('outfitColor',['#292937','#596ea1','#9aa98d','#ca5947','#e1b980']))
   html+=group('Cabelo',choice('hair',{long:luna?'Rabo alto':'Chanel',short:'Curto',none:'Raspado'})+(state.hair==='none'?'':colors('hairColor',['#edb365','#734538','#27232d','#b45269','#9486b0'])))
 }
 if(show&&luna)html+='<button class="black" data-tool="watchZip">Jaqueta · Abrir e fechar o zíper</button>'
 if(show)html+=group('Enquadramento','<div class="grid">'+[['front','Frente'],['back','Costas'],['face','Rosto']].map(([id,name])=>`<button data-tool="${id}" class="choice ${view.focus===id?'active':''}">${name}</button>`).join('')+'</div>')
 if(engine){
   html+=group('Rig',choice('skeleton',{false:'Pintura',true:'Esqueleto'})+(luna?
     (state.skeleton?select('joint',view.names.map((n,i)=>[i,n]))+choice('weights',{false:'Juntas',true:'Pesos'})+(zip?'':slider('adjust','Rotação local Z',-60,60)):'')+
     (zip?'<p>O gesto controla as articulações durante a interação com a jaqueta.</p>':state.mode==='punch'||state.mode.startsWith('Punch')?'<p>O golpe fecha os dedos automaticamente.</p>':slider('grip','Fechar mãos')):'<p>A Sora usa o esqueleto original e uma forma de flexão dos dedos.</p>'+(!state.mode.startsWith('Punch')&&state.mode!=='punch'?slider('grip','Fechar mãos'):'')),view.names.length+' juntas')
   html+='<button class="black" data-tool="save">Salvar visual</button> <button data-tool="restore">Recuperar</button><p id="saved"></p>'
 }
 if(!engine&&!show){
   html+=group('Estilo',choice('style',{anime:'Anime',pixel:'Pixel art'}))
   html+=group('Movimento',select('mode',actions.filter(a=>luna||a.id!=='zip').map(a=>[a.id,a.name]))+(selected().apply?'<p>Quaternius · Universal Animation Library · CC0</p>':'')+
     '<div class="grid" style="margin-top:10px">'+actions.filter(a=>!a.apply&&a.id!=='rest'&&a.id!=='zip').map(a=>`<button class="choice ${a.id===state.mode?'active':''}" data-key="mode" data-value="${a.id}">${a.name}</button>`).join('')+'</div>')
   if(luna)html+='<button class="choice '+(zip?'active':'')+'" style="width:100%;margin-top:12px" data-key="mode" data-value="zip">Jaqueta · Zíper</button>'
   if(zip){
     html+=group('Momentos','<div class="grid">'+[['.226','Pegar'],['.41','Abrir'],['.5','Pausa'],['.7','Fechar']].map(([t,label])=>`<button class="choice" data-phase="${t}">${label}</button>`).join('')+'</div>','7 s')
     html+=group('Enquadramento','<div class="grid"><button class="choice" data-tool="zip">Tronco</button><button class="choice" data-tool="zipDetail">Mãos</button><button class="choice" data-tool="full">Corpo</button></div>')
   }else if(state.mode==='punch'){
     html+=group('Mão de ataque',choice('left',{false:'Direita',true:'Esquerda'})+slider('force','Alcance')+(luna?slider('twist','Giro do antebraço'):'')+slider('heel','Elevação do calcanhar')+(luna?choice('bag',{true:'Com saco',false:'Sem saco'}):'')+'<button data-tool="impact">Inspecionar impacto</button>')
   }else if(!state.mode.startsWith('Punch'))html+=group('Mãos',slider('grip','Fechar mãos'))
   if(luna)html+='<button class="black" style="margin-top:16px" data-tool="bvh">Exportar movimento · BVH</button><p>Blender · 30 fps · Frente −Z · Cima Y · Escala 1</p>'
   html+=group('Biblioteca', '<div class="grid" style="grid-template-columns:repeat(2,1fr)">'+actions.filter(a=>a.apply).map(a=>`<button class="choice ${a.id===state.mode?'active':''}" data-key="mode" data-value="${a.id}">${a.name}</button>`).join('')+'</div>','06 clipes')
 }
 $('panel').innerHTML=html
 $('action').innerHTML=selected().name+icon('arrow',14)
 play(playing)
}
function play(on){
 playing=on
 $('play').innerHTML=icon(on?'pause':'play')
 $('play').setAttribute('aria-label',on?'Pausar':'Reproduzir')
}
function look(){return Object.fromEntries(Object.keys(defaults).map(k=>[k,state[k]]))}
async function character(name){
 ready=false
 $('loading').hidden=false
 $('loading').textContent='Preparando '+name+'…'
 looks[state.person]=look()
 if(!await view.load(name))return
 if(name!=='Luna'&&state.mode==='zip'){state.mode='idle';phase=0}
 state.person=name
 Object.assign(state,looks[name]??defaults,{weights:false,joint:1})
 view.frame(state.mode==='zip'?'zip':'full')
 ready=true;panel()
 $('loading').hidden=true
}
function set(key,value){
 if(key==='mode'){
   state.mode=value;phase=0;play(value!=='rest');if(value==='zip')state.spin=false;view.frame(value==='zip'?'zip':'full')
 }else{
   state[key]=typeof state[key]==='boolean'?value==='true':key==='joint'?Number(value):value
   if(key==='left')view.frame(view.focus)
 }
 panel()
}
function tool(id){
 const key='space-painted.visual.'+state.person
 if(id==='watchZip'){tab='Animação';set('mode','zip');$('panel').parentElement.scrollTop=0;return}
 if(id==='bvh')return view.exportMotion(selected())
 if(id==='save'||id==='restore'){
   if(id==='save')localStorage.setItem(key,JSON.stringify(look()))
   else if(localStorage.getItem(key)){Object.assign(state,JSON.parse(localStorage.getItem(key)));panel()}
   $('saved').textContent=id==='save'?'Visual salvo neste navegador.':localStorage.getItem(key)?'Visual recuperado.':'Nenhum visual salvo.'
   return
 }
 if(id==='spin')state.spin=!state.spin
 else if(id==='rig')state.skeleton=!state.skeleton
 else if(id==='impact'){phase=.4;play(false);view.frame('hand')}
 else if(id==='reset'){
   Object.assign(state,defaults,{skeleton:false,spin:false,weights:false,style:'anime',heel:1,force:1,twist:1,bag:true,left:false})
   speed=1;$('speed').textContent='1×';set('mode','idle')
 }else{state.spin=false;view.frame(id)}
 panel()
}
function error(e){$('loading').hidden=false;$('loading').textContent=e.message;console.error(e)}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 if(b.id==='archive')return document.querySelector('dialog').showModal()
 if(!ready)return
 const {tab:t,key,value,tool:id,person}=b.dataset
 if(b.dataset.phase){phase=Number(b.dataset.phase);play(false);return}
 if(t||b.id==='action'){
   tab=t||'Animação';panel();$('panel').parentElement.scrollTop=0
   if(!t)$('panel').querySelector('select').focus()
 }else if(person)character(person).catch(error)
 else if(key)set(key,value)
 else if(id)tool(id)
 else if(b.id==='capture')view.capture()
 else if(b.id==='play')play(!playing)
 else if(b.id==='speed'){
   speed=({1:.5,.5:.25,.25:1.5,1.5:2,2:1})[speed];b.textContent=speed+'×'
 }
})
document.addEventListener('input',e=>{
 const el=e.target,k=el.dataset.setting
 if(el.id==='time'){play(false);phase=el.value/1000}
 if(!k)return
 if(k==='adjust'){
   state.angles={...state.angles,[state.joint]:Number(el.value)}
   el.style.setProperty('--p',(el.value-el.min)/(el.max-el.min)*100+'%')
   el.closest('label').querySelector('output').value=el.value+'°'
 }else if(el.type==='color'){
   state[k]=el.value
   el.parentElement.querySelector('.active')?.classList.remove('active')
 }else{
   state[k]=el.value/100
   el.style.setProperty('--p',(el.value-el.min)/(el.max-el.min)*100+'%')
   el.closest('label').querySelector('output').value=el.value+'%'
 }
})
document.addEventListener('change',e=>{if(e.target.dataset.change)set(e.target.dataset.change,e.target.value)})
document.addEventListener('keydown',e=>{
 if(ready&&e.code==='Space'&&e.target===document.body){e.preventDefault();play(!playing)}
})
let last=0
function tick(now){
 const dt=Math.min(.1,(now-last)/1000);last=now
 if(ready){
   const action=selected()
   if(playing)phase=(phase+speed*dt/action.duration)%1
   if(state.spin)view.rotate(dt)
   view.draw(phase,action)
   $('time').value=Math.round(phase*1000)
   $('time').style.setProperty('--p',phase*100+'%')
   $('clock').value=(phase*action.duration).toFixed(1)+' / '+action.duration.toFixed(1)+' s'
 }
 requestAnimationFrame(tick)
}
async function run(){
 for(const id of ['archive','capture'])$(id).insertAdjacentHTML('afterbegin',icon(id))
 view=sceneView($('stage'),state)
 actions=[...['idle','punch','walk','wave','rest'].map((id,i)=>({id,name:['Respirar','Soco','Andar','Aceno','Repouso'][i],duration:[4,1,1.1,2,1][i]})),{id:'zip',name:'Zíper',duration:7},...await loadMotion(view.rig)]
 if(location.hash==='#ziper'){tab='Animação';state.mode='zip'}
 await character('Luna')
 requestAnimationFrame(tick)
}
run().catch(error)
