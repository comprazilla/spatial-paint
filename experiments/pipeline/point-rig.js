import * as T from 'three'

// A posição original nunca é atualizada. A transformação de cada região
// vai à GPU em uma matriz e o mesmo campo serve à exportação em CPU.
export function bindPigments(geometry, ids, rig, radius){
 const {parents,pivots,matrices}=rig
 const position=geometry.getAttribute('position')
 if(position.count!==ids.length)throw Error('Contagem de vínculos incompatível')
 const links=new Uint8Array(3*ids.length)
 const p=new T.Vector3()
 for(let i=0;i<ids.length;i++){
  const j=ids[i]
  if(j>=matrices.length)throw Error('Articulação inválida')
  const parent=parents[j]
  const d=p.fromBufferAttribute(position,i).distanceTo(pivots[j])
  // Peso radial compacto. O centro da junta divide o peso com o pai.
  const t=Math.max(0,1-d/radius)
  links[3*i]=j
  links[3*i+1]=parent<0?j:parent
  links[3*i+2]=parent<0?0:Math.round(127*t*t*(3-2*t))
 }
 geometry.setAttribute('linkData',new T.BufferAttribute(links,3))
 const other=new T.Vector3()
 return function sample(i,out,softness){
  const k=i*3
  out.fromBufferAttribute(position,i).applyMatrix4(matrices[links[k]])
  const w=softness*links[k+2]/255
  if(w>0)out.lerp(other.fromBufferAttribute(position,i).applyMatrix4(matrices[links[k+1]]),w)
  return out
 }
}

export function pointVertex(count){
 return `
 attribute float diameter;
 attribute vec3 pigment,linkData;
 uniform float scale,softness,selected;
 uniform mat4 joints[${count}];
 varying vec3 ink;
 void main(){
   float w=softness*linkData.z/255.;
   vec4 source=vec4(position,1.);
   vec4 posed=joints[int(linkData.x)]*source;
   if(w>0.)posed=mix(posed,joints[int(linkData.y)]*source,w);
   ink=pigment;
   if(selected>=0.){
     float influence=(selected==linkData.x ? 1.-w : 0.)+(selected==linkData.y ? w : 0.);
     ink=mix(.48*pigment+vec3(.29),vec3(.02,.76,.78),influence);
   }
   gl_Position=projectionMatrix*modelViewMatrix*posed;
   gl_PointSize=max(1.8,diameter*scale+.65);
 }`
}
