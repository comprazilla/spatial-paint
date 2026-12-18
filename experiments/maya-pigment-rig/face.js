import {unit,smooth} from './rig.js'
// Calibrated in the portrait's coordinates. One reference pixel is ~1.46 mm.
export function createFace(rest,groups){
 const eye=[],mouth=[]
 const seam=d=>262.7+.42*Math.cos(d*.47)
 for(const [name,start,end] of groups){
  if(name!=='Rosto')continue
  for(let i=start*3;i<end*3;i+=3){
   const d=Math.abs(rest[i]/unit)/.842,v=119+(1092-rest[i+1]/unit-121)*1.184
   if(d>=10&&d<53&&v>=199&&v<231){
    const t=Math.min(1,Math.max(0,(d-15)/31))
    const arch=4*t*(1-t)
    const corner=216-3*t
    const edge=smooth((d-11)/5)*smooth((51-d)/6)
    eye.push({i,v,d,edge,top:corner-7.1*arch,closed:corner+2.2*arch,lower:corner+10*arch})
   }
   if(d<30&&v>249){
    const dy=v-seam(d)
    const weight=smooth((29-d)/15)
    mouth.push({i,d,dy,weight})
   }
  }
 }
 // Separate pigment just behind the parting line. No deep mouth socket.
 const inner=[],tints=[]
 for(let x=-13.8;x<=13.8;x+=.38){
  const d=Math.abs(x),v=seam(d)
  let score=Infinity,z=0
  for(const m of mouth){
   const s=(m.d-d)**2+m.dy*m.dy
   if(s<score){score=s;z=rest[m.i+2]}
  }
  for(let j=0;j<33;j++){
   const t=j/32
   inner.push({x,v,t,z,d})
   tints.push(...(t<.16&&d<11?[255,239,212]:t>.68+.19*(d/14)**2?[197,91,94]:[90,35,47]))
  }
 }
 const innerXYZ=new Float32Array(inner.length*3),innerRGB=new Uint8Array(tints)
 function deform(state,local,base,rgb){
  const {blink,open,smile}=state
  for(const {i,d,v,edge,top,closed,lower} of eye){
   const lid=top+(closed-top)*blink
   const cover=smooth(blink*9)*edge*smooth((v-200)/4)*smooth((229-v)/4)
   const covered=cover*Math.max(smooth((lid+1.5-v)/2),smooth((v-lower+blink*3)/2)*blink, smooth((blink-.77)/.18))
   const line=smooth((1.8-Math.abs(v-lid))/1.1)*cover
   const tone=[249,218,194]
   for(let k=0;k<3;k++){
    const c=base[i+k]*(1-covered)+tone[k]*covered
    rgb[i+k]=c+( [64,32,27][k]-c)*line
   }
   const depth=1.2*Math.exp(-((d-30)**2/105+(v-215)**2/75))
   local[i+2]=rest[i+2]+unit*(depth*(1-blink)+.84*covered+.35*line)
  }
  for(const {i,d,dy,weight} of mouth){
   const part=smooth((15-d)/10)
   const pull=dy<0?-2.3*smooth((dy+13)/10):9.4*(1-.68*smooth(dy/25))
   const rise=smile*weight*Math.min(1,d*d/169)*3.2*smooth((18-Math.abs(dy))/12)
   local[i]=rest[i]*(1+.18*smile*weight*smooth((18-Math.abs(dy))/12))
   local[i+1]=rest[i+1]-unit*(pull*open*part-rise)/1.184
   local[i+2]=rest[i+2]+unit*.68*weight*Math.exp(-(dy*dy)/13)
  }
 }
 function interior(state,matrix){
  const e=matrix.elements
  let offset=0
  for(const {x,d,v,z,t} of inner){
   const u=x*.842*unit*(1+.18*state.smile)
   const rise=state.smile*Math.min(1,d*d/169)*3.2
   const y=unit*(971-(v+state.open*smooth((15-d)/10)*(12.4*t-2.6)-rise-119)/1.184)
   const w=z-1.15*unit
   for(let k=0;k<3;k++)innerXYZ[offset++]=e[k]*u+e[k+4]*y+e[k+8]*w+e[k+12]
  }
 }
 return {deform,interior,innerXYZ,innerRGB}
}
