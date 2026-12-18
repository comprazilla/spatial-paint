"""Cabeça do estudo masculino. Sistema local da folha frontal sem roupa."""
import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline

def smooth(x):
    t=np.clip(x,0,1)
    return t*t*(3-2*t)

def bell(x):
    return np.exp(-x*x)

def mix(a,b,t):
    return a+(b-a)*np.asarray(t)[...,None]

def rgb(image,x,y):
    a,b=np.broadcast_arrays(x,y)
    return cv2.remap(image,a.astype('f'),b.astype('f'),cv2.INTER_CUBIC,
                     borderMode=cv2.BORDER_REPLICATE).astype(float)

def xyz(x,y,z):
    return np.stack(np.broadcast_arrays(x,y,z),axis=-1)

def grid(nx,ny):
    return np.meshgrid(np.linspace(0,1,nx),np.linspace(0,1,ny))

# Linha da folha, largura até a têmpora, profundidades no eixo da face,
# rebordo orbital, zigoma, plano pré-auricular, parietal lateral e nuca.
marcos=np.array([
 [97, .38,  9,  9,  9,  9,  9,  8],
 [99, 16, 24, 23, 20, 15,  9, -9],
 [106,34, 46, 44, 36, 25, 10,-25],
 [119,49, 66, 62, 53, 36, 10,-46],
 [135,59, 78, 73, 62, 40,  9,-58],
 [155,65, 85, 81, 69, 44,  7,-65],
 [171,66, 88, 85, 74, 48,  7,-67],
 [181,65, 89, 86, 75, 48,  8,-66],
 [190,64, 85, 81, 72, 46,  9,-65],
 [197,63, 84, 79, 71, 45,  9,-63],
 [207,61, 85, 81, 72, 46, 10,-59],
 [218,58, 85, 82, 73, 47, 11,-53],
 [230,55, 85, 81, 70, 46, 12,-46],
 [240,52, 87, 81, 68, 43, 13,-42],
 [249,49, 88, 80, 66, 42, 13,-39],
 [256,46, 84, 77, 62, 40, 15,-34],
 [263,40, 80, 75, 62, 43, 18,-19],
 [269,34, 79, 75, 64, 48, 25,  2],
 [276,26, 79, 76, 68, 56, 39, 19],
 [284,17, 78, 76, 72, 66, 56, 42],
 [290,10, 74, 73, 71, 68, 64, 58],
 [293, .35,70,70,70,70,70,69]
],float)
profile=PchipInterpolator(marcos[:,0],marcos[:,1:])
nose=PchipInterpolator([185,197,204,212,219,225,228,232,236,241],
                       [88,84,87,92,97,101,100,94,88,87])

def front(x,y):
    # Interpolação por planos entre o dorso e a lateral da face.
    w,p0,p1,p2,p3,temple,back=np.moveaxis(profile(y),-1,0)
    a=np.abs(x)
    f=np.clip(a/w,0,1)
    # Hermite por coluna. A derivada compartilhada arredonda a passagem
    # da órbita ao zigoma e impede vincos planos nas bochechas.
    samples=(p0,p1,p2,p3,temple)
    keys=[0,.42,.72,.92,1]
    slopes=[(b-a)/(keys[k+1]-keys[k]) for k,(a,b) in enumerate(zip(samples,samples[1:]))]
    deriv=[0]+[2*a*b/np.minimum(-1e-6,a+b) for a,b in zip(slopes,slopes[1:])]+[1.18*slopes[-1]]
    z=p0.copy()
    for i in range(4):
        h=keys[i+1]-keys[i]
        t=np.clip((f-keys[i])/h,0,1)
        z+=(samples[i+1]-samples[i])*smooth(t)+h*t*(1-t)*((1-t)*deriv[i]-t*deriv[i+1])
    t=smooth((y-180)/8)*smooth((244-y)/6)
    z+=(nose(np.clip(y,185,241))-p0)*bell(a/np.interp(y,[197,219,225,234],[6,5,6,5]))*t
    def adj(ax,ay,b,h):
        return bell((a-ax)/b)*bell((y-ay)/h)
    z+=smooth((1-f)/.19)*(
        2.4*adj(9,232,4,4)-1.6*adj(8,235,2,1.55)
        -2.5*adj(28,198,17,8)+1.8*adj(31,182,15,4.8)
        +2.7*adj(34,216,14,11)-1.2*adj(14,250,7,8)
        +1.35*adj(5,254,11,2.9)+2.1*adj(0,260,16,3)
        -1.1*adj(0,265,13,3)+.8*adj(0,276,13,5))
    return z

