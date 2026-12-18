 const stop=()=>{playing=false;$('play').textContent='Reproduzir'}
 function show(t){
   time=t;render()
   $('phase').value=t*1000;$('pct').value=Math.round(t*100)+'%'
   $('rate').value=$('speed').value+' golpes/min'
   $('mm').value=$('force').value+' mm'
   $('lag').value=$('delay').value+'%'
 }
 let raf,deadline
 function tick(now){
   if(!playing)return
   if(now>=deadline-.5){
     show((time+Math.max(0,now-last)*$('speed').value/60000)%1)
     last=now;deadline=Math.max(deadline+1000/30,now+1000/60)
   }
   raf=requestAnimationFrame(tick)
 }
 function start(){
   cancelAnimationFrame(raf);last=deadline=performance.now()
   playing=true;$('play').textContent='Pausar';raf=requestAnimationFrame(tick)
 }
 $('play').onclick=()=>playing?stop():start()
 $('phase').oninput=()=>{stop();show($('phase').value/1000)}
 for(const [id,t] of [['rest',0],['hit',.4],['wave',.53]])$(id).onclick=()=>{stop();show(t)}
 for(const id of ['delay','speed','force'])$(id).oninput=()=>show(time)
 $('wide').onclick=()=>look(-69,1,.93,0,.33)
 $('side').onclick=()=>look(-90,1,.93,0,.33)
 $('closeup').onclick=()=>look(-84,3,1.29,-.12,.53)
 if(location.hash==='#qa')document.body.classList.add('qa')
 else {orbit.addEventListener('change',render);new ResizeObserver(resize).observe(stage);start()}
 resize();$('wide').click();show(0)
