import numpy as np, gzip,base64,subprocess
from pathlib import Path
import tenis,corpo,cabeca,extremos,os,hashlib,json
os.chdir(Path(__file__).resolve().parent)
for folha in json.loads(Path('pipeline.json').read_text())['folhas']:
    assert hashlib.sha256((Path('../..')/folha['arquivo']).read_bytes()).hexdigest()==folha['sha256']
chunks=[]
frente=corpo.read('frente cabelo.webp')
detalhe=corpo.read('frente careca')
def emit(x,y,z,j,rgb,front,tag=0):
    x,y,z,j=np.broadcast_arrays(x,y,z,j)
    if np.all(np.asarray(j)>=15) or np.all(np.asarray(tag)>=100):
        front=corpo.lookup(frente if np.all(np.asarray(j)>=15) else detalhe,x,y)
    tag=np.broadcast_to(tag,x.shape)
    assert tag.min()>=0 and tag.max()<102
    p=np.stack((x-249,890-y,z),-1).reshape(-1,3)
    assert np.isfinite(p).all() and abs(p).max()<2047 and j.min()>=0 and j.max()<17
    def color(c):
        a=np.broadcast_to(c,(*x.shape,3)).reshape(-1,3)
        assert np.isfinite(a).all()
        return np.clip(a,0,255).astype('u1')
    chunks.append(np.column_stack((np.ascontiguousarray(np.rint(p*16),dtype='<i2').view('u1'),j.ravel().astype('u1'),color(rgb),color(front),tag.ravel().astype("u1"))))
corpo.build(emit)
cabeca.build(emit)
extremos.build(emit)
tenis.build(emit)
points=np.concatenate(chunks)
print(points.shape,np.bincount(points[:,6]))
assert len(np.unique(points[:,6]))==17
tags,counts=np.unique(points[:,13],return_counts=True)
assert set([2,3,4,7,8,9,40,41,42,43,44,45,70,71,72,73,74,75,100,101])<=set(tags)
Path('depositos.json').write_text(json.dumps(dict(total=len(points),sha256=hashlib.sha256(points).hexdigest(),regioes=np.bincount(points[:,6]).tolist(),tags=dict(zip(tags.tolist(),counts.tolist()))),indent=2))
data=base64.b64encode(gzip.compress(points.tobytes(),compresslevel=5,mtime=0)).decode()
js=subprocess.check_output(['../../node_modules/.bin/esbuild','viewer.js','--bundle','--minify','--loader:.glsl=text']).decode()
Path('index.html').write_text(Path('base.html').read_text()+'<!--'+Path('../../node_modules/three/LICENSE').read_text()+'--><script id="data" type="application/octet-stream">'+data+'</script><script>'+js+'</script>')
