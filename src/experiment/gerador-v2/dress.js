// Eliana, folha 2. Medidas em pixels da guia do corpo. As cores seguem o
// tecido em repouso, inclusive quando o usuário muda a câmera ou a pose.
const mix=(a,b,t)=>a+(b-a)*t
const sat=t=>Math.min(1,Math.max(0,t))
const smooth=t=>sat(t)**2*(3-2*sat(t))
const bell=t=>Math.exp(-t*t)
const blend=(a,b,t)=>a.map((c,k)=>mix(c,b[k],sat(t)))
function track(keys,y) {
  for(let i=1;i<keys.length;i++){
    const [a,b]=keys[i-1], [c,d]=keys[i]
    if(y<=c)return mix(b,d,sat((y-a)/(c-a)))
  }
  return keys.at(-1)[1]
}

// Vincos longitudinais convergem no cós. Cada prega tem posição, amplitude
// e largura independentes no molde da saia.
const folds=[[.032,3,.023],[.10,-3,.02],[.15,4,.032],[.24,-5,.031],
  [.30,4,.034],[.382,-4,.018],[.443,3,.023],[.536,-3,.022],
  [.61,4,.031],[.68,-4,.03],[.75,4,.031],[.83,-4,.019],[.91,3,.028]]
const skirtEdge=[[0,1],[.24,.97],[.50,.87],[.76,.67],[.92,.39],[1,.03],
  [.96,-.34],[.79,-.70],[.55,-.9],[.25,-1],[0,-1.03]]

