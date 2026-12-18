"""Trajetórias nas guias da Luna, em pixels de 498 × 896.
Profundidade de superfícies encobertas pelos braços estimada.
"""
from roupa import vestir
from pathlib import Path
import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator

root=Path(__file__).resolve().parents[2]/'src/assets/images'
def read(name):
    return cv2.imread(str(root/('luna '+name)))[:,:,::-1].copy()

def lookup(img,x,y):
    return img[np.rint((y+.5)*img.shape[0]/896-.5).astype(int),np.rint((x+.5)*img.shape[1]/498-.5).astype(int)].astype("f")

# y, contorno externo e interno à esquerda, frente, fundo, plano lateral
trunk=[
 (137,230,249,-2,-43,-23),(156,231,249,-5,-42,-23),(170,232,249,-3,-42,-23),
 (180,229,249,0,-43,-23),(187,213,249,7,-47,-22),(192,192,249,11,-49,-21),
 (200,182,249,15,-52,-20),(215,184,249,24,-53,-14),
 (238,191,249,45,-51,-24),(249,187,249,54,-49,-18),(257,183,249,57,-48,-4),
 (272,184,249,54,-46,-5),(282,190,249,49,-44,-5),(290,193,249,43,-42,-6),
 (310,198,249,42,-35,0),(333,203,249,39,-25,5),
 (357,195,249,41,-32,3),(383,182,249,42,-48,-2),
 (408,172,249,39,-61,-10),(430,171,249,36,-65,-12),
 (446,191,249,28,-50,-13),(458,242,249,12,-26,-8)]
leg=[
 (377,208,209,3,2,2.5),(393,181,206,31,-47,-10),
 (416,168,239,37,-64,-13),(435,164,248,36,-71,-14),
 (458,161,244,38,-64,-11),(482,161,242,36,-54,-10),
 (519,164,239,32,-51,-12),(563,171,230,23,-45,-13),
 (601,176,225,14,-43,-14),(623,176,222,12,-45,-13),
 (640,173,218,7,-49,-14),(657,169,215,-3,-58,-23),
 (697,164,214,-11,-65,-31),(752,170,205,-20,-56,-32),
 (788,174,202,-24,-49,-36),(810,173,202,-21,-48,-34)]
arm=[
 (238,161,191,-13,-57,-24),(248,160,190,-19,-59,-35),
 (263,159,190,-28,-62,-43),(299,154,184,-38,-67,-52),
 (319,151,179,-46,-74,-60),(330,147,175,-48,-77,-62),(342,140,173,-50,-84,-67),(353,137,170,-54,-87,-71),
 (389,127,155,-66,-94,-81),(423,115,138,-80,-100,-90),
 (443,108,127,-88,-108,-97)]