def anatomy(a,b,emit):
    # Apenas pele na testa, sobrancelhas e pálpebras têm peças próprias.
    skin=b if b is not None else a
    cream=np.array([255.,220.,190.])
    def tint(x,y,z,q):
        sx=x*np.interp(y,[150,197,220,255,293],[.96,1,.98,.99,.95])+314.7
        sy=np.interp(y,[97,166,183,197,217,236,257,264,293],[39,108,123,138.5,159,178.5,200.8,208,237])
        paint=rgb(skin,sx,sy) if b is not None else rgb(a,290.6+x,y)
        # A franja cruza as sobrancelhas na folha vestida. Reconstituir
        # a testa limpa e restringir a tinta original às feições descobertas.
        brow=smooth((y-193)/6)
        cheek=smooth((y-202)/12)
        clear=brow*smooth((.90-np.abs(q))/.21)
        clear*=1-smooth((y-272)/11)
        clear*=1-(1-cheek)*smooth((np.abs(x)-9)/5)*(1-smooth((y-200)/5))
        clear*=1-(1-cheek)*smooth((np.abs(x)-38)/4)
        clear*=1-(y>269)*(1-smooth((paint[...,0]-150)/52))
        bare=rgb(a,290.6+.97*x,np.maximum(102,y))
        bad=(bare[...,2]>226)|(bare[...,0]<192)
        bare=np.where(bad[...,None],cream,bare)
        strength=.34*(1-smooth((y-160)/16))+.24*smooth((y-215)/14)*(1-smooth((y-264)/15))
        bare=mix(cream,bare,strength*smooth((.91-np.abs(q))/.26))
        bare*=1-(.036*bell((y-191)/6)*bell((np.abs(x)-28)/18))[...,None]
        paint=mix(bare,paint,clear)
        side=rgb(b,760+z,y-58) if b is not None else rgb(a,765-z,y)
        valid=(side[...,0]>185)&(side[...,2]<222)
        side=np.where(valid[...,None],side,cream*[.91,.86,.82])
        paint=mix(paint,side,.38*smooth((np.abs(q)-.78)/.19)*(1-smooth((y-264)/12)))
        return paint*(1-.13*smooth((y-260)/30)*smooth((58-z)/28))[...,None]

    def mand(x,y,z):
        mid=smooth((z-20)/55)
        fall=1-smooth((y-257)/56)
        span=np.maximum(0,1-(x/19.8)**2)**1.1
        widen=span*(1-smooth((y-257)/21))
        return xyz(.45*np.sign(x)*widen,(6.55*widen+3.05*smooth((y-257)/21))*mid,
                   (-2.6*widen-1.5*(1-fall))*mid)
    # A linha comum do corte acompanha a curvatura dos lábios. A abertura
    # desaparece nas comissuras, preservando a continuidade com as bochechas.
    for lower in (False,True):
        rows=(np.r_[np.linspace(97,170,59,endpoint=False),np.linspace(170,257,213)] if not lower
              else np.linspace(257,293,83))
        q,y=np.meshgrid(np.linspace(-1,1,373),rows)
        x=q*profile(y)[...,0]
        z=front(x,y)
        bend=.95*((x/18)**2-.7)*bell(x/20)*bell((y-257)/6)
        y+=bend
        pigment=tint(x,y,z,q)
        move=mand(x,y,z) if lower else xyz(0,-1.2*np.maximum(0,1-(x/19.8)**2)**1.1*bell((y-257)/7),0)
        emit('cabeca.queixo' if lower else 'cabeca.face',xyz(x,y,z),pigment.clip(0,255),falar=move)

    # Perfil temporal e nuca guiados pelos extremos medidos do perfil.
    q,y=np.meshgrid(np.linspace(-1,1,139),np.r_[np.linspace(97,170,59,endpoint=False),
                    np.linspace(170,257,212,endpoint=False),np.linspace(257,293,83)])
    w,_,_,_,_,frontier,back=np.moveaxis(profile(y),-1,0)
    x=q*w
    z=back+(frontier-back)*np.interp(np.abs(q),[0,.26,.58,.8,.94,1],[0,.04,.165,.34,.59,1])
    side=rgb(a,765-z,y)
    valid=(side[...,0]>165)&(side[...,2]<220)
    color=mix(cream*[.88,.82,.76],side,.42*valid)
    emit('cabeca.nuca',xyz(x[:,::-1],y,z),color[:,::-1].clip(0,255),falar=mand(x[:,::-1],y,z)*smooth((y-257)/4)[...,None])

    # Superfície interna da boca, com mucosa, língua e incisivos superiores.
    u,v=grid(101,29)
    x=(u-.5)*40
    aperture=np.maximum(0,1-(x/19.8)**2)**1.1
    base=257+.95*((x/18)**2-.7)*bell(x/20)
    y=base+.65*(v-.5)
    z=front(x,257+0*x)-.48-.85*bell((v-.5)/.38)
    top=-1.2*aperture
    bottom=mand(x,base,z)
    shift=xyz(0,top*(1-v),0)+bottom*v[...,None]
    c=mix(np.array([42,18,24]),np.array([166,68,65]),smooth((v-.61)/.27)*aperture)
    c=mix(c,[242,219,196],.92*(1-smooth((v-.17)/.07))*smooth(aperture/.36))
    emit('cabeca.boca',xyz(x,y,z),c,falar=shift)

