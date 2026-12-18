"""Anatomical spray test. Front origin 265.5, profile faces left, Z = 690 - profile X."""
from pathlib import Path
import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
import json
here=Path(__file__).resolve().parent
guide=cv2.imread(str(here/'../../src/assets/images/sora_datasheet_3views_1797003051879.jpg'))[:,:800,::-1].copy()
assert guide.shape==(768,800,3)
# Isolate pigment inside the unobstructed iris only. The opposite eye
# also uses this sample so both highlights face the same light.
headsheet=cv2.imread(str(here/'../../src/assets/images/sora_hair_headsheet_3views_1797003054452.jpg'))[:,:,::-1]
assert headsheet.shape==(768,1376,3)
iris=headsheet[367:412,305:346].copy()
iy,ix=np.mgrid[-22:23,-20:21]
# Continue amber behind the upper lash. Draw the moving limbus in face.js.
iris[(iy<-12)&(iris[:,:,0]<78)]=[122,82,46]
iris[(ix/20)**2+(iy/22)**2>.94**2]=[54,32,22]
iris.tofile(here/'iris.bin')
skin=np.median(guide[70:90,250:281],axis=(0,1))
warm=np.array([216,148,126])
layers=[]
def bell(a):return np.exp(-a*a)
def fade(a):
    t=np.clip(a,0,1)
    return t*t*(3-2*t)
def blend(a,b,t):return a+(b-a)*t[:,None]
def emit(name,x,y,z,rgb,step):
    pts=np.c_[x,753-y,z]
    assert np.isfinite(pts).all()
    data=np.empty((len(x),10),np.uint8)
    data[:,:6]=np.round(pts*32).astype('<i2').view('u1').reshape(-1,6)
    data[:,6:9]=np.clip(rgb,0,255)
    data[:,9]=round(step*80)
    layers.append((name,data))

def paint(name,keys,step):
    # Interpolate the anatomical rails along the stroke, then distribute
    # deposits by arc length over the turn from the front to the back.
    keys=np.asarray(keys,float)
    ys=np.linspace(keys[0,0],keys[-1,0],int(np.ceil((keys[-1,0]-keys[0,0])/step))+1)
    if name=='head':ys=np.r_[np.linspace(45,51,85,endpoint=False),ys[ys>=51]]
    if name=="head":ys=np.r_[ys[ys<117],np.linspace(117,keys[-1,0],221)]
    tracks=PchipInterpolator(keys[:,0],keys[:,1:])(ys).reshape(len(ys),-1,2)
    limb=name in ('arm','leg')
    if limb:tracks=np.concatenate((tracks,tracks[:,:1]),axis=1)
    m=tracks.shape[1]
    spline=CubicSpline(np.arange(m),tracks,axis=1,bc_type='periodic' if limb else 'natural')
    dense=spline(np.linspace(0,m-1,1+9*(m-1)))
    for sign in [1,-1]:
        samples=[]
        for row,y in zip(dense,ys):
            d=np.r_[0,np.linalg.norm(np.diff(row,axis=0),axis=1).cumsum()]
            t=np.linspace(0,d[-1],int(np.ceil(d[-1]/(.21 if name=="head" and 117<=y<=145 else step)))+1)
            samples.append(np.c_[np.interp(t,d,row[:,0]),np.full_like(t,y),np.interp(t,d,row[:,1])])
        x,y,z=np.concatenate(samples).T
        rgb=np.tile(skin,(len(x),1))
        if name=='head':
            mask=fade((z-13)/13)
            # Relative to the frontal landmarks, the profile is 4–5 px higher.
            # Bring the bridge, tip, philtrum and chin onto the measured side path.
            mid=PchipInterpolator([96,103,110,115,119,122,124,126,128,131,134,137,140,142,145,150,154,157.65],
                [49,48,46,45,45,46.2,50,54.8,54,52.2,50.7,49.5,47,46.5,44.3,42.5,41.9,36.5])
            axial=np.interp(y,ys,tracks[:,0,1])
            width=np.interp(y,[110,121,126,130,135,142,150,158],[9,5,4.3,4.8,6.7,8,9,6])
            correction=(mid(np.clip(y,96,157.65))-axial)*bell(x/width)*fade((y-96)/7)
            orbit=bell((x-20)/11)*bell((y-114)/7)
            brow=bell((x-20)/13)*bell((y-103)/3.2)
            cheek=bell((x-22)/10)*bell((y-124)/6)
            ala=bell((x-3.1)/1.45)*bell((y-129)/1.5)
            groove=bell(x/1.25)*bell((y-134)/2.6)
            z+=mask*(correction-1.45*orbit+.85*brow+.9*cheek+.62*ala-.36*groove)
            rgb=blend(rgb,warm,(.17*cheek+.24*ala+.14*groove+.18*orbit)*mask)
            tip=fade((1-((sign*x+1.1)/1.3)**2-((y-125.6)/2.1)**2)/.58)
            rgb=blend(rgb,np.array([255,252,235]),.87*tip*mask)
            rgb=blend(rgb,np.array([113,61,47]),.8*mask*bell((sign*x+.25)/.34)*bell((y-129.1)/1.32))
        if name=='torso':
            front=fade((z-4)/22)
            under=bell((y-254+.017*(x-28)**2)/2.8)*bell((x-28)/17)
            collar=bell((y-189+.18*x)/1.6)*bell((x-19)/16)
            navel=bell(x/1.15)*bell((y-318)/3.3)
            z-=front*(under*2.2+navel*2.1+collar*.85)
            z+=fade((-z-6)/15)*bell(x/3.5)*(2.2+3*bell((y-367)/27))
            rgb=blend(rgb,warm,.4*fade((183-y)/29)+front*(.39*under+.3*collar+.86*navel))
        if name=='leg':
            z+=2.1*bell((y-536)/10)*bell((x-22)/9)*fade((z-6)/11)
            rgb=blend(rgb,warm,.22*bell((y-542)/10)*bell((x-14)/4))
        if name=='arm':
            rgb=blend(rgb,warm,.28*bell((y-285)/5)*bell((x-87)/3))
        emit(name,x*sign,y,z,rgb,step)

