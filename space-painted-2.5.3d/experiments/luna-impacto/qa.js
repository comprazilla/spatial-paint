// Dados idênticos para a avaliação no Blender. Transformações em metros.
const order=views[0].geometry.index.array.subarray(0,views[0].geometry.drawRange.count)
const canvas=renderer.domElement,gl=renderer.getContext()
const pixel=new Uint8Array(4)
window.motion={
 count:order.length,length:30,
 gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
 pack(){
   const p=new Float32Array(order.length*10)
   order.forEach((i,k)=>{
     for(let a=0;a<3;a++){
       p[k*10+a]=xyz[3*i+a];p[k*10+3+a]=colors[0][3*i+a]/255
     }
     p[k*10+6]=diameter[i];p[k*10+7]=links[i*3];p[k*10+8]=links[i*3+1];p[k*10+9]=links[i*3+2]/255
   })
   const u=new Uint8Array(p.buffer),parts=[]
   for(let i=0;i<u.length;i+=24576)parts.push(btoa(String.fromCharCode(...u.subarray(i,i+24576))))
   return parts.join('')
 },
 frame(k,png=false){
   time=k/30;render()
   gl.readPixels(360,320,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
   if(png)return canvas.toDataURL().split(',')[1]
 },
 export(k){
   golpe(Math.max(k,0)/30)
   const {position,color,diameter}=bag.points.geometry.attributes
   const buf=k<0?new Float32Array(position.count*7):position.array
   if(k<0)for(let i=0;i<position.count;i++){
     buf.set(position.array.subarray(3*i,3*i+3),7*i)
     buf.set(color.array.subarray(3*i,3*i+3),7*i+3)
     buf[7*i+6]=diameter.array[i]
   }
   const u=new Uint8Array(buf.buffer),parts=[]
   for(let i=0;i<u.length;i+=24576)parts.push(btoa(String.fromCharCode(...u.subarray(i,i+24576))))
   return [parts.join(''),matrices.map(m=>m.toArray())]
 },
 measure(){
   const result={gpu:this.gpu,luna:this.count,bag:bag.points.geometry.attributes.position.count,knuckle}
   for(const fixed of [true,false]){
     bag.update(0,0,0);rigid=fixed
     const times=[],pose=[]
     for(let k=-6;k<60;k++){
       const i=(30+k)%30
       const t=performance.now()
       for(let j=0;j<8;j++)golpe(i/30)
       const m=performance.now()
       this.frame(i)
       const end=performance.now()
       if(k>=0){times.push(end-m);pose.push((m-t)/8)}
     }
     const stats=a=>{a.sort((x,y)=>x-y);return {median:a[30],p95:a[56]}}
     result[fixed?'fixed':'elastic']={draw_ms:stats(times),pose_ms:stats(pose)}
   }
   result.depth=Array.from({length:30},(_,k)=>golpe(k/30))
   return result
 }
}
