"""Tênis da Luna. Guia lateral em z = 225 - u. A sola toca y=890."""
import numpy as np
from scipy.interpolate import PchipInterpolator

def build(emit):
    # calcanhar, gola, peito do pé, metatarso e biqueira
    profile=np.array([
        [-66,190,1,853,865,885],[-63,190,13,832,868,887],
        [-56,190,18,815,870,889],[-47,189,20,815,871,890],
        [-31,187,20,822,870,889],[-20,186,19,817,868,886],
        [-12,185,19,813,867,884],[-5,184,20,824,868,885],
        [10,181,23,839,872,889],[24,178,25,850,873,890],
        [40,176,26,855,872,890],[51,176,24,857,869,888],
        [58,177,19,861,867,884],[62,178,10,865,866,880],
        [63,179,.5,866,867,875]])
    curves=PchipInterpolator(profile[:,0],profile[:,1:])
    def mark(x,y,z,tone,ink=(251,246,242)):
        x,y,z,tone=np.broadcast_arrays(x,y,z,tone)
        col=ink-np.maximum(0,tone[...,None])*np.array([1.06,1,.89])
        for i in (0,1):
            emit(498-x if i else x,y,z,11+i*3,col,col,tag=100)
    def band(x,w):
        return np.clip(1.45-abs(x)/w,0,1)
    # Leitura transversal da forma. O tecido sobe pelas ilhargas, com abertura para o tornozelo.
    z,q=np.mgrid[-66:63:446j,0:1:151j]
    # Amostras mais próximas nas curvas rápidas do bico e do calcanhar.
    def align(z):
        return np.interp(z,[-66,-58,-49,-37,32,43,53,63],
                         [-66,-65,-62,-54,48,58,62,63])
    z=align(z)
    c,w,top,mid,base=np.moveaxis(curves(z),-1,0)
    a=np.interp(q,[0,.19,.35,.48,.59,.74,.9,1],[0,.35,.65,.84,.94,1,.99,.976])
    h=np.interp(q,[0,.19,.35,.48,.59,.74,.9,1],[0,.023,.09,.19,.32,.57,.88,1])
    y=top+(mid-top)*h
    opening=np.interp(z,[-66,-58,-53,-46,-30,-22,-16,-13,63],[0,0,.48,.78,.82,.68,.42,0,0])
    edge=w*(a-opening)
    keep=(edge>=0)
    for s in [-1,1]:
        # Recortes em couro, pespontos, faixa lateral e contraforte.
        x=c+s*w*a
        d=z+42+(y-832)*.49
        toe=z-41+(y-857)*.68
        seam=y-853+.19*z+6*np.exp(-((z+29)/14)**2)
        wedge=(z>-32)&(z<11)&(y>mid-10*(11-z)/43)&(q>.70)
        saddle=abs(x-c)-(12.9+.04*z)
        lace=(z>-13)&(z<28)&(q<.53)
        panel=(toe>0)|(d<0)|((saddle>0)&lace)
        x=x+s*panel*.66*a
        y1=y-.85*panel*(1-h)
        shade=12+33*h+s*7*a+10*(z<-42)+24*(q>.88)
        shade+=band(toe,.62)*85+band(d,.62)*68+band(seam,.64)*60*(q>.52)
        shade+=band(toe-2,.36)*35*(np.mod(x+y,3)<1.6)
        shade+=lace*(band(saddle,.6)*85+16*(saddle<0))
        shade+=band(edge,.94)*120*(opening>.05)
        shade=np.where(wedge,191+12*h,shade)
        mark(x[keep],y1[keep],z[keep],shade[keep])
        # Entressola, borda de borracha e sola externa.
        z0,t=np.mgrid[-66:63:398j,0:1:52j]
        z0=align(z0)
        cx,width,_,m,b=np.moveaxis(curves(z0),-1,0)
        bulge=np.interp(t,[0,.07,.16,.42,.7,.8,.91,1],[0,1,1.6,2.3,2,1.4,1,-1])
        sy=m+(b-m)*t
        tone=17+17*t+95*band(t,.04)+46*band(t-.74,.025)+78*(t>.78)+22*(t>.92)
        tone+=band(np.mod(z0+sy*.24,9)-4,.6)*29*(t>.78)
        mark(cx+s*(width+bulge),sy,z0,tone)
    # Fechamentos transversais onde se encontram os dois flancos.
    for end in (-66,63):
        cx,width,top,m,b=curves(end)
        t,k=np.mgrid[0:1:65j,-1:1:26j]
        out=np.interp(t,[0,.07,.16,.42,.7,.8,.91,1],[0,1,1.6,2.3,2,1.4,1,-1])
        tone=17+17*t+95*band(t,.04)+46*band(t-.74,.025)+78*(t>.78)
        mark(cx+k*(width+out),m+(b-m)*t,end,tone)
        mark(cx+k*(width+.66),top-.8+(m-top+.8)*t,end,22+30*t)
    # Forro interno da gola e palmilha recuada sob o calcanhar.
    z,r=np.mgrid[-58:-13:125j,-1:1:90j]
    cx,w,top,mid,_=np.moveaxis(curves(z),-1,0)
    a=np.interp(z,[-58,-53,-46,-30,-22,-16,-13],[0,.48,.78,.82,.68,.42,0])
    h=np.interp(a,[0,.35,.65,.84,1],[0,.023,.09,.19,.57])
    mark(cx+r*w*a,mid-6,z,152+18*r*r)
    t=(r+1)*.5
    for sign in (-1,1):
        mark(cx+sign*a*w*(1-.14*band(t,.16)),top+h*(mid-top)+(mid-6-top-h*(mid-top))*t,z,90+60*t)
    z,a=np.mgrid[-66:63:375j,-1:1:116j]
    z=align(z)
    cx,width,_,m,b=np.moveaxis(curves(z),-1,0)
    mark(cx+a*(width-.45),b,z,110+44*band(np.mod(z+5*abs(a),7)-3,.82))
    # Língua acolchoada, terminando acima da fileira de cadarços.
    z,u=np.mgrid[-15:29:132j,-1:1:76j]
    c,w,top,_,_=np.moveaxis(curves(z),-1,0)
    mark(c+u*11,top-2.2+2*u*u-6*band(z+15,3),z,18+u*u*27+65*band(z+11,.55))
    # Fitas com bordas escuras cruzando o peito do pé em profundidades distintas.
    def lace(x,z,lift,width):
        t=np.linspace(-1,1,12)[None,:]
        x,z,lift=[p[:,None] for p in (x,z,lift)]
        dz=np.gradient(z[:,0]);dx=np.gradient(x[:,0])
        scale=width*t/np.maximum(.01,np.hypot(dx,dz)[:,None])
        x,z=x-dz[:,None]*scale,z+dx[:,None]*scale
        c,w,top,_,_=np.moveaxis(curves(z),-1,0)
        mark(x,top-lift+.021*(x-c)**2+.54*t*t,z,6+31*t*t+83*(abs(t)>.84))
    r=np.linspace(0,1,109)
    for s in [-1,1]:
        for start in [-9,-2,5,12,19]:
            z=start+6*r
            lace(curves(z)[:,0]+s*12*(2*r-1),z,3.1+(1-r)*r*(6+2*s),1.3)
        arc=PchipInterpolator([0,.24,.46,.69,.85,1],[[0,-7,7],[11,-6,12],[19,0,14],[15,3,13],[8,-1,9],[0,-7,6]])
        x,z,lift=arc(r).T
        lace(curves(z)[:,0]+s*x,z,lift,1.17)
        z=-8+r*(23+s*3)
        lace(curves(z)[:,0]+s*(r*14+2),z,6.7-2*r,1.06)