def eyes(a,b,emit):
    for side,label in [(-1,'E'),(1,'D')]:
        u,v=grid(96,45)
        inner,outer=(297.3,269.3) if side<0 else (331.,359.8)
        x0=inner+(outer-inner)*u
        top=PchipInterpolator([0,.18,.47,.72,.91,1],[139.8,136.2,134.45,134.75,135.95,137.3])(u)
        low=PchipInterpolator([0,.18,.47,.72,.91,1],[139.8,142.8,144.4,143.8,140.5,137.3])(u)
        f=4*u*(1-u)
        def patch(name,xp,yp,motion,depth,c):
            x=xp-314.7
            y=yp+58.5
            z=front(x,y)+depth
            endz=front(x,y+motion)+depth
            emit('cabeca.'+name+label,xyz(x,y,z),c.clip(0,255),piscar=xyz(0,motion,endz-z))
        target=top+.79*(low-top)
        yp=top+v*(low-top)
        if b is None:
            # As íris do manequim da primeira folha são mais expostas.
            src0,src1=(273.,244.4) if side<0 else (309.,337.)
            srcx=src0+(src1-src0)*u
            hi=PchipInterpolator([0,.18,.47,.72,.91,1],[197.7,192.9,191.4,192.3,194.5,196.2])(u)
            lo=PchipInterpolator([0,.18,.47,.72,.91,1],[197.7,202.8,204.3,203.1,199.5,196.2])(u)
            x0=srcx+24.1
            top=hi-58.5
            low=lo-58.5
            target=top+.79*(low-top)
            yp=top+v*(low-top)
            tint=rgb(a,srcx,yp+58.5)
        else:
            tint=rgb(b,x0,yp)
        patch('olho',x0,yp,.988*(target-yp),.42+f*(.65+1.4*4*v*(1-v)),tint)
        # Arco medido, do canto medial à cauda temporal da sobrancelha.
        xb=side*(10+36*u)
        yb=PchipInterpolator([0,.19,.55,.77,1],[184.7,182,181,181.3,183.4])(u)
        width=PchipInterpolator([0,.16,.42,.75,1],[.09,3.3,3.65,2.4,.08])(u)
        if b is None:
            xb=side*(13+36*u)
            yb=PchipInterpolator([0,.2,.52,.79,1],[182.4,179.2,178.1,178.8,182.7])(u)
            width*=1.2
        yb+=(v-.5)*width
        pigment=mix(np.array([22.,16.,17.]),[59.,38.,29.],.15+.65*v)
        emit('cabeca.sobrancelha'+label,xyz(xb,yb,front(xb,yb)+.43+.48*4*v*(1-v)),pigment)
        # Cílios e pálpebra acompanham o mesmo arco do olho aberto ao fechado.
        for up in (True,False):
            border=top if up else low
            edge=(v-.5)*(.26+f*(1.53 if up else .63))
            col=[27,20,24] if up else [156,99,77]
            patch('cilio' if up else 'limbo',x0,border+edge,target-border,.72+f*.87,
                  np.broadcast_to(np.array(col,float),(*u.shape,3)))

