// Peças no espaço da guia corporal. A cor do tecido pertence aos vértices
// da peça. Nenhum ponto do corpo é editado ao vestir ou trocar o conjunto.
const clamp = x=>Math.min(1,Math.max(0,x))
const mix = (a,b,t)=>a+(b-a)*t
function smooth(t){t=clamp(t);return t*t*(3-2*t)}
const ridge = x=>Math.exp(-x*x)

function fabric(ctx) {
  return (x,y,s,z,shade,base)=>{
    const front=ctx.sample(Math.round(x),Math.round(y))
    // Na lateral o braço esconde parte da costura. Descarte pigmento de pele.
    const side=ctx.sample(Math.round(997+z*1.97),Math.round(y))
    const clean = c=> smooth((42-c[0]+c[2])/17)*smooth((29-c[0]+c[1])/12)*smooth((c[2]-116)/56)*smooth((255-c[2])/6)
    const frontWeight=smooth((z+3)/26),sideWeight=smooth((s-.73)/.23)
    return base.map((v,i)=>{
      const face = mix(v,front[i],clean(front))
      const profile = mix(v-8,side[i],.58*clean(side))
      const c = mix(mix(v,face,frontWeight),profile,sideWeight)
      return Math.round(Math.min(255,Math.max(0,c+shade)))
    })
  }
}

// Os dois painéis compartilham os vértices centrais. Na entreperna, a
// última linha contínua bifurca em duas aberturas com costura interna.
function panels(ctx,slot,zone,n,rows,point) {
  const xyz=[],rgb=[],tri=[],edges=new Map()
  for(const sign of [1,-1]){
    let prior
    for(const v of rows){
      const row=[]
      for(let i=0;i<=n;i++){
        const [x,y,z,c]=point(i/n,v,sign)
        let key
        if(i===0||i===n)key=[x,y,z].map(a=>Math.round(a*1e5)).join()
        let k=key?edges.get(key):undefined
        if(k===undefined){
          k=xyz.length/3
          xyz.push(x,y,z);rgb.push(...c)
          if(key)edges.set(key,k)
        }
        row.push(k)
        if(prior&&i){
          const a=prior[i-1],b=prior[i],d=row[i-1]
          if(sign>0)tri.push(a,b,k,a,k,d)
          else tri.push(a,k,b,a,d,k)
        }
      }
      prior=row
    }
  }
  ctx.add(slot,zone,xyz,rgb,tri)
}

function blouse(ctx,ink){
  const rows=Array.from({length:123},(_,i)=>i/122)
  panels(ctx,'top','Tronco',112,rows,(t,v,sign)=>{
    const side=smooth(t/.56)*(1-smooth((t-.56)/.44))
    const upper=210+16*smooth((t-.21)/.55)
    const lower=343-5*side
    const y=mix(upper,lower,v)
    const pts=ctx.section('torso',y)
    // O tecido transpõe a depressão central do busto.
    const bridge=smooth((y-210)/19)*(1-smooth((y-244)/18))
    const rails=pts.map(([x,z],j)=>[x,j===0?mix(z,Math.max(z,pts[1][1]-.9),bridge):z])
    const [x,z]=ctx.curve(rails,t)
    const a=x/Math.max(...pts.map(p=>p[0]))
    const u=y-upper,b=lower-y
    const edge=ridge((u-2)/1.75)+ridge((b-3)/2.5)
    const wrinkle=ridge((y-293-(1-a)*17)/2.8)*smooth((a-.32)/.53)
    const seam=ridge((t-.559)*155)
    const cuff=smooth((y-307)/26)
    const ease=2.9+edge*.85+wrinkle*1.3+seam*.44+cuff*3.3
    const xx=x+ease*a
    const zz=z+ease*(1-2*smooth((t-.31)/.45))
    const refY=mix(515+18*a**5,798-15*a*a,v)
    const refW= mix(102,89,smooth((y-243)/45))+32*smooth((y-290)/52)
    const shade= -4*side-12*ridge((u-3.25)/.53)-15*ridge((b-5.4)/.63)
      -16*seam+3*edge-9*wrinkle-16*(ridge(u/.74)+ridge(b/.88))
    return [sign*xx,y,zz,ink(407+sign*a*refW,refY,side,z,shade,[235,231,227])]
  })
}

