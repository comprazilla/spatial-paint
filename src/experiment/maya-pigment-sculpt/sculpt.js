import * as T from 'three'
import {smooth,unit} from '../maya-pigment-rig/rig.js'
const lerp=(a,b,t)=>a+(b-a)*t
const blend=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t))
const skin=[245,209,184], lash=[51,28,31], lip=[172,78,75]
const bell=t=>Math.exp(-t*t)

// Recover the front depth from the original pigment, mirrored about the nose.
// Distances in Z are in guide pixels. X,Y chart coordinates are portrait pixels.
export function prepare(rest,base,groups,size){
 const W=64,H=300,depth=new Float32Array(W*H),weight=new Float32Array(W*H)
 for(const [name,start,end] of groups){
  if(!['Rosto','Crânio','Orelhas'].includes(name))continue
  for(let i=start;i<end;i++){
   const j=i*3,x=Math.abs(rest[j])/unit/.842,v=119+(971-rest[j+1]/unit)*1.184
   const z=rest[j+2]/unit
   if(name==='Orelhas'){
    const q=(v-226)/15
    const fold=bell((x-62+2*q)/4.7)*bell(q)
    const helix=bell((x-65+3*q*q+2*q)/1.4)*bell(q*.86)
    base.set(blend(skin,[164,84,75],.44*fold+.44*helix),j)
    rest[j+2]-=unit*fold*2
    continue
   }
   base.set(skin,j)
   if(name!=='Rosto')continue
   for(let a=Math.floor(x);a<=Math.ceil(x)&&a<W;a++)
    for(let b=Math.floor(v);b<=Math.ceil(v)&&b<H;b++){
     const w=(1-Math.abs(x-a))*(1-Math.abs(v-b))
     depth[a+b*W]+=w*z;weight[a+b*W]+=w
    }
   if((x>10&&x<50&&v>182&&v<231)||(x<17&&v>252&&v<279))size[i]=0
   // Round the sharp tip and pick out the two alar folds.
   if(v>222&&v<252){
    const ala=bell((x-4)/2.4)*bell((v-246)/2.4)
    rest[j+2]+=unit*(1.6*ala-1.9*bell(x/2.8)*bell((v-236)/5))
    const nostril=bell((x-3.2)/1.7)*bell((v-246.7-.3*x)/.95)
    base.set(blend(skin,[123,60,54],nostril),j)
   }
   if(v>229&&v<251&&x<8){
    const tip=bell((v-245+.18*x)/1.7)*bell(x/4.5)
    const accent=bell((v-240)/2.8)*bell((x-.8)/1.45)
    const c=blend(Array.from(base.subarray(j,j+3)),[186,104,82],.42*tip)
    base.set(blend(c,[255,248,215],.8*accent),j)
   }
   if(v>226&&v<248)base.set(blend(Array.from(base.subarray(j,j+3)),[241,157,146],.23*bell((x-34)/11)*bell((v-236)/5)),j)
  }
 }
 for(let i=0;i<depth.length;i++)if(weight[i])depth[i]/=weight[i]
 return (x,y)=>{
  x=Math.abs(x)
  const i=Math.floor(x),j=Math.floor(y),k=i+j*W
  return lerp(lerp(depth[k],depth[k+1],x-i),lerp(depth[k+W],depth[k+W+1],x-i),y-j)
 }
}

