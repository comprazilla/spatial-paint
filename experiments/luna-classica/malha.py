"""Reconstrução estática por campo de distância. Não lê poses nem pesos do visualizador."""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from pathlib import Path
out=Path('/tmp/luna-classica')
samples=np.fromfile(out/'rest.bin','<f4').reshape(-1,8)
assert len(samples)==302119
ids=samples[:,6].astype(int)
def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def weights(v,group,region,edges):
    x,y,z=v.T
    w=np.zeros((len(v),17),np.float32)
    def set_weight(j,a):
        w[np.arange(len(v)),j]=a
    if group=='Rosto': w[:,2]=1
    elif group=='Cabelo': w[:,15]=1
    elif group=='Cauda':
        w[:,16]=smooth(y,.094,.175)
        w[:,15]=1-w[:,16]
    else:
        arm=np.where(x<0,3,6)
        leg=np.where(x<0,9,12)
        shoulder=smooth(abs(x),.095,.158)*smooth(z,1.39,1.315)
        a=np.where((region>=3)&(region<=8),1.,0.)
        a=np.maximum(a,shoulder*smooth(z,1.255,1.31)*smooth(y,-.041,.028))
        elbow=smooth(z,1.046,1.16)
        wrist=smooth(z,.847,.909)
        set_weight(arm, a*elbow)
        set_weight(arm+1,a*(wrist-elbow))
        set_weight(arm+2,a*(1-wrist))
        l=(1-a)*smooth(z,1.025,.843)
        knee=smooth(z,.45,.578)
        ankle=smooth(z,.133,.188)
        set_weight(leg,l*knee)
        set_weight(leg+1,l*(ankle-knee))
        set_weight(leg+2,l*(1-ankle))
        trunk=1-a-l
        neck=smooth(z,1.38,1.456)
        hip=smooth(z,1.025,1.165)
        w[:,0]=trunk*(1-hip)
        w[:,1]=trunk*(hip-neck)
        w[:,2]=trunk*neck
        from scipy.sparse import csr_matrix
        u,b=edges.T
        avg=csr_matrix((1/np.bincount(u)[u],(u,b)),shape=(len(v),len(v)))
        for _ in range(6):
            w=.45*w+.55*(avg@w)
    assert np.allclose(w.sum(1),1) and w.min()>-1e-5
    return np.rint(w*255).astype('u1')

def surface(name,mask,step,radius):
    q=samples[mask]
    p=q[:,:3]
    origin=p.min(0)-6*step
    ijk=np.rint((p-origin)/step).astype(int)
    grid=np.zeros(ijk.max(0)+7,bool)
    grid[tuple(ijk.T)]=True
    # Fecha vãos entre depósitos antes de recuperar a superfície.
    field=ndi.distance_transform_edt(~grid)<=radius
    field=ndi.binary_fill_holes(field)
    labels,k=ndi.label(field)
    field=np.bincount(labels.ravel())[labels]>120
    field[labels==0]=False
    field=ndi.gaussian_filter(field.astype('f'),.93)
    v,f,_,_=marching_cubes(field,.501,allow_degenerate=False,gradient_direction='ascent')
    v=v*step+origin
    tree=cKDTree(p)
    dist,idx=tree.query(v,k=5)
    nearest=p[idx]
    t=1/(dist+.0004)**2
    t/=t.sum(1,keepdims=True)
    # Aproximação parcial evita inversões nas pontas e nas dobras.
    v+=.72*((t[:,:,None]*nearest).sum(1)-v)
    edges=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]])
    for i in range(3):
        a,b=edges.T
        avg=np.stack([np.bincount(a,weights=axis[b])/np.bincount(a) for axis in v.T],1)
        v+=.52*(avg-v)
    _,idx=tree.query(v)
    color=q[idx,3:6].astype('u1')
    print(name,len(v),len(f),flush=True)
    np.savez(out/(name+'.npz'),v=v.astype('f'),f=f.astype('i'),color=color,w=weights(v,name,q[idx,6],edges))

surface('Corpo',(ids<15)&(ids!=2),.0065,1.82)
surface('Rosto',ids==2,.0027,1.74)
surface('Cabelo',ids==15,.0038,1.74)
surface('Cauda',ids==16,.005,1.74)
