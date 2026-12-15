// Guia da nuca até os cachos da cintura. Por altura, os seis pares x,z
// percorrem a borda interna, a têmpora, o perfil e o centro das costas.
// As duas últimas colunas delimitam a faixa visível de pigmento na folha 2.
const rails = [
 [38, 6,6, 10,3, 9,-8, 6,-13, 4,-15, 0,-16, 942,984],
 [45, 11,11, 27,6, 28,-13, 23,-26, 12,-34, 0,-36, 934,981],
 [54, 18,12, 37,5, 37,-19, 29,-34, 16,-43, 0,-46, 921,969],
 [65, 28,10, 42,4, 42,-20, 33,-39, 17,-50, 0,-53, 906,963],
 [82, 35,6, 46,3, 46,-22, 37,-42, 20,-53, 0,-56, 885,949],
 [104, 38,5, 48,3, 49,-21, 40,-42, 20,-54, 0,-56, 877,934],
 [126, 32,1, 49,1, 51,-22, 41,-44, 23,-51, 0,-54, 869,942],
 [148, 21,-7, 48,3, 53,-27, 47,-49, 23,-56, 0,-58, 851,959],
 [173, 19,-24, 64,-10, 69,-41, 48,-67, 27,-66, 0,-70, 823,948],
 [196, 30,-39, 68,-33, 72,-52, 52,-74, 24,-82, 0,-78, 816,887],
 [217, 40,-38, 68,-34, 77,-48, 50,-69, 25,-78, 0,-76, 814,881],
 [241, 38,-30, 76,-28, 87,-52, 63,-84, 32,-89, 0,-87, 788,876],
 [263, 36,-32, 75,-30, 86,-68, 66,-96, 29,-98, 0,-101, 773,880],
 [285, 35,-32, 78,-27, 81,-57, 58,-88, 33,-94, 0,-97, 784,888],
 [309, 44,-35, 88,-30, 93,-60, 71,-83, 40,-91, 0,-90, 794,897],
 [334, 51,-45, 82,-40, 89,-63, 69,-89, 33,-102, 0,-100, 774,894],
 [358, 53,-54, 74,-59, 80,-75, 62,-87, 28,-93, 0,-95, 782,873],
 [380, 46,-65, 64,-60, 66,-70, 49,-83, 22,-85, 0,-88, 799,862],
 [398, 48,-59, 64,-56, 67,-63, 46,-74, 26,-82, 0,-86, 815,847]
]
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
const bell=x=>Math.exp(-x*x)
const cubic=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
function guide(y){
  let i=0
  while(i<rails.length-2&&rails[i+1][0]<y)i++
  const a=rails[Math.max(i-1,0)],b=rails[i],c=rails[i+1],d=rails[Math.min(i+2,rails.length-1)]
  const v=clamp((y-b[0])/(c[0]-b[0]))
  return b.map((q,j)=>cubic(a[j],q,c[j],d[j],v))
}
function cross(row,u){
  if(u<0)return [row[1]+u*3*(row[3]-row[1]),row[2]+u*3*(row[4]-row[2])]
  if(u>1){const [x,z]=cross(row,2-u);return [-x,z]}
  const s=clamp(u)*5,i=Math.min(4,Math.floor(s))
  const coord=j=>cubic(row[j+2*Math.max(0,i-1)],row[j+2*i],row[j+2*i+2],row[j+2*Math.min(5,i+2)],s-i)
  return [coord(1),coord(2)]
}

export function build({add,sample}){
  const xyz=[],rgb=[],indices=[]
  function lock(side,center,half,end,phase,rise,base=false){
    const thin=half<.035
    const n=base?30:thin?3:12,m=base?74:thin?88:104
    const index=xyz.length/3
    for(let j=0;j<=m;j++){
      const v=j/m
      const fly=smooth((v-.86)/.14)
      const curl=phase%2===0?1:-1
      const turn=fly*fly
      const y=38+v*(end-38)-turn*(thin?29:18)
      const row=guide(y)
      const wave=smooth((v-.06)/.45)
      const root=smooth(v/.15)
      const shift=.045*Math.sin(v*16+phase*.75)+.023*Math.sin(phase+v*25)
      const taper=1-.991*smooth((v-.77)/.23)
      const drift=shift*wave+.088*curl*fly
      for(let i=0;i<=n;i++){
        const f=i/n,w=2*f-1
        const u=base?f:center+drift+half*w*taper*(.74+.26*root)
        // Rebatimento no eixo central para a sobreposição das mechas.
        const [x,z]=cross(row,u)
        const [ax,az]=cross(row,u-.008),[bx,bz]=cross(row,u+.008)
        const length=Math.max(.001,Math.hypot(bx-ax,bz-az))
        const crest=bell((w+.11)/.67)+.19*bell((w-.56)/.21)
        const flute=.57*Math.sin(17*f+phase+.7*Math.sin(v*27))
        const h=base?-2:(rise*crest+flute+1.4)*root*(.29+.71*taper)
        const kick=(thin?18:13)*fly-(thin?10:7)*bell((v-.89)/.041)
        const sx=x-h*(bz-az)/length+side*3.1*Math.sin(.058*y)*wave
        const sy=base?y-16*smooth((v-.87)/.13)*(.6+.4*Math.cos(20*f)):y+fly*w*taper*12
        const sz=z+h*(bx-ax)/length+side*2.6*Math.sin(.051*y)*wave*smooth((.95-u)/.32)
        const exit=base?0:kick*(.36+.64*smooth((.6-center)/.26))
        xyz.push(side*(sx+exit),sy,sz-exit*.61)
        // Ler o perfil em faixas curvas, evitando pele e veludo.
        const q=base?.45+.36*Math.cos(f*16):.5+.27*Math.sin(phase*2.1)+.19*w+.05*Math.sin(v*15+phase)
        const px=row[13]+q*(row[14]-row[13])
        const py=Math.max(205,150+(y-45)*2.22+5*w)
        let [r,g,b]=sample(Math.round(px),Math.round(py))
        if(r<42||g>101||g>r*.52||b>r*.35||g<r*.082)[r,g,b]=[125,28,14]
        const shine=bell((v-.34+.034*w)/.048)+.65*bell((v-.63-.042*w)/.058)
        const edge=bell((Math.abs(w)-1)/.125)
        const fiber=.045*Math.sin(66*f+1.2*Math.sin(19*v+phase))+.025*Math.sin(41*f+phase)
        const tone=base?.57:.68+.35*crest+.088*flute-.21*edge+.16*shine+fiber
        rgb.push((r*.58+61)*tone,(g*.5+19)*tone,(b*.48+10)*tone)
        if(i&&j){
          const k=index+j*(n+1)+i
          indices.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
        }
      }
    }
  }
  for(const side of [-1,1]){
    lock(side,.5,.5,350,0,0,true)
    const ends=side>0?[337,364,355,380,396,387,406,400]:[358,337,378,355,384,395,388,408]
    for(let k=0;k<ends.length;k++)
      lock(side,.105+k*.125,.122,ends[k],2*k+(side>0?1:4),5.8+1.8*(k%3))
    for(let k=0;k<5;k++)
      lock(side,.20+.067*k,.011+.005*(k%3),[302,343,326,363,389][k]+4*side,k+side,11+k%3)
  }
  add('waves',xyz,rgb,indices)
}
