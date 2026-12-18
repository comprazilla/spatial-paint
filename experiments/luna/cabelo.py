"""Luna. Guia ortográfica 498 × 896. Risca central, franja bipartida
e rabo alto com ponta recurvada, preso atrás da coroa. Tag 15 no
couro cabeludo, 16 nas pontas móveis. Pigmento por trilha longitudinal.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

def penteado(emit,arc,hair,side,back):
    # Paleta do ouro sobre a franja, a coroa e o dorso do rabo.
    swatches=np.vstack([f(x.ravel(),y.ravel()) for f,(x,y) in [
        (hair,np.mgrid[224:275,48:78]),(side,np.mgrid[286:315,85:145]),
        (back,np.mgrid[207:238,63:143])]])
    r,g,b=swatches.T
    ramp=np.percentile(swatches[(r>b+48)&(g>b+27)],[4,34,72,97],axis=0)
    stops=[0,.21,.45,.68,.87,1]
    gold=np.array([[96,46,27],[164,89,47],[219,145,79],[249,192,111],[255,224,155],[255,250,217]],float)
    gold[1:5]=.64*gold[1:5]+.36*ramp
    def glaze(x,y,z,j,value,line):
        # Marcas contínuas, fixas na mesma mecha enquanto a cabeça gira.
        v=value+.028*np.cos(line*2.38)+.016*np.sin(line*4.17+.1)
        v-=.085*np.maximum(0,np.cos(line*.93+np.sin(line*.63)))**16
        col=np.stack([np.interp(v,stops,c) for c in gold.T],-1)
        emit(x,y,z,j,col,col)
    def gleam(y,center,half,q):
        band=np.abs(y-center+.9*np.sin(q*1.61))
        return .14*np.exp(-(band/(half*2.7))**2)+.114*(band<half)*(.76+.24*np.cos(2.7*q))
    for s in [-1,1]:
        u,t=np.mgrid[0:1:180j,0:1:295j].reshape(2,-1)
        y=34+u*np.interp(t,[0,.19,.34,.425,.49,.61,.78,.93,1],[44,51,64,77,73,90,106,112,115])
        a,z=arc(y,t)
        x=250+s*a*1.104
        y=y-6+u*4
        z=z*1.105
        # Fios das têmporas seguem até o elástico.
        flow=(y+.006*(z-10)**2-.32*z)*(1-np.clip(z/20.,0,1))+a*np.clip(z/20.,0,1)
        v=np.interp(y,[26,55,82,94,117,147],[.81,.73,.63,.44,.36,.20])
        v+=gleam(y,58+z*.15,4,flow)-.115*(y>99+.38*z)
        glaze(x,y,z,15,v,flow*.76)

    def lock(keys,tone=.66,j=15,lean=.0,band=False):
        # Aresta externa, crista, virada interna e face de sombra.
        a=np.array(keys,float)
        size=np.max(a[:,3:])
        n=round(np.sum(np.linalg.norm(np.diff(a[:,:3],axis=0),axis=1))*1.68)+1
        count=max(5,round(size*7.35))
        h,q=np.mgrid[a[0,0]:a[-1,0]:complex(n),0:1:complex(count)].reshape(2,-1)
        x,z,w,d=PchipInterpolator(a[:,0],a[:,1:])(h).T
        u=(h-a[0,0])/(a[-1,0]-a[0,0])
        edges=[0,.07,.18,.305,.44,.5,.57,.73,.84,.96,1]
        dx=np.interp(q,edges,[-1,-.82,-.31,.29,.91,1,.69,-.18,-.68,-.94,-1])
        dz=np.interp(q,edges,[0,.64,.94,1,.38,0,-.62,-1,-.84,-.32,0])
        X=x+dx*w
        Z=z+dz*d+lean*dx*w
        line=q*size*5.6+np.sin(u*5+q*14)*.42
        v=tone+np.interp(q,edges,[-.39,-.105,.06,.085,-.06,-.37,-.07,.012,-.014,-.14,-.39])
        if j==15:
            v+=gleam(h,67+abs(X-249)*.31,3.6,line)
            v-=.165*np.exp(-u*14)+.135*u**3
        else:
            v+=gleam(h,49+.36*dx*w,6,line)+gleam(h,222-.43*(X-318),9,line)*.42
            v+=np.interp(h,[8,64,121,173,230,311],[.09,.04,-.03,-.165,-.065,-.16])
        if band:
            col=np.stack([v*60+4,v*47+6,v*50+10],-1)
            emit(X,h,Z,j,col,col)
        else:
            glaze(X,h,Z,j,v,line)
    for s in [-1,1]:
        def fringe(keys,tone=.67):
            lock([(y,250+s*x,z,w,d) for y,x,z,w,d in keys],tone,lean=-s*.41)
        fringe([(42,0,15,3,4),(58,13,29,14,9),(79,24,31,17,9),(99,35,26,8,5),(120,40,19,.18,.16)])
        fringe([(47,0,22,2,1),(63,10,36,9,5),(83,17,39,10,3),(100,27,35,4,2),(110,31,31,.1,.1)],.71)
        fringe([(51,1,23,1,1),(66,5,37,4,4),(85,9,40,3,2),(105,20,35,.15,.1)],.65)
        fringe([(51,22,8,3,4),(74,39,17,12,13),(101,45,14,12,11),(128,44,11,8,6),(151,40,13,5,3),(172,30,22,.15,.15)],.57)
        fringe([(58,29,16,2,2),(89,41,23,7,5),(109,43,21,6,3),(139,40,19,4,2),(162,34,28,.1,.1)],.72)
        fringe([(70,36,13,.5,.4),(101,54,14,1.5,1),(141,49,12,1,.6),(174,38,21,.1,.1)],.56)
        fringe([(49,13,20,.5,.4),(69,40,34,1,1),(96,53,26,.6,.6),(111,49,22,.1,.1)],.65)
    # Elástico preto do rabo de cavalo.
    lock([(25,261,-41,4,2),(30,261,-46,18,9),(41,261,-51,20,10),(57,260,-55,17,9),(65,259,-60,3,3)],band=True)
    lock([(10,262,-61,5,4),(21,265,-65,17,15),(48,273,-78,23,20),
          (113,291,-95,22,20),(170,312,-114,23,22),(235,339,-151,18,17),
          (282,343,-162,14,12),(319,332,-153,7,8),(333,322,-143,.15,.1)],.60,16)
    lock([(14,267,-65,2,1),(41,282,-83,14,16),(111,303,-104,16,13),
          (179,323,-133,17,14),(232,353,-165,17,12),(274,367,-185,10,10),
          (298,361,-188,4,4),(309,350,-176,.2,.1)],.73,16,.32)
    lock([(16,257,-62,2,2),(53,258,-74,10,13),(102,267,-83,12,13),
          (178,291,-99,14,12),(241,311,-124,12,12),(289,314,-132,6,8),
          (307,302,-118,.2,.2)],.53,16)
    lock([(18,268,-65,1,1),(53,277,-90,10,10),(118,291,-112,11,10),
          (183,306,-131,9,10),(225,323,-157,9,8),(275,333,-169,5,4),(316,327,-159,.1,.2)],.79,16)
    for i in [-1,1]:
        lock([(13,264,-60,1,1),(46,280+13*i,-85+i*12,3,3),(99,302+21*i,-106+i*19,4,4),
              (172,334+19*i,-137+i*27,3,3),(232,362+12*i,-170+i*20,4,4),
              (268,377+12*i,-193+i*23,3,2),(298,367+8*i,-179+i*23,.1,.1)],.72,16)
        lock([(10,262,-61,.5,.4),(48,272+i*31,-72+i*25,.9,.8),(152,312+45*i,-120+i*40,1,1),
              (214,332+i*46,-140+i*41,.8,.7),(264,353+i*32,-151+i*46,.1,.1)],.65,16)