# Midline, brow, orbital corner, preauricular plane, parietal turn, occiput.
paint('head',[
[45,0,2,1,2,2,2,3,1,2,0,1,0,0,0],
[47,0,14,5,13,10,10,12,2,10,-5,5,-9,0,-10],
[51,0,26,10,24,18,16,22,2,17,-12,9,-19,0,-22],
[60,0,39,14,36,27,24,33,3,27,-18,15,-29,0,-33],
[75,0,48,18,46,34,32,40,3,34,-23,18,-38,0,-42],
[90,0,50,18,48,35,34,42,4,34,-25,18,-40,0,-44],
[103,0,48,18,46,34,33,41,3,33,-23,18,-39,0,-43],
[114,0,45,18,43,32,30,38,4,32,-22,17,-35,0,-40],
[126,0,47,17,44,30,33,34,6,26,-18,15,-29,0,-33],
# The two mandibular edges converge below the mouth. Keep the chin
# forward until the last turn under the jaw, where both sides meet.
[134,0,46,15,43,27,32,30,10,23,-10,13,-21,0,-24],
[140,0,46,13,43,23,33,26.4,18,20,1,12,-11,0,-14],
[145,0,43,10,41,18,34,21.4,23,16,10,9,0,0,-3],
[148,0,42,8,40.5,15,35,17.3,26,13,16,7,8,0,6],
[151,0,41,6,40,11,36,12.7,29,10,22,5,15,0,13],
[154,0,40.5,3.5,40,6.4,37,7.3,33,5.6,28,3,23,0,22],
[156,0,39.6,1.6,39.3,3,38,3.4,35.4,2.7,32,1.5,29,0,28],
[157.3,0,37.8,.5,37.6,.85,37.1,1,36.3,.8,35,.4,34,0,33.8],
[157.65,0,36.5,.08,36.5,.12,36.4,.15,36.3,.12,36.2,.08,36.1,0,36.1]],.36)
# Independent helix, fossa, tragus and lobe.
for s in (1,-1):
    v,u=np.mgrid[0:1:90j,0:1:74j]
    v,u=v.ravel(),u.ravel()
    y=107+26*v
    l,r=PchipInterpolator([107,110,117,124,130,133],[[38,42],[36,45],[34,46],[32,44],[30,39],[31,34]])(y).T
    width=PchipInterpolator([0,.1,.29,.65,.88,1],[0,12,17,16,10,0])(v)
    z=-7+6*v+width*(.5-u)
    tip=fade(v/.16)*fade((1-v)/.2)
    x=l+(r-l)*(.55*u+.45*fade(u*1.6))*tip
    x-=4*bell((v-.99)/.13)
    ridge=bell((u-.82)/.13)+bell((v-.16)/.13)
    concha=bell((u-.48)/.24)*bell((v-.45)/.27)
    inner=bell((u-.39-.18*bell((v-.31)/.17))/.085)*bell((v-.46)/.32)
    tragus=bell((u-.16)/.13)*bell((v-.55)/.11)
    x+=tip*(ridge*.9-2*concha+inner*.87+tragus*1.42)
    z+=tip*(1.7*ridge-2.4*concha)
    col=blend(np.tile(skin,(len(x),1)),warm,.14+.66*concha)
    col=blend(col,np.array([139,81,65]),.46*bell((u-.68)/.06)*bell((v-.46)/.31))
    col=blend(col,skin,.78*inner+.7*tragus)
    emit('ear',s*x,y,z,col,.44)
    # The rear fold returns to the same rim at both ends.
    fold=4*u*(1-u)*tip
    emit('ear',s*(x-4.3*fold),y,z-3.8*fold,blend(col,skin,fold),.44)
