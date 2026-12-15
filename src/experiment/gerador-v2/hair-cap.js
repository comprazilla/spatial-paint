// Touca da Eliana. Marcos na guia anatômica da Sora antes da escala facial.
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
  [0,71],[.08,70],[.18,73],[.26,81],[.313,94],[.39,103],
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
function color(ctx,x,y,z,v){
  // Faixa visível entre a borda da tiara e a nuca na vista lateral.
  // As áreas ocultas recebem pigmento do mesmo feixe, em coordenadas locais.
  const flow=Math.abs(x)+.14*z+.0024*z*z+.15*y
  const px=941+17*Math.sin(.038*flow)+.16*(y-65)
  const py=212+.83*(y-35)
  const [r,g,b]=ctx.sample(Math.round(px),Math.round(py))
  const hue=(r>g*1.47 && r>b*1.75 && b<88)?[r,g,b]:[146,42,24]
  const root=bell(x/2.9)*bell((z-19)/29)
  const streak=(.079*Math.sin(flow*.51)+.052*Math.sin(flow*1.38)+.04*Math.sin(flow*2.1))*v
  const value=1.02+.09*bell((y-55)/10)-.26*root-.23*bell((v-1)/.085)-.25*v*v+streak
  return hue.map((c,i)=>Math.round(mix(c,[164,44,25][i],.25)*value))
}

export function build(ctx){
  const xyz=[0,35,-3*1.0226],rgb=color(ctx,0,35,-3,0),indices=[]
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
          const x=sign*scalp(u,y,1)*.9403*turn
          const z=scalp(u,y,2)*1.0226*turn
          id=xyz.length/3
          xyz.push(x,y,z)
          rgb.push(...color(ctx,x,y,z,v))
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
  ctx.add('cap',xyz,rgb,indices)
}