def ombro(yy,rail):
    # Em vez de sobrepor um braço e um tronco no ombro, usa-se um
    # único caminho da clavícula à escápula. As margens do sulco axilar
    # convergem em y238, onde as duas trajetórias se tornam independentes.
    ys=[190,194,201,214,228,238]
    end=rail[np.argmin(abs(yy-238))]
    start=rail[np.argmin(abs(yy-190))]
    # Em 238 a seção do braço se inicia pela axila e percorre
    # o bíceps, a borda radial e o tríceps antes de voltar à axila.
    l,r,f,b,m=arm[0][1:]
    w=r-l
    arm_edge=[(r,m),(r-.055*w,.44*f+.56*m),(r-.23*w,.87*f+.13*m),
              (l+.45*w,f),(l+.24*w,.89*f+.11*m),(l+.075*w,.54*f+.46*m),
              (l,m),(l+.045*w,.44*b+.56*m),(l+.16*w,.84*b+.16*m),
              (l+.42*w,b),(r-.34*w,.95*b+.05*m),(r-.11*w,.64*b+.36*m),(r,m)]
    keys=[
      [start[3],start[4],*([start[5]]*13),start[6],start[7]],
      [(206,5),(198,-2),(195,-6),(193,-8),(191,-9),(188,-11),(185,-13),(181,-16),
       (178,-21),(178,-25),(180,-29),(183,-33),(187,-35),(191,-37),(194,-39),(197,-41),(207,-45)],
      [(205,11),(197,6),(194,3),(190,1),(185,-1),(181,-3),(175,-6),(170,-12),
       (168,-21),(169,-30),(172,-39),(176,-44),(182,-48),(188,-49),(193,-50),(197,-50),(207,-51)],
      [(205,18),(198,13),(194,9),(191,6),(186,3),(181,1),(172,-3),(166,-10),
       (163,-26),(164,-37),(168,-46),(174,-52),(181,-55),(187,-55),(193,-54),(197,-53),(207,-53)],
      [(204,26),(197,16),(194,3),(191,-5),(185,-6),(178,-6),(170,-9),(164,-15),
       (162,-28),(163,-41),(167,-50),(174,-56),(182,-56),(189,-51),(193,-46),(197,-46),(211,-50)],
      [end[3],end[4],*arm_edge,end[6],end[7]]
    ]
    mid=np.concatenate((rail[:,3:5],np.repeat(rail[:,5:6],13,axis=1),rail[:,6:8]),axis=1)
    mask=(yy>=190)&(yy<=238)
    mid[mask]=PchipInterpolator(ys,np.asarray(keys),axis=0)(yy[mask])
    return np.concatenate((rail[:,:3],mid,rail[:,8:]),axis=1)

