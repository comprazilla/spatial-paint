"""Reconstrói a Luna isoladamente sem substituir provas da revisão."""
from pathlib import Path
from tempfile import TemporaryDirectory
import base64,gzip,hashlib,json,shutil,subprocess,sys
import numpy as np

here=Path(__file__).resolve().parent
root=here.parents[1]
def read(path):
    html=path.read_bytes()
    raw=gzip.decompress(base64.b64decode(html.split(b'id="data" type="application/octet-stream">',1)[1].split(b'<',1)[0],validate=True))
    assert len(raw)%14==0
    pts=np.frombuffer(raw,dtype=[('xyz','<i2',3),('j','u1'),('rgb','u1',3),('front','u1',3),('tag','u1')])
    meta=json.loads((path.parent/'depositos.json').read_text())
    assert hashlib.sha256(raw).hexdigest()==meta['sha256']
    assert np.bincount(pts['j']).tolist()==meta['regioes']
    assert set(pts['j'])==set(range(17))
    for start,joints in [(41,[5,8]),(71,[11,14])]:
        for tag in range(start,start+5):
            selected=pts[pts['tag']==tag]
            assert set(selected['j'])==set(joints)
            for j in joints:
                xyz=selected['xyz'][selected['j']==j]
                assert np.ptp(xyz,axis=0).min()>10
                if start==71: assert xyz[:,1].min()==0
    assert np.any(pts['rgb']!=pts['front'])
    assert pts['xyz'][:,1].min()==0
    return meta['sha256']

with TemporaryDirectory() as tmp:
    work=Path(tmp)/'experiments/luna'
    work.mkdir(parents=True)
    for name in ('src','node_modules','experiments/pipeline'):
        (Path(tmp)/name).symlink_to(root/name,target_is_directory=True)
    for pattern in ['*.py','*.glsl','viewer.js','qa.mjs','base.html','pipeline.json']:
        for p in here.glob(pattern): shutil.copy(p,work)
    for cmd in [['node','scripts/verify-no-burla.mjs'],[sys.executable,'-B','experiments/pipeline/test-personagem.py']]:
        subprocess.run(cmd,cwd=root,check=True)
    for script in ['guias.py','gerar.py']:
        subprocess.run([sys.executable,'-B',script],cwd=work,check=True)
    assert json.loads((work/'marcos.json').read_text())==json.loads((here/'marcos.json').read_text())
    assert read(work/'index.html')==read(here/'index.html')
    assert (work/'index.html').read_bytes()==(here/'index.html').read_bytes()
    print('Luna reproduzida byte a byte. Vínculos e apoio dos dez artelhos conferidos.')
    if '--browser' in sys.argv: subprocess.run(['node','qa.mjs'],cwd=work,check=True)
