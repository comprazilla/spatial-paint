import * as T from 'three'

// Medidas da Luna em milímetros, folga da malha já incluída.
// y, largura de meia frente, peito, costado, altura z da costura lateral.
const cuts=[
 [945,171,95,-140,-25],[958,168,98,-135,-22],[985,159,102,-121,-14],
 [1001,157,105,-119,-8],[1035,143,106,-105,1],[1075,134,105,-90,8],
 [1110,130,101,-87,10],[1150,133,105,-97,8],[1180,141,115,-106,4],
 [1210,148,129,-112,-1],[1241,151,134,-117,-4],[1260,152,129,-120,-8],
 [1280,162,115,-124,-20],[1304,171,95,-128,-33],[1330,173,74,-129,-41],
 [1354,163,60,-125,-47],[1370,139,50,-119,-52],[1380,112,44,-112,-50],
 [1386,79,41,-107,-45]
]
const {lerp,smoothstep}=T.MathUtils
const bell=x=>Math.exp(-x*x)
const V=(...args)=>new T.Vector3(...args)
function section(y){
 const i=cuts.findIndex(b=>b[0]>=y)
 if(i<=0)return i===0?cuts[0]:cuts.at(-1)
 const a=cuts[i-1],b=cuts[i],u=(y-a[0])/(b[0]-a[0])
 return a.map((v,j)=>lerp(v,b[j],u))
}

const ink=new T.Color('#123349'), dark=new T.Color('#09273b'), body=new T.Color('#216478'),
 light=new T.Color('#39899a'), piping=new T.Color('#ffebc2'), gold=new T.Color('#f5af49'),
 bronze=new T.Color('#97511d'), glint=new T.Color('#fff3cd')
const fabric=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
// Faixas com topologia fixa. Cada linha contém a seção transversal de
// uma peça e a pele pode dobrar para dentro nas bordas que ficam expostas.
function band(object,name,n,m,sample,loop=false){
 const g=new T.BufferGeometry(), a=new T.BufferAttribute(new Float32Array(n*m*3),3)
 a.setUsage(T.DynamicDrawUsage)
 const colors=new T.BufferAttribute(new Float32Array(n*m*3),3),indices=[]
 const v=[],c=[]
 for(let j=0;j<n;j++){
   for(let i=0;i<m;i++){
     if(j<n-1&&(i<m-1||loop)){
       const k=j*m+i,l=j*m+(i+1)%m
       indices.push(k,l,k+m,k+m,l,l+m)
     }
     sample(i,j,v,c)
     const color=c.at(-1)
     colors.setXYZ(j*m+i,color.r,color.g,color.b)
   }
 }
 g.setIndex(indices)
 g.setAttribute('position',a)
 g.setAttribute('color',colors)
 const mesh=new T.Mesh(g,fabric)
 mesh.frustumCulled=false
 mesh.name=name
 object.add(mesh)
 return path=>{
   for(let i=0;i<v.length;i++){
     const p=v[i](path)
     a.setXYZ(i,p.x,p.y,p.z)
   }
   a.needsUpdate=true
 }
}

