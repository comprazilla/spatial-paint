"""Trilhos anatômicos próprios em pixels da folha 1. Y cresce em direção ao chão."""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.integrate import cumulative_trapezoid

def bell(t):
    return np.exp(-t*t)

def smooth(t):
    q=np.clip(t,0,1)
    return q*q*(3-2*q)

def rails(keys,t):
    table=np.array(keys,float)
    return np.moveaxis(PchipInterpolator(table[:,0],table[:,1:])(t),-1,0)

def section(keys,n):
    k=np.array([*keys,keys[0]])
    return CubicSpline(np.arange(len(k)),k,bc_type='periodic')(np.arange(n)*(len(keys)/n)).T

def xyz(x,y,z):
    return np.stack(np.broadcast_arrays(x,y,z),-1)

def sample(image,x,y):
    return image[np.rint(y).astype(int),np.rint(x).astype(int)].astype(float)

# Superfícies fechadas sem vértices repetidos nas costuras.
def solid(emit,name,p,col,motion=None):
    h,w=p.shape[:2]
    def capped(a):
        return np.concatenate((a.reshape(-1,3),a[[0,-1]].mean(axis=1)))
    c=capped(np.broadcast_to(col,p.shape)).clip(0,255)
    points=capped(p)
    a=np.arange(h*w).reshape(h,w)
    b=np.roll(a,-1,axis=1)
    first=np.full(w,h*w)
    tri=np.vstack((np.stack([a[:-1],b[:-1],a[1:]],-1).reshape(-1,3),
                   np.stack([b[:-1],b[1:],a[1:]],-1).reshape(-1,3),
                   np.stack([first,b[0],a[0]],-1),np.stack([first+1,a[-1],b[-1]],-1)))
    # O eixo vertical invertido no carregamento muda a orientação.
    i,j,k=points[tri].transpose(1,0,2)
    if (i*np.cross(j,k)).sum()>0:tri=tri[:,[0,2,1]]
    emit(name,points,c,tri,**({} if motion is None else {'fechar':capped(motion)-points}))

# A seção da polpa é mais cheia na face palmar e achatada no leito ungueal.
PAD=[(-1,-.09),(-.84,-.66),(-.39,-.96),(.24,-.98),(.8,-.72),
     (1,-.12),(.91,.53),(.55,.87),(0,1),(-.57,.88),(-.89,.58)]
PALM=[(-.97,-.25),(-1,-.64),(-.71,-.94),(-.28,-1),(.38,-.87),
      (.86,-.55),(1,-.15),(.97,.34),(.77,.78),(.41,.99),
      (-.22,.92),(-.77,.71),(-.95,.37),(-.81,.09)]

def skin(a,p,hand):
    """Projeta só pigmentos de pele, sem levar o contorno da folha para o volume."""
    import cv2
    x,y,z=p.transpose(2,0,1)
    def project(px):
        # Filtragem normalizada em torno do ponto projetado. O fundo branco
        # e o traço de contorno não entram nem no peso nem no pigmento.
        l,t=int(px.min())-10,int(y.min())-10
        patch=a[t:int(y.max())+12,l:int(px.max())+12].astype('f')
        R,G,B=patch.transpose(2,0,1)
        mask=((R>175)&(R-B>32)&(G-B>8)&(G>119)&(G<239)).astype('f')
        weighted=np.dstack((patch*mask[...,None],mask))
        blurred=cv2.GaussianBlur(weighted,(17,17),2.7)
        hit=cv2.remap(blurred,(px-l).astype('f'),(y-t).astype('f'),cv2.INTER_LINEAR)
        return hit[...,:3],hit[...,3:]
    front,wf=project(290+x)
    side,ws=project(765-z)
    k=.48 if hand else .34
    # Referência local para a face oculta, amostrada no antebraço ou canela.
    swatch=a[708:735,457:478] if hand else a[1290:1320,371:389]
    neutral=np.median(swatch,axis=(0,1))
    weight=(1-k)*wf+k*ws
    return ((1-k)*front+k*side+neutral*.32)/(weight+.32)

