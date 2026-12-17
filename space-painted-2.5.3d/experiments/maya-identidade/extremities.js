import {unit,smooth} from '../maya-pigment-rig/rig.js'

// Positions use the same guide as the pigment generator. Interpolate the
// hand-authored anatomical rails, preserving the endpoints of each strip.
function curve(keys,t){
 const n=keys.length-1,p=Math.min(1,Math.max(t,0))*n,i=Math.min(n-1,Math.floor(p)),f=p-i
 const a=keys[Math.max(i-1,0)],b=keys[i],c=keys[i+1],d=keys[Math.min(i+2,n)]
 return b.map((v,k)=>v+.5*f*((c[k]-a[k])+f*(2*a[k]-5*v+4*c[k]-d[k]+f*(3*(v-c[k])+d[k]-a[k]))))
}
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
const bell=x=>Math.exp(-x*x)
const skin=[245,209,184],warm=[222,156,134]
// Each pair of rails follows one side of the ankle, the malleoli,
// insertion of the Achilles tendon, arch, and metatarsal heads.
// [medial x,height,z, lateral x,height,z, dorsal z,height, plantar z,height]
const foot=[
 [28,88,-15,57,88,-15,1,88,-32,88],
 [27,69,-14,58,69,-15,2,69,-33,69],
 [25,59,-12,59,56,-14,5,58,-35,58],
 [26,50,-10,59,48,-12,10,48,-38,46],
 [27,38,-9,60,36,-11,19,38,-41,31],
 [26,27,-9,61,25,-8,27,30,-43,18],
 [26,20,-7,62,16,-4,34,26,-40,8],
 [25,17,0,63,10,2,38,23,-31,2],
 [25,16,9,65,8,11,42,21,-17,1],
 [24,13,19,68,7,20,45,19,1,5],
 [23,10,31,71,6,30,48,17,19,6],
 [23,7,43,73,6,40,50,16,36,1.6],
 [24,6,52,73,6,46,54,13,47,.95],
 [26,7,56,71,6,49,57,8,54,5]
]
function instep(u,v,sole){
 const [l,lh,lz,r,rh,rz,dz,dh,pz,ph]=curve(foot,v)
 const a=2*u-1
 const flank=curve([[0],[.54],[.84],[.97],[1],[.95],[.81],[.51],[0]],u)[0]
 const h=lh+(rh-lh)*u,z=lz+(rz-lz)*u
 const fore=smooth((v-.64)/.32)
 const arch=bell((v-.69)/.105)*bell((u-.23)/.195)
 const hallux=bell((u-.19)/.18)*fore
 const ankle=smooth((.44-v)/.27)
 const width=curve([[0],[.041],[.177],[.34],[.5],[.67],[.825],[.951],[1]],u)[0]
 const x=l+(r-l)*width
 
 const height=h+flank*((sole?ph:dh)-h)+
   flank*(sole?arch*7.4:hallux*3.1+bell((v-.48)/.14)*bell((u-.36)/.24)*3)
 const front=z+flank*((sole?pz:dz)-z)+
   fore*(1-a*a)*(1.4-4.3*a)+ankle*(sole?-1:1)*.8*bell((u-.38)/.18)*flank
 // Match the leg rails inside the overlap, then sweep over the malleoli.
 const ankleShape=sole?[[28,-15],[36,-30],[51,-32.6],[57,-15]]:[[28,-15],[33,-3],[43,.85],[53,-4],[57,-15]]
 const joint=curve(ankleShape,u)
 const blend=smooth((v-.032)/.186)
 const zz=joint[1]+blend*(front-joint[1])
 // Close the two marginal rails without a depth offset at their tips.
 return [joint[0]+blend*(x-joint[0]),1092-Math.max(1,height),zz]
}
// Toe rows: base X, distal X, web Z, terminal Z, half-width,
// proximal height, distal pad height, nail-bed width fraction.
const toes=[
 [30.45,30.4,46,79,6.85,15.7,12.2,.68],
 [42.4,42.9,48,78.2,5.12,14.8,10.9,.63],
 [52.7,53.5,47,74,4.65,13.9,10.2,.61],
 [61.4,61.8,44,69,4.23,12.8,9.4,.59],
 [69.2,69.4,40,63.5,3.7,11.8,8.1,.56]
]
// Cuticle, joint and terminal-pad dimensions from the hand strokes.
// Entries give the digit centreline, half width and dorsal thickness.
const fingers=[
 [[161,592,32,5,4],[174,594,34,7.6,7.2],[184,601,37,7,6.5],[190,607,40,5,4.9],[196,612,42,4.4,4.2],[202,615.6,43,3.9,3.6],[206.2,617.1,43.4,2.5,2.2],[207.7,617.3,43.6,0,0]],
 [[180,622,36,6.7,5.3],[185,630,37,6,5.3],[190.9,640,38,5.2,4.6],[194,646,39,4.8,4.7],[197.5,652,41.2,4.4,4.3],[199.2,657.5,43.5,3.7,3.7],[200,660,44.6,2.2,2.1],[200.3,660.9,45,0,0]],
 [[172,624,36,6.2,5.5],[175,635,36,5.5,5.2],[177.5,646,37,4.85,4.6],[180,654,39.5,4.7,4.45],[182,661,41,4.27,4.1],[183.7,667,42.6,4,3.8],[184,670.6,43,2.3,2.3],[184,671.8,43.3,0,0]],
 [[162,624,36,5.8,5.3],[164,635,36,5.1,5],[165,645,37,4.6,4.5],[165.6,653,38.3,4.3,4.1],[166.1,660,40.3,4.1,3.9],[166.7,666.5,42.2,3.8,3.7],[167,669.6,43.4,2.4,2],[167,670.9,43.7,0,0]],
 [[154,624,37,4.9,4.6],[152.3,632,37.5,4.3,4.1],[150.6,640,38.5,3.85,3.9],[149.9,645,39.8,3.6,3.8],[149.1,651,41.3,3.4,3.25],[148.5,656,43,3.05,3],[148,659,44.6,1.9,1.95],[148,660,45,0,0]]
]
const foldProfile=[[0],[.51],[.79],[.94],[1],[.95],[.8],[.55],[0]]
const transverse=[[-1],[-.87],[-.62],[-.32],[0],[.32],[.62],[.88],[1]]
function finger(id,u,v,dorsal){
 const [x,y,z,w,h]=curve(fingers[id],v)
 const edge=curve(transverse,u)[0],f=curve(foldProfile,u)[0]
 // Turn the thumb across the palm and flatten the pad toward its tip.
 const angle=id===0 ? curve([[.94],[.98],[.81],[.83],[.96],[1.19],[1.37],[1.42]],v)[0]
                    : Math.atan([0,.36,.17,.04,-.11][id]*smooth(v/.24))
 const taper=id===0 ? 1 : 1-.16*smooth((v-.1)/.24)
 const across=w*edge*taper
 const groove=.24*bell((v-.48)/.036)+.15*bell((v-.25)/.03)
 return [x+Math.cos(angle)*across,y-Math.sin(angle)*across,z+(dorsal?-1:1)*f*(h*taper-groove)+across*(id===0 ? .28:.06)]
}
// Palm landmarks from the wrist through the thenar eminence and four
// knuckle heads. Scallop the interdigital webs on the distal edge.
const palmRows=[
 [139,168,566,21,33,6],
 [142,170,582,25,36,10],
 [145,179,592,29,39,16],
 [147,186,602,31,42,20],
 [149,188,611,33,43,22],
 [149,187,622,35,44,26],
 [149,186,630,36,42.5,29],
 [151,184,634,37,41,32]
]
function palm(u,v,dorsal){
 const [a,b,y,z,front,back]=curve(palmRows,v)
 // Fit the cross-section at the handoff to the painted forearm. Start
 // just inside its contour so the mesh does not form a cuff.
 const x0=135+(y-566)*.43
 const x1=163.1+(y-566)*.4
 const seam=smooth((v-.02)/.19)
 const x=a+(b-a)*(curve(transverse,u)[0]+1)/2
 const knuckle=bell((x-153)/3)+bell((x-164)/3)+bell((x-174)/3)+bell((x-183)/3)
 const pad=bell((x-174)/8)*bell((y-608)/10)
 const amount=curve(foldProfile,u)[0]
 const d=dorsal?back-1.3*knuckle*bell((y-625)/6):front+2.4*pad
 const wristX=x0+(x1-x0)*u
 const wristZ=dorsal?curve([[19],[6.8],[5.5],[20]],u)[0]+(y-566)*.32:
                      curve([[19],[30],[32.8],[28],[18]],u)[0]+(y-566)*.22
 return mix([wristX,y,wristZ],[x,y+(knuckle-1)*3*smooth((v-.76)/.24),z+(d-z)*amount],seam)
}
function toe(id,u,v,dorsal){
 const [base,tip,web,end,w,root,distal]=toes[id]
 const a=curve(transverse,u)[0],f=curve(foldProfile,u)[0]
 const [p,width,top,low]=curve([
  [0,1.18,root,4],[.23,1.06,root-.8,1.7],[.42,.94,distal+.5,2.5],
  [.57,.86,distal+1.2,2.6],[.68,.86,distal,1.6],[.82,.87,distal-.35,1],
  [.94,.72,distal-1.25,1.55],[.986,.4,distal*.73,2.9],[1,0,distal*.45,distal*.45]
 ],v)
 // Shared side rails keep the four smaller toes close along the shaft.
 // Let each pad round off independently near its tip.
 const z=web+(end-web)*p-a*width*(id===0?-.4:.35)
 let x=base+(tip-base)*p+w*width*a
 if(id>0){
  const rails=[38,47.85,56.9,65.1,72.4]
  const drift=.034*(z-60)
  const packed=rails[id-1]+.14+(rails[id]-rails[id-1]-.28)*(a+1)/2+drift
  const blend=smooth((z-48)/7)*(1-smooth((p-.84)/.16))
  x+=(packed-x)*blend
 }
 const side=low+(top-low)*(.43-.05*a)
 const height=side+((dorsal?top:low)-side)*f
 return [x,1092-Math.max(1,height),z]
}
export function details(){
 const coords=[],colors=[],indices=[],groups=[],parts=[]
 function patch(name,side,n,m,fn,color){
  const start=coords.length/3
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
   const u=i/n,v=j/m,k=coords.length/3
   const [x,y,z]=fn(u,v)
   coords.push(x*side*unit,(1092-y)*unit,z*unit)
   colors.push(...color(u,v).map(Math.round))
   if(i&&j)indices.push(k-m-2,k-m-1,k,k-m-2,k,k-1)
  }
  parts.push({name,start,end:coords.length/3,side,n,m})
 }
 function nail(id,side,hand,fn){
  const width=hand?[.51,.49,.51,.5,.48][id]:toes[id][7]*(id===0?1:.9)
  const root=hand?(id===0 ? .604 : .59):(id===0 ? .543 : .605)
  const tip=hand ? .778 : .814
  function surface(u,v){
   const a=2*u-1
   const round=.78+.22*smooth(v/.21)-.12*smooth((v-.8)/.2)
   const t=root+(tip-root)*v+(.043-.062*v)*a*a
   const p=fn(.5+.5*width*a*round,t)
   const rise=-.10+smooth(Math.min(1-Math.abs(a),v*2,(1-v)*2)/.14)*(.23+.36*(1-a*a)*(.8+.2*bell((v-.42)/.39)))
   p[hand?2:1]-=rise*(hand ? .64 : 1)
   return p
  }
  patch(hand?'unha da mão':'unha do pé',side,18,23,surface,(u,v)=>{
   const edge=smooth((Math.abs(2*u-1)-.74)/.26)
   const rim=Math.max(edge,1-smooth(v/.095))
   const plate=mix([222,149,140],[249,192,179],smooth(v/.82))
   const tint=mix(plate,[255,221,204],.69*bell((v-.14)/.09)*bell((u-.5)/.34))
   const highlight=.76*bell((u-.32)/.074)*bell((v-.55)/.23)
   const band=smooth((v-.8-.043*bell((u-.5)/.36))/.045)
   return mix(mix(mix(tint,[255,243,228],highlight),[255,240,222],band),[193,124,111],rim*(hand ? .45 : .73))
  })
 }
 for(const side of [1,-1]){
  let start=coords.length/3
  for(const sole of [false,true])patch(sole?'planta':'peito do pé',side,40,65,(u,v)=>instep(u,v,sole),
   (u,v)=>mix(skin,warm,sole ? .33*smooth((v-.31)/.3):.13*bell((v-.84)/.1)))
  patch('base dos dedos',side,40,4,(u,v)=>mix(instep(u,1,false),instep(u,1,true),v),()=>skin)
  for(let id=0;id<5;id++){
   for(const top of [false,true])patch('dedo do pé '+id,side,18,32,(u,v)=>toe(id,u,v,top),
    (u,v)=>mix(skin,warm,.26*v+.29*bell((v-.51)/.027)*bell((u-.5)/.37)))
   nail(id,side,false,(u,v)=>toe(id,u,v,true))
  }
  groups.push(['Pernas · pés',start,coords.length/3])
  start=coords.length/3
  for(const top of [false,true])patch('palma',side,44,48,(u,v)=>palm(u,v,top),(u,v)=>{
   const crease=top ? .10*bell((v-.86)/.037):.32*bell((v-.715+.085*u)/.017)+.19*bell((v-.58+.1*u)/.024)
   return mix(skin,warm,crease*bell((u-.5)/.36))
  })
  patch('entre os dedos',side,44,4,(u,v)=>mix(palm(u,1,false),palm(u,1,true),v),()=>skin)
  for(let id=0;id<5;id++){
   for(const top of [false,true])patch('dedo da mão '+id,side,20,42,(u,v)=>finger(id,u,v,top),
    (u,v)=>mix(skin,warm,.19*v+.38*(bell((v-.48)/.021)+.63*bell((v-.25)/.023))*bell((u-.5)/.45)))
   nail(id,side,true,(u,v)=>finger(id,u,v,true))
  }
  groups.push(['Dedo · mãos',start,coords.length/3])
 }
 return {rest:new Float32Array(coords),base:new Uint8Array(colors),indices,groups,parts}
}
export function attach(original,pigment,sizes,groups){
 const extra=details(),start=original.length/3
 const rest=new Float32Array(original.length+extra.rest.length)
 const base=new Uint8Array(rest.length),size=new Float32Array(rest.length/3)
 rest.set(original);rest.set(extra.rest,original.length)
 base.set(pigment);base.set(extra.base,pigment.length)
 size.set(sizes);size.fill(1,start)
 for(const [zone,a,b] of groups){
  if(zone.startsWith('Dedo'))size.fill(0,a,b)
  if(zone.startsWith('Braços'))for(let i=a;i<b;i++)if(rest[3*i+1]<515*unit)size[i]=0
  if(zone.startsWith('Pernas'))for(let i=a;i<b;i++){
   if(rest[3*i+1]<77*unit)size[i]=0
  }
 }
 const bones=groups.concat(extra.groups.map(([name,i,j])=>[name,start+i,start+j]))
 return {rest,base,size,bones,extra,start}
}
