"""Spatial spray study. Input is the illustration only, output is XYZ + pigment.
Coordinates are in the guide's pixels with +Z toward the front observer.
Each brush path follows its own set of depth and width landmarks.
"""
from pathlib import Path
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
import numpy as np
import cv2, json, hashlib
here=Path(__file__).resolve().parent
sheet=here/'../../src/assets/images/maya_v2_sheet1_mannequin_vertical.png'
ref=cv2.imread(str(sheet))[:,:,::-1].copy()
assert ref.shape==(1152,864,3)
batches=[]
def lookup(x,y):
    return np.stack([map_coordinates(c,[y,x],order=1,mode='nearest',output=float)
                     for c in ref.transpose(2,0,1)],axis=-1)
def ease(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

# Control strokes. Each key records y followed by x,z pairs in the
# local direction of the brush. No vertex or surface is loaded.
def stroke(name,keys,step,kind):
    keys=np.array(keys,float)
    ys=np.arange(keys[0,0],keys[-1,0]+.01,step)
    rails=PchipInterpolator(keys[:,0],keys[:,1:],axis=0)(ys).reshape(len(ys),-1,2)
    # Arc-length spacing limits gaps at tight turns of the spray.
    arc=np.cumsum(np.linalg.norm(np.diff(rails,axis=1),axis=2),axis=1)
    arc=np.c_[np.zeros(len(ys)),arc]
    count=np.ceil(arc[:,-1]/step).astype(int)+1
    iy=np.repeat(np.arange(len(ys)),count)
    col=np.arange(len(iy))-np.repeat(np.cumsum(count)-count,count)
    u=col/(count[iy]-1)
    t=u*arc[iy,-1]
    seg=np.zeros(len(t),int)
    for k in range(1,arc.shape[1]-1):seg+=t>arc[iy,k]
    frac=(t-arc[iy,seg])/np.maximum(.0001,arc[iy,seg+1]-arc[iy,seg])
    point=rails[iy,seg]*(1-frac[:,None])+rails[iy,seg+1]*frac[:,None]
    x,z=point.T
    y=ys[iy]
    # Emit each pigment sample at its final spatial address. No later
    # pass projects a picture or assigns a material to a base.
    for sign in (1,-1):
        if kind=='face':
            rgb=lookup(742+sign*x/.842,119+(y-121)*1.184)
            # Above and below the features use the skull tint where the
            # edge of the paper enters the sample.
            edge=(rgb[:,2]>rgb[:,0]-23)&(y<190)
            rgb[edge]=[249,222,200]
            fade=ease((u-.68)/.30)
            # Discard exterior ink that would travel around the temple or jaw.
            safe=(y<182)|(y>224)|(x>39)
            # Protect eye and lip ink, but feather the illustrated border
            # where the cheek turns out of the front view.
            contour=np.interp(y,[121,140,164,185,207,220,232,242,250,260,266],
                                   [5,39,50,50,46,43,40,37,30,16,4])
            fade=np.maximum(fade,ease((x-contour+7)/7)*safe)
            rgb+=((safe*ease((u-.68)/.17)*ease((235-rgb[:,0])/24))[:,None])*([247,211,185]-rgb)
            side=np.array([250.,220.,197.])-ease((y-175)/65)[:,None]*[15,35,36]
            rgb+=fade[:,None]*(side-rgb)
        elif kind=='ear':
            rgb=lookup(742+sign*x/.842,119+(y-121)*1.184)
            rgb+=ease((.32-u)/.32)[:,None]*([241,196,170]-rgb)
        elif kind=='rear':
            rgb=np.array([250,220,197])-ease((y-175)/65)[:,None]*[15,35,36]
            rgb+=ease((-z-31)/26)[:,None]*[2,5,6]
        elif kind=='back':
            rgb=np.tile([245.,209.,184.],(len(y),1))
            rgb-=ease((abs(x)-25)/35)[:,None]*[4,10,12]
            rgb[((y>375+.002*x*x)&(y<430))|((y>540-.002*x*x)&(y<622-.006*x*x))]=[233,228,224]
        elif kind=='legRear':
            rgb=lookup(551-z,y)
            rgb[(rgb[:,0]<210)|(rgb[:,0]-rgb[:,2]<23)]=[240,199,173]
            rgb+=ease((u-.06)/.26)[:,None]*([245,206,181]-rgb)
            rgb[y<619-.006*x*x]=[233,228,224]
        elif kind=='profile':
            rgb=lookup(551-z,y)
            rgb[rgb[:,0]<185]=[235,190,166]
            # Suppress the diagram's shoulder socket.
            rgb[((z+20)/26)**2+((y-333)/36)**2<1.05]=[242,202,177]
            rgb+=ease((312-y)/38)[:,None]*([228,172,147]-rgb)
            rgb[(rgb[:,0]-rgb[:,2]<18)&~(((y>354)&(y<435))|((y>528)&(y<617)))]=[245,210,183]
        elif kind=='limbBack':
            rgb=np.tile([247.,213.,189.],(len(y),1))
            rgb-=ease((u-.7)/.3)[:,None]*[15,32,34]
        else:
            rgb=lookup(231.5+sign*x,y)
            cloth=((y>352)&(y<435)&(x<76))|((y>535)&(y<626)&(x<88))
            paper=(rgb[:,0]-rgb[:,2]<20)&~cloth
            rgb[paper]=[249,219,196]
            if name=='Tronco':
                neck=ease((290-y)/22)*ease((u-.5)/.38)
                rgb+=neck[:,None]*([228,172,147]-rgb)
            if name in ('Pernas','Braços e palmas','Tronco'):
                rim=((u>.78)|((u<.17)&(name=='Pernas')))&(rgb[:,0]<172)
                rgb[rim&~cloth]=[227,173,146]
                rgb[rim&cloth]=[202,191,188]
        pts=np.c_[sign*x,y,z]
        batches.append((name,pts,rgb,step))

stroke('Rosto',[
[121,0,7,1,7,2,6,3,5,4,4,5,3,6,2],
[126,0,30,5,30,10,29,15,26,18,22,21,17,23,7],
[140,0,54,7,54,16,52,25,47,32,40,37,29,40,6],
[164,0,66,7,66,17,64,30,59,41,49,48,34,51,3],
[184,0,67,7,67,18,65,31,60,41,50,48,33,50,3],
[198,0,64,7,63,18,59,30,56,40,50,45,36,48,4],
[207,0,66,8,63,18,60,29,58,39,51,44,35,47,5],
[220,0,75,6,67,16,63,26,59,36,50,42,36,44,6],
[226,0,69,7,65,16,62,26,58,35,49,41,34,43,8],
[232,0,65,7,64,16,60,26,55,34,46,39,33,41,12],
[242,0,64,6,63,14,60,24,54,31,47,36,37,38,25],
[250,0,58,6,58,12,56,19,52,25,48,29,42,31,35],
[260,0,56,4,56,7,55,10,54,13,52,16,49,18,46],
[266,0,51,1,51,2,51,3,50,4,50,5,50,6,49]],.49,'face')
stroke('Crânio',[
[121,6,2,5,-2,3,-4,0,-5],
[126,23,7,20,-10,14,-21,0,-25],
[140,40,6,37,-22,23,-40,0,-46],
[164,51,3,47,-35,30,-55,0,-61],
[184,50,3,46,-36,29,-58,0,-64],
[207,47,5,42,-34,27,-53,0,-58],
[220,44,6,39,-24,24,-43,0,-49],
[232,41,12,35,-12,24,-28,0,-33],
[242,38,25,31,8,21,-15,0,-26],
[250,31,35,26,16,16,0,0,-22],
[260,18,46,15,34,11,24,0,15],
[266,6,49,4,48,2,47,0,46]],.72,'rear')
stroke('Orelhas',[
[195,47,8,50,2,52,-3,53,-7],
[201,45,13,50,5,54,-6,57,-14],
[211,43,14,49,6,55,-8,58,-16],
[220,42,12,46,6,50,-4,53,-10],
[229,41,9,42,6,43,4,44,1]],.46,'ear')
# Clavicle, sternum, rib cage, waist and pelvis. Distinct paths follow
# the center line, breast, axillary fold, flank and spine.
torso=[
[224,0,22,6,21,13,19,19,11,22,1,19,-18,0,-29],
[269,0,23,8,21,16,16,21,8,23,-4,19,-22,0,-28],
[284,0,21,11,19,20,12,24,4,28,-7,23,-26,0,-34],
[297,0,26,16,24,32,21,46,13,59,-9,48,-31,0,-41],
[310,0,31,20,30,43,23,63,13,76,-12,54,-37,0,-46],
[333,0,46,24,44,48,32,65,17,75,-10,62,-38,0,-52],
[356,0,58,25,65,48,58,64,35,70,-6,59,-38,0,-54],
[387,0,71,29,86,52,79,69,53,74,5,61,-32,0,-47],
[402,0,69,29,82,52,74,68,48,73,5,60,-32,0,-43],
[429,0,71,24,68,45,55,58,35,64,7,53,-24,0,-33],
[468,0,65,22,64,41,53,52,34,57,12,45,-13,0,-22],
[506,0,68,25,66,46,56,60,36,68,9,55,-22,0,-34],
[542,0,65,30,62,55,52,73,29,83,-2,66,-39,0,-53],
[561,0,63,30,60,59,46,79,26,88,-6,70,-46,0,-61],
[578,0,59,29,56,55,44,72,25,83,-9,65,-53,0,-62],
[599,0,54,18,51,35,38,47,19,55,-8,46,-52,0,-56],
[616,0,40,9,39,15,35,21,22,24,1,19,-30,0,-39],
[623,0,22,3,22,6,20,8,15,9,0,6,-15,0,-20]]
def band(rows,i,j):
    return [[r[0],*r[1+2*i:1+2*j]] for r in rows]
stroke('Tronco',band(torso,0,5),.92,'front')
stroke('Flancos',band(torso,4,6),.96,'profile')
stroke('Costas',band(torso,5,7),1,'back')
# Inner thigh to kneecap to outer calf, heel and toes. Each row records
# independent front and rear pressure peaks in the guide's side view.
leg=[
[552,52,0,58,9,66,12,74,9,78,0,70,-8,59,-10],
[563,38,3,50,25,64,34,79,25,88,-4,76,-32,50,-30],
[583,23,8,42,40,62,47,85,30,94,-6,78,-56,41,-51],
[605,13,10,30,41,58,50,86,28,97,-5,79,-65,35,-54],
[628,7,2,20,39,51,51,85,30,97,-4,78,-59,30,-52],
[660,7,0,21,39,49,51,82,30,94,-5,75,-46,28,-44],
[701,11,1,23,37,48,48,76,30,87,-4,69,-43,29,-39],
[750,13,1,24,26,44,38,65,27,76,1,61,-37,30,-34],
[791,13,1,22,22,39,30,59,22,68,0,55,-30,28,-29],
[804,13,1,22,22,40,29,59,20,68,-3,55,-33,27,-29],
[838,20,-12,29,7,45,13,62,5,72,-14,60,-41,35,-39],
[881,19,-18,28,3,46,10,66,1,76,-19,65,-50,33,-49],
[919,23,-21,30,-1,46,5,63,-3,72,-22,60,-48,35,-44],
[967,27,-18,32,-4,45,1,57,-6,63,-18,56,-39,34,-37],
[1015,28,-15,33,-3,43,1,53,-4,57,-15,51,-33,36,-30],
[1035,26,-13,32,1,42,5,52,-1,58,-14,52,-33,34,-31],
[1058,23,-5,29,18,44,28,56,17,64,-6,54,-40,33,-39],
[1075,23,12,26,48,44,62,61,54,72,16,55,-39,31,-36],
[1083,23,33,27,74,42,79,62,74,74,46,55,-38,30,-36],
[1091,29,64,32,73,41,76,55,72,62,62,50,22,36,20]]
def limbs(name,rows,step,kind):
    stroke(name,band(rows,0,5),step,'front')
    back=[r[:1]+r[9:]+r[1:3] for r in rows]
    stroke(name+' · reverso',back,step,kind)
limbs('Pernas',leg,.98,'legRear')
# No side photograph of the arms. Elbow and thumb opposition are estimated.
arm=[
[299,57,0,59,3,61,5,63,2,65,0,63,-7,59,-6],
[309,53,0,59,15,71,20,82,10,88,-3,80,-24,62,-21],
[335,58,2,65,19,80,29,96,19,101,-3,88,-36,67,-30],
[362,69,4,75,20,86,28,99,16,105,-6,94,-32,77,-26],
[393,74,1,79,18,91,24,104,13,110,-7,98,-28,81,-23],
[430,80,0,86,14,98,19,113,11,118,-7,106,-29,87,-22],
[457,89,0,95,15,106,20,121,13,128,-6,115,-27,97,-23],
[482,95,6,103,20,116,25,131,15,137,-2,124,-23,103,-17],
[522,113,13,121,26,131,29,142,23,149,8,140,-12,121,-9],
[557,130,17,137,29,146,32,155,26,160,16,152,1,139,3],
[582,142,25,148,35,156,36,164,32,170,22,162,10,149,11],
[592,145,29,151,39,161,39,172,36,181,28,170,16,151,17],
[610,149,33,155,42,165,41,177,43,188,33,174,22,154,25],
[629,149,36,156,43,166,45,177,44,187,36,173,30,154,29],
[633,150,37,156,42,166,43,176,41,185,37,173,32,155,32]]
limbs('Braços e palmas',arm,.82,'limbBack')
# Thumb, index, middle, ring and little finger pressure lines.
for i,path in enumerate([
[(590,174,6,33),(600,184,8,39),(610,195,8,44),(617,204,4,48),(619,205,1,48)],
[(626,181,6,37),(640,192,5,38),(653,198,4,42),(661,200,2,45)],
[(627,173,6,36),(640,176,5,36),(657,181,4,40),(670,184,3,43),(672,184,1,43)],
[(627,163,6,36),(641,165,5,36),(657,166,4,39),(669,167,3,43),(671,167,1,44)],
[(627,154,5,37),(640,151,4,38),(653,149,3,42),(660,148,1,45)]]):
    rows=[[y,x-w,z,x-.6*w,z+.75*w,x,z+w,x+.68*w,z+.64*w,x+w,z-.2*w,x+.4*w,z-w,x-.6*w,z-.84*w] for y,x,w,z in path]
    limbs('Dedo '+str(i+1),rows,.58,'limbBack')

# Scatter compact dabs through a sparse 3D pigment grid. Neighbouring
# strokes mix at the same address. Without deposits the grid is empty.
def deposit(batches):
    if not batches:return np.empty((0,7))
    packed=[]
    for name,pts,rgb,size in batches:
        # Variable pitch keeps facial ink and fingertips sharp.
        pitch=.36 if size<.6 else .68
        key=np.round(pts/pitch).astype(np.int32)
        key=key[:,0]+2048*(key[:,1]+4096*key[:,2].astype(np.int64))
        _,ids,count=np.unique(key,return_inverse=True,return_counts=True)
        paint=np.array([np.bincount(ids,weights=c)/count for c in np.c_[pts,rgb].T]).T
        packed.append(np.c_[paint,np.full(len(paint),size)])
    return np.vstack(packed)
assert len(deposit([]))==0
paint=deposit(batches)
assert np.isfinite(paint).all()
print(len(paint),paint.min(0),paint.max(0))
dtype=np.dtype([('position','<i2',3),('rgb','u1',3),('size','u1')])
out=np.empty(len(paint),dtype=dtype)
out['position']=np.rint((paint[:,:3]-[0,1092,0])*[16,-16,16])
out['rgb']=np.rint(paint[:,3:6])
out['size']=np.rint(paint[:,6]*100)
(here/'pigment.bin').write_bytes(out.tobytes())
print(hashlib.sha256(out.tobytes()).hexdigest())