def digit(emit,a,s,i,keys,rad,hand):
    suffix='.D' if s<0 else '.E'
    name=('mao.' if hand else 'pe.')+'dedo'+str(i+1)
    path=PchipInterpolator([0,.36,.69,1],np.array(keys,float))
    # Firma os nós interfalângicos e gira as seções junto com cada falange.
    if hand:
        # Flexão progressiva com comprimento de arco constante. A referência
        # dorsal também gira para a unha não virar quando o dedo passa de 90°.
        v=np.linspace(0,1,301)
        angle=.43*smooth((v-.08)/.13)+.94*smooth((v-.30)/.18)+.54*smooth((v-.61)/.15)
        if i==0:angle*=.16
        def rotate(vec,ang):
            j=2 if i==0 else 0
            u,h=vec[...,j],vec[...,1]
            co,si=np.cos(ang),np.sin(ang)
            out=np.broadcast_to(vec,ang.shape+(3,)).copy()
            out[...,j]=u*co-h*si
            out[...,1]=u*si+h*co
            return out
        arc=path(0)+cumulative_trapezoid(rotate(path(v,1),angle),v,axis=0,initial=0)
        flex=CubicSpline(v,arc)
    def frame(t,closed):
        curve=flex if closed else path
        p=curve(t)
        tangent=curve(t,1)
        dorsal=np.array([1.,0.,.05]) if hand else np.array([0.,-1.,0.])
        if hand and i==0:dorsal=np.array([-.86,0.,.51])
        if closed:dorsal=rotate(dorsal,np.interp(t,v,angle))
        def norm(v):return v/np.linalg.norm(v,axis=-1,keepdims=True)
        d=norm(tangent)
        lateral=norm(np.cross(d,dorsal))
        return p,lateral,np.cross(lateral,d)
    def build(t,q,r,closed=False):
        p,b,n=frame(t,closed)
        scale=rails([(0,1.02),(.22,.94),(.355,1.045),(.54,.91),(.68,.99),
                     (.79,.93),(.89,.915),(.96,.81),(.99,.56),(1,.23)],t)[0]
        return (p+rad*scale[...,None]*(q[...,None]*b+r[...,None]*n*(.93 if hand else .84)))*[s,1,1]
    t=np.unique(np.r_[np.linspace(0,1,33),.33,.35,.37,.66,.68,.70,.96,.98,.99])[:,None]
    q,r=section(PAD,20)
    p=build(t,q,r)
    # Dobras arqueadas, luz sobre os nós e sombra quente entre os dedos.
    dorsal=smooth((r+.06)/.8)
    crease=t+.022*q*q
    joints=bell((crease-.37)/.022)+.8*bell((crease-.70)/.02)
    ridge=bell((crease-.32)/.042)+bell((crease-.65)/.038)
    shadow=.14*bell(t/.17)+.105*abs(q)**4+.09*smooth(-r)
    shadow+=joints*(.095+.085*smooth(-r))-.052*ridge*dorsal
    pigment=skin(a,p,hand)
    color=pigment-shadow[...,None]*[190,248,231]
    color-=bell((t-.89)/.19)[...,None]*[0,10,9]
    solid(emit,name+suffix,p,color,build(t,q,r,True) if hand else None)
    # Lâmina curta de cantos arredondados acompanhando o plano dorsal.
    t=np.linspace(.766 if hand else .695,.944,17)[:,None]
    u=(t-t.min())/np.ptp(t)
    q,r=section([(-1,0),(-.94,.8),(0,1),(.94,.8),(1,0),(.82,-1),(0,-1),(-.82,-.8)],24)
    q=q*(.67 if hand else .73)*(1-.38*(u*2-1)**6)
    edge=np.maximum(abs(q)/.73,abs(2*u-1))
    r=1-.42*q*q+(.07+.44*r)/rad
    nail=build(t,q,r)
    bed=np.median(pigment[-9:],axis=(0,1))
    color=bed+[1,-9,-6]+smooth((u-.85)/.12)[...,None]*[4,19,16]
    color=color-smooth((edge-.76)/.24)[...,None]*[29,32,28]
    solid(emit,name+'.unha'+suffix,nail,color,build(t,q,r,True) if hand else None)

