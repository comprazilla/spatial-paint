"""Pintura mecânica. As guias definem planos de deposição em pixels da folha."""
from itertools import product
from pathlib import Path
import argparse
import numpy as np
from scipy.spatial import ConvexHull
from scipy.ndimage import maximum_filter
import importlib

HERE = Path(__file__).resolve().parent
PALETTE = dict(yellow='ffc218',gold='d9900d',ivory='e0d9ce',white='f6f2ea',
    gray='85817d',steel='504e4c',dark='343333',black='1d1c20',orange='cf7322',
    glass='202327',cyan='49eaff')
STEP=1.38

def unit(v):
    return v / np.linalg.norm(v)

class Painter:
    def __init__(self):
        self.strokes=[]
        self.parts=0
        self.joint=None

    def hull(self,points,c):
        assert self.joint in range(15), "Defina a articulação antes da peça"
        verts=np.asarray(points,dtype=float)
        hull=ConvexHull(verts)
        self.parts+=1
        rgb=list(bytes.fromhex(PALETTE.get(c,c).lstrip('#')))
        for tri,eq in zip(verts[hull.simplices],hull.equations):
            self.strokes.append((tri,eq[:3],rgb,self.joint))

    def box(self,x,y,z,w,h,d,c,b=3):
        half=np.array([w,h,d])/2
        cut=min(b,.88*half.min())
        # Os três planos de cada canto são cortados em conjunto.
        offsets=[half-cut*(1-axis) for axis in np.eye(3)]
        signs=np.array(list(product((-1,1),repeat=3)))
        self.hull(np.vstack([signs*off for off in offsets])+[x,y,z],c)

    def plate(self,xy,z0,z1,c):
        self.hull([(x,y,z) for x,y in xy for z in (z0,z1)],c)

    def side(self,zy,x0,x1,c):
        self.hull([(x,y,z) for z,y in zy for x in (x0,x1)],c)

    def beam(self,a,b,radius,c,n=10):
        axis=unit(np.subtract(b,a))
        u=unit(np.cross(axis,np.eye(3)[np.argmin(abs(axis))]))
        v=np.cross(axis,u)
        # Perfil facetado de fixadores, pistões e eixos mecânicos.
        theta=np.deg2rad((np.arange(n)+.5)*(360/n))[:,None]
        rim=radius*(np.cos(theta)*u+np.sin(theta)*v)
        self.hull(np.vstack((rim+a,rim+b)),c)

    def deposit(self):
        # Passadas paralelas à aresta maior, com densidade de borda adaptativa.
        batch=[]
        groups=[]
        for tri,normal,color,joint in self.strokes:
            lengths=np.linalg.norm(np.roll(tri,-1,0)-tri,axis=1)
            a,b,c=np.roll(tri,-lengths.argmax(),axis=0)
            width=lengths.max()
            height=np.linalg.norm(np.cross(b-a,c-a))/width
            count=int(np.ceil(height/STEP))+1
            t=np.linspace(0,1,count)
            samples=np.ceil(width*(1-t)/STEP).astype(int)+1
            v=np.repeat(t,samples)
            u=(np.arange(len(v))-np.repeat(np.cumsum(samples)-samples,samples))/np.repeat(np.maximum(1,samples-1),samples)
            pts=a+(c-a)*v[:,None]+(b-a)*(u*(1-v))[:,None]
            data=np.empty((len(v),9),dtype='f')
            data[:,:3]=pts
            data[:,3:6]=normal
            data[:,6:]=color
            batch.append(data)
            groups.append(np.full(len(v),joint,dtype=np.uint8))
        return np.concatenate(batch),np.concatenate(groups)

def paint(data,groups):
    # Sombreamento fixado no pigmento. Mapas de profundidade descartam
    # depósitos escondidos dentro do conjunto e escurecem as frestas.
    p,n,rgb=np.split(data,3,axis=1)
    exposed=np.zeros(len(p),'f')
    total=np.zeros(len(p),'f')
    for direction in [*np.eye(3),*-np.eye(3),*product((-1,1),repeat=3)]:
        d=unit(np.array(direction,dtype='f'))
        u=unit(np.cross(d,np.eye(3,dtype='f')[np.argmin(abs(d))]))
        v=np.cross(d,u)
        x,y,z=(p@np.array([u,v,d]).T).T
        i=np.rint((x-x.min())/1.5).astype(int)
        j=np.rint((y-y.min())/1.5).astype(int)
        depth=np.full((i.max()+1,j.max()+1),-np.inf,'f')
        np.maximum.at(depth,(i,j),z)
        weight=(n@d).clip(0,1)
        visible=maximum_filter(depth,3)[i,j]-z<5.5
        total+=weight
        exposed+=weight*visible
    mask=exposed>0
    p,n,rgb=p[mask],n[mask],rgb[mask]
    ao=exposed[mask]/total[mask]
    light=(n@unit(np.array([-.46,-.82,.71]))).clip(0,1)
    glint=np.maximum(0,n@unit(np.array([-.4,-.38,1.])))**14
    shade=(.72+.29*light+.08*glint)*(.55+.45*ao**.55)
    shade+=.085*(1-p[:,1]/1054)
    grain=np.random.default_rng(742).normal(0,2.2,len(p))
    ink=rgb*shade[:,None]+(grain+glint*14)[:,None]
    ink[rgb[:,2]==255]=rgb[rgb[:,2]==255]
    return p,ink.clip(0,255),groups[mask]

def generate(name,out):
    g=Painter()
    for module in (['industrial'] if name=='industrial' else ['atlas_top','atlas_legs']):
        importlib.import_module(module).build(g)
    p,rgb,groups=paint(*g.deposit())
    assert np.isfinite(p).all() and np.isfinite(rgb).all()
    floor=1020 if name=='industrial' else 1053
    p=(p-[0,floor,0])*[1,-1,1]
    assert abs(p).max()<2047 and len(p)>100000
    buf=np.empty(len(p),dtype=[('xyz','<i2',3),('rgb','u1',3),('step','u1')])
    buf['xyz']=np.rint(16*p)
    buf['rgb']=np.rint(rgb)
    buf['step']=round(STEP*100)
    # A mesma permutação preserva a identidade entre pigmento e articulação.
    order=np.random.default_rng(837).permutation(len(p))
    buf[order].tofile(out/f'{name}.bin')
    groups[order].tofile(out/f'{name}.rig')
    print(name,g.parts,'peças',len(p),'depósitos',p.min(0),p.max(0))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=HERE)
    parser.add_argument('--model',choices=['industrial','atlas'])
    args=parser.parse_args()
    for name in ([args.model] if args.model else ['industrial','atlas']):
        generate(name,args.out)