export function build(ctx){
  const {curve,section,sample}=ctx
  const gold=[236,176,82], darkGold=[151,87,34]
  function cloth(u,v,shade=1){
    // Espelha a metade visível do corpete para excluir o cabelo sobre a outra.
    let [r,g,b]=sample(Math.round(u),Math.round(v))
    if(r<24||b>95||g>177||g>r*.81) [r,g,b]=[104,5,13]
    return [r,g,b].map(c=>Math.min(255,c*shade))
  }
  function panel(zone,n,m,point,closed=true){
    const xyz=[],rgb=[],indices=[],cols=closed?n:n+1
    for(let j=0;j<=m;j++)for(let i=0;i<cols;i++){
      const [x,y,z,c]=point(i/n,j/m)
      xyz.push(x,y,z)
      rgb.push(...c)
      if(j && (i<n)){
        const a=(j-1)*cols+i,b=(j-1)*cols+(i+1)%cols
        indices.push(a,a+cols,b,b,a+cols,b+cols)
      }
    }
    ctx.add('dress',zone,xyz,rgb,indices)
  }
  // Duas metades contínuas, com o primeiro marco no esterno.
  function around(u){
    return [u<=.5?1:-1,2*Math.min(u,1-u)]
  }
  function bodice(u,v){
    const [s,t]=around(u)
    const notch=Math.max(0,1-t/.242)**2
    const front=smooth((.61-t)/.22)
    const upper=203+front*(6+11*notch)
    const end=299+32*Math.max(0,1-t/.482)
    const y=mix(upper,end,v)
    const rib=section('torso',y)
    const [x,z]=curve(rib,t)
    const q=sat(x/rib[4][0])
    const edge=Math.min(v,1-v)
    const bead=bell((edge-.013)/.011)
    const width=track([[209,101],[242,106],[268,92],[295,81],[330,98]],y)
    const srcY=mix(502+27*notch,730+72*Math.max(0,1-t/.482),v)
    let col=cloth(406+q*width,srcY,.90+.12*front)
    if(t>.55)col=blend(col,cloth(414+37*(1-t),570+121*v,.9),smooth((t-.55)/.11))
    // Misturar com veludo sem oclusão ao virar para a lateral.
    const lateral=smooth((t-.32)/.18)*smooth((.76-t)/.14)
    col=blend(col,cloth(443+(t-.5)*180,1070+v*236,.82+.12*v),lateral)
    const piping=Math.max(bead,.86*bell((1-t)/.008),t>.63?.75*bell((t-.82)/.007):0)
    col=blend(col,blend(darkGold,gold,.6+.31*front),piping)
    const rise=1+.063+.023*bead+.036*smooth((v-.81)/.18)
    // A ponte de tecido entre as duas metades suaviza o vale central.
    const bridge=Math.max(0,rib[1][1]-z-1)*front*smooth((y-215)/10)*(1-smooth((y-248)/10))
    return [s*x*rise,y,12+(z-12)*rise+bridge,col]
  }
  panel('Tronco',328,130,bodice)

  // Cada alça liga a borda do decote ao dorso sobre o ombro.
  for(const s of [-1,1]){
    panel('Tronco',20,57,(u,v)=>{
      const x=track([[0,31],[.30,34],[.54,35],[1,32]],v)+13*u
      const y=track([[0,217],[.2,194],[.37,181],[.5,175],[.63,179],[.8,190],[1,209]],v)+3*u
      const z=track([[0,45],[.2,29],[.37,17],[.5,1],[.63,-15],[.8,-27],[1,-33]],v)
      const c=cloth(490+16*u,440+66*Math.abs(2*v-1))
      return [s*x,y,z,blend(c,gold,.9*bell(u/.12))]
    },false)
    // A manga segue a linha do deltoide até o braço, com pregas no punho.
    panel('Braços',92,57,(u,v)=>{
      const y=178+69*v
      const rail=section('arm',Math.max(y,180))
      const [x,z]=curve(rail,u,true)
      const cx=(rail[0][0]+rail[4][0])/2, cz=(rail[0][1]+rail[4][1])/2
      const factor=track([[0,.15],[.07,1.36],[.24,1.42],[.51,1.37],[.69,1.32],[.83,1.39],[.875,1.15],[1,1.12]],v)
      const fold=bell((u-.13)/.038)+bell((u-.26)/.03)+bell((u-.38)/.03)+bell((u-.71)/.032)
      const scale=factor-.095*fold
      const lift=.1*(x-cx)
      const q=sat(.5+(x-cx)/(rail[4][0]-rail[0][0]))
      let c=cloth(516+49*q,460+103*v,.93+.09*q-.18*fold)
      if(v>.855)c=cloth(518+52*q,578+68*(v-.86))
      c=blend(c,gold,.92*Math.max(bell((v-.86)/.014),bell((v-.986)/.015)))
      return [s*(cx+(x-cx)*scale),y-lift,cz+(z-cz)*scale,c]
    })
  }

  // A saia tem um único contorno para as duas pernas. Os primeiros painéis
  // acompanham a cintura e se separam do corpo no início do quadril.
  panel('Saia',320,160,(u,v)=>{
    const [s,t]=around(u)
    const [dx,dz]=curve(skirtEdge,t)
    const y=mix(297,699+9*dz*dz,v)
    const flare=smooth((y-302)/65)
    const pleat=folds.reduce((d,[a,b,c])=>d+b*bell((t-a)/c),0)
    const width=track([[297,41],[331,56],[363,69],[397,73],[464,78],[566,89],[708,111]],y)
    const depth=track([[297,36],[332,42],[367,52],[445,58],[577,74],[708,94]],y)
    const center=track([[297,16],[347,5],[420,-2],[708,-5]],y)
    const cuff=bell((v-.994)/.006)
    const gather=pleat*flare*(.62+v)+cuff*.86
    let x=dx*(width+gather),z=center+dz*(depth+gather)
    if(flare<1){
      const [a,b]=curve(section('torso',y),t)
      x=mix(a*1.045,x,flare)
      z=mix(center+(b-center)*1.043,z,flare)
    }
    const sy=track([[297,728],[330,803],[384,920],[550,1288],[708,1600]],y)
    const sw=track([[728,89],[805,122],[882,145],[1020,154],[1290,180],[1600,230]],sy)
    const q=sat(x/(width+gather))
    const light=.98+.042*pleat-.17*cuff-.09*smooth((t-.48)/.29)
    const sourceX=406+q*sw
    let color=cloth(sourceX,sy,light)
    if(t>.55 && sy<1000){
      const velvet=cloth(425+q*108,1039+(sy-730)*.74,light)
      color=blend(color,velvet,smooth((t-.55)/.12))
    }
    if(sy>920){
      const drape=cloth(406+s*q*sw*.967,sy,light)
      color=blend(color,drape,smooth((sy-920)/80))
    }
    const side=smooth((t-.36)/.115)*smooth((.72-t)/.13)
    const velvet=cloth(410+(t-.5)*sw*2.35,Math.max(1012,sy),light)
    color=blend(color,velvet,side*.89)
    return [s*x,y,z,color]
  })
}