// Each indexed strip has a distinct anatomical job. The rows turn from
// the exterior into the lid or lip margin and then onto the inner surface.
export function sculpt(Z){
 const pieces=[],triangles=[],rgb=[]
 let count=0
 function patch(name,n,m,paint,move){
  const start=count
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
   const a=count++
   rgb.push(...paint(i/n,j/m))
   if(i&&j)triangles.push(a-m-2,a-m-1,a,a-m-2,a,a-1)
  }
  pieces.push({name,start,n,m,move})
 }
 const curves=(u,b)=>{
  const t=Math.min(1,Math.max(0,(u-14)/32))
  const a=Math.pow(4*t*(1-t),.76)
  const seam=216-3*t+2.6*a
  return {up:seam-10.5*a*(1-b),lo:seam+5.6*a*(1-b),a}
 }
 const cornea=(x,v)=>Z(x,v)-1.55+2.25*bell((x-30)/14)*bell((v-215)/11)
 for(const side of [-1,1]){
  const eyeX=u=>9+42*u
  patch('esclera',62,36,(_,t)=>blend([218,196,190],[255,249,241],smooth(t*2)),
   (u,t)=>{const x=12+36*u,v=203+24*t;return [side*x,v,cornea(x,v)]})
  // A curved iris with a separate pupil, limbus and two enamel highlights.
  patch('íris',64,55,(u,t)=>{
   const a=u*2-1,b=t*2-1,r=Math.hypot(a,b)
   const gold=blend([74,39,31],[221,147,56],smooth((b+.46)/1.35))
   let c=blend(gold,[56,31,28],smooth((r-.78)/.17))
   c=blend(c,[40,22,25],1-smooth((Math.hypot(a*1.3,b+.08)-.4)/.09))
   const spark=Math.min(Math.hypot(a+.35,b+.44)/.215,Math.hypot(a-.36,b-.48)/.093)
   return blend(c,[255,251,241],1-smooth((spark-.68)/.32))
  },(u,t,s)=>{
   const a=u*2-1,b=t*2-1
   const x=29.5+side*s.gaze*4.7+8.6*a*(1-.55*b*b-.34*b**6)
   const v=215.2+9.45*b
   return [side*x,v,cornea(x,v)+.19+.38*(1-b*b)*(1-a*a)]
  })
  for(const upper of [true,false]){
   const height=(x,s)=>{const e=curves(x,s.blink);return upper?e.up:e.lo}
   patch(upper?'pálpebra superior':'pálpebra inferior',92,26,(u,t)=>{
    const f=curves(eyeX(u),0).a
    const crease=upper?.38*bell((t-.79)/.039):.09*bell((t-.74)/.09)
    return blend(skin,[166,84,68],f*(crease+.21*t**6))
   },(u,t,s)=>{
    const x=eyeX(u),edge=height(x,s)
    const v=lerp(upper?181:232,edge,t)
    const f=curves(x,0).a
    const ridges=upper?1.5*bell((t-.94)/.105)-.54*bell((t-.79)/.08):1.05*bell((t-.92)/.12)
    const z=Z(x,v)+f*(ridges+1.35*bell((v-215)/9))+t*.22
    return [side*x,v,Math.max(z,cornea(x,v)+.75*smooth((t-.15)/.28))]
   })
   patch('borda interna',78,5,()=>upper?lash:[184,111,97],(u,t,s)=>{
    const x=14+32*u,v=height(x,s),a=curves(x,0).a
    return [side*x,v+(upper?1:-1)*t*.47*a,lerp(Z(x,v)+2.45*a+.25,cornea(x,v)-.35,t)]
   })
   patch(upper?'cílios':'linha inferior',84,6,(u,t)=>upper?lash:blend(skin,[116,62,56],.44+.46*u),
    (u,t,s)=>{
     const x=14+32*u,a=curves(x,0).a
     const v=height(x,s)+(upper?-1:1)*(t-.17)*(upper?2.55:.72)*a
     return [side*x,v,Z(x,v)+.54+(upper?3.1:2.42)*a]
    })
  }
  for(const offset of [0,2.6])patch('ponta dos cílios',14,3,()=>lash,(u,t,s)=>{
   const x=42-offset+u*(7-offset*.28)
   const v=curves(42-offset,s.blink).up-.54-u*(2+offset*.54)+t*1.45*(1-u)
   return [side*x,v,Z(x,v)+2.55-.9*u]
  })
  patch('sobrancelha',52,7,(u,t)=>blend([83,47,39],[113,69,53],t),
   (u,t,s)=>{
    const x=12+36*u,f=4*u*(1-u)
    const v=194-5.2*f-1.9*u+3.6*t*Math.pow(f,.55)*(1.45-u)-1.8*s.smile
    return [side*x,v,Z(x,v)+.52+f*.85]
   })
 }
 // The jaw is kept shallow. Both lips attach to the same moving corners.
 function lips(u,s){
  const a=2*u-1,d=Math.abs(a),f=Math.max(0,1-a*a)
  const x=14*a*(1+.16*s.smile)
  const seam=262.8-.45*bell((d-.4)/.2)-3.7*s.smile*d*d
  return {x,f,up:seam-f*(.36+2.65*s.open),lo:seam+f*(.38+9*s.open)}
 }
 for(const side of [-1,1])patch('comissura',10,35,()=>skin,(u,t,s)=>{
  const corner=lips(1,s)
  const x=side*lerp(corner.x-.25,18,u)
  const v=lerp(251,280,t)
  return [x,v,Z(x,v)+.07]
 })
 for(const top of [true,false]){
  patch('pele ao redor dos lábios',76,18,()=>skin,(u,t,s)=>{
   const a=u*2-1,k=lips(u,s)
   const x=lerp(18*a,k.x,t)
   const v=lerp(top?251:280,top?k.up:k.lo,t)
   return [x,v,Z(x,v)+.12+t*.24*k.f]
  })
  patch(top?'lábio superior':'lábio inferior',84,14,(u,t)=>{
   const f=4*u*(1-u)
   const color=top?blend([222,132,115],lip,t):blend([241,161,139],[205,100,94],t**3)
   const sheen=top?0:.55*bell((t-.42)/.14)*bell((u-.46)/.16)
   return blend(skin,blend(color,[255,232,209],sheen),smooth(t*4)*smooth(f*4))
  },(u,t,s)=>{
   const {x,f,up,lo}=lips(u,s)
   const h=top?3.55+1.15*bell((Math.abs(x)-4)/2.6):4.95
   const v=(top?up:lo)+(top?-1:1)*h*(1-t)*f
   return [x,v,Z(x,v)+.43+f*(t*1.04+(top?1.44:1.92)*4*t*(1-t))]
  })
  patch('retorno dos lábios',84,6,(_,t)=>blend(lip,[85,38,43],t),(u,t,s)=>{
   const {x,up,lo,f}=lips(u,s),v=top?up:lo
   return [x,v+(top?1:-1)*.24*t*f,Z(x,v)+.43+f*1.04-t*3.8]
  })
 }
 patch('interior oral',84,18,()=>[78,32,43],(u,t,s)=>{
  const {x,up,lo,f}=lips(u,s),v=lerp(up,lo,t)
  return [x,v,Z(x,v)-2.25-f*4*t*(1-t)]
 })
 for(const teeth of [false,true])patch(teeth?'dentes':'língua',64,8,(_,t)=>teeth?blend([226,200,186],[255,244,227],t):[196,85,96],
  (u,t,s)=>{
   const {x,f,up,lo}=lips(.09+.82*u,s)
   const v=teeth?up+(lo-up)*t*.21*s.open:lo-(lo-up)*t*.32*s.open*f
   return [x,v,Z(x,v)-1.8+.32*f]
  })
 const xyz=new Float32Array(count*3),colors=new Uint8Array(rgb.map(Math.round))
 const geometry=new T.BufferGeometry()
 geometry.setIndex(triangles)
 geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
 geometry.setAttribute('pigment',new T.BufferAttribute(colors,3,true))
 const material=new T.ShaderMaterial({side:T.DoubleSide,
  vertexShader:`attribute vec3 pigment;varying vec3 ink;void main(){ink=pigment;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 ink;void main(){gl_FragColor=vec4(ink,1.);}`})
 const mesh=new T.Mesh(geometry,material)
 mesh.frustumCulled=false
 function update(s,head){
  const e=head.elements
  for(const {start,n,m,move} of pieces){
   let idx=start*3
   for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    const [x,v,z]=move(i/n,j/m,s)
    const a=x*.842*unit,b=(971-(v-119)/1.184)*unit,c=z*unit
    for(let k=0;k<3;k++)xyz[idx++]=e[k]*a+e[k+4]*b+e[k+8]*c+e[k+12]
   }
  }
  geometry.attributes.position.needsUpdate=true
 }
 return {mesh,xyz,colors,update,pieces}
}
