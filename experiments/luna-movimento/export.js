// Dados idênticos para a avaliação no Blender. Transformações em metros.
const order=views[0].geometry.index.array.subarray(0,views[0].geometry.drawRange.count)
const canvas=renderer.domElement,gl=renderer.getContext()
const pixel=new Uint8Array(4)
window.motion={
 count:order.length,length:frames.length,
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
 matrices(){return frames.map((_,k)=>{pose(7,k/frames.length);return matrices.map(m=>m.toArray())})},
 joints(k){pose(7,k/frames.length)},
 cpu(k){
   pose(7,k/frames.length)
   const v=new T.Vector3()
   let min=10
   for(let idx=0;idx<order.length;idx++)min=Math.min(min,sample(order[idx],v,1).y)
   return min
 },
 draw(k,png=false){
   time=k/frames.length;render()
   gl.readPixels(320,320,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
   if(png)return canvas.toDataURL('image/png').split(',')[1]
 }
}
