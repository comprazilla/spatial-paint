import * as T from 'three'
import {unit,smooth} from '../maya-pigment-rig/rig.js'
export const period=1.32, stride=.88
const tau=2*Math.PI
const hipZ=-4*unit,hipY=(1092-578)*unit
const thigh=Math.hypot(226,2)*unit,shin=Math.hypot(224,13)*unit
const femurRest=Math.atan2(-2,226),tibiaRest=Math.atan2(13,224)
const footY=64*unit,footZ=-15*unit
export const seat={height:.400,z:-.464,depth:.365,width:.53}
const neutral=()=>({drop:0,back:0,lean:0,travel:0,reach:0,swing:0,feet:[[0,0,0],[0,0,0]],sit:0})
export function sample(action,time,{toe=90}={}){
 const s=neutral()
 if(action==='walk'){
  const phase=time/period
  s.travel=phase*stride
  s.drop=.008+.037*(.5+.5*Math.cos(2*tau*phase))
  s.lean=.055
  s.swing=.28*Math.cos(tau*phase)
  for(let i=0;i<2;i++){
   const p=(phase+i*.5)%1,stance=.57,half=stance*stride/2
   // Roll onto the toe before lift-off. Keep the toe pivot fixed in
   // world space until the foot starts to swing.
   const roll=.25*smooth((p-.43)/.14)*(1-smooth((p-stance)/.23))
   const ankleY=62*unit*(Math.cos(roll)-1)+toe*unit*Math.sin(roll)
   const ankleZ=62*unit*Math.sin(roll)+toe*unit*(1-Math.cos(roll))
   if(p<=stance)s.feet[i]=[half-p*stride+ankleZ,ankleY,roll]
   else{
    const t=(p-stance)/(1-stance)
    // Match the stance velocity at lift-off and landing.
    s.feet[i]=[-half+stride*(smooth(t)-t*(1-stance))+ankleZ,.063*Math.sin(Math.PI*t)**2+ankleY,roll]
   }
  }
 }else if(action==='sit'){
  const p=Math.min(1,Math.max(0,time/2)),a=smooth(p)
  s.sit=a
  // Lower before moving the hips all the way back so the chain stays reachable.
  s.drop=.394*a
  s.back=.396*a
  s.lean=.43*Math.sin(Math.PI*a)+.075*a
  s.reach=.52*Math.sin(Math.PI*a)+.238*a
 }
 return s
}
function solve(down,forward){
 const reach=Math.hypot(down,forward)
 const along=Math.atan2(-forward,down)
 const offset=Math.acos(T.MathUtils.clamp((thigh*thigh+reach*reach-shin*shin)/(2*thigh*reach),-1,1))
 const upper=along-offset
 const lower=Math.atan2(-forward-thigh*Math.sin(upper),down-thigh*Math.cos(upper))
 return [upper-femurRest,lower-tibiaRest]
}
const mayaArm={
 shoulder:[76,326,-5],elbow:[108,457,-4],wrist:[155,582,24],
 axis:[.37,.12],rollCenter:[39,17],inward:.16,reach:0,flex:.74,twist:.45,hand:.34
}
export function createMotion(rest,groups,armGuide=mayaArm){
 const {shoulder,elbow:elbowRest,wrist:wristRest}=armGuide
 const bones=[],origin=[]
 function add(name,parent,x,y,z){
  const b=new T.Bone(),pos=new T.Vector3(x,1092-y,z).multiplyScalar(unit)
  b.name=name;b.position.copy(pos)
  if(parent>=0){bones[parent].add(b);b.position.sub(origin[parent])}
  origin.push(pos);bones.push(b)
 }
 add('Pelve',-1,0,578,-4)
 add('Tronco',0,0,514,-2)
 add('Pescoço',1,0,282,0)
 add('Cabeça',2,0,252,2)
 for(const side of [1,-1]){
  add('Ombro'+side,1,shoulder[0]*side,shoulder[1],shoulder[2])
  add('Cotovelo'+side,bones.length-1,elbowRest[0]*side,elbowRest[1],elbowRest[2])
  add('Pulso'+side,bones.length-1,wristRest[0]*side,wristRest[1],wristRest[2])
 }
 for(const side of [1,-1]){
  add('Quadril'+side,0,49*side,578,-4)
  add('Joelho'+side,bones.length-1,40.5*side,804,-2)
  add('Tornozelo'+side,bones.length-1,42*side,1028,-15)
 }
 bones[0].updateMatrixWorld(true)
 const skeleton=new T.Skeleton(bones)
 const count=rest.length/3,from=new Uint8Array(count),to=new Uint8Array(count),weight=new Float32Array(count)
 function link(i,a,b=a,w=0){
  from[i]=w===1?b:a;to[i]=w===0?a:b;weight[i]=w
 }
 for(const [zone,start,end] of groups){
  const arm=zone.startsWith('Braços')||zone.startsWith('Dedo')
  const head=['Rosto','Crânio','Orelhas'].includes(zone)
  for(let i=start;i<end;i++){
   const x=rest[3*i]/unit,y=1092-rest[3*i+1]/unit
   if(head)link(i,3)
   else if(arm){
    const j=x>0?4:7
    if(y<shoulder[1]+30)link(i,1,j,smooth((y-shoulder[1]+26)/53))
    else if(y<elbowRest[1]+27)link(i,j,j+1,smooth((y-elbowRest[1]+23)/46))
    else {
     const along=((y-wristRest[1])+.376*(Math.abs(x)-wristRest[0])+.224*(rest[i*3+2]/unit-wristRest[2]))/1.19
     link(i,j+1,j+2,smooth((along+98)/98))
    }
   }else if(y<305)link(i,1,2,smooth((305-y)/42))
   else if(y<550)link(i,1,0,smooth((y-485)/65))
   else{
    const j=x>0?10:13
    if(y<761){
     const inner=smooth((21-Math.abs(x))/19)
     link(i,0,j,smooth((y-550-inner*38)/95))
    }else if(y<950)link(i,j,j+1,smooth((y-761)/83))
    else link(i,j+1,j+2,smooth((y-998)/54))
   }
  }
 }
 // Only pelvis and thigh deposits can compress against the seat.
 const forearm=[]
 for(const [name,start,end] of groups){
  if(!name.startsWith('Braços'))continue
  for(let i=start*3;i<end*3;i+=3){
   const y=1092-rest[i+1]/unit
   if(y>elbowRest[1]+13&&y<wristRest[1]-2)forearm.push(i)
  }
 }
 // Rolling the painted dorsal ridge into profile exposes a sharp point.
 // Soften its excess width in the moving elbow-to-wrist frame only.
 const elbow=new T.Vector3(),long=new T.Vector3(),lateral=new T.Vector3(),vertical=new T.Vector3()
 function rollCorrection(out,s){
  for(const side of [1,-1]){
   const j=side===1?5:8
   elbow.setFromMatrixPosition(bones[j].matrixWorld)
   long.setFromMatrixPosition(bones[j+1].matrixWorld).sub(elbow).normalize()
   lateral.set(side*long.z,0,-side*long.x).normalize()
   vertical.crossVectors(long,lateral).multiplyScalar(side)
   for(const i of forearm){
    if(rest[i]*side<=0)continue
    const x=out[i]-elbow.x,y=out[i+1]-elbow.y,z=out[i+2]-elbow.z
    const u=x*long.x+y*long.y+z*long.z
    const w=x*lateral.x+y*lateral.y+z*lateral.z
    const v=x*vertical.x+y*vertical.y+z*vertical.z
    const pressure=smooth((s-.2)/.8)*smooth((u-.050)/.049)*smooth((.188-u)/.054)
    const taper=.036-.107*(u-.056)
    const excess=Math.max(0,w-taper+.008)
    const dw=pressure*excess*excess/(excess+.008)
    const dv=pressure*(.003-v*.055)
    out[i]+=dv*vertical.x-dw*lateral.x
    out[i+1]+=dv*vertical.y
    out[i+2]+=dv*vertical.z-dw*lateral.z
   }
  }
 }
 const contact=[]
 for(const [name,start,end] of groups){
  if(!['Tronco','Costas','Flancos'].includes(name)&&!name.startsWith('Pernas'))continue
  for(let i=start*3;i<end*3;i+=3){
   const y=1092-rest[i+1]/unit
   if(y>520&&y<724)contact.push(i)
  }
 }
 function support(out,amount){
  // Distribute pressure around each ischial region. The lower surface
  // flattens first, then blends back into the undeformed lateral contour.
  for(const i of contact){
   const x=Math.abs(out[i]),h=out[i+1]-seat.height,z=out[i+2]
   if(h>.156||z>-.24)continue
   const side=smooth((x-.097)/.066)
   const rear=smooth((-z-.387)/.093)
   const inner=smooth((.067-x)/.065)
   const front=smooth((z+.338)/.085)
   const w=amount*smooth((.120-h)/.080)*smooth((.173-x)/.028)*smooth((-.243-z)/.055)
   const gap=h-.022-.012*rear+.038*side-.001*inner+.022*front
   // Smooth the contact transition over 8 mm to avoid a crease at the edge.
   const y=gap<-.008?0:gap>.008?gap:(gap+.008)**2/.032
   out[i+1]+=w*(y-h)
   // Round the lateral ridge where the front and back strokes meet.
   // The seated width blends back into the standing contour above the hip.
   const roll=smooth((h-.022)/.056)*smooth((.156-h)/.068)
   out[i]-=Math.sign(out[i])*.014*amount*roll*smooth((x-.133)/.045)*smooth((-.20-z)/.09)
  }
 }
 const matrices=bones.map(()=>new T.Matrix4()),transforms=matrices.map(m=>m.elements)
 // Spread forearm pronation over the length of the forearm. Blending
 // opposite rotation matrices directly would collapse the wrist.
 const twist=Array.from({length:2},()=>Array.from({length:129},()=>new T.Matrix4()))
 const q=new T.Quaternion(),unitScale=new T.Vector3(1,1,1)
 const axis=[1,-1].map(side=>new T.Vector3(armGuide.axis[0]*side,-1,armGuide.axis[1]).normalize())
 const wristAngle=new T.Quaternion(),back=new T.Matrix4()
 const localCenter=new T.Vector3(),rotatedCenter=new T.Vector3(),shift=new T.Vector3()

 function pose(state,local,out,s=neutral()){
  bones[0].position.copy(origin[0])
  bones[0].position.y-=s.drop
  bones[0].position.z+=s.travel-s.back
  bones[1].rotation.x=s.lean
  bones[2].rotation.set(-s.lean*.5,state.head*.32,0)
  bones[3].rotation.y=state.head*.68
  for(let i=0;i<2;i++){
   const side=i?-1:1,j=4+3*i,k=10+3*i
   bones[j].rotation.set(s.swing*side-s.reach-armGuide.reach*s.sit+s.lean*.32,-side*.09*s.sit,side*(state.raise-armGuide.inward*s.sit),"YXZ")
   bones[j+1].rotation.set(-state.bend-.24*Math.abs(s.swing)-armGuide.flex*s.sit,-side*armGuide.twist*s.sit,0,"YXZ")
   bones[j+2].rotation.set(-armGuide.hand*s.sit,0,side*state.bend*.16)
   if(s.sit)bones[j+2].rotateOnAxis(axis[i],side*3.1*s.sit)
   const [dz,lift,pitch]=s.feet[i]
   const [upper,lower]=solve(hipY-s.drop-footY-lift,footZ+dz-hipZ+s.back)
   bones[k].rotation.x=upper
   bones[k+1].rotation.x=lower-upper
   bones[k+2].rotation.x=pitch-lower
  }
  bones[0].updateMatrixWorld(true)
  for(let i=0;i<bones.length;i++)matrices[i].multiplyMatrices(bones[i].matrixWorld,skeleton.boneInverses[i])
  if(s.sit)for(const [side,wrist] of [[0,6],[1,9]]){
   const sign=side?-1:1,center=origin[wrist]
   back.makeTranslation(-center.x,-center.y,-center.z)
   for(let k=0;k<=128;k++){
    const t=k/128
    // Rotate around the forearm axis first. Flexion belongs to the
    // carpal joint and must not bend the middle of the forearm.
    q.setFromAxisAngle(axis[side],sign*3.1*s.sit*t)
    const flex=smooth((t-.58)/.42)
    wristAngle.setFromEuler(new T.Euler(-armGuide.hand*s.sit*flex,0,sign*state.bend*.16*flex))
    q.premultiply(wristAngle)
    const m=twist[side][k].compose(center,q,unitScale).multiply(back)
    // Preserve the centre of each section while it rolls. The painted
    // forearm curves outwards instead of following the bone exactly.
    const v=.5-Math.sin(Math.asin(1-2*t)/3)
    localCenter.set(sign*(wristRest[0]-armGuide.rollCenter[0]*(1-v)),1092-wristRest[1]+98*(1-v),wristRest[2]-(1-v)*armGuide.rollCenter[1]-2*Math.sin(Math.PI*v)).multiplyScalar(unit)
    rotatedCenter.copy(localCenter).applyMatrix4(m)
    shift.copy(localCenter).sub(rotatedCenter)
    m.elements[12]+=shift.x;m.elements[13]+=shift.y;m.elements[14]+=shift.z
    m.premultiply(matrices[wrist-1])
   }
  }
  for(let i=0,j=0;i<count;i++,j+=3){
   let a=transforms[from[i]],b=transforms[to[i]]
   const w=weight[i]
   if(s.sit&&a!==b&&(to[i]===6||to[i]===9)){
    a=b=twist[to[i]===6?0:1][Math.round(w*128)].elements
   }
   const x=local[j],y=local[j+1],z=local[j+2]
   for(let k=0;k<3;k++){
    const v=x*a[k]+y*a[k+4]+z*a[k+8]+a[k+12]
    out[j+k]=a===b?v:v+w*(x*b[k]+y*b[k+4]+z*b[k+8]+b[k+12]-v)
   }
  }
  if(s.sit>.2)rollCorrection(out,s.sit)
  if(s.sit>.75)support(out,smooth((s.sit-.75)/.25))
 }
 return {bones,skeleton,pose,head:matrices[3],skin:{from,to,weight}}
}
