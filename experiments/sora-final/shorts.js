// Molde bifurcado da V2, ajustado ao cós curvo de Sora.
const clamp = x=>Math.min(1,Math.max(0,x))
const mix = (a,b,t)=>a+(b-a)*t
function smooth(t){t=clamp(t);return t*t*(3-2*t)}
const ridge = x=>Math.exp(-x*x)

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

// Cós, gancho e barra dobrada. Marcos anatômicos
// para a vista central, o bolso, o quadril e as costas.
const shortRails=[
 [330,[[0,48],[12,47],[29,42],[46,30],[52,18],[54,4],[50,-12],[43,-20],[30,-26],[14,-27],[0,-26]]],
 [344,[[0,50],[12,49],[29,45],[47,34],[56,20],[59,1],[55,-20],[45,-31],[30,-37],[14,-37],[0,-35]]],
 [365,[[0,46],[12,46],[30,44],[50,36],[60,23],[64,-1],[60,-26],[48,-39],[31,-46],[14,-46],[0,-43]]],
 [380,[[0,40],[11,42],[31,42],[49,36],[61,22],[66,-1],[60,-28],[50,-40],[30,-47],[12,-45],[0,-39]]],
 [388,[[0,27],[9,35],[30,42],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-46],[9,-38],[0,-24]]],
 [394,[[0,0],[7,29],[30,41],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-46],[7,-33],[0,0]]],
 [399,[[2,0],[10,30],[30,41],[50,35],[62,22],[67,-1],[60,-29],[50,-40],[30,-45],[10,-32],[2,0]]],
 [412,[[3,0],[11,31],[31,40],[50,34],[62,21],[66,-1],[60,-27],[50,-36],[30,-41],[11,-30],[3,0]]],
]

// A terceira figura da folha tem eixo em X=1109,5. Só a frente
// identifica o denim. As costas herdam a paleta e bolsos de chapa.
export function build(ctx){
  const rows=Array.from({length:83},(_,i)=>330+i)
  const denim=ctx.sample(1129,357)
  const cuff=ctx.sample(1130,407)
  const shadow=ctx.sample(1109,390)
  panels(ctx,'shorts','Pernas',138,rows,(t,v,sign)=>{
    const j=Math.max(1,shortRails.findIndex(([y])=>y>=v))
    const [y0,r0]=shortRails[j-1], [y1,r1]=shortRails[j]
    const k=(v-y0)/(y1-y0)
    const rails=r0.map((p,i)=>p.map((c,d)=>mix(c,r1[i][d],k)))
    const [x,z]=ctx.curve(rails,t)
    const a=clamp(x/rails[5][0])
    const back=1-smooth((z+36)/31),front=smooth((z-2)/23)
    const dir=1-2*smooth((t-.30)/.40)
    const outer=smooth((x-30)/31)
    const band=1-smooth((v-342)/2)
    const lip=smooth((v-401)/2)
    const y=v-6*a*a*(1-smooth((v-345)/25))-(8*a**3-1.3*back)*smooth((v-380)/24)
    const refW=51+9*smooth((v-330)/28)+6*smooth((v-356)/36)
    const refX=1109.5+sign*a*refW
    const refY=y-1.7*smooth((v-372)/20)*(1-smooth((v-397)/9))
    const sample=ctx.sample(Math.round(refX),Math.round(refY))
    const valid=sample[0]<110 && sample[2]>sample[0]+7
    const button=Math.hypot(refX-1112,refY-336.3)
    const metal=front*smooth((3.2-button)/1.3)
    const loop=(1-smooth((v-344)/2))*smooth((3.2-Math.abs(x-30-.14*(v-330)))/1.2)
    const fly=ridge((x-2)/1.1)*front*(1-smooth((v-372)/7))
    const fold=ridge((v-391+.54*x)/2.8)*ridge((x-16)/16)
    const seam=ridge((t-.5)*130)
    const pocketDist=Math.max(Math.abs(x-31)-15,Math.max(349-v,v-378+.38*Math.abs(x-31)))
    const pocket=back*smooth((1-pocketDist)/2)
    const ease=2.4+lip*1.6+band*.8+fold+seam*.43+fly*.42+pocket*.88+loop*.94+metal*1.35
    const xx=x+outer*ease+Math.min(x,32)*.012
    const zz=z+ease*dir*smooth(Math.abs(z)/16)
    const shade= -8*outer-5*band-12*ridge((v-343)/.86)-16*ridge((v-402)/.8)
      -22*ridge((v-412)/.83)-14*seam-5*fly-6*fold-17*back*ridge(pocketDist/.9)
      -12*back*ridge((pocketDist+2.5)/.84)-15*back*ridge(x/1.3)-16*ridge((v-330)/.7)
      +6*pocket+5*loop-12*back*ridge((loop-.5)/.3)
    const color=denim.map((c,i)=>{
      let paint=mix(c,cuff[i],lip)
      paint=mix(paint,shadow[i],.34*outer+.25*fold)
      if(valid)paint=mix(paint,sample[i],front*.90)
      paint+=shade
      paint=mix(paint,[157,166,183][i]+31*ridge((v-335)/.8),metal)
      return Math.round(Math.max(7,Math.min(255,paint)))
    })
    return [sign*xx,y,zz,color]
  })
}
