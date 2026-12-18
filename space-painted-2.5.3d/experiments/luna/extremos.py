"""Trilhos anatômicos de maya-identidade/extremities.js recalibrados para Luna.
A pose da mão é guiada pela frente sem cabelo. Os pés nus são estimados.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

def curve(keys,v):
    return np.moveaxis(PchipInterpolator(np.linspace(0,1,len(keys)),keys)(v),-1,0)

def smooth(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)

def bell(x):
    return np.exp(-x*x)

def mix(a,b,t):
    return a+(b-a)*t

def fold(u):
    return curve([[-1],[-.87],[-.62],[-.32],[0],[.32],[.62],[.88],[1]],u)[0],curve([[0],[.51],[.79],[.94],[1],[.95],[.8],[.55],[0]],u)[0]

foot=[
 [28,88,-15,57,88,-15,1,88,-32,88],
 [27,69,-14,58,69,-15,2,69,-33,69],
 [25,59,-12,59,56,-14,5,58,-35,58],
 [26,50,-10,59,48,-12,10,48,-38,46],
 [27,38,-9,60,36,-11,19,38,-41,31],
 [26,27,-9,61,25,-8,27,30,-43,18],
 [26,20,-7,62,16,-4,34,26,-40,8],
 [25,17,0,63,10,2,38,23,-31,2],
 [25,16,9,65,8,11,42,21,-17,1],
 [24,13,19,68,7,20,45,19,1,5],
 [23,10,31,71,6,30,48,17,19,6],
 [23,7,43,73,6,40,50,16,36,1.6],
 [24,6,52,73,6,46,54,13,47,.95],
 [26,7,56,71,6,49,57,8,54,5]
]
toes=[
 [30.45,30.4,46,79,6.85,15.7,12.2,.68],
 [42.4,42.9,48,78.2,5.12,14.8,10.9,.63],
 [52.7,53.5,47,74,4.65,13.9,10.2,.61],
 [61.4,61.8,44,69,4.23,12.8,9.4,.59],
 [69.2,69.4,40,63.5,3.7,11.8,8.1,.56]
]
fingers=[
 [[161,592,32,5,4],[174,594,34,7.6,7.2],[184,601,37,7,6.5],[190,607,40,5,4.9],[196,612,42,4.4,4.2],[202,615.6,43,3.9,3.6],[206.2,617.1,43.4,2.5,2.2],[207.7,617.3,43.6,0,0]],
 [[180,622,36,6.7,5.3],[185,630,37,6,5.3],[190.9,640,38,5.2,4.6],[194,646,39,4.8,4.7],[197.5,652,41.2,4.4,4.3],[199.2,657.5,43.5,3.7,3.7],[200,660,44.6,2.2,2.1],[200.3,660.9,45,0,0]],
 [[172,624,36,6.2,5.5],[175,635,36,5.5,5.2],[177.5,646,37,4.85,4.6],[180,654,39.5,4.7,4.45],[182,661,41,4.27,4.1],[183.7,667,42.6,4,3.8],[184,670.6,43,2.3,2.3],[184,671.8,43.3,0,0]],
 [[162,624,36,5.8,5.3],[164,635,36,5.1,5],[165,645,37,4.6,4.5],[165.6,653,38.3,4.3,4.1],[166.1,660,40.3,4.1,3.9],[166.7,666.5,42.2,3.8,3.7],[167,669.6,43.4,2.4,2],[167,670.9,43.7,0,0]],
 [[154,624,37,4.9,4.6],[152.3,632,37.5,4.3,4.1],[150.6,640,38.5,3.85,3.9],[149.9,645,39.8,3.6,3.8],[149.1,651,41.3,3.4,3.25],[148.5,656,43,3.05,3],[148,659,44.6,1.9,1.95],[148,660,45,0,0]]
]
palmRows=[
 [139,168,566,21,33,6],
 [142,170,582,25,36,10],
 [145,179,592,29,39,16],
 [147,186,602,31,42,20],
 [149,188,611,33,43,22],
 [149,187,622,35,44,26],
 [149,186,630,36,42.5,29],
 [151,184,634,37,41,32]
]

def border(u,dorsal,hand):
    # Os dois trilhos encontram os planos exatos da canela e do braço.
    l,r,f,b,m,c=(108,127,-88,-108,-97,.45) if hand else (173,202,-21,-48,-34,.48)
    a=(1-u if not hand else u)
    back=dorsal if hand else not dorsal
    if back:
        z=np.interp(a,[0,.045,.16,.42,.66,.89,1],[m,.44*b+.56*m,.84*b+.16*m,b,.95*b+.05*m,.64*b+.36*m,m])
    else:
        z=np.interp(a,[0,.075,.24,c,.77,.945,1],[m,.54*f+.46*m,.89*f+.11*m,f,.87*f+.13*m,.44*f+.56*m,m])
    return l+(r-l)*a,z

def instep(u,v,dorsal):
    l,lh,lz,r,rh,rz,dz,dh,pz,ph=curve(foot,v)
    a=2*u-1
    flank=curve([[0],[.54],[.84],[.97],[1],[.95],[.81],[.51],[0]],u)[0]
    h=mix(lh,rh,u)
    z=mix(lz,rz,u)
    arch=bell((v-.69)/.105)*bell((u-.23)/.195)
    fore=smooth((v-.64)/.32)
    width=curve([[0],[.041],[.177],[.34],[.5],[.67],[.825],[.951],[1]],u)[0]
    x=mix(l,r,width)
    relief=bell((u-.19)/.18)*fore*3.1+bell((v-.48)/.14)*bell((u-.36)/.24)*3
    height=mix(h,dh if dorsal else ph,flank)+flank*(relief if dorsal else arch*7.4)
    front=mix(z,dz if dorsal else pz,flank)+fore*(1-a*a)*(1.4-4.3*a)
    y=890-.936*np.maximum(0,height-1)
    x0,z0=border(u,dorsal,False)
    blend=smooth((y-810)/16)
    return mix(x0,187.5-.94*(x-42.5),blend),y,mix(z0,-34+.95*(front+15),blend)

def toe(i,u,v,dorsal):
    base,tip,web,end,w,root,distal,_=toes[i]
    a,f=fold(u)
    p,width,top,low=curve([
        [0,1.18,root,4],[.23,1.06,root-.8,1.7],[.42,.94,distal+.5,2.5],
        [.57,.86,distal+1.2,2.6],[.68,.86,distal,1.6],[.82,.87,distal-.35,.94],
        [.94,.72,distal-1.25,1.55],[.986,.4,distal*.73,2.9],[1,0,distal*.45,distal*.45]],v)
    z=web+(end-web)*p-a*width*(-.4 if not i else .35)
    x=mix(base,tip,p)+w*width*a
    if i:
        rails=[38,47.85,56.9,65.1,72.4]
        packed=rails[i-1]+.14+(rails[i]-rails[i-1]-.28)*(a+1)/2+.034*(z-60)
        x=mix(x,packed,smooth((z-48)/7)*(1-smooth((p-.84)/.16)))
    side=mix(low,top,.43-.05*a)
    height=mix(side,top if dorsal else low,f)
    return 187.5-.94*(x-42.5),890-.936*np.maximum(0,height-1),-34+.95*(z+15)

def hand_space(x,y,z):
    # É a mão à esquerda da tela. O leque abre acompanhando o desvio ulnar.
    return 117.5-.93*(x-155)-.063*(y-577),443+.85*(y-577),-98+.76*(z-24)-.19*(y-577)

def palm(u,v,dorsal):
    a,b,y,z,front,back=curve(palmRows,v)
    side,amount=fold(u)
    x=mix(a,b,(1-side)/2)
    knuckle=sum(bell((x-c)/3) for c in (153,164,174,183))
    pad=bell((x-174)/8)*bell((y-608)/10)
    d=back-1.3*knuckle*bell((y-625)/6) if dorsal else front+2.4*pad
    x,y,z=hand_space(x,y+(knuckle-1)*3*smooth((v-.76)/.24),mix(z,d,amount))
    start,depth=border(u,dorsal,True)
    # Mantém o perfil do pulso até o início do leque metacarpiano.
    blend=smooth((y-443)/13)
    return mix(start-(y-443)*.43,x,blend),y,mix(depth-(y-443)*.28,z,blend)

def finger(i,u,v,dorsal):
    x,y,z,w,h=curve(fingers[i],v)
    edge,f=fold(u)
    if i==0:
        angle=curve([[.94],[.98],[.81],[.83],[.96],[1.19],[1.37],[1.42]],v)[0]
        # Oposição do polegar, aberto para fora da palma.
        x-=2.7*smooth(v/.62)
        y+=1.1*smooth(v/.62)
    else:
        angle=np.arctan([0,.36,.17,.04,-.11][i]*smooth(v/.24))
    taper=1 if i==0 else 1-.16*smooth((v-.1)/.24)
    across=w*edge*taper
    groove=.24*bell((v-.48)/.036)+.15*bell((v-.25)/.03)
    depth=(-1 if dorsal else 1)*f*(h*taper-groove)
    if i==0:
        # Virada radial do leito ungueal.
        depth,across=.76*depth+.65*across,.76*across-.65*depth
    return hand_space(x+np.cos(angle)*across,y-np.sin(angle)*across,z+depth+.06*across)

def build(emit):
    def paint(tag,x,y,z,c):
        x,y,z=np.broadcast_arrays(x,y,z)
        for mirror in (0,1):
            emit(498-x if mirror else x,y,z,(5 if tag<70 else 11)+3*mirror,c,c,tag)
    def skin(tag,x,y,z,shade):
        rgb=[252,208,175]+shade[...,None]*[60,94,86]
        if tag in (40,70):
            edge=443 if tag==40 else 810
            follow=smooth((y-edge)/16)
            col=np.array([249,197,166])
            rgb=mix(col,rgb,follow[...,None])
            take=y>=edge-.42
            paint(tag,x[take],y[take],z[take],rgb[take])
        else:
            paint(tag,x,y,z,rgb)

    for dorsal in (True,False):
        u,v=np.mgrid[0:1:125j,0:1:198j]
        x,y,z=palm(u,v,dorsal)
        shade=-.04-.21*(2*u-1)**4-.06*bell((v-.94)/.07)
        if not dorsal:
            shade-=.13*bell((y-474+7*(u-.5)**2)/.65)
            shade-=.21*bell((y-472+14*(u-.3)+24*(u-.3)**2)/.5)*bell((u-.29)/.26)
        skin(40,x,y,z,shade)
        u,v=np.mgrid[0:1:146j,0:1:390j]
        x,y,z=instep(u,v,dorsal)
        shade=-.04-.21*(2*u-1)**4-.07*bell((v-.92)/.1)+.035*bell((v-.48)/.2)
        if not dorsal:
            shade-=.17*bell((v-.68)/.22)
        skin(70,x,y,z,shade)
    for i in range(5):
        for hand,fn,tag in [(True,finger,41+i),(False,toe,71+i)]:
            for dorsal in (True,False):
                u,v=np.mgrid[0:1:58j,0:1:117j]
                x,y,z=fn(i,u,v,dorsal)
                shade=-.06-.23*(2*u-1)**4-.12*bell((v-.13)/.17)-.14*bell((v-.95)/.071)
                shade-=.085*bell((v-.40)/.018)+.065*bell((v-.65)/.018)
                skin(tag,x,y,z,shade)
            # Leito ungueal, meia-lua, brilho e ponta com curvaturas independentes.
            u,v=np.mgrid[0:1:32j,0:1:37j]
            a=2*u-1
            width=[.51,.49,.51,.5,.48][i] if hand else toes[i][7]*(1 if not i else .9)
            start=(.604 if i==0 else .59) if hand else (.543 if i==0 else .605)
            end=.778 if hand else .814
            arc=.78+.22*smooth(v/.21)-.12*smooth((v-.8)/.2)
            x,y,z=fn(i,.5+.5*width*a*arc,mix(start,end,v)+(.043-.062*v)*a*a,True)
            rise=.15+smooth(np.minimum.reduce([1-abs(a),2*v,2*(1-v)])/.14)*(.23+.36*(1-a*a)*(.8+.2*bell((v-.42)/.39)))
            if hand:
                z-=rise*.77
                if not i:
                    y-=rise*.6
            else:
                y-=rise
            rim=np.maximum(smooth((abs(a)-.74)/.26),1-smooth(v/.095))
            plate=mix(np.array([222,149,140]),np.array([249,192,179]),smooth(v/.82)[...,None])
            col=mix(plate,np.array([255,221,204]),(.69*bell((v-.14)/.09)*bell((u-.5)/.34))[...,None])
            col=mix(col,np.array([255,243,228]),(.76*bell((u-.32)/.074)*bell((v-.55)/.23))[...,None])
            col=mix(col,np.array([255,240,222]),smooth((v-.8-.043*bell((u-.5)/.36))/.045)[...,None])
            col=mix(col,np.array([193,124,111]),rim[...,None]*(.45 if hand else .73))
            paint(tag,x,y,z,col)
