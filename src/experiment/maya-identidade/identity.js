// Recover the original marks in the neutral facial chart once. Each piece
// carries its own pigment through gaze, eyelid travel and lip articulation.
export function identity(rest,base,groups,unit){
 const W=153,H=183,grid=new Float32Array(W*H*4)
 for(const [name,start,end] of groups){
  if(name!=='Rosto')continue
  for(let i=start*3;i<end*3;i+=3){
   const u=76+rest[i]/unit/.842,v=119+(971-rest[i+1]/unit)*1.184-115
   for(let x=Math.floor(u);x<=Math.ceil(u);x++)for(let y=Math.floor(v);y<=Math.ceil(v);y++){
    const p=4*(x+y*W),w=(1-Math.abs(x-u))*(1-Math.abs(y-v))
    for(let k=0;k<3;k++)grid[p+k]+=base[i+k]*w
    grid[p+3]+=w
   }
  }
 }
 function sample(x,y){
  const u=x+76,v=y-115,c=[0,0,0]
  let weight=0
  for(let a=Math.floor(u);a<=Math.ceil(u);a++)for(let b=Math.floor(v);b<=Math.ceil(v);b++){
   const p=4*(a+W*b),w=(1-Math.abs(u-a))*(1-Math.abs(v-b))
   if(!grid[p+3])continue
   for(let k=0;k<3;k++)c[k]+=grid[p+k]*w/grid[p+3]
   weight+=w
  }
  return weight?c.map(k=>k/weight):[249,219,196]
 }
 return sample
}
