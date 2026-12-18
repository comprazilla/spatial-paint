// Executado no mesmo ciclo da Luna, sem capturar pixels nem enviar dados.
$('medir').onclick=async()=>{
 const btn=$('medir'),out=$('resultado')
 btn.disabled=true
 const prev=playing,oldMode=select('acao'),oldTime=time
 play(false)
 $('acao').selectedIndex=1
 out.textContent='Medindo a marcha…'
 let last=0
 const steps=[]
 try{
   for(let i=0;i<100;i++){
     const now=await new Promise(r=>requestAnimationFrame(r))
     if(document.hidden||renderer.getContext().isContextLost())throw Error('Interrompido. Mantenha a aba visível.')
     if(i>=10)steps.push(now-last)
     last=now
     time=(i%90)/90
     render()
     if(steps.length>=15&&steps.reduce((a,b)=>a+b)>4200)break
   }
   const fps=1000*steps.length/steps.reduce((a,b)=>a+b)
   const c=renderer.domElement
   out.textContent=fps.toFixed(1)+' FPS · '+c.width+' × '+c.height+' · '+steps.length+' quadros'
 }catch(e){out.textContent=e.message}
 finally{
   $('acao').selectedIndex=oldMode
   time=oldTime
   render();play(prev);btn.disabled=false
 }
}
