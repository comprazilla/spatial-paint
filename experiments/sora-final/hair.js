// Touca da Sora. Marcos na guia anatômica da Sora antes da escala facial.
// Testa, arco superciliar, têmpora, parietal, atrás da orelha, occipital e nuca.
// A guia externa reserva espaço para as raízes das mechas, sem alterar a pele.
const profile=[
  [35,0,-3,0,-3,0,-3,0,-3,0,-3,0,-3,0,-3],
  [36,0,9,6,8,11,3,12,-3,10,-9,6,-13,0,-14],
  [39,0,21,11,18,19,11,22,-3,19,-16,10,-23,0,-25],
  [45,0,32,14,29,25,18,31,-2,26,-22,15,-32,0,-35],
  [53,0,42,17,39,31,25,39,0,33,-25,18,-39,0,-44],
  [63,0,48,20,46,36,31,44,1,38,-29,20,-45,0,-50],
  [76,0,52,21,50,38,36,48,2,41,-30,22,-49,0,-54],
  [91,0,53,21,51,39,37,49,3,42,-30,23,-49,0,-55],
  [104,0,51,20,49,37,36,47,2,41,-29,23,-47,0,-54],
  [118,0,49,20,45,35,32,43,2,39,-27,21,-44,0,-51],
  [131,0,47,18,44,32,32,40,1,35,-24,19,-37,0,-44],
  [146,0,42,16,38,25,31,30,4,27,-16,16,-28,0,-33]
]
const hairline=[
  [0,76],[.08,80],[.18,87],[.26,92],[.313,94],[.39,103],
  [.44,116],[.46,111],[.50,105],[.546,104],[.58,109],
  [.625,127],[.71,137],[.85,141],[1,145]
]
const mix=(a,b,t)=>a+(b-a)*t
const bell=t=>Math.exp(-t*t)
function arc(a,b,c,d,t){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
function segment(keys,u){
  let j=1
  while(j<keys.length-1 && u>keys[j][0])j++
  return [j,(u-keys[j-1][0])/(keys[j][0]-keys[j-1][0])]
}
function rail(row,u,offset){
  const k=Math.floor(6*u),at=i=>row[2*i+offset]
  return arc(k?at(k-1):at(1)*(offset===1?-1:1),at(k),at(Math.min(6,k+1)),
    k<5?at(k+2):at(5)*(offset===1?-1:1),6*u-k)
}
function scalp(u,y,offset){
  const [j,t]=segment(profile,y)
  return mix(rail(profile[j-1],u,offset),rail(profile[j],u,offset),t)
}
// Registros independentes da frente, do perfil e das costas. Rejeitar pele e fundo.
function ink(ctx,x,y,z,zone,light){
 const rear=zone==='bob'||z<-22
 const px=rear?1133-x*3.22:256.5+x*3.43
 const py=rear?123+(y-35)*3.44:389+(y-114.55)*3.4395
 const profile=Math.abs(x)>39&&z<20
 const [r,g,b]=profile?ctx.sample(Math.round(701-z*3.22),Math.round(377+(y-114)*3.34))
                        :ctx.sample(Math.round(px),Math.round(py))
 const lum=bell((y-74)/6)
 const shade=Math.min(1,Math.max(0,(y-96)/51))
 const fallback=[83+30*lum-39*shade,82+27*lum-39*shade,125+27*lum-51*shade]
 const valid=b>g+13&&b>r+8&&b<241&&r<202
 const tone=valid?[r,g,b]:fallback
 return tone.map((c,i)=>Math.min(255,Math.round((.86*c+.14*fallback[i])*light)))
}

function foundation(ctx){
  const xyz=[0,35,-3],rgb=ink(ctx,0,35,-3,'cap',1),indices=[]
  const n=72,m=38
  const center=[[],[]]
  for(const sign of [1,-1]){
    let prev=Array(n+1).fill(0)
    for(let j=1;j<=m;j++){
      const row=[]
      for(let i=0;i<=n;i++){
        const weld=i===0?center[0]:i===n?center[1]:null
        let id=weld?.[j]
        if(id===undefined){
          const u=i/n,v=j/m,[k,t]=segment(hairline,u)
          const edge=mix(hairline[k-1][1],hairline[k][1],t)
          // Concentrar amostras no alto e fechar a borda dentro da cabeça.
          const y=mix(35,edge,v*(.24+.76*v))
          const tuck=Math.min(1,Math.max(0,(u-.60)/.21))
          const turn=1-(.18+.45*tuck)*Math.max(0,(v-.953)/.047)**2
          const x=sign*scalp(u,y,1)*turn
          const z=scalp(u,y,2)*turn
          id=xyz.length/3
          xyz.push(x,y,z)
          rgb.push(...ink(ctx,x,y,z,'cap',1-.20*v**4))
          if(weld)weld[j]=id
        }
        row.push(id)
        if(i){
          const a=prev[i-1],b=prev[i],c=row[i-1],d=id
          if(sign===1){
            indices.push(a,c,d)
            if(j>1)indices.push(a,d,b)
          }else{
            indices.push(a,d,c)
            if(j>1)indices.push(a,b,d)
          }
        }
      }
      prev=row
    }
  }
  ctx.add('hair','cap',xyz,rgb,indices)
}

// Marcos medidos na folha de cabeça. X e Y ficam no espaço do original.
// Z mede a distância ao eixo da cabeça em pixels da guia do manequim.
const bangs=[
 [[260,143,16,296,142,16],[247,166,34,305,170,37],[248,211,49,312,214,50],[239,269,54,310,259,55],[233,335,54,283,329,57],[218,387,49,219,387,49]],
 [[304,201,46,315,221,43],[288,264,56,313,246,54],[276,318,57,302,310,53],[248,386,49,249,386,49]],
 [[294,162,30,313,157,29],[313,221,46,358,212,40],[321,271,49,402,270,35],[346,312,47,409,324,29],[375,359,36,376,359,36]],
 [[125,264,24,185,168,32],[122,330,33,238,199,47],[126,355,39,253,246,54],[135,368,38,198,335,52],[137,372,39,138,372,39]],
 [[171,145,13,296,169,29],[132,176,25,257,177,36],[99,244,24,199,223,48],[91,289,25,161,274,48],[98,354,27,140,355,44],[122,409,30,145,412,37],[170,451,24,171,451,24]],
 [[298,142,21,336,146,17],[309,174,38,379,185,27],[349,229,45,409,246,29],[372,312,41,412,322,23],[372,368,35,403,380,23],[361,414,31,388,415,24],[341,448,25,342,448,25]]
]
const temple=[
 [[115,184,14,167,162,24],[76,236,14,135,209,34],[71,318,12,124,306,35],[74,382,14,128,382,29],[90,450,17,137,444,18],[117,520,15,149,522,15],[178,577,13,180,577,13]],
 [[323,152,21,358,163,7],[373,209,29,412,197,7],[411,289,20,443,282,5],[411,344,16,447,334,2],[421,401,6,455,406,-12],[407,463,4,442,469,-19],[395,520,-9,396,520,-9]]
]

function ribbonSet(ctx,zone){
 const xyz=[],rgb=[],indices=[]
 function grid(n,m,fn){
  const start=xyz.length/3
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
   const u=i/n,v=j/m
   const [x,y,z,tone]=fn(u,v)
   const edge=1-.51*bell(Math.min(u,1-u)*n/.58)
   xyz.push(x,y,z)
   rgb.push(...ink(ctx,x,y,z,zone,tone*edge))
   const k=start+j*(n+1)+i
   if(i&&j)indices.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
  }
 }
 function ribbon(keys,depth,width){
  grid(width,56,(u,v)=>{
   const t=v*(keys.length-1),i=Math.floor(t)
   const at=k=>keys[Math.max(0,Math.min(keys.length-1,i+k))]
   const [px,py,z,qx,qy,d]=at(0).map((_,k)=>arc(at(-1)[k],at(0)[k],at(1)[k],at(2)[k],t-i))
   const x=(mix(px,qx,u)-256.5)*.291
   const y=114.55+(mix(py,qy,u)-389)*.291
   const fold=4*u*(1-u)*(1-v**5)
   return [x,y,mix(z,d,u)+depth*fold,.95+.09*fold]
  })
 }
 return {grid,ribbon,emit:()=>ctx.add('hair',zone,xyz,rgb,indices)}
}