# Each pair is x and z for a distinct landmark, from sternum to spine.
paint('torso',[
[128,0,20,6,19,10,16,13,11,14,4,12,-8,7,-14,0,-16],
[151,0,18,6,17,10,14,13,8,14,1,12,-10,7,-16,0,-18],
[167,0,13,6,12,10,9,13,4,15,-4,12,-14,7,-20,0,-21],
[176,0,16,9,15,17,11,23,4,30,-6,24,-19,14,-25,0,-26],
[182,0,21,15,20,29,16,41,8,50,-5,41,-19,23,-26,0,-28],
[195,0,29,18,28,34,22,45,13,51,-3,43,-22,24,-30,0,-32],
[216,0,39,19,43,34,39,44,26,47,4,40,-19,24,-31,0,-34],
[235,0,44,21,60,35,59,45,43,49,10,43,-17,24,-30,0,-31],
[244,0,45,21,60,35,61,45,47,48,13,41,-13,24,-27,0,-28],
[255,0,47,18,51,32,51,40,38,44,12,38,-10,23,-22,0,-23],
[265,0,49,16,47,29,39,38,26,42,9,36,-11,20,-18,0,-19],
[294,0,48,16,45,28,36,35,24,38,9,32,-7,18,-15,0,-16],
[317,0,47,17,44,32,36,42,23,47,6,40,-13,22,-20,0,-19],
[345,0,49,22,46,40,36,53,21,58,0,49,-23,28,-36,0,-32],
[365,0,45,24,43,45,33,58,18,63,-2,53,-29,29,-45,0,-40],
[380,0,40,21,38,37,30,50,16,55,-4,46,-31,26,-46,0,-38],
[392,0,29,10,28,19,22,25,12,29,-3,24,-24,14,-35,0,-28],
[398,0,13,3,12,5,10,7,6,8,-3,6,-10,3,-14,0,-12]],.65)
# Inner thigh, quadriceps, kneecap, lateral calf and Achilles.
paint('leg',[
[349,23,2,30,20,43,25,52,16,56,-1,48,-16,37,-23,27,-17],
[367,10,1,21,30,37,37,55,26,63,-2,54,-29,31,-45,16,-27],
[384,4,0,15,32,34,40,56,28,66,-2,55,-32,31,-46,12,-30],
[404,3,0,13,30,34,39,57,27,66,-3,54,-30,31,-41,11,-28],
[430,3,0,12,31,33,39,55,27,64,-2,54,-26,31,-34,12,-24],
[464,5,1,14,28,31,36,49,25,57,1,48,-23,30,-30,13,-20],
[495,7,2,14,24,29,30,44,21,50,2,43,-18,27,-23,13,-16],
[524,6,2,12,20,24,25,39,17,44,1,37,-15,24,-21,12,-14],
[540,7,2,12,17,24,22,37,16,43,0,36,-16,24,-23,12,-15],
[561,11,-3,16,11,28,16,40,9,45,-6,38,-22,27,-28,15,-19],
[590,10,-9,15,5,28,12,42,5,48,-10,42,-27,27,-34,15,-26],
[611,11,-10,16,4,28,10,41,4,46,-11,40,-28,28,-34,15,-26],
[650,14,-10,17,1,25,6,34,0,38,-10,34,-22,25,-27,17,-21],
[680,12,-9,15,0,22,4,30,0,33,-10,30,-20,22,-24,15,-19],
[692,11,-9,14,0,22,3,30,0,33,-9,30,-18,22,-22,14,-18],
[699,14,-9,16,-3,22,-1,28,-3,30,-9,28,-16,22,-19,16,-16]],.69)
paint('arm',[
[180,39,-5,41,2,44,4,48,1,49,-6,47,-11,44,-13,41,-10],
[185,37,-4,40,8,47,13,55,9,59,-5,54,-17,47,-20,40,-15],
[196,39,-4,43,10,52,14,62,8,66,-6,61,-19,51,-25,43,-20],
[208,44,-5,48,9,57,14,67,7,71,-7,66,-22,56,-29,47,-22],
[225,47,-7,52,5,62,9,72,4,77,-10,72,-24,62,-30,52,-23],
[245,54,-8,59,3,69,7,79,3,83,-9,79,-22,68,-26,59,-20],
[269,65,-8,70,2,79,6,89,1,93,-10,89,-20,79,-23,70,-19],
[285,73,-7,78,3,87,6,97,2,102,-9,97,-20,87,-23,78,-18],
[301,79,-5,83,5,95,10,108,5,113,-7,107,-18,96,-22,84,-17],
[320,89,-3,94,8,104,11,116,6,121,-4,116,-14,105,-18,94,-14],
[346,108,1,112,10,120,13,129,9,132,0,129,-8,120,-12,112,-8],
[360,119,3,122,10,129,13,136,10,139,3,136,-4,129,-6,122,-4],
[366,123,3,125,9,131,11,137,9,140,3,137,-2,131,-5,125,-2],
[371,129,4,130,6,132,7,134,6,136,4,134,2,132,1,130,2]],.58)
groups=[]
with (here/'pigment.bin').open('wb') as stream:
    for name,data in layers:
        start=stream.tell()//10
        data.tofile(stream)
        if groups and groups[-1][0]==name:groups[-1][2]+=len(data)
        else:groups.append([name,start,start+len(data)])
(here/'groups.json').write_text(json.dumps(groups))
print(groups)
