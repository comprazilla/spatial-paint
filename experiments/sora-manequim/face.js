// Distances in the bald front guide. Read the local curvature once in
// repose so every moving margin follows the same cheek and temple.
const clamp=t=>Math.max(0,Math.min(1,t))
const smooth=t=>clamp(t)**2*(3-2*clamp(t))
const bell=t=>Math.exp(-t*t)
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const skin=[251,223,204],warm=[227,173,150],dark=[45,26,23]
function curve(keys,t){
 const p=clamp(t)*(keys.length-1),i=Math.min(Math.floor(p),keys.length-2),s=p-i
 const a=keys[Math.max(0,i-1)],b=keys[i],c=keys[i+1],d=keys[Math.min(keys.length-1,i+2)]
 return b+.5*s*(c-a+s*(2*a-5*b+4*c-d+s*(3*(b-c)+d-a)))
}
function surface(rest,groups,unit){
 const [,first,last]=groups.find(([name])=>name==='head')
 const w=90,grid=new Float32Array(w*123),weights=grid.slice()
 for(let i=first*3;i<last*3;i+=3){
  const x=Math.abs(rest[i])/unit,y=753-rest[i+1]/unit,z=rest[i+2]/unit
  if(y<89||y>149||z<19||x>41)continue
  const px=2*x+2,py=2*(y-89)
  for(let u=Math.floor(px);u<=Math.ceil(px);u++)for(let v=Math.floor(py);v<=Math.ceil(py);v++){
   const weight=(1-Math.abs(px-u))*(1-Math.abs(py-v))
   weights[v*w+u]+=weight
   grid[v*w+u]+=weight*z
  }
  // Clear the space behind each opening without changing the jawline.
  const socket=smooth((1.1-((x-20.75)/10)**2-((y-114.6)/9.3)**2)/.63)
  const oral=smooth((1.08-(x/9.9)**2-((y-140.6)/6.1)**2)/.43)
  rest[i+2]-=unit*(1.6*socket+2.55*oral)
 }
 for(let i=0;i<grid.length;i++)if(weights[i])grid[i]/=weights[i]
 return (x,y)=>{
  const u=2*Math.abs(x)+2,v=2*(y-89),a=Math.floor(u),b=Math.floor(v)
  const k=b*w+a,s=u-a,t=v-b
  return (grid[k]*(1-s)+grid[k+1]*s)*(1-t)+(grid[k+w]*(1-s)+grid[k+w+1]*s)*t
 }
}
// Registration of the larger head sheet to the original bald guide.
// X = 256.5 at the midline. 68.3 pixels from midline to pupil.
// Sample the pigment in eye-local coordinates, independent of the camera.
const scale=19.85/68.3
const eyeY=y=>114.55+(y-389)*scale
function iris(paint,x,y,side,gaze,lid){
 const dx=side*(x-19.85)-gaze*3.25
 const a=dx/(20*scale),b=(y-114.55)/(22*scale),r=Math.hypot(a,b)
 const sclera=mix([187,179,179],[252,248,242],smooth((y-lid-1.96)/.64))
 if(r>=1.02)return sclera
 const u=clamp(.5+.5*a)*39.999,v=clamp(.5+.5*b)*43.999
 const i=Math.floor(u),j=Math.floor(v),p=3*(j*41+i)
 const s=u-i,t=v-j
 const color=[0,1,2].map(k=>(1-t)*((1-s)*paint[p+k]+s*paint[p+3+k])+
                      t*((1-s)*paint[p+123+k]+s*paint[p+126+k]))
 const highlight=Math.hypot((a+.61)/.23,(b+.41)/.205)
 const pigment=mix(color,[255,255,244],1-smooth((highlight-.73)/.4))
 const rim=mix(pigment,[52,30,19],smooth((r-.84)/.1)*(1-smooth((b-.66)/.31)*.48))
 return mix(rim,sclera,smooth((r-.96)/.06))
}
export function modelFace(rest,groups,unit,paint){
 if(paint.length!==41*45*3)throw Error('Pigmento da íris incompatível')
 const depth=surface(rest,groups,unit)
 const indices=[],parts=[]
 let count=0
 function patch(name,n,m,point){
  const start=count
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
   const k=count++
   if(i&&j)indices.push(k-m-2,k-m-1,k,k-m-2,k,k-1)
  }
  parts.push({name,start,n,m,point})
 }
 for(const side of [1,-1]){
  // Each strip meets the next at the moving lid or vermilion boundary.
  // The fringe crosses the left eye. Measure the exposed right lid and
  // mirror the margins only. Both sets of lashes follow the moving edge.
  const top=[385,379,375,373,371.6,371,371.5,375,380].map(eyeY)
  const bottom=[385,399,405,409,411,411,410,404,380].map(eyeY)
  function margins(u,blink){
   const x=(35.5+68*u)*scale,arch=4*u*(1-u),shut=curve([113.4,116.4,117.25,116,112],u)
   const upper=curve(top,u),lower=curve(bottom,u)
   return [x,arch,upper+(shut-upper)*blink-.35*arch*grin,lower+(shut-lower)*blink-arch*grin*(1.65-1.3*blink)]
  }
  const widthAt=(t,b)=>curve([.04,1.7,2.35,2.53,2.64,2.79,2.82,2.98,3.12],t)*(1-.54*b)
  patch('olho',148,72,(u,v,{blink,gaze})=>{
   const [x,f,a,b]=margins(u,blink),y=a+(b-a)*v
   return [side*x,y,-.15+f*(.65*4*v*(1-v)*(1-blink)-.24),iris(paint,x,y,side,gaze,a)]
  })
  for(const up of [true,false]){
   patch(up?'pálpebra superior':'pálpebra inferior',58,14,(u,v,{blink})=>{
    const [x,f,a,b]=margins(u,blink),edge=up?a:b
    const y=edge+((up?103:126)-edge)*v
    const lip=bell((v-.13)/.22),crease=bell((v-.63)/.105)
    const z=.04+f*((up ? .85 : .54)*lip+(up ? .48 : .15)*(1-crease))*(1-v)
    const base=mix(skin,[216,148,126],.18*bell((x-20)/11)*bell((y-114)/7)+.17*bell((x-24)/10)*bell((y-126)/6))
    const color=mix(base,warm,f*(.22*lip+(up ? .54 : .12)*crease)*(1-v))
    return [side*x,y,z,color]
   })
   patch('margem',58,4,(u,v,{blink})=>{
    const [x,f,a,b]=margins(u,blink)
    return [side*x,up?a:b,-.27+v*(.36+.8*f),mix(warm,up?dark:[152,91,68],v)]
   })
   patch(up?'cílios':'linha inferior',64,5,(u,v,{blink})=>{
    const [x,f,a,b]=margins(u,blink)
    const thickness=up?widthAt(u,blink):.36*bell((u-.51)/.26)+.05
    const y=(up?a:b)+(up?-1:1)*thickness*v
    return [side*x,y,.37+f*.98,up?mix(dark,[92,54,39],.36*v):mix(skin,[61,34,27],smooth((u-.18)/.14)*smooth((.76-u)/.08))]
   })
  }
  patch('dobra superior',44,4,(u,v,{blink})=>{
   const x=(37.5+47*u)*scale
   const y=eyeY(curve([368,362,358,356,356,358],u))+blink*2.4+v*.54
   return [side*x,y,.65,mix(skin,[112,59,45],.74*(1-u**2)*(1-.65*blink))]
  })
  // Anchor every lash to a moving point of the upper margin. Only the
  // free tip extends beyond the eye, so blinking also narrows the wing.
  patch('canto externo',28,6,(u,v,{blink})=>{
   const [x,,y]=margins(.986,blink)
   const h=widthAt(.986,blink)
   const tip=y-.68*h
   const upper=y-h-.15+.4*u
   const lower=y+1.18*(1-blink)-.38*u
   const t=u**.78
   return [side*(x+3.68*u),((1-v)*upper+v*lower)*(1-t)+tip*t,1.22-.31*u,dark]
  })
  patch('retorno externo',20,4,(u,v,{blink})=>{
   const [x,,a,b]=margins(.89+.11*u,blink)
   const width=.18+1.42*u
   return [side*(x+width*v),b-(b-a)*v*u-.16,1.08,mix(dark,skin,blink)]
  })
  for(const k of [0,1]){
   patch('ponta de cílio',16,4,(u,v,{blink})=>{
    const t=.715+.166*k
    const [x,f,y]=margins(t,blink)
    const root=y-widthAt(t,blink)
    const arc=1.08*u*u*(1-.48*blink)
    return [side*(x+2.48*u),root+.04-arc+v*1.45*(1-u),1.04+f-.24*u,dark]
   })
   patch('cílio inferior',8,3,(u,v,{blink})=>{
    const x=(84+5*k+3*u)*scale
    const y=eyeY(408-3*k+2*u)+.38*v-4.2*blink
    return [side*x,y,.83,mix(dark,skin,.13+blink*.87)]
   })
  }
  patch('sobrancelha',60,6,(u,v,{brow})=>{
   const x=(33.5+80*u)*scale
   const y=eyeY(curve([342,335.7,331.9,329.8,329,329,330,332,335],u))-3*brow*(1-.6*u)
   const height=curve([.1,1.22,1.36,1.43,1.32,1,.74,.54,.08],u)
   return [side*x,y+v*height,.23+.34*4*v*(1-v),mix([34,26,35],[71,60,72],4*v*(1-v))]
  })
 }
 let grin=0
 function lips(u,mouth){
  const k=2*u-1,f=1-k*k,y=138.35+1.53*f-grin*(2.08-1.32*f)
  return [(7.6+2.35*grin)*k,f,y-mouth*1.25*f,y+mouth*6.25*f]
 }
 for(const up of [true,false]){
  patch(up?'lábio superior':'lábio inferior',50,18,(u,v,{mouth})=>{
   const [x,f,a,b]=lips(u,mouth),edge=up?a:b
   const y=edge+((up?134.5:147.8)-edge)*v
   const peak=bell((v-.18)/.21),bow=up ? .3*bell((Math.abs(x)-2)/1.7):.12
   const color=mix(skin,[222,132,119],f*(up ? .25 : .19)*peak)
   return [x,y,.07+f*(.6+bow)*peak,mix(color,[66,33,24],(1-smooth(v/.086))*(.36+.64*smooth(Math.abs(x)/3))*smooth(f/.15))]
  })
  patch('borda interna',50,5,(u,v,{mouth})=>{
   const [x,f,a,b]=lips(u,mouth)
   return [x,up?a:b,.04+f*(.25-2.05*v),mix(skin,[116,55,49],smooth(f/.35))]
  })
 }
 patch('cavidade oral',50,22,(u,v,{mouth})=>{
  const [x,f,a,b]=lips(u,mouth)
  return [x,a+(b-a)*v,-1.65*f,[86,35,42]]
 })
 patch('dentes',36,4,(u,v,{mouth})=>{
  const [x,f,a,b]=lips(.105+.79*u,mouth)
  return [x,a+(b-a)*v*(.21+.15*grin),-.57*f,[255,236,216]]
 })
 patch('língua',32,6,(u,v,{mouth})=>{
  const [x,f,a,b]=lips(.09+.82*u,mouth)
  return [x,b-(b-a)*v*.38*4*u*(1-u),-.74*f,mix([196,85,86],[244,147,143],v)]
 })
 const xyz=new Float32Array(count*3),rgb=new Uint8Array(count*3)
 function update({blink=0,gaze=0,brow=0,mouth=0,smile=0}={}){
  grin=smile
  const pose={blink,gaze,brow,mouth:mouth+smile*(1-mouth)*.50}
  for(const {start,n,m,point} of parts){
   let k=start*3
   for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    const [x,y,d,col]=point(i/n,j/m,pose)
    xyz[k]=unit*x
    xyz[k+1]=unit*(753-y)
    xyz[k+2]=unit*(depth(x,y)+d)
    rgb.set(col,k)
    k+=3
   }
  }
 }
 update()
 return {xyz,rgb,indices,parts,update}
}