def build(emit):
    front=read("frente careca")
    def stroke(keys,kind,spacing=.72):
        a=np.array(keys,float)
        yy=np.linspace(a[0,0],a[-1,0],int((a[-1,0]-a[0,0])/spacing)+2)
        if kind=='torso':
            yy=np.unique(np.r_[yy,np.linspace(181,212,110),238])
        l,r,f,b,m=PchipInterpolator(a[:,0],a[:,1:],axis=0)(yy).T
        width=r-l
        # Frações das mudanças de plano. Linha central do torso fica aberta
        # para refletir a outra metade. Marcas intermediárias seguem os músculos.
        if kind=='torso':
            bust=np.interp(yy,[216,249,269,293],[0,1,1,0])
            spine=np.interp(yy,[180,252,340,412,450],[0,4,2,6,1])
            rails=[(r,f-12*bust),(r-.22*width,f-4*bust),(r-.48*width,f),
                   (l+.23*width,.8*f+.2*m),(l+.06*width,.46*f+.54*m),
                   (l,m),(l+.09*width,.59*b+.41*m),(l+.37*width,.93*b+.07*m),
                   (r-.16*width,b),(r,b+spine)]

        else:
            crest=np.interp(yy,[393,470,610,642,705,800],[.49,.57,.45,.39,.34,.48])
            if kind!='leg': crest=.45
            rails=[(l,m),(l+.075*width,.54*f+.46*m),(l+.24*width,.89*f+.11*m),
                   (l+crest*width,f),(r-.23*width,.87*f+.13*m),
                   (r-.055*width,.44*f+.56*m),(r,m),
                   (r-.11*width,.64*b+.36*m),(r-.34*width,.95*b+.05*m),
                   (l+.42*width,b),(l+.16*width,.84*b+.16*m),
                   (l+.045*width,.44*b+.56*m),(l,m)]

        rail=np.stack([np.stack(t,axis=1) for t in rails],axis=1)
        if kind=='torso':
            rail=ombro(yy,rail)
        # Mesmo espaçamento por arco da receita Maya.
        arc=np.c_[np.zeros(len(yy)),np.cumsum(np.linalg.norm(np.diff(rail,axis=1),axis=2),axis=1)]
        n=np.ceil(arc[:,-1]/spacing).astype(int)+1
        i=np.repeat(np.arange(len(n)),n)
        t=(np.arange(len(i))-np.repeat(n.cumsum()-n,n))*arc[i,-1]/(n[i]-1)
        k=sum(t>arc[i,q] for q in range(1,rail.shape[1]-1))
        frac=((t-arc[i,k])/np.maximum(.001,arc[i,k+1]-arc[i,k]))[:,None]
        x,z=(rail[i,k]*(1-frac)+rail[i,k+1]*frac).T
        y=yy[i]
        # Relevo de patela, clavícula, tendão e deltoide.
        def pad(cx,cy,dx,dy):
            return np.exp(-((x-cx)/dx)**2-((y-cy)/dy)**2)
        if kind=='torso':
            clavicle=pad(213,196+(x-203)*.15,26,4)
            scapula=pad(211,238,19,32)
            z+=np.where(z>m[i],2*clavicle-2.5*pad(249,345,3,6)+1.7*pad(223,334,12,32),
                       -3*scapula+2*pad(249,275,7,70))
        elif kind=='leg':
            z+=np.where(z>m[i],3*pad(198,626,11,13)+1.6*pad(209,601,11,26)
                        +pad(192,697,8,60),-2.2*pad(200,682,14,39)+2.5*pad(196,631,11,9))
        elif kind=='arm':
            z+=np.where(z>m[i],2*pad(182,223,18,21)-1.6*pad(165,328,9,6),
                        -2*pad(158,328,8,9))
        ratio=(z-m[i])/np.maximum(.5,np.where(z>=m[i],f[i]-m[i],m[i]-b[i]))
        if kind=='torso':
            # A profundidade local do deltoide difere do tórax.
            cap=(k>=5)&(k<17)&(y<=238)
            ratio=np.clip(ratio,-1,1)
            qcap=k+frac[:,0]
            side_lit=np.interp(qcap,[5,6,8,11,14,16,17],[.62,.83,1,0,-1,-.83,-.62])
            ratio=np.where(cap,side_lit,ratio)
        for right in (False,True):
            u=498-x if right else x
            if kind=='torso': j=(y<334).astype(int)
            elif kind=='leg': j=9+3*right+(y>=630).astype(int)
            else: j=3+3*right+np.searchsorted([328,445],y)
            q=(x-l[i])/width[i]
            light=ratio*ratio
            # Paleta de pele com sombra quente nos planos voltados para dentro.
            tone=.10+.29*light+.11*pad(196,551,14,51)
            if kind=='torso':
                tone-=np.where(ratio>0,
                    .39*clavicle+.54*pad(249,345,1.52,4.1)+.24*pad(249,204,4,3),
                    .22*pad(249,304,5,88))
                tone+=.12*pad(227,327,10,34)-.31*pad(245,162,32,20)
                tone-=.29*pad(241,308,54,4)
            elif kind=='arm':
                tone-=.18*q+.32*pad(165,333+(.6*(x-161)),18,4)
                tone+=.13*pad(182,211,8,12)-.1*pad(166,318,18,8)
            else:
                tone+=.16*pad(193,623,13,14)-.25*pad(198,639,16,5)
                tone-=.17*q+.25*pad(198,485,40,9)
            if kind=='torso':
                blend=np.clip((y-179)/23,0,1)*np.clip((210-x)/27,0,1)
                shadow=.25*pad(191,239,5.4,12)
                q=np.clip(q,0,1)
                tone=tone*(1-blend)+blend*(.19+.24*light-.12*q+.07*pad(181,213,10,16))-shadow
                cap_lit=np.where(z>-24,(z+24)/11,(z+24)/33)
                cutoff=np.clip((y-217)/21,0,1)
                at_arm=.10+.29*np.clip(cap_lit,-1,1)**2-.18*(x-161)/30-shadow
                tone=np.where(cap,tone+(at_arm-tone)*cutoff,tone)
            elif kind=='arm':
                tone-=.25*pad(191,239,5,13)
            rgb=[240,175,145]+tone[:,None]*[42,113,106]
            if kind!='torso':
                w=np.clip((y-keys[-1][0]+21)/21,0,1)
                rgb+=((w*w*(3-2*w))[:,None])*([249,197,166]-rgb)
            if kind!='arm':
                vestir(emit,kind,x,y,z,j,ratio,q,m[i],right,rgb)
            emit(u,y,z,j,rgb,lookup(front,u,y))
    stroke(trunk,'torso',.58)
    stroke(leg,'leg')
    stroke(arm,'arm',.58)
