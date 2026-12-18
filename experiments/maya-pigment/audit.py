from pathlib import Path
import numpy as np,cv2
data=np.fromfile('pigment.bin',np.dtype([('pos','<i2',3),('color','u1',3),('size','u1')]))
x,y,z=data['pos'].T/16
y=1092-y
def render(deg,face=False):
    a=np.radians(deg)
    u=x*np.cos(a)-z*np.sin(a)
    d=x*np.sin(a)+z*np.cos(a)
    scale,w,h,top=(2.25,370,400,105) if face else (.94,420,965,95)
    ix=np.rint(w*.5+scale*u).astype(int)
    iy=np.rint(scale*(y-top)).astype(int)
    ok=(iy>=1)&(iy<h-1)&(ix>=1)&(ix<w-1)
    ids=np.flatnonzero(ok)
    ids=ids[np.argsort(d[ids])]
    img=np.full((h,w,3),[48,38,36],np.uint8)
    for i in range(2):
        for j in range(2):img[iy[ids]+i,ix[ids]+j]=data['color'][ids,::-1]
    return img
cv2.imwrite('audit.jpg',np.hstack([render(a) for a in (0,38,90,145,180)]))
cv2.imwrite('face.jpg',np.hstack([render(a,True) for a in (0,38,90)]))
