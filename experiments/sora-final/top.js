// Regata da terceira figura, centro x=1109,5. Unidades da guia de repouso.
// A malha percorre esterno, cava e coluna. Cada alça compartilha as duas
// bordas de encaixe com o restante da peça.
const mix=(a,b,u)=>a+(b-a)*u
const clamp=t=>Math.max(0,Math.min(1,t))
const smooth=t=>clamp(t)**2*(3-2*clamp(t))
const bell=x=>Math.exp(-x*x)
const n=128,rows=100
const neck=24,outer=36,side=74
const under=92,back=104

function edge(i){
  if(i<=neck){
    const u=i/neck
    return [.18*u,201-11*(.34*u*u+.66*u**4)]
  }
  if(i<=outer)return [mix(.18,.296,(i-neck)/12),190]
  if(i<=side){
    const u=(i-outer)/(side-outer)
    return [mix(.296,4/7,u),190+39*(1-(1-u)**3)]
  }
  if(i<=under){
    const u=(under-i)/(under-side)
    return [mix(.742,4/7,u),190+39*(1-(1-u)**2)]
  }
  if(i<=back)return [mix(.742,.82,(i-under)/12),190]
  const u=(n-i)/(n-back)
  return [1-.18*u,194-4*u*u]
}

export function build(ctx){
  const xyz=[],rgb=[],indices=[],centers=[[],[]]
  const vertex=(x,y,z,c)=>{
    xyz.push(x,y,z)
    rgb.push(...c.map(v=>Math.round(clamp(v/255)*255)))
    return xyz.length/3-1
  }
  function quad(a,b,c,d,sign){
    if(sign>0)indices.push(a,b,c,a,c,d)
    else indices.push(a,c,b,a,d,c)
  }
  function pigment(x,y,front,t,edge,hem){
    const pixel=ctx.sample(Math.round(1109.5+x),Math.round(y))
    const contrast=smooth((pixel[2]-pixel[0]-39)/32)*smooth((pixel[2]-82)/32)
    const lateral=smooth((t-.285)/.25)*(1-smooth((t-.59)/.34))
    const shadow=bell((y-252)/9)*front
    const shade=1-.23*lateral-.14*bell((t-.57)/.008)-.20*bell((hem-4.1)/.75)
      -.27*bell(edge/.78)-.10*bell((edge-2.4)/.46)-.19*bell(hem/.93)
      -.12*bell((y-279+Math.abs(x)*.15)/1.24)*lateral
    return [53,86,167].map((v,j)=>mix(v*(1-.28*shadow),pixel[j],front*contrast)*shade)
  }

  for(const sign of [1,-1]){
    let prior,first
    for(let j=0;j<=rows;j++){
      const row=[]
      for(let i=0;i<=n;i++){
        const [t,start]=edge(i)
        const center=i===0?centers[0]:i===n?centers[1]:null
        let id=center?.[j]
        if(id===undefined){
          const flank=bell((t-.555)/.29)
          const end=291-4.8*flank
          const y=mix(start,end,j/rows)
          const rim=i>=neck&&i<=outer?Math.min(i-neck,outer-i):
            i>=under&&i<=back?Math.min(i-under,back-i):y-start
          const hem=end-y
          const rail=ctx.section('torso',y)
          // A fibra tensionada cobre o sulco frontal do busto.
          const bridge=smooth((y-202)/21)*(1-smooth((y-244)/17))
          const path=rail.map(([x,z],k)=>[x,k===0?mix(z,Math.max(z,rail[1][1]-1),bridge):z])
          const [x,z]=ctx.curve(path,t)
          const ease=2.1+.38*bell((rim-1.4)/1.28)+.52*bell((hem-2)/1.52)
            +.72*bell((y-277+.12*x)/2.1)*flank+.43*bell((t-.57)/.014)
          const a=x/rail[4][0]
          const front=1-smooth((t-.385)/.17)
          const xx=sign*(x+ease*a)
          const zz=z+ease*(1-2*smooth((t-.32)/.45))-1.5*smooth((t-.58)/.082)*(1-smooth((y-190)/18))
          id=vertex(xx,y,zz,pigment(sign*x*.97,y,front,t,rim,hem))
          if(center)center[j]=id
        }
        row.push(id)
        if(i&&prior)quad(prior[i-1],prior[i],id,row[i-1],sign)
      }
      if(j===0)first=row
      prior=row
    }

    // Pontes ajustadas às clavículas e escápulas.
    prior=first.slice(neck,outer+1)
    const shoulderSteps=44
    for(let j=1;j<=shoulderSteps;j++){
      const row=[]
      for(let i=0;i<=outer-neck;i++){
        const a=first[neck+i],b=first[back-i]
        let id=b
        if(j!==shoulderSteps){
          const u=i/(outer-neck),v=j/shoulderSteps
          const f=v*2-1
          const lift=1-Math.abs(f)**2.85
          const x=mix(xyz[3*a],xyz[3*b],v)
          const y=190-(18.2-4*u)*lift
          const z=mix(xyz[3*a+2],xyz[3*b+2],v)-1.5*v-1.3*Math.sin(v*Math.PI)
          const rim=Math.min(i,outer-neck-i)
          const c=pigment(sign*(25+7*u),178+12*f*f,1-smooth(v),.2,rim,60)
          id=vertex(x,y,z,c)
        }
        row.push(id)
        if(i)quad(prior[i-1],prior[i],id,row[i-1],-sign)
      }
      prior=row
    }
  }
  ctx.add('top','Tronco',xyz,rgb,indices)
}
