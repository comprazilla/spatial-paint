"""Molde da roupa em coordenadas da folha de anatomia. Frente e perfil da
segunda folha fornecem as sombras, as costuras e a variação do tecido."""
import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator as Pchip

def fade(x):
    t=np.clip(x,0,1)
    return t*t*(3-2*t)

def bell(x):
    return np.exp(-x*x)

def mix(a,b,t):
    return a+(b-a)*t

def grid(h,w):
    return np.mgrid[0:1:complex(h),0:1:complex(w)]

def vec(x,y,z):
    return np.stack(np.broadcast_arrays(x,y,z),axis=-1)

def read(im,x,y):
    return cv2.remap(im,x.astype('f'),y.astype('f'),cv2.INTER_LINEAR).astype(float)

def tracks(v,table):
    keys=np.array(table,float)
    return np.moveaxis(Pchip(keys[:,0],keys[:,1:])(v),-1,0)

def fabric(b):
    r,g,blue=b.astype(float).transpose(2,0,1)
    row,col=np.indices(r.shape)
    # Limpar os pixels da pele sobre a camiseta e o jeans no perfil.
    shirt=(r>g*1.34)&(r>42)&(g<121)&(blue<112)&(row>249)&(row<710)
    pants=(r<65)&(g<89)&(blue<106)&(blue>r+3)&(row>680)&(row<1402)
    def fill(mask):
        patch=b.copy()
        gap=(col>625)&(col<863)&(row>300)&(row<935)&~mask
        patch=cv2.inpaint(patch,gap.astype('uint8'),6,cv2.INPAINT_NS)
        return patch
    return fill(shirt),fill(pants)

