// Eliana, folha 1. Coordenadas da fôrma em pixels da guia Sora.
// Z, eixo X, meia largura da sola, leito/língua, borda superior, meia gola,
// fundo. O leito desce dentro da abertura e volta a subir na língua.
const last = [
  [-35,22, 3,724,724,0,751],[-34,22, 7,714,715,0,752],
  [-31,22,12,706,707,0,753],[-28,22,14,725,705,7,753],
  [-23,22,16,727,707,11,753],[-14,22,17,729,711,13,753],
  [-6,22,17,729,712,13,753],[0,22,16.7,724,710,11,753],
  [4,22,16.6,711,706,8,753],[7,22,16.6,695,703,0,753],
  [10,22,16.7,694,703,0,753],[15,22.5,17,701,708,0,753],
  [22,23.4,18,708,715,0,753],[30,24.6,19.3,714,721,0,753],
  [38,25.9,20.3,719,724,0,753],[44,26.5,21,722,725,0,753],
  [51,26.6,21,723,726,0,753],[57,26.3,19.5,724,727,0,752.8],
  [62,25.8,16.5,725,728,0,752],[66,25.3,11.8,728,730,0,751],
  [68,25,7.4,732,733,0,750],[69,25,2.5,736,737,0,749]
]

function station(z) {
  let k=1
  while(k<last.length-1 && z>last[k][0]) k++
  const a=last[k-1],b=last[k],t=(z-a[0])/(b[0]-a[0])
  return a.map((v,i)=>v+(b[i]-v)*t)
}

const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v))
const tint=(rgb,delta)=>rgb.map(c=>Math.round(Math.max(0,Math.min(255,c+delta))))
const bell=t=>Math.exp(-t*t)

export function build(ctx) {
  const white=ctx.sample(996,1675), rubber=ctx.sample(945,1714)
  const cord=ctx.sample(365,1667), red=ctx.sample(337,1592)
  const lining=tint(red,-37), stitch=ctx.sample(358,1635)
  const xyz=[],rgb=[],indices=[]
  for(const side of [-1,1]){
    function emit(x,y,z,color){
      xyz.push(side*x,y,z)
      rgb.push(...color)
      return xyz.length/3-1
    }
    function join(a,b,c,d){
      if(side<0)indices.push(a,b,c,a,c,d)
      else indices.push(a,c,b,a,d,c)
    }
    // Shared edge indices around the shoe, including the inset red lining.
    let previous
    const sections=[]
    for(let i=1;i<last.length;i++){
      const n=Math.ceil((last[i][0]-last[i-1][0])/.85)
      for(let j=0;j<n;j++)sections.push(station(last[i-1][0]+(last[i][0]-last[i-1][0])*j/n))
    }
    sections.push(last.at(-1))
    for(const [z,x,w,h,r,hole,f] of sections){
      const bottom=f-9, eyestay=z>=10&&z<=44
      const seam=27*bell((z-45)/.65)+14*bell((z+14)/.8)
      const quarter=tint(white,-6-seam)
      const rim=z< -17 || (z>=6&&z<10) ? red : white
      const half=sign=>{
        const rail=(width,y,c)=>[x+sign*width,y,z,c]
        const edge=hole>0?hole:w*.57
        const inner=hole>0?lining:eyestay?tint(white,-25):rim
        const toe=hole>0?lining:rim
        return [
          rail(0,h,toe),
          rail(edge*.68,h+.25,inner),
          rail(edge*.93,h*.75+r*.25,inner),
          rail(edge,r-.1,eyestay?stitch:inner),
          rail(edge+(w-edge)*.23,r-.5,rim),
          rail(edge+(w-edge)*.54,r+1,rim),
          rail(.91*w,r+(bottom-r)*.22,z< -16?red:quarter),
          rail(.935*w,r+(bottom-r)*.28,z< -16?tint(red,-15):tint(quarter,-26)),
          rail(.95*w,r+(bottom-r)*.31,quarter),
          rail(.968*w,r+(bottom-r)*.73,quarter),
          rail(.95*w,bottom-.5,tint(quarter,-17)),
          rail(.985*w,bottom,tint(rubber,-41)),
          rail(w,bottom+.7,tint(white,9)),
          rail(w,bottom+1.5,tint(rubber,-10)),
          rail(w,f-1.2,rubber),
          rail(.966*w,f-.3,tint(rubber,-18)),
          rail(.88*w,f,tint(rubber,-49)),
          rail(0,f,tint(rubber,-57))
        ]
      }
      const row=[...half(1),...half(-1).slice(1,-1).reverse()].map(p=>emit(...p))
      for(let k=0;k<row.length;k++){
        const j=(k+1)%row.length
        if(previous)join(previous[k],previous[j],row[j],row[k])
        else if(k>0&&j>0)indices.push(row[0],row[side>0?k:j],row[side>0?j:k])
      }
      previous=row
    }
    for(let k=1;k<previous.length-1;k++){
      const j=k+1
      indices.push(previous[0],previous[side>0?j:k],previous[side>0?k:j])
    }

    // Flat braided ribbons on the instep. Offset their crests at crossings.
    function ribbon(from,to,width,lift){
      let prev
      const dx=to[0]-from[0],dz=to[1]-from[1],len=Math.hypot(dx,dz)
      for(let i=0;i<=18;i++){
        const t=i/18,[offset,z]=mix(from,to,t)
        const line=[-1,-.67,.58,1].map((u,k)=>{
          const depth=z+u*width*dx/len
          const [,x,w,h,r]=station(depth)
          const step=offset-u*width*dz/len
          const rise=Math.min(1,Math.abs(step)/(w*.62))
          const y=h+(r-h)*rise**5-1-4*t*(1-t)*lift
          return emit(x+step,y+(k===0 || k===3 ? .55 : 0),depth,tint(cord,[-89,5,-6,-64][k]))
        })
        if(prev)for(let j=1;j<line.length;j++)join(prev[j-1],prev[j],line[j],line[j-1])
        prev=line
      }
    }
    for(let k=0;k<5;k++){
      const z=14+k*5.5,b=10+k*.6
      ribbon([-b,z],[b,z+5],1.38,.4)
      ribbon([b,z],[-b,z+5],1.38,1.85)
    }
    ribbon([-12,42],[12,42],1.5,1)
    for(const sign of [-1,1]){
      ribbon([0,14],[sign*12,20],1.55,4)
      ribbon([sign*12,20],[sign*14,16],1.55,1)
      ribbon([sign*14,16],[0,14],1.55,2)
      ribbon([0,14],[sign*13,30],1.32,4)
    }
  }
  ctx.add('shoes','Pés',xyz,rgb,indices)
}