def ears(a,b,emit):
    u,v=grid(61,77)
    for s,label in [(-1,'E'),(1,'D')]:
        line=[0,.08,.23,.47,.7,.91,1]
        h=PchipInterpolator(line,[[68,-20,-17],[73,-22,-12],[75,-25,-4],[75,-23,1],
                                    [71,-17,3],[64,-10,2],[58,-6,-2]])(v)
        z=mix(h[...,1:2],h[...,2:3],u)[...,0]
        x=h[...,0]*(1-u)+u*(54-5*v)+6.5*u*(1-u)
        y=188+51*v
        rim=bell((u-.25)/.1)*bell((v-.44)/.36)
        x+=2.1*rim-2.6*bell((u-.46)/.14)*bell((v-.55)/.2)
        color=rgb(b,752+(z+10)*1.04,130+v*47) if b is not None else rgb(a,765-z,179+51*v)
        # Pigmentação amostrada dentro da hélice do perfil.
        color=np.where(((color[...,0]<78)|(color[...,2]>224))[...,None],[218,153,113],color)
        color=mix(color,rgb(a,290.6+s*(x-2),y),.5*smooth((.58-u)/.38))
        for back in (False,True):
            thick=14*u*(1-u)*smooth(v/.21)*smooth((1-v)/.18)
            pts=xyz(s*(x-(2.7*thick if back else 0)),y,z)
            pigment=mix(color,[181,116,82],.9*smooth(thick) if back else 0)
            emit('cabeca.orelha'+label+str(int(back)),pts,pigment.clip(0,255))

