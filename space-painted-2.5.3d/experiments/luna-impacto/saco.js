// Saco de couro costurado. Origem local na vertical da suspensão, medidas em metros.
export function criarSaco(T, scene) {
  const xyz=[], rgb=[], sizes=[], weights=[]
  const clamp=x=>Math.max(0,Math.min(1,x))
  const ease=x=>clamp(x)**2*(3-2*clamp(x))
  const dark=[38,31,43], leather=[148,42,57], thread=[221,161,102], ivory=[255,228,180]
  function ink(x,y,z,palette,light,d=.0125) {
    xyz.push(x-.12,y,z+.76)
    for(const channel of palette)rgb.push(clamp(channel*light/255))
    sizes.push(d)
    // Área de pressão, abaulamento em torno do punho e modos de flexão.
    const h=y-1.29, r2=(x/.096)**2+(h/.084)**2
    const front=ease(-z/.08), contact=front*Math.exp(-.55*r2)
    const lip=front*Math.exp(-.72*(r2-2.4)**2)
    const hang=(2.2-y)/1.72
    weights.push(contact,lip*x,lip*h,hang,hang**2,Math.exp(-11*h*h)*hang)
  }

  // Quatro painéis curvados. Cada pincelada segue o veio de cima a baixo.
  const n=38, steps=174
  for(const sx of [-1,1])for(const sz of [-1,1])for(let i=0;i<n;i++){
    const u=i/n, v=1-u
    const a=u*u*(u+3*v)+1.66*u*v*v
    const b=v*v*(v+3*u)+1.66*v*u*u
    const tab=Math.abs(u-.5)
    for(let j=0;j<=steps;j++){
      const y=1.78-1.3*(j+.5*(i%2))/steps
      if(y<.48)continue
      const edge=Math.min(1.78-y,y-.48)
      const cuff=edge<.079
      const stitch=i===2||i===n-2
      const strap=tab<.072&&y>1.60
      const radius=.18-.023*(1-ease(edge/.045))+(cuff?.003:0)
        -.003*ease(1-Math.abs(tab-.25)*32)+.002*Math.sin(48*y+u*27)*Math.exp(-edge*19)
        +(strap?.004:0)
      const x=sx*a*radius,z=sz*b*radius
      const gloss=.14*Math.exp(-100*(u-.32)**2)+.05*Math.exp(-180*(u-.85)**2)
      const light=.76+.24*(y-.48)/1.3+.16*sx*a-.1*sz*b+gloss+.036*Math.sin(193*i+37*j)
      let dye=leather
      if(cuff||strap||i===0)dye=dark
      if(edge>.078&&edge<.094||edge>.109&&edge<.118)dye=thread
      if(stitch&&j%4<2||strap&&tab>.045&&j%4<2)dye=thread
      if(strap&&Math.abs(y-1.63)<.009&&tab<.025)dye=ivory
      // Emblema de duas setas em baixo relevo, visível de ambos os lados.
      const badge=y-1.48+.57*Math.abs(z)
      if(Math.abs(z)<.061&&(Math.abs(badge)<.011||Math.abs(badge-.036)<.011))dye=ivory
      ink(x,y,z,dye,light)
    }
  }
  // Tampos e tirantes que convergem no ponto de suspensão.
  for(let i=-21;i<=21;i++)for(let j=-21;j<=21;j++){
    const x=i*.0075,z=j*.0075
    if(x*x+z*z<.159**2){
      ink(x,1.78,z,dark,1.28)
      ink(x,.48,z,dark,.68)
    }
  }
  for(const sx of [-1,1])for(const sz of [-1,1])for(let j=0;j<=66;j++){
    const u=j/66, reach=.13*(1-u)
    for(let i=-3;i<=3;i++){
      const w=i*.0048
      ink(sx*(reach+w),1.732+.468*u,sz*(reach-w),Math.abs(i)===2&&j%4<2?thread:dark,1.18,.011)
    }
  }

  const geometry=new T.BufferGeometry()
  const position=new T.Float32BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setAttribute('diameter',new T.Float32BufferAttribute(sizes,1))
  const material=new T.ShaderMaterial({
    uniforms:{scale:{value:1}},
    vertexShader:`attribute float diameter; attribute vec3 color; uniform float scale;
      varying vec3 dye;
      void main(){
        dye=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(1.8,scale*diameter+.65);
      }`,
    fragmentShader:`varying vec3 dye;
      void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.25)discard;gl_FragColor=vec4(dye,1.);}`
  })
  const points=new T.Points(geometry,material)
  points.frustumCulled=false
  scene.add(points)
  const rest=position.array.slice(), modes=new Float32Array(weights)
  function update(phase,depth,delay){
    // Réplica analítica de uma mola amortecida, com repouso exato na emenda.
    const t=Math.max(phase-.4,0)
    const gain=delay*(1-ease((t-.44)/.16))
    const sway=.135*gain*Math.exp(-2.65*t)*Math.sin(9*t)
    const bend=.036*gain*Math.exp(-7*t)*Math.sin(26*t)
    const recoil=.014*gain*Math.exp(-10*t)*Math.sin(47*t)
    const stretch=.32*depth+recoil
    const p=position.array
    for(let i=0,k=0;i<p.length;i+=3,k+=6){
      const s=sway*modes[k+3]+bend*modes[k+5]
      p[i]=rest[i]+stretch*9*modes[k+1]
      p[i+1]=rest[i+1]+stretch*9*modes[k+2]+s*s*.29
      p[i+2]=rest[i+2]+depth*modes[k]+s+recoil*modes[k+4]
    }
    position.needsUpdate=true
    return p
  }
  return {points,update}
}
