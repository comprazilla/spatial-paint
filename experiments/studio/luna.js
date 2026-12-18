// Pigmentos de luna-leve/detalhe. Cada registro tem 15 bytes, incluindo
// diâmetro em 1/16 de pixel da folha. A cor é sRGB, como em luna/viewer.js.
import * as T from 'three'
import faceShader from '../luna/face.glsl?raw'
import {bindPigments,pointVertex} from '../pipeline/point-rig.js'

const unit=1.68/856
const layers=`
attribute float tag,region;
uniform bool jacket;
uniform float blink,gaze,talk,smile;
uniform int outfit;
uniform vec3 tint,hairTint;
vec3 dress(vec3 p,vec3 pigment) {
  float x=abs(p.x), y=890.-p.y;
  float lum=dot(pigment, vec3(.25,.6,.15));
  if(region>=15.) {
    if(hairTint.r<0.)return pigment;
    return hairTint*pow(lum/.76,1.55)+.42*smoothstep(.79,.98,lum);
  }
  bool top=y<350.;
  bool body=region<=1.;
  bool leg=region==9.||region==10.||region==12.||region==13.;
  bool sleeve=region==3.||region==4.||region==6.||region==7.;
  bool fabric=tag==101.;
  bool base=tag==0. && pigment.r<pigment.b && (body||leg);
  bool extension=false;
  bool stripe=false;
  if(outfit==1) {
    extension=(body && y>max(178.,208.-.032*x*x)) || (leg && y<785.) || (sleeve && y<425.);
    stripe=(sleeve && abs(y-412.)<4.) || (leg && abs(y-764.)<5.) || (body && abs(y-345.)<3.);
  } else if(outfit==2) {
    extension=(body && y>max(234.,min(268.,211.+x)) && y<373.) || (leg && y<548.);
    stripe=(body && abs(y-301.+.36*x)<6.) || (leg && abs(y-535.)<4.);
  }
  if(!fabric && !base && !extension)return pigment;
  if(outfit==0 && tint.r<0.)return pigment;
  vec3 color=tint.r>=0.?tint:(outfit==1?vec3(.18,.24,.48):vec3(.91,.23,.18));
  if(outfit==2 && !top)color=vec3(.105,.112,.16);
  if(stripe)color=vec3(.97,.93,.82);
  float shade=fabric ? .47+3.25*lum : base ? .72 : .35+.74*lum;
  return color*shade;
}`

export async function loadLuna(rig){
 const response=await fetch('/experiments/studio/luna.bin')
 if(!response.ok)throw Error('Falha ao carregar a pintura da Luna')
 const buffer=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 const bytes=new Uint8Array(buffer), d=new DataView(buffer), n=bytes.length/15
 if(n!==312896)throw Error('Pintura da Luna incompleta')
 const {parents,matrices}=rig
 const ids=new Uint8Array(n), tags=new Uint8Array(n), colors=new Uint8Array(n*3)
 const xyz=new Float32Array(n*3), diameter=new Float32Array(n)
 const indices=new Uint32Array(n)
 let count=0
 for(let i=0;i<n;i++){
   const o=15*i, t=tags[i]=bytes[o+13]
   ids[i]=bytes[o+6]
   diameter[i]=unit*bytes[o+14]/16
   for(let k=0;k<3;k++){
     xyz[3*i+k]=d.getInt16(o+2*k,true)*unit/16
     colors[3*i+k]=bytes[o+7+k]
   }
   if(t>=70&&t<100&&(t!==70||xyz[3*i+1]<40*unit))continue
   indices[count++]=i
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('diameter',new T.BufferAttribute(diameter,1))
 g.setAttribute('tag',new T.BufferAttribute(tags,1))
 g.setAttribute('region',new T.BufferAttribute(ids,1))
 g.setAttribute('pigment',new T.BufferAttribute(colors,3,true))
 bindPigments(g,ids,rig,.115)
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
 rig.weights(g,ids,tags)
 // Ordenar índices por camada evita recalcular a máscara durante o giro.
 const groups=[[],[],[]]
 for(const i of indices.subarray(0,count))groups[Math.max(0,ids[i]-14)].push(i)
 g.setIndex(new T.BufferAttribute(new Uint32Array(groups.flat()),1))
 const cuts={none:groups[0].length,short:count-groups[2].length,long:count}

 const uniforms={jacket:{value:false},scale:{value:1},selected:{value:-1},softness:{value:1},joints:{value:matrices},
    tint:{value:new T.Color()},hairTint:{value:new T.Color()},outfit:{value:0}}
 const expressions=['blink','gaze','talk','smile']
 for(const key of expressions)uniforms[key]={value:0}
 const vertexShader=layers+faceShader+pointVertex(matrices.length)
   .replace('vec4 source=vec4(position,1.);',`
     if(jacket && (region==3.||region==4.||region==6.||region==7.||(region==1.&&abs(position.x)>.093&&position.y>1.225))){
       gl_Position=vec4(2.,2.,2.,1.);
       gl_PointSize=1.;
       return;
     }
     vec3 loc=position/float(${unit});
     vec4 source=vec4(position,1.);
     if(region==2.){
       vec3 q=vec3(loc.x+249.,890.-loc.y,loc.z);
       face(q,tag);
       source.xyz=vec3(q.x-249.,890.-q.y,q.z)*float(${unit});
     }`)
   .replace('ink=pigment;', 'ink=dress(loc,pigment);')
 const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:`
 varying vec3 ink;
 void main(){
   vec2 q=gl_PointCoord-.5;
   if(dot(q,q)>.25)discard;
   gl_FragColor=vec4(ink,1.);
 }`})
 const object=new T.Points(g,material)
 object.frustumCulled=false
 function color(target,hex){
   if(hex)target.setStyle(hex).convertLinearToSRGB()
   else target.setRGB(-1,-1,-1)
 }
 function update(opts={}){
   g.setDrawRange(0,cuts[opts.hair]??count)
   uniforms.jacket.value=opts.mode==="zip"
   uniforms.scale.value=(opts.scale??1)*(opts.size??1)
   uniforms.outfit.value=opts.outfit==='mono'?1:opts.outfit==='contrast'?2:0
   uniforms.selected.value=opts.selected??-1
   color(uniforms.tint.value,opts.outfitColor)
   color(uniforms.hairTint.value,opts.hairColor)
   for(const key of expressions)uniforms[key].value=opts[key]??0
 }
 update()
 return {object,update,count}
}
