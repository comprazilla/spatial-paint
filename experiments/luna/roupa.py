"""Modelagem do conjunto de Luna. O corte usa as medidas das quatro guias.
A frente em U e as costas nadador se encontram no alto da clavícula.
Cada peça tem campo próprio de relevo e costura em coordenadas de repouso.
"""
import numpy as np

def bell(x,w=1):
    return np.exp(-(x/w)**2)

def edge(d):
    return np.clip(1-np.abs(d),0,1)

def vestir(emit,kind,x,y,z,j,ratio,q,center,right,skin):
    torso=kind=='torso'
    a=249-x
    front=z>center
    tone=ratio*ratio
    if torso:
        # Contornos internos e externos das alças em cada vista.
        inner=np.interp(y,[182,197,211,223,230,235,238,239],[27,31,32,31,27,19,10,0])
        outer=np.interp(y,[182,200,220,237,253,274],[34,41,46,54,65,80])
        racer=np.interp(y,[182,191,203,219,235,250,261,270,275],[35,39,28,19,17,27,51,61,75])
        neck=np.where(front, np.where(y>=239,y-239+.015*a*a,a-inner),y-195+.011*a*a)
        opening=np.where(front,outer-a,racer-a)
        # Fundo da cava no plano da axila. O corte usa profundidade
        # absoluta para ficar contínuo quando a largura do tórax muda.
        rim=y-265+.081*(z+16)**2
        side=np.where(z>=-16,outer-a,racer-a)
        side=np.maximum(side, y-265)
        armhole=np.minimum(side,rim)
        armhole=np.where(y<218,opening,armhole)
        hem=305+.0024*a*a+3.5*(1-np.clip(ratio,-1,1))-y
        top=np.minimum.reduce((neck,armhole,hem,y-184))
        # Face superior das alças atravessa o plano do ombro.
        bridge=np.minimum.reduce((a-28-.24*(y-184),36-a,y-184,195-y))
        top=np.maximum(top,bridge)
    else:
        top=np.full_like(y,-100.)
    waist=y-361+(-5*np.clip(ratio,-1,1))+.0026*a*a
    hemline=480-.0016*a*a+3*(1-np.clip(ratio,-1,1))-y
    shorts=np.minimum(waist,hemline)
    d=np.maximum(top,shorts)
    selected=d>=0
    active=top>=0
    # Base esportiva neutra.
    skin[selected]=[55,63,77]+tone[selected,None]*[9,11,13]
    if not selected.any(): return
    # Viradas de tecido com dupla costura, elástico e pregas do cós.
    seam=waist-24
    if torso:
        band=hem-17
        cup= y-284-5*bell(a-30,18)
        under=front*(.9*bell(cup,3)+.35*bell(cup+5,7))
        sheen=bell(a-30,19)*bell(y-254,13)
        rib=np.cos(a*1.7+.015*(y-244))
        knit=18*tone+11*sheen-18*under+1.35*rib
        knit+=-9*edge(band)+6*edge(band-1.3)
        knit+=-10*edge(armhole-3)+5*edge(armhole-4.3)
        knit-=8*bell(a,6)*bell(y-270,8)
        knit-=10*front*bell(y-276+3*bell(a,10),1.4)*bell(a,17)
    else:
        knit=0
    fold=y-(456-.86*a+.0045*a*a)
    crease=bell(fold,2)+.55*bell(fold-6,1.3)
    wet=bell(a-50,21)*bell(y-453,28)
    panel=20*tone+11*wet-14*np.clip(ratio*4,0,1)*crease-10*bell(a,4)
    panel-=np.clip(-ratio*2,0,1)*(9*bell(a,2.2)+7*bell(y-457+.003*a*a,2.5)*bell(a,24))
    panel+=-13*edge(seam)+6*edge(seam-1.15)
    panel+=-8*edge(seam+2.35)-7*edge(hemline-5)
    panel-=10*edge((ratio-.22)*40)
    value=np.where(active,knit,panel)
    value+=-12*edge(d-.65)+6*edge(d-2.4)-9*edge(d-3.8)
    col=np.array([24,23,27])+value[:,None]*[1.05,1,.98]
    col=np.clip(col,11,75)
    # É feita uma passagem contínua de debrum em relevo nas bordas.
    relief=2.25+.84*bell(d-1.3,1.4)+.37*edge(seam-1.5)
    if torso:
        dx=-np.minimum(a/48,1)
        dz=ratio
    else:
        dx=(q-.5)*2
        dz=ratio
    offset=relief/np.maximum(.52,np.hypot(dx,dz))
    if torso:
        # A costura superior abraça a curva sobre o trapézio.
        lift=np.clip((201-y)/14,0,1)*np.clip((46-a)/13,0,1)
        dx=dx*(1-lift)
        y=y-lift*relief*.86
    xx=x+offset*dx
    zz=z+offset*dz
    def deposit(xx,yy,zz,mask,color):
        emit((498-xx if right else xx)[mask],yy[mask],zz[mask],j[mask],color[mask],color[mask],tag=101)
    deposit(xx,y,zz,selected,col)
    # Bainha dobrada para dentro.
    border=selected&(d<.8)
    for w in [.21,.44,.7]:
        deposit(x+w*dx*offset,y,z+w*dz*offset,border,col*.59)
