"""Luna. Trilhos em pixels da guia 498 × 896. As vistas não têm a mesma rotação."""
from pathlib import Path
import cv2
from orelhas import orelha
import numpy as np
from scipy.interpolate import PchipInterpolator

def sheet(name):
    path = Path(__file__).resolve().parents[2] / 'src/assets/images' / ('luna '+name)
    data = cv2.imread(str(path))[:,:,::-1].copy()
    def sample(x,y):
        u,v = np.broadcast_arrays(x*data.shape[1]/498,y*data.shape[0]/896)
        return np.concatenate([cv2.remap(data,xx,yy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) for xx,yy in zip(*[np.array_split(k.astype("f"),1+k.size//30000) for k in (u,v)])]).reshape(u.shape+(3,)).astype(float)
    return sample

def mix(a,b,t):
    return a+(b-a)*np.clip(t,0,1)[...,None]

def build(emit):
    skin,hair,side,back = map(sheet,['frente careca','frente cabelo.webp','lateral.webp','costa.webp'])
    # Altura, semilargura, centro do rosto sem nariz, maçã, têmpora, occipital.
    rails = np.array([
        [34,1,-12,-13,-14,-16],[38,19,4,1,-14,-32],[47,33,17,12,-14,-48],
        [65,43,28,22,-15,-58],[85,46,31,25,-16,-61],[102,44,29,23,-16,-59],
        [116,40,26,22,-15,-55],[127,37,26,22,-14,-51],[137,33,26,19,-13,-46],
        [148,27,23,16,-10,-34],[155,20,19,14,-3,-18],[163,9,17,14,7,1],[168,1,14,13,12,11]])
    perfil=PchipInterpolator(rails[:,0],rails[:,1:])
    def arc(y,t):
        w,f,c,m,b=perfil(y).T
        a=np.interp(t,[0,.28,.43,.5,.64,.82,1],[0,.69,.964,1,.90,.54,0])
        z=np.select([t<.28,t<.5,t<.64,t<.82],
                    [f+(c-f)*(t/.28)**2,c+(m-c)*np.maximum(0,(t-.28)/.22)**1.8,
                     m+(b-m)*.56*((t-.5)/.14),m+(b-m)*(.56+.3*(t-.64)/.18)],
                    b+(m-b)*.14*((1-t)/.18)**2)
        return w*a,z
    y,t=np.mgrid[34:168:294j,0:1:386j].reshape(2,-1)
    a,z=arc(y,t)
    def relief(x0,y0,w,h):
        return np.exp(-((a-x0)/w)**2-((y-y0)/h)**2)*(t<.43)
    z+=9*relief(0,133,5,6)+3*relief(0,124,4,12)-3*relief(21,115,12,7)
    z+=2*relief(21,126,10,6)+.7*relief(0,148,9,4)-.7*relief(0,154,7,1.65)
    ex,ey,ez,ear_color=orelha(arc)
    # Linha do encontro dos lábios e amplitude de abertura em cada coluna.
    def seam(d):
        return 149.65-.72*(d/10)**2+.09*np.exp(-(d/1.8)**2)
    def deposit(x,y,z,col,tag):
        emit(x,y,z,2,col,col,tag=tag)
    for s in [-1,1]:
        x=250+s*a
        front=skin(x,y)
        # Pigmento contínuo da coroa à nuca. A lateral da cabeça não
        # reutiliza a sobrancelha, o contorno, a boca nem o branco da folha.
        def ease(f):
            u=np.clip(f,0,1)
            return u*u*(3-2*u)
        shade=.24*ease((y-67)/85)+.20*ease((4-z)/68)+.26*ease((y-132)/25)
        base=mix(np.array([255,218,184]),np.array([234,166,133]),shade)
        highlight=np.exp(-((x-271)/6)**2-((y-55)/5)**2)*ease((z-5)/10)
        base=mix(base,np.array([255,248,232]),.60*highlight)
        facial=ease((.37-t)/.12)*ease((y-72)/25)*ease((166-y)/9)
        rgb=mix(base,front,facial)
        rgb=mix(rgb,np.array([255,212,179]),ease((y-138)/6)*ease((159-y)/5)*ease((16-a)/4)*facial)
        shadow=ease((y-136)/23)*ease((13-z)/26)
        rgb*=1-.11*shadow[:,None]
        # Limpar pigmentos fixos antes de abrir as órbitas. Os tons vêm das bochechas.
        center=249.4+s*21.4
        offset=-.45*s
        q=(x-center)*s
        edit=(t<.4)&(q>-15)&(q<18)&(y>96)&(y<125)
        rgb[edit]=mix(rgb[edit],skin(x[edit],np.full(edit.sum(),94.)),
                      ease(np.minimum.reduce([(q[edit]+15)/4,(18-q[edit])/6,(y[edit]-96)/4,(125-y[edit])/3])))
        def margins(q):
            top=np.interp(q,[-12,-8,-3,3,8,11,12],[118,114.8,112.1,111.6,112.2,114,115])
            bottom=np.interp(q,[-12,-7,-2,4,9,12],[118,121.1,122.4,122,119.9,115])
            return top+offset,bottom+offset
        top,bottom=margins(q)
        hole=(q>-12)&(q<12)&(y>top)&(y<bottom)&(t<.36)
        # Fundo da órbita, atrás da esclera, para não deixar a lateral vazada.
        orbital=26.2-.23*q-.029*q*q-.052*(y-117-offset)**2
        depth=np.minimum(z,orbital-.55)
        deposit(x[hole],y[hole],depth[hole],np.array([209,138,111]),1)
        keep=~(hole|((a<9.7)&(t<.32)&(abs(y-seam(a))<.7)))
        deposit(x[keep],y[keep],z[keep],rgb[keep],1)

        # Córnea e íris em planos de profundidade distintos, curvados até os cantos.
        def cornea(q,h):
            return 26.2-.23*q-.029*q*q-.052*(h-117-offset)**2
        q,v=np.mgrid[-12.2:12.2:123j,0:1:63j].reshape(2,-1)
        top,bottom=margins(q)
        h=top-.35+v*(bottom-top+.7)
        white=mix(np.array([183,152,145]),np.array([255,247,240]),v*2.3)
        deposit(center+s*q,h,cornea(q,h),white,2)
        # Recorte da íris observada. Completar os polos atrás das pálpebras.
        dx,dy=np.mgrid[-6.6:6.6:81j,-6.6:6.6:81j].reshape(2,-1)
        radius=np.hypot(dx,dy)
        sel=radius<6.26
        dx,dy,radius=dx[sel],dy[sel],radius[sel]
        h=117.6+offset+dy
        iris=skin(center-.65*s+dx*.85,h)
        iris=mix(iris,np.array([33,30,42]),np.maximum((radius-5.35)/.9,(-dy-3)/2))
        deposit(center+dx,h,cornea(dx*s,h)+.38,iris,3)
        # A pálpebra se estende da dobra até a margem móvel.
        for upper in [True,False]:
            q,v=np.mgrid[-12:12:126j,0:1:62j].reshape(2,-1)
            top,bottom=margins(q)
            line=top if upper else bottom
            h=line+(-4 if upper else 3)*v
            col=skin(center+s*q,np.where(upper,94+v,125+v))
            if not upper:
                col=mix(col,np.array([127,68,56]),np.clip(1-v*10,0,1)*np.clip((q-2)/4,0,.82))
            deposit(center+s*q,h,cornea(q,h)+1.0+.4*v,col,4 if upper else 13)
        q,v=np.mgrid[-12.5:16.5:165j,0:1:19j].reshape(2,-1)
        top,_=margins(q)
        width=np.interp(q,[-12.5,-7,2,10,16.5],[.1,1.3,2.35,2.5,.1])
        h=top+(.45-v)*width-.92*np.maximum(q-10,0)
        deposit(center+s*q,h,np.maximum(cornea(q,h)+1.9,19-.5*(q-11))-np.maximum(0,-q-6)*.34,[44,27,32],5)
        q,v=np.mgrid[-14:15:135j,0:1:16j].reshape(2,-1)
        h=np.interp(q,[-14,-9,-2,4,10,15],[104.8,102.9,101.7,101.5,102.2,103.6])+offset
        h+=(v-.5)*np.interp(q,[-14,-10,-4,7,15],[.25,2.2,2.8,1.85,.15])
        deposit(center+s*q,h,29-.23*q-.022*q*q,mix(np.array([111,65,45]),np.array([211,142,84]),.9-abs(v-.45)*1.7),6)

        deposit(250+s*ex,ey,ez,ear_color,12)

    # A cor e a borda seguem a curva da boca. Projetar o contorno da
    # referência dentro dela duplicaria a linha em repouso e no sorriso.
    dx,v=np.mgrid[-10:10:151j,0:1:38j].reshape(2,-1)
    length=1-(dx/10)**2
    mid=seam(dx)
    for upper in [True,False]:
        height=-2.42+.48*np.exp(-(dx/1.9)**2) if upper else 3.74
        h=mid+height*v*length
        color=np.array([242,135,110]) if upper else np.array([254,155,136])
        color=mix(color,np.array([255,212,179]),v**2)
        if not upper:
            color=mix(color,np.array([255,234,212]),.83*np.exp(-((v-.52)/.10)**2-((dx+1.1)/2.25)**2))
        color=mix(color,np.array([91,33,33]),np.clip(1-v*(4.8 if upper else 6.7),0,1))
        # As bordas retornam à bochecha e ao queixo.
        depth=24.65-.032*dx**2+length*(.84*np.sin(np.pi*v)-(1.52 if upper else 4.9)*v)
        deposit(250+dx,h,depth,color,7 if upper else 8)
    dx,v=np.mgrid[-10.5:10.5:125j,0:1:59j].reshape(2,-1)
    mid=seam(dx)
    for tag,start,end,z0,c in [(9,0,1,20,[72,25,38]),(10,.02,.23,22.5,[255,239,221]),(11,.64,.99,21,[198,77,90])]:
        h=mid-.5+start+(end-start)*v
        # A profundidade converge à comissura, inclusive no perfil da fala.
        dz=1-(dx/10.5)**2
        visible=abs(dx)<(9.9 if tag==9 else 8.75)
        deposit(250+dx[visible],h[visible],21.25+(z0-21.25)*dz[visible],c,tag)
    # Duas paredes ligam o interior da boca à borda, evitando dentes
    # visíveis pelo lado quando a mandíbula desce.
    dx,v=np.mgrid[-10:10:151j,0:1:19j].reshape(2,-1)
    for tag in (7,8):
        inner=20+1.25*(dx/10)**2
        deposit(250+dx,seam(dx),inner+v*(24.65-.032*dx**2-inner),[83,29,34],tag)
    from cabelo import penteado
    penteado(emit,arc,hair,side,back)
