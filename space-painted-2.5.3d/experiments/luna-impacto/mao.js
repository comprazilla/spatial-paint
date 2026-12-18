// Fechar uma vez em repouso, inclusive para o Blender. Mesmas falanges de extremos.glsl.
function fechar(i,tag){
 const v=new T.Vector3().fromArray(xyz,3*i).divideScalar(unit)
 let x=249-Math.abs(v.x),y=890-v.y,z=v.z
 const smooth=T.MathUtils.smoothstep
 function bend(a,b,u,w,r){
   const c=Math.cos(r),s=Math.sin(r)
   return [u+c*(a-u)-s*(b-w),w+s*(a-u)+c*(b-w)]
 }
 if(tag===41){
   ;[x,y]=bend(x,y,91,466,-.74*smooth(y,457,470))
   ;[x,y]=bend(x,y,105,455,-.67*smooth(y,452,464))
   z+=15*smooth(y,452,475)
 }else{
   const [base,mid,tip,spread]=[[483,496,505,.50],[485,501,514,.295],[485,501,513,.13],[484,496,505,-.024]][tag-42]
   const orig=y
   x+=spread*Math.max(0,y-base)
   for(const [pivot,d,r] of [[tip,mid===496?-100:-102,.68],[mid,mid===496?-100:-101,1.26],[base,-99,1.1]]){
     ;[y,z]=bend(y,z,pivot,d,(r+.20)*smooth(orig,pivot-4,pivot+5))
   }
 }
 xyz.set([(249-x)*Math.sign(v.x)*unit,(890-y)*unit,z*unit],3*i)
}
let knuckle=0
for(let i=0;i<n;i++){
 if(tags[i]>=41&&tags[i]<=45)fechar(i,tags[i])
 if(ids[i]===5)knuckle=Math.max(knuckle,pivots[5].y-xyz[3*i+1])
}
