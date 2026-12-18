// Cinemática inversa em metros. Cada matriz leva a junta de repouso ao alvo global.
function golpe(t){
 const V=(...v)=>new T.Vector3(...v),Q=()=>new T.Quaternion()
 const euler=(...a)=>Q().setFromEuler(new T.Euler(...a))
 const P=pivots,M=matrices
 function place(i,at,q){
   M[i].makeRotationFromQuaternion(q).setPosition(at.clone().sub(P[i].clone().applyQuaternion(q)))
 }
 const point=i=>P[i].clone().applyMatrix4(M[parents[i]])
 function chain(i,target,pole,endRotation){
   const base=point(i),d=target.clone().sub(base)
   const a=P[i].distanceTo(P[i+1]),b=P[i+1].distanceTo(P[i+2])
   const L=T.MathUtils.clamp(d.length(),Math.abs(a-b)+.001,a+b-.001)
   d.normalize()
   const along=(L*L+a*a-b*b)/(2*L)
   const mid=base.clone().addScaledVector(d,along).addScaledVector(
     pole.addScaledVector(d,-pole.dot(d)).normalize(),Math.sqrt(Math.max(0,a*a-along*along)))
   const end=base.clone().addScaledVector(d,L)
   function aim(j,start,finish){
     const rest=P[j+1].clone().sub(P[j]).normalize(),goal=finish.clone().sub(start).normalize()
     place(j,start,Q().setFromUnitVectors(rest,goal))
   }
   aim(i,base,mid);aim(i+1,mid,end);place(i+2,end,endRotation)
 }
 const ramp=(a,b)=>T.MathUtils.smoothstep(t,a,b)
 const reach=ramp(.17,.40)*(1-ramp(.4,.70))
 const load=ramp(0,.16)*(1-ramp(.16,.34))
 const body=ramp(.11,.39)*(1-ramp(.41,.78))
 const lag=ramp(.22,.49)*(1-ramp(.49,.87))
 const root=P[0].clone().add(V(.018*body,-.065-.024*load+.012*body,-.056+.062*body-.03*load))
 place(0,root,euler(0,-.18+.45*body,0))
 place(1,point(1),euler(.09+.09*body,-.31+.79*body-.12*load,0))
 place(2,point(2),euler(.12,-.06+.09*body,0))
 M[15].copy(M[2])
 place(16,point(16),euler(.12+.28*(lag-body),0,.14*(lag-body)))
 chain(9,V(-.169,P[11].y,-.297),V(-.12,0,1),euler(0,-.37,0))
 chain(12,V(.153,P[14].y,.035),V(.1,0,1),euler(0,.09,0))
 chain(6,V(.126,1.314,.117+.035*body),V(.33,-1,-.25),euler(-2.72,.3,.1))
 const z=.58+Number($('force').value)/1000-knuckle
 chain(3,V(-.16,1.31,.079-.04*load).lerp(V(-.12,1.29,z),reach),
       V(-.4,-1,-.2),euler(-2.69+(2.69-Math.PI/2)*reach,-.15*(1-reach),0))
 const front=point(5).z+knuckle
 const depth=Math.max(0,front-.58)
 const delay=+$('delay').value/100
 if(!rigid)bag.update(t,depth,delay*Number($('force').value)/65)
 return depth
}