def shoe(emit,b,s,suffix):
    # Perfil da folha 2 voltado para a direita. Distâncias convertidas para a folha 1.
    def form(z):
        return rails([(-79,8,1414),(-76,24,1395),(-64,33,1385),(-42,37,1393),
                      (-12,36,1399),(13,37,1390),(31,39,1378),(48,41,1393),
                      (73,44,1410),(96,45,1420),(112,43,1422),(124,36,1426),
                      (133,24,1431),(137,9,1438)],z)
    def point(z,q,y):
        w,h=form(z)
        return xyz(s*(90+.16*(z+16)+w*q),y,z)
    def pigment(p):
        x,y,z=p.transpose(2,0,1)
        photo=sample(b,751+z,1489+(y-1464)*.91)
        luminance=photo.mean(axis=2)
        return np.where((luminance>149)&(luminance<251),luminance,229)
    def send(name,p,color):solid(emit,'tenis.'+name+suffix,p,color)
    z=np.linspace(-79,137,100)[:,None]
    w,h=form(z)
    lift=6*smooth((z-94)/43)
    q,r=section([(-.96,0),(-1,.17),(-1,.81),(-.95,.99),(-.41,1),(.41,1),
                 (.95,.99),(1,.81),(1,.17),(.96,0),(.4,.01),(-.4,.01)],64)
    p=point(z,1.036*q,1441+23*np.minimum(1,r)-lift)
    tone=1-.26*bell((r-.13)/.057)-.19*bell((r-.91)/.08)
    send('sola',p,tone[...,None]*[240,233,221])
    q,r=section([(-.97,0),(-1,.27),(-.96,.55),(-.75,.79),(-.45,.96),(0,1),
                 (.45,.96),(.75,.79),(.96,.55),(1,.27),(.97,0),(.37,-.014),(-.37,-.014)],104)
    p=point(z,q,1445-lift+(h-1445+lift)*r)
    cuts=bell((z-96+7*r)/1.6)+bell((z-47+22*r)/1.6)+bell((z+43+19*r)/1.55)
    collar=bell((r-.88)/.036)*smooth((25-z)/11)
    dark=smooth((r-.66)/.17)*smooth((-45-z)/13)
    tone=(.62+.38*pigment(p)/229)*(1-.21*cuts-.43*collar-.74*dark)
    send('couro',p,tone[...,None]*[244,239,231])
    # A gola acolchoada deixa entrever a pele sob a barra.
    q,v=section(PAD,40)
    y=np.linspace(1375,1414,12)[:,None]
    send('gola',xyz(s*(90+q*30),y,-16+36*v),[216,166,134])
    # Aplique lateral escuro com recorte curvo e borda afilada.
    for side in [-1,1]:
        Z=np.linspace(-68,33,67)[:,None]
        lo,hi=rails([(-68,.53,.58),(-47,.44,.56),(-12,.31,.55),(16,.24,.58),
                     (25,.31,.68),(29,.46,.76),(33,.78,.81)],Z)
        q,r=section(PAD,24)
        v=lo+(hi-lo)*(.5+.5*r)
        height=form(Z)[1]
        X=rails([(0,.97),(.27,1),(.55,.96),(.79,.75),(.96,.45),(1,0)],v)[0]
        send('faixa'+str(side+1),point(Z,side*(X+.013+.035*q),1445+(height-1445)*v),[61,58,55])
    # Tiras de ilhós e língua. O cadarço segue o dorso em seis cruzamentos.
    def dorsum(z,x,offset):
        w,h=form(z)
        return point(z,x/w,h+.236*(1445-h)*(x/w)**2+offset)
    for side in [-1,1]:
        Z=np.linspace(28,89,35)[:,None]
        send('ilhoseira'+str(side+1),dorsum(Z,side*(17+5*q),-1.4+r*2),[223,215,204])
    X=np.linspace(-1,1,25)[:,None]
    for j in range(6):
        for side in [-1,1]:
            Z=34+9*j+side*X*4.5+2.15*q
            send('laco'+str(2*j+(side+1)//2),dorsum(Z,16.8*X,-3.95+1.16*side+1.36*r+1.64*X**4),
                 (1-.22*abs(q)**4)[...,None]*[249,245,236])
    # Laçadas presas no último cruzamento.
    for side in [-1,1]:
        t=np.unique(np.r_[np.linspace(0,1,33),.33,.35,.37,.66,.68,.70,.96,.98,.99])[:,None]
        x,y,z=rails([(0,0,1376,32),(.27,17,1373,29),(.48,27,1378,35),
                     (.63,24,1382,42),(.9,7,1378,36),(1,0,1376,31)],t)
        send('no'+str(side+1),point(z+q*2.1,side*x/form(z)[0],y+1.6*r),[245,239,226])

def gerar(a,b,emit):
    from maos import hand
    from pes import foot
    for s,suffix in ((-1,'.D'),(1,'.E')):
        hand(emit,a,s,suffix)
        foot(emit,a,s,suffix)
        if b is not None:shoe(emit,b,s,suffix)