// Da borda junto à orelha, pelo perfil, até a linha média posterior.
const rear=[
 [47,23,5, 27,-2, 25,-15, 18,-26, 10,-34, 0,-35],
 [59,33,8, 38,-1, 34,-23, 27,-38, 15,-44, 0,-47],
 [76,39,9, 47,1, 44,-23, 32,-43, 17,-51, 0,-55],
 [93,42,9, 52,1, 50,-28, 38,-45, 20,-55, 0,-57],
 [114,44,-5, 56,-9, 55,-31, 39,-47, 21,-56, 0,-58],
 [126,37,-9, 55,-8, 54,-29, 39,-45, 20,-53, 0,-55],
 [138,29,0, 48,-2, 46,-24, 33,-39, 19,-47, 0,-48],
 [151,20,2, 36,3, 35,-19, 28,-31, 16,-39, 0,-42],
 [164,19,-3, 29,0, 28,-15, 21,-25, 13,-32, 0,-35],
 [172,18,-9, 30,-6, 29,-21, 22,-33, 12,-40, 0,-42]
]
function back(ctx,bob){
 for(const s of [-1,1]){
  function lock(center,half,end,tip,layer){
   bob.grid(layer?16:38,69,(u,v)=>{
    const y=mix(47,end,v)
    const [j,t]=segment(rear,y)
    const points=[]
    const knot=(a,i)=>rear[Math.min(rear.length-1,Math.max(0,j+a))][i]
    for(let i=1;i<13;i+=2)points.push([i,i+1].map(k=>arc(knot(-2,k),knot(-1,k),knot(0,k),knot(1,k),t)))
    const lower=Math.max(0,(v-.62)/.38)
    const taper=1-.989*lower**2
    const q=layer?center+half*(2*u-1)*taper+tip*lower**3:u
    const [x,z]=ctx.curve(points,Math.max(0,1-Math.abs(q-1)))
    const round=4*u*(1-u)
    const h=layer?(2.2+2.7*round)*Math.min(1,v*5):0
    const side=Math.min(1,Math.max(0,(.77-q)*2))
    const edge=layer&&center<.28?6*bell((v-.80)/.16):0
    return [s*((q>1?-x:x)+side*h+edge),y,z-(1-side)*h,.83+.18*round+.055*s]
   })
  }
  lock(.5,.5,144,0,false)
  for(const [center,end,bend] of [[.125,151,.04],[.27,141,.11],[.43,158,-.12],[.59,166,.09],[.76,162,-.075],[.938,171,-.08]]){
   lock(center,.18,end+s*1.9,bend,true)
  }
 }
}
export function build(ctx){
 foundation(ctx)
 const fringe=ribbonSet(ctx,'fringe')
 bangs.forEach((line,i)=>fringe.ribbon(line,i===0?5:3.5,i===1?9:25))
 fringe.emit()
 const bob=ribbonSet(ctx,'bob')
 back(ctx,bob)
 for(const line of temple)bob.ribbon(line,4,20)
 bob.emit()
}
