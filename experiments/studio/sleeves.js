// Medidas em pixels da folha de Luna, com folga de tecido sobre os trilhos
// de corpo.py. Altura, radial, axilar, frente, costas, costura, prega.
import * as T from 'three'
const U=1.68/856, smooth=T.MathUtils.smoothstep
const tailoring=[
 [187,185,201,-7,-34,-19],[190,175,205,-1,-44,-22],
 [197,165,207,6,-54,-22],[211,157,206,9,-61,-26],
 [227,154,202,4,-64,-27],[238,154,198,-5,-65,-28],
 [254,152,195,-13,-67,-38],[271,151,194,-22,-69,-45],
 [295,148,190,-30,-74,-52],[307,147,186,-35,-78,-56,1],
 [316,147,184,-38,-79,-57,-1],[322,142,182,-40,-83,-60,1],
 [329,140,181,-40,-85,-61,-1],[335,136,180,-42,-88,-65,1],
 [342,133,179,-43,-91,-67,-1],[352,131,175,-46,-94,-71,1],
 [368,126,169,-51,-96,-74],[391,120,160,-60,-100,-81],
 [407,115,153,-69,-105,-86,1],[414,114,148,-72,-104,-88,-1],
 [419,109,147,-72,-108,-89,1],[421,111,143,-75,-105,-90],
 [422,112,142,-76,-104,-90],[425,111,141,-77,-105,-91],
 [428,110,140,-78,-106,-92],[438,106,136,-82,-110,-96],
 [441,105,135,-83,-111,-97],[444,104,134,-84,-112,-98],
 [447,103,133,-85,-113,-99],[448,105,131,-87,-111,-99],
 [442,108,130,-87,-108,-97]
]
// Margens dianteira e traseira ligadas à costura radial. Os recortes
// estreitos no topo definem o vivo dourado e a faixa esportiva.
const pattern=[[1,0],[.945,.44],[.77,.87],[.45,1],[.24,.89],[.12,.69],
 [.101,.64],[.075,.54],[.032,.34],[.01,.19],[0,.04],[.005,-.13],
 [.026,-.29],[.045,-.44],[.067,-.54],[.16,-.84],[.42,-1],
 [.66,-.95],[.89,-.64],[.982,-.31]]
const N=pattern.length
const ink={shade:0x123349,main:0x216478,light:0x39899a,cream:0xffebc2,gold:0xf5af49}
function tone(row,j){
 if(row>=21){
   if(row===23||row===26)return ink.gold
   if(row===24||row===25)return j%2?0x154458:0x1b5365
   return ink.shade
 }
 if(j===5||j===13)return ink.gold
 if(j>=8&&j<12)return ink.cream
 if(j===7||j===12||j<2||j>16)return ink.shade
 if(tailoring[row][6]===-1)return j===3?ink.main:ink.shade
 return j===3||j===4||j===6?ink.light:ink.main
}
export function createSleeves(rig){
 const object=new T.Group(), drivers=[]
 const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
 for(const arm of [3,6]){
   const side=arm===3?-1:1,geom=new T.BufferGeometry(), indices=[], colors=[]
   const patterns=tailoring.map(([y,l,r,f,b,m,crease=0],row)=>pattern.map(([u,v],j)=>{
     const x=l+(r-l)*u, z=m+(v>0?f-m:b-m)*Math.abs(v)
     const slope=crease*(v*3+side*(u-.5)*1.5)
     const h=y+slope+(1-smooth(y,190,241))*(u-.4)*7
     const rib=row>=23&&row<=27&&j%2===0?.77:0
     const p=new T.Vector3(side*(249-x+rib*(.48-u)),890-h,z+rib*v).multiplyScalar(U)
     const fold=new T.Vector3(side*(.48-u),0,v).multiplyScalar(U*crease)
     return {p,fold,h}
   }))
   function tri(a,b,c,col){
     indices.push(a,b,c)
     const rgb=new T.Color(col)
     for(let k=0;k<3;k++)colors.push(rgb.r,rgb.g,rgb.b)
   }
   for(let r=0;r<tailoring.length-1;r++){
     for(let j=0;j<N;j++){
       const a=r*N+j,b=r*N+(j+1)%N,col=tone(r,j)
       tri(a,b,b+N,col);tri(a,b+N,a+N,col)
     }
   }
   const last=(tailoring.length-1)*N
   for(let j=1;j<N-1;j++){
     tri(0,j+1,j,ink.light)
     tri(last,last+j,last+j+1,ink.shade)
   }
   const attr=new T.BufferAttribute(new Float32Array(indices.length*3),3).setUsage(T.DynamicDrawUsage)
   geom.setAttribute('position',attr)
   geom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
   const mesh=new T.Mesh(geom,material)
   mesh.frustumCulled=false
   mesh.name=arm===3?'Manga direita':'Manga esquerda'
   object.add(mesh)
   const {matrices:M,pivots:P,hierarchy}=rig
   const clav=hierarchy[arm],twist=hierarchy[arm+2]
   const coords=patterns.flat(),world=coords.map(()=>new T.Vector3())
   const q=new T.Quaternion(),target=new T.Quaternion(),anchor=new T.Vector3()
   drivers.push(()=>{
     const upper=q.setFromRotationMatrix(M[arm])
     const lower=target.setFromRotationMatrix(M[arm+1])
     const bend=Math.min(1,upper.angleTo(lower)/1.7)
     const elbow=P[arm+1].clone().applyMatrix4(M[arm+1])
     for(let i=0;i<coords.length;i++){
       const {p,h,fold}=coords[i], w=world[i]
       w.copy(p).addScaledVector(fold,.93+2.8*bend)
       if(h<269){
         anchor.copy(w).applyMatrix4(M[clav])
         w.applyMatrix4(M[arm]).lerp(anchor,1-smooth(h,190,265))
       }else if(h<357){
         // Interpolação em torno do cotovelo mantém o volume sob flexão.
         q.setFromRotationMatrix(M[arm]).slerp(target,smooth(h,301,355))
         w.sub(P[arm+1]).applyQuaternion(q).add(elbow)
       }else{
         const from=h<374?arm+1:twist-1,to=h<374?twist-1:twist
         const u=h<374?smooth(h,357,374):smooth(h,374,423)
         q.setFromRotationMatrix(M[from]).slerp(target.setFromRotationMatrix(M[to]),u)
         w.sub(P[arm+1]).applyQuaternion(q).add(elbow)
       }
     }
     for(let i=0;i<indices.length;i++)world[indices[i]].toArray(attr.array,i*3)
     attr.needsUpdate=true
   })
 }
 function update(path){for(const drive of drivers)drive()}
 update()
 return {object,update}
}