export function createJacket(rig){
 const object=new T.Group(),steps=[]
 object.name='Jaqueta · Maré'
 const add=(...args)=>steps.push(band(object,...args))
 for(const side of [-1,1]){
   // A meia frente acompanha a borda móvel até o recorte da axila.
   // O dorso e a linha central traseira permanecem presos ao tronco.
   const rows=[]
   function row(y){
     const [,w,front,back,seam]=section(y)
     const data={y,w,front,back,seam}
     rows.push(data)
     return data
   }
   const lines=[945,947,951,956,960,962,969,973,978,980,982,985,987,991,996,1000]
   for(let y=1004;y<1385;y+=4)lines.push(y)
   lines.push(1386)
   const levels=lines.map(row)
   steps.push(path=>{
     for(const r of rows)r.edge=path.local(side,r.y/1000)
   })
   function point(r,u,extra=0){
     const {y,w,front,back,seam}=r
     const rear=u>1,k=rear?2-u:u
     const radial=smoothstep(k,.36,1.07)
     const rib=y<=985
     const squeeze=smoothstep(y,982,1010)*(1-smoothstep(y,1240,1290))
     const fold=squeeze*(5*bell((y-1010-23*k)/7)-4*bell((y-1022-20*k)/8)
       +4*bell((y-1110+38*k)/10)-4*bell((y-1126+39*k)/9)
       +3*bell((y-1186-47*k)/9))
     const ridge=4*bell((k-.63)/.055)-3*bell((k-.7)/.04)
     const pleat=rib?1.2*Math.cos(k*72):fold+ridge
     const shade=rear?.1:.46+.35*bell((k-.31)/.23)-.34*radial
     const color=rib?ink.clone().lerp(body,.2+.12*pleat):
       ink.clone().lerp(body,Math.min(1,.38+shade+.047*pleat))
         .lerp(light,Math.max(0,.6*shade+.064*pleat+.1*side))
     if(y===960||y===962)color.copy(piping)
     if(y===982||y===947||y===987)color.copy(dark)
     if(y===991||y===978)color.copy(light)
     return {color,get(path){
       const x0=rear?0:side*r.edge.x*1000
       // Virada do painel na costura. O t no molde percorre a lateral
       // arredondada em vez de ligar peito e dorso por uma aresta reta.
       const x=lerp(x0,w,k*(1+.83*k*(1-k)))
       const edgeBias=rear?0:(r.edge.z*1000-front-1.8)*(1-smoothstep(k,0,.52))
       const lift=(pleat+extra)*smoothstep(k,0,.12)
       const z=lerp(rear?back:front,seam,k**5)+edgeBias+(rear?-1:1)*lift*(1-radial)
       const pull=rear?0:path.pull*bell((y-path.y*1000)/41)*bell((k-.21)/.19)
       const grip=rear||side<0?0:path.hold*bell((x-83)/32)*bell((y-968)/54)
       const tug=grip*(4+6*path.open+3*path.travel)
       return path.world(side*(x+radial*lift+.52*tug)*.001,(y-4*pull-.54*tug)*.001,(z+3*pull+8*grip)*.001)
     }}
   }
   const cols=40
   add('Painéis e cós '+side,levels.length,cols+1,(i,j,v,c)=>{
     const {color,get}=point(levels[j],2*i/cols)
     v.push(get);c.push(color)
   })
   // Costura raglã, faixas debruadas e filete dourado.
   for(const rear of [0,1]){
     const trims=[0,2,4,7,15,17,19,22,25,27]
     const tones=[ink,light,ink,piping,piping,body,ink,gold,gold,ink]
     add('Raglã '+side,27,trims.length,(i,j,v,c)=>{
       const k=.075+j*.034
       const y=1382-142*k+20*k*k-trims[i]
       const p=point(row(y),rear?2-k:k,3.6)
       v.push(p.get);c.push(tones[i])
     })
   }
   // Bolsos embutidos, viés e pontos de pesponto.
   add('Bolso '+side,29,7,(i,j,v,c)=>{
     const p=point(row(1012+3.35*j),.694-j*.014+i*.015,[2,5,6,7,6,4,2][i])
     v.push(p.get);c.push([ink,light,body,dark,dark,light,ink][i])
   })
   // Duas divisas bordadas no peito esquerdo.
   if(side>0)for(const n of [0,1]){
     add('Divisa '+n,11,4,(i,j,v,c)=>{
       const p=point(row(1212+11*n-1.5*Math.abs(j-5)+[0,1,5,6][i]),.31+.016*j,2.8)
       v.push(p.get); c.push([ink,n?gold:piping,n?gold:piping,light][i])
     })
   }
   // Gola dupla, volta superior e face interna.
   const collar=[...levels.filter(r=>r.y>=1352),row(1389),row(1390),row(1390),row(1388),row(1370),row(1358)]
   add('Gola '+side,collar.length,31,(i,j,v,c)=>{
     const r=collar[j],k=i/30, lining=j>=collar.length-4
     const trim=j===collar.length-5
     c.push(lining?dark:trim?piping:j<2?ink:body.clone().lerp(light,.6*(1-k)))
     v.push(path=>{
       const d=lining?5:0, x0=side*r.edge.x*1000
       const width=Math.max(83,x0+18)-d
       const x=k<.5?lerp(x0,width,1-(1-2*k)**2):width*(1-(2*k-1)**2)
       const z=k<.5?lerp(r.edge.z*1000+.5-d,-40,(2*k)**2):lerp(-40,-116+d,1-(2-2*k)**2)
       return path.world(side*x*.001,(r.y-5*bell((k-.46)/.36))*.001,z*.001)
     })
   })
   // Galão do fecho, espessura da dobra e forro visível na abertura.
   const rail=[[-1,-3],[0,1],[2,3],[5,3],[6,1],[10,1],[11,3],[13,3],[15,0],[14,-6],[6,-8],[0,-7]]
   const palette=[ink,dark,bronze,gold,dark,ink,piping,piping,light,body,ink,dark]
   add('Trilho '+side,levels.length,rail.length,(i,j,v,c)=>{
     const r=levels[j], [dx,dz]=rail[i]
     c.push(palette[i])
     v.push(path=>path.world(r.edge.x+side*dx*.001,r.edge.y,r.edge.z+dz*.001))
   },true)
   // Dentes intercalados na região acoplada.
   const teeth=57
   const tooth=[[0,.18],[.5,.8],[1,1],[2,1],[2.6,.8],[3,.18],[5,.18],[7,.18]]
   add('Dentes '+side,teeth*tooth.length,4,(i,j,v,c)=>{
     const [dy,width]=tooth[j%tooth.length],y=.95+.0073*Math.floor(j/tooth.length)+.001*(dy+(side<0?0:3.55))
     c.push([bronze,gold,glint,bronze][i])
     v.push(path=>{
       const p=path.local(side,y)
       const pos=lerp(3,[5.8,5,-1,-1.4][i],width)
       return path.world(p.x+side*pos*.001,p.y,p.z+.003+width*[0,.002,.002,0][i])
     })
   })
 }
 // Cursor chanfrado e lingueta vazada, definidos pelo centro e pela pega.
 let origin,along,across,normal
 steps.push(path=>{
   origin=path.slider
   along=path.tab.clone().sub(origin)
   across=path.world(.01,path.y,0).sub(path.world(-.01,path.y,0)).normalize()
   normal=V().crossVectors(along,across).normalize()
   if(normal.z<0)normal.negate()
 })
 const mount=[[-13,7],[-11,9],[-5,9],[4,12],[10,12],[13,9]]
 const edge=[[-1,0],[-1,5],[-.78,9],[.78,9],[1,5],[1,0]]
 add('Cursor',mount.length,edge.length,(i,j,v,c)=>{
   const [dy,w]=mount[j],[u,d]=edge[i]
   c.push([bronze,gold,glint,gold,bronze,bronze][i])
   v.push(()=>origin.clone().addScaledVector(across,w*u*.001).add(V(0,dy*.001,d*.001)))
 },true)
 const rim=[[-6,0],[6,0],[9,.26],[9,1.08],[6,1.24],[-6,1.24],[-9,1.08],[-9,.26]]
 const inside=[[-4,.36],[4,.36],[5,.4],[5,.77],[4,.81],[-4,.81],[-5,.77],[-5,.4]]
 const bevel=[[0,-.002],[0,.001],[.2,.003],[.88,.003],[1,.001],[1,-.002],[0,-.002]]
 add('Lingueta vazada',bevel.length,rim.length,(i,j,v,c)=>{
   const [k,z]=bevel[j], x=lerp(rim[i][0],inside[i][0],k), y=lerp(rim[i][1],inside[i][1],k)
   c.push([bronze,gold,glint,gold,bronze,bronze,bronze][j])
   v.push(()=>origin.clone().addScaledVector(along,y).addScaledVector(across,x*.001).addScaledVector(normal,z+.006*(1-y)))
 },true)
 return {object,update(path){for(const step of steps)step(path)}}
}