// Cós, gancho e barra dobrada. Marcos anatômicos
// para a vista central, o bolso, o quadril e as costas.
const shortRails=[
 [328,[[0,48],[12,47],[29,42],[46,30],[52,18],[54,4],[50,-12],[43,-20],[30,-26],[14,-27],[0,-26]]],
 [344,[[0,50],[12,49],[29,45],[47,34],[56,20],[59,1],[55,-20],[45,-31],[30,-37],[14,-37],[0,-35]]],
 [365,[[0,46],[12,46],[30,44],[50,36],[60,23],[64,-1],[60,-26],[48,-39],[31,-46],[14,-46],[0,-43]]],
 [380,[[0,40],[11,42],[31,42],[49,36],[61,22],[66,-1],[60,-28],[50,-40],[30,-47],[12,-45],[0,-39]]],
 [388,[[0,27],[9,35],[30,42],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-46],[9,-38],[0,-24]]],
 [391,[[0,0],[7,29],[30,41],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-46],[7,-33],[0,0]]],
 [396,[[2,0],[10,30],[30,41],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-45],[10,-32],[2,0]]],
 [416,[[3,0],[11,31],[31,40],[50,34],[62,21],[66,-1],[60,-27],[50,-36],[30,-41],[11,-30],[3,0]]],
]

function shorts(ctx,ink){
  const rows=Array.from({length:89},(_,i)=>328+i)
  panels(ctx,'shorts','Pernas',128,rows,(t,v,sign)=>{
    const j=Math.max(1,shortRails.findIndex(([y])=>y>=v))
    const [y0,r0]=shortRails[j-1], [y1,r1]=shortRails[j]
    const k=(v-y0)/(y1-y0)
    const rails=r0.map((p,i)=>p.map((c,d)=>mix(c,r1[i][d],k)))
    const [x,z]=ctx.curve(rails,t)
    const a=x/rails[5][0]
    const y=v-3*a*a*smooth((v-387)/22)
    const dir=1-2*smooth((t-.30)/.40)
    const back=1-smooth((z+31)/24)
    const outer=smooth((x-30)/31)
    const lip=smooth((v-402)/2)
    const waist=1-smooth((v-337)/2)
    const fold=ridge((v-390+.29*x)/2)*ridge((x-16)/16)
    const seam=ridge((t-.5)*182)
    const fly=ridge((x-2)/.7)*smooth((z-24)/9)*(1-smooth((v-370)/7))
    const pocketDist=Math.max(Math.abs(x-31)-15,Math.max(346-v,v-376+.38*Math.abs(x-31)))
    const pocket=back*smooth((1-pocketDist)/2)
    const ease=2.2+lip*1.8+waist*.85+fold+seam*.55+fly*.46+pocket*.8
    const xx=x+outer*ease+Math.min(x,32)*.02
    const zz=z+ease*dir*smooth(Math.abs(z)/16)
    const refY= v<391 ? mix(784,914-4*a,(v-328)/63):mix(914-4*a,960-10*a,(v-391)/25)
    const refW=120+26*smooth((v-328)/61)
    const shade=-4*outer-10*waist-23*ridge((v-338)/.69)-24*ridge((v-403)/.76)
      -18*ridge((v-416)/.77)-17*seam-11*fly-5*fold+4*lip-18*back*ridge(pocketDist/.87)
    return [sign*xx,y,zz,ink(407+sign*a*refW,refY,outer,z,shade,[229,223,217])]
  })
}

export function build(ctx){
  const ink=fabric(ctx)
  blouse(ctx,ink)
  shorts(ctx,ink)
}