def gerar(a,b,emit):
    red,indigo=fabric(b)
    def cloth(name,x,y,z,color):
        emit(name,vec(x,y,z),np.clip(color,0,255))
    for side in [-1,1]:
        key='L' if side<0 else 'R'
        for face in [1,-1]:
            label=key+('F' if face>0 else 'B')
            # Quatro painéis do torso com abertura da gola, ombro,
            # axila, cintura enviesada e barra sobreposta ao quadril.
            v,u=grid(142,68)
            width,depth,back,axis,y0,ys,row,rs=tracks(v,[
                [0,46,54,58,-7,346,306,298,260],
                [.034,60,64,67,-7,359,313,311,267],
                [.085,91,69,74,-5,368,326,323,280],
                [.135,134,79,86,-3,383,350,340,298],
                [.215,139,86,91,0,409,397,371,349],
                [.315,119,96,95,2,451,444,420,413],
                [.46,110,88,86,2,510,507,484,478],
                [.625,101,86,77,3,574,571,559,553],
                [.70,108,88,76,4,605,601,605,596],
                [.76,109,89,78,4,627,624,625,617],
                [.80,107,92,82,4,642,639,637,635],
                [.855,115,90,86,5,662,658,652,648],
                [.90,115,94,85,6,676,671,665,662],
                [.95,118,96,86,6,692,683,683,676],
                [1,121,97,88,6,707,699,698,691]])
            k=Pchip([0,.28,.53,.72,.88,.96,1],[0,.34,.64,.83,.956,.991,1])(u)
            f=Pchip([0,.28,.53,.72,.88,.96,1],[1,.965,.866,.708,.437,.184,0])(u)
            shoulder=fade((v-.048)/.10)*(1-fade((v-.19)/.13))
            f=mix(f,1-u**3.4,shoulder*.52)
            x=k*width
            # Marcar o decote por distâncias na clavícula, sem projetar
            # o volume do peito sobre a curva da gola.
            scoop=Pchip([0,.25,.5,.70,.86,.96,1],
                        [1,.978,.895,.757,.56,.31,0])(k)
            opening=mix(scoop,f,fade((v-.042)/.094))
            y=mix(ys,y0,opening)
            sy=mix(rs,row,opening)
            if face<0:
                y-=47*opening*(1-fade(v/.21))
            y+=3*side*k*bell((v-.72)/.116)
            # Cristas diagonais do tecido comprimido na cintura.
            fold=(4.4*bell((sy-633+side*x*.18)/7)
                 -3.3*bell((sy-645+side*x*.18)/5)
                 +3*bell((sy-670+side*x*.136)/6)
                 -2*bell((sy-681+side*x*.136)/4))
            fold+=2.8*bell((x-109+.24*(sy-416))/7)*bell((sy-450)/57)
            seam=bell((v-.034)/.004)+bell((v-.954)/.004)
            lift=fold+1.9*seam+1.3*bell((v-.017)/.014)
            z=axis+face*f*((depth if face>0 else back)+lift)
            x+=k**5*lift*.55
            # Leitura frontal com ajuste da costura da cava.
            sx=315+side*k*np.interp(rs,[260,267,280,298,349,413,478,553,596,617,635,648,662,676,691],
                                     [54,69,105,155,135,123,118,108,114,113,112,120,119,121,123])
            front=read(b,sx,sy)
            profile=read(red,755+z*.86,np.maximum(276,sy+6))
            base=np.array([159,76,56])
            def clean(c):
                return np.where(((c[...,0]>c[...,1]*1.24)&(c[...,1]<127)&(c[...,0]>40))[...,None],c,base)
            if face<0:
                front=base*(.91+.04*f[...,None]+.035*np.sin(sy[...,None]*.03))
            profile=mix(clean(profile),np.array([143,63,46]),.43*bell((z[...,None]+29)/49))
            color=mix(clean(front),profile,fade((u-.63)/.28)[...,None]*fade((v-.09)/.17)[...,None])
            # Ribana contínua com linha de pesponto e borda interna escura.
            rib=np.array([154,70,51])*(1+.041*np.cos(k[...,None]*132))
            color=mix(rib,color,fade((v-.035)/.02)[...,None])
            light=1-.42*seam+.018*fold-.48*bell(v/.006)-.22*bell((v-1)/.006)
            cloth('camisa.'+label,side*x,y,z,color*light[...,None])
            t=np.linspace(0,1,4)[:,None]
            cloth('camisa.gola'+label,side*x[0]*(1-.20*t),y[0]+3*t,
                  mix(z[0],-7,t*.31),color[0]*(.81-.32*t[...,None]))
            # Manga com cabeça arredondada, costura caída e punho inclinado.
            v,u=grid(66,43)
            cx,w,front,back,axis,mid,inside,outside,sy0,syi,syo=tracks(v,[
                [0,128,11,20,25,-2,350,354,356,298,301,300],
                [.12,139,23,41,42,-1,363,375,367,312,325,310],
                [.31,146,32,54,54,0,391,406,383,345,362,337],
                [.56,149,37,53,53,1,428,443,417,390,406,377],
                [.82,151,39,51,52,3,460,473,446,425,440,412],
                [.91,152,40,52,52,4,474,486,459,437,451,423],
                [1,153,41,53,53,4,488,501,474,451,466,437]])
            dx=Pchip([0,.09,.3,.54,.77,.94,1],[-1,-.95,-.54,.08,.69,.96,1])(u)
            f=Pchip([0,.09,.3,.54,.77,.94,1],[0,.48,.89,1,.84,.41,0])(u)
            y=mid+np.where(dx<0,(mid-inside)*dx,(outside-mid)*dx)
            sy=sy0+np.where(dx<0,(sy0-syi)*dx,(syo-sy0)*dx)
            x=cx+w*dx
            fold=(4*bell((dx+.44+.53*(v-.4))/.16)-5*bell((dx+.65+.56*(v-.4))/.09))*bell((v-.61)/.29)
            z=axis+face*f*((front if face>0 else back)+fold+1.1*bell((v-.91)/.017))
            sx=315+side*(np.interp(v,[0,.12,.31,.56,.82,1],[152,153,156,161,165,167])+
                          dx*np.interp(v,[0,.12,.31,.56,.82,1],[3,15,27,31,37,39]))
            color=clean(read(b,sx,sy))
            profile=clean(read(red,715+z*.78,np.clip(sy0-6,294,434)))
            color=mix(color,profile,fade((dx-.3)/.67)[...,None])
            color*= (1-.31*bell((v-.91)/.008)-.5*bell((v-1)/.011)+.025*fold)[...,None]
            cloth('manga.'+label,side*x,y,z,color)
            # Retorno da bainha até o braço, fecha a vista inferior.
            t=np.linspace(0,1,5)[:,None]
            cloth('manga.forro'+label,side*mix(x[-1],149+dx[-1]*29,t),y[-1]-t*6,
                  mix(z[-1],4+face*f[-1]*39,t),color[-1]*(.56-.32*t[...,None]))
            t=np.linspace(0,1,5)[:,None]
            cloth('manga.ombro'+label,side*mix(x[0],128,t),y[0]-t*2,
                  mix(z[0],-2,t),color[0]*(1-.11*t[...,None]))

            # As costuras internas começam na virilha e seguem a coxa
            # até a dobra da barra. O gancho se abre em duas pernas.
            v,u=grid(244,69)
            y=np.interp(v,[0,47/243,1],[673,811,1394])
            inner,outer,axis,front,back,sy,si,so=tracks(y,[
                [673,0,107,5,88,82,670,0,115],
                [703,0,114,6,91,83,699,0,121],
                [732,0,120,7,93,88,725,0,128],
                [774,0,125,7,95,91,765,0,131],
                [790,0,127,8,91,90,784,0,133],
                [811,0,127,9,87,87,804,0,133],
                [828,6,129,9,84,83,822,7,134],
                [874,11,129,9,78,77,869,15,134],
                [941,22,124,8,68,67,938,25,131],
                [1007,31,118,8,54,54,1005,36,126],
                [1031,33,116,8,50,51,1028,38,123],
                [1049,34,119,7,51,53,1048,39,126],
                [1074,39,117,4,48,51,1073,44,123],
                [1090,38,119,1,49,56,1087,42,125],
                [1114,44,121,-4,46,55,1112,48,127],
                [1164,45,130,-11,47,56,1164,47,134],
                [1200,49,130,-16,44,53,1199,48,134],
                [1263,54,126,-18,42,46,1260,54,130],
                [1300,56,124,-18,39,43,1296,57,128],
                [1332,51,129,-17,43,47,1330,51,135],
                [1350,55,125,-16,42,42,1348,56,129],
                [1366,52,128,-15,45,46,1365,53,133],
                [1381,54,126,-14,43,44,1380,56,131],
                [1394,53,127,-14,45,46,1391,55,131]])
            k=Pchip([0,.07,.19,.41,.62,.83,.95,1],[0,.018,.113,.38,.657,.906,.99,1])(u)
            leg=Pchip([0,.07,.19,.41,.62,.83,.95,1],[0,.29,.72,.982,.953,.64,.227,0])(u)
            hips=Pchip([0,.18,.40,.61,.82,.95,1],[1,1,.984,.923,.695,.247,0])(u)
            taper=fade((811-y)/(35+106*k))
            f=mix(leg,hips,taper)
            tuck=1-.115*fade((717-y)/37)
            x=mix(inner,outer,k)*tuck
            sx=312+side*mix(si,so,k)
            # Vale no gancho, vincos de tração e de compressão.
            crease=0
            for level,slope,width,strength in [
                (774,-.33,5,-4),(787,-.21,5,3),(802,.18,5,-4),(810,.84,5,3),
                (1028,-.78,6,3),(1045,.32,6,-3),(1070,-.64,4,4),
                (1083,.42,4,-4),(1095,-.39,6,4),(1120,-.64,5,-2),
                (1322,.42,6,4),(1337,-.39,4,-4),(1356,.46,6,4),(1372,-.14,4,-2)]:
                crease+=strength*bell((y-level-slope*(k-.45)*(outer-inner))/width)
            pocket=bell((sy-703-25*fade((x-55)/56))/1.8)*fade((x-52)/16)*(1-fade((sy-722)/15))
            fly=bell((x-16)/1.6)*fade((788-sy)/17) if side==1 else 0
            if face<0:
                xp=x-(59+6*side)
                pocket=fade((31-abs(xp))/3)*(bell((sy-721-.12*xp)/2)+bell((sy-789+.48*abs(xp))/2))
                pocket+=bell((abs(xp)-29)/1.4)*fade((sy-720-.12*xp)/4)*fade((776-sy)/4)
                fly=0
            seam=bell((u-.899)/.011)+bell((u-.104)/.013)*fade((y-800)/38)
            hem=bell((sy-1374)/2)
            z=axis+face*f*tuck*((front if face>0 else back)+crease+1.5*pocket+.8*fly+hem)
            y=y+fade((y-1350)/44)*(4-13*max(face,0)*f)
            sy=sy+fade((sy-1350)/41)*(3-12*f)
            color=read(b,sx,sy)
            base=np.array([29,43,55])
            def denim(c):
                good=(c[...,2]>c[...,0]+1)&(c[...,0]<70)&(c[...,1]<89)&(c[...,2]<114)
                return np.where(good[...,None],c,base)
            color=denim(color)
            if face<0:
                color=mix(color,base,.56)+3.6*bell((sy-760)/74)[...,None]
            profile=denim(read(indigo,np.interp(sy,[680,775,925,1040,1160,1350,1391],
                         [757,756,756,749,729,720,720])+(z-axis)*.90,sy))
            color=mix(color,profile,fade((u-.66)/.28)[...,None])
            color*= (1+.034*crease-.39*seam-.32*pocket-.26*fly-.42*hem-.33*bell((v-1)/.004))[...,None]
            # Pesponto quente sobre o índigo junto ao bolso e à lateral.
            thread=(.25+.75*fade((np.sin(y*1.38+x*.59)+.8)/.58))
            color+=((pocket+fly+seam*.53+hem)*thread)[...,None]*np.array([36,27,17])
            cloth('jeans.'+label,side*x,y,z,color)
            t=np.linspace(0,1,4)[:,None]
            cloth('jeans.barra'+label,side*mix(x[-1],90+(.5-k[-1])*(-55),t),y[-1]-5*t,
                  mix(z[-1],-14+face*f[-1]*30,t),color[-1]*(.65-.30*t[...,None]))
