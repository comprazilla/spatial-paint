"""Amostra uma vez por célula 3D, preservando materiais e regiões móveis."""
import numpy as np,base64,gzip,json,subprocess,hashlib
from pathlib import Path
import os
os.chdir(Path(__file__).resolve().parent)
src=Path('../luna')
html=(src/'index.html').read_bytes()
raw=gzip.decompress(base64.b64decode(html.split(b'id="data" type="application/octet-stream">')[1].split(b'<')[0]))
assert hashlib.sha256(raw).hexdigest()==json.loads((src/'depositos.json').read_text())['sha256']
a=np.frombuffer(raw,np.uint8).reshape(-1,14)
pos=a[:,:6].copy().view('<i2').astype('f')/16
j,t=a[:,6],a[:,13]
# Células menores no rosto e nas articulações. A paleta fica ligada à amostra.
factor=np.select([(t>=2)&(t<=13),t==1,(t>=40)&(t<70),(t>=71)&(t<=75),t==100,t==70,j>=15,t==101],
 [.28,.61,.52,.49,.89,.86,.83,1.04],default=1.17).astype('f')
def pick(step,detail):
    width=factor*step
    if detail:
        # Priorizar borda da franja, pálpebras, dedos e leitos ungueais.
        width=np.where(j==15,.87,width)
        width=np.where((t>=2)&(t<=13),.48,width)
        width=np.where((t>=41)&(t<=45),.59,width)
        width=np.where(t==1,1.02,width)
    coord=pos/width[:,None]
    cells=np.floor(coord).astype(np.int64)
    keys=(((t.astype(np.int64)*32+j)*4096+cells[:,0])*4096+cells[:,1])*4096+cells[:,2]
    score=((coord-cells-.5)**2).sum(axis=1)
    order=np.argsort(keys*1024+(score*1024).astype(np.int64),kind='stable')
    idx=np.sort(order[np.r_[True,np.diff(keys[order])!=0]])
    return np.column_stack((a[idx],np.clip(np.rint(width[idx]*1.78*16),12,255).astype('u1')))
def bundle():
    # Reutiliza o mesmo visualizador e o mesmo rig para comparar as quatro densidades.
    js=(src/'viewer.js').read_text()
    start=js.index('   diameter[i]=')
    js=js[:start]+'   diameter[i]=unit*bytes[o+14]/16\n'+js[js.index('   for(let k=',start):]
    js=js.replace('buffer.byteLength/14','buffer.byteLength/15').replace('const o=i*14','const o=i*15')
    js=js.replace("Math.min(Math.max(devicePixelRatio,1.5),2)","Math.min(devicePixelRatio,1)")
    js=js.replace(' resize();look()',Path('teste-local.js').read_text()+'\n resize();look()')
    return subprocess.check_output(['../../node_modules/.bin/esbuild','--bundle','--minify','--loader:.glsl=text'],input=js.encode(),cwd=src).decode()
js=bundle()
base=(src/'base.html').read_text().replace('Pintura espacial / Rig 3D','Luna leve / WebGL 2')
base=base.replace('<h2>Enquadramento', '<div class="row"><button id="medir">Testar FPS</button></div><small id="resultado" role="status"></small><h2>Enquadramento')
results={}
for name,step in [('eco',3.8),('medio',2.5),('alto',1.75),('detalhe',2.75)]:
    pts=pick(step,name=="detalhe")
    data=base64.b64encode(gzip.compress(pts.tobytes(),compresslevel=6,mtime=0)).decode()
    out=Path(name+'.html')
    out.write_text(base+'<!--'+Path('../../node_modules/three/LICENSE').read_text()+'--><script id="data" type="application/octet-stream">'+data+'</script><script>'+js+'</script>')
    results[name]=dict(total=len(pts),bytes=out.stat().st_size,step=step)
print(results)
Path('perfis.json').write_text(json.dumps(results,indent=2))