def hair(b,emit):
    # Perfil longitudinal da cabeleira da testa até a base da nuca.
    arcs=np.array([
      [90,10,33,34,33,30,28,23,20,17,15],
      [96,40,60,59,55,49,38,18,-1,-15,-24],
      [108,61,79,78,72,58,42,16,-14,-38,-56],
      [128,74,92,90,83,69,50,12,-28,-62,-77],
      [150,81,100,98,91,76,55,7,-41,-74,-84],
      [172,81,100,98,90,78,52,7,-41,-72,-82],
      [190,77,96,94,85,73,51,10,-40,-69,-76],
      [211,72,92,90,83,70,51,4,-39,-63,-69],
      [235,63,90,88,80,62,42,0,-36,-52,-59],
      [265,48,87,81,70,58,36,-4,-27,-44,-51]
    ])
    arc=PchipInterpolator(arcs[:,0],arcs[:,1:])
    xr=np.array([0,.32,.61,.83,.95,1,.91,.58,0])
    cx=CubicSpline(np.arange(9),xr)
    def sample(t,y):
        p=arc(y)
        x=cx(t)*p[...,0]
        z=np.zeros_like(t)
        for i in range(9):
            z+=p[...,1+i]*np.maximum(0,1-np.abs(t-i))
        return x,z
    def pigment(x,y,z):
        fp=rgb(b,315+x,y-58)
        sp=rgb(b,760+z,y-58)
        c=mix(fp,sp,smooth((48-z)/46))
        default=[19.,27.,32.]
        return mix(default,c,smooth((77-c[...,0])/38)).clip(5,100)
    count=0
    for s in (-1,1):
        u,v=grid(186,136)
        t=u*8
        end=PchipInterpolator([0,.8,1.6,2.55,3,3.55,4.3,4.9,5.4,5.9,6.4,7.5,8],
                              [155,145 if s>0 else 151,141 if s>0 else 150,155,175,187,199,188,185,205,237,249,249])(t)
        end+=2.1*np.sin(9*t)+1.5*np.sin(14*t)
        y=90+v*(end-90)
        x,z=sample(t,y)
        pts=xyz(s*x,y,z)
        c=pigment(s*x,y,z)
        emit('cabelo.base'+str(s),pts,c)

    # Cada mecha se abre da raiz e afila até a ponta em superfícies arqueadas.
    def lock(path,width,n,shade=1):
        nonlocal count
        count+=1
        u,v=grid(19,56)
        path=np.array(path,float)
        curve=CubicSpline(np.linspace(0,1,len(path)),path)
        along=curve(v)
        tangent=curve(v,1)
        cross=np.cross(tangent,np.array(n,float))
        cross/=np.maximum(.001,np.linalg.norm(cross,axis=-1,keepdims=True))
        normal=np.cross(cross,tangent)
        normal/=np.maximum(.001,np.linalg.norm(normal,axis=-1,keepdims=True))
        spread=PchipInterpolator([0,.24,.49,.79,1],[.15,.78,1,.52,.008])(v)
        w=2*u-1
        relief=(1-w*w)*spread*(.26+.055*np.sin(9*w+v))*width
        ribbon=along+cross*(spread*width*w)[...,None]+normal*relief[...,None]
        x,y,z=np.moveaxis(ribbon,-1,0)
        c=pigment(x,y,z)
        streak=.78+.22*bell((w-.13)/.53)+.2*bell((w+.43)/.084)+.12*bell((w-.5)/.095)
        light=.76+.49*bell((v-.39)/.13)+.18*bell((v-.69)/.26)
        c=mix(c,[23.,31.,37.],.44)*shade*(streak*light)[...,None]
        emit('cabelo.mecha%03d'%count,ribbon,c.clip(0,255))

    for target,start,reach,w in [
      (-61,206,39,10),(-57,194,58,10),(-49,188,74,10),(-43,178,83,9),
      (-55,185,72,10),(-46,179,83,12),(-51,193,80,7),(-40,184,89,6),(-29,166,101,12),
      (-34,177,98,6),(-19,177,102,10),(-13,184,99,6),(-1,176,104,8),(19,168,100,9),
      (29,155,100,9),(44,175,91,11),(50,178,84,10),(57,193,71,7),
      (-35,181,87,8),(-25,179,93,8),(-16,184,95,9),(-9,191,96,13),
      (11,180,95,7),(39,182,87,8),(51,184,71,9),(57,203,59,10),(62,208,44,9)]:
        lock([(36,110,69),(.63*target+18,125,91-.003*target**2),
              (target+.17*(32-target),min(start-15,156),108-.009*target**2),
              (target,start,reach)],w,[target/78,.02,1])
    for s in (-1,1):
        # Mechas temporais, costeletas e pontas curtas da nuca.
        for j in range(10):
            target=[(90,174,36),(84,198,20),(76,216,7),(80,183,-4),
                    (84,155,-17),(78,184,-38),(71,207,-47),(51,226,-53),
                    (44,241,-50),(36,256,-47)][j]
            x,y,z=target
            lock([(31,113,57),(s*64,119,36+.65*z),(s*(82-4*max(0,j-4)),.57*y+54,z+16),(s*x,y,z)],
                 11,[s,0,.18],.97)
        for j in range(7):
            f=j/6
            x=46*(1-f)
            lock([(26,99,42),(s*x,103,-48),(s*x*1.19,162,-71-16*f),
                  (s*x,214,-63-9*f),(s*x,250+13*np.sin(j*4),-50-8*f)],
                  10,[s*(1-f),0,-1],.92)
    for j,(x,y,z) in enumerate([(-81,117,8),(-53,88,8),(-10,88,49),(18,80,40),
                                  (51,86,53),(77,124,63),(-96,167,29),(88,173,38)]):
        lock([(39,120,65),(x*.36+19,104,63),(.78*x,.37*y+65,z+15),(x,y,z)],
             6+j%3,[0,-.45,1],1.15)
    # Fechamento da risca no topo.
    u,v=grid(27,19)
    x,z=sample(u*8,90+0*u)
    emit('cabelo.coroa',xyz(x*(v*2-1),90-1.2*4*v*(1-v),z),np.broadcast_to([21.,27.,33.],(*u.shape,3)))

def gerar(a,b,emit):
    anatomy(a,b,emit)
    eyes(a,b,emit)
    ears(a,b,emit)
    hair(b,emit)

def gerar1(a,emit):
    """A primeira fase depende exclusivamente do manequim da folha 1."""
    anatomy(a,None,emit)
    eyes(a,None,emit)
    ears(a,None,emit)
