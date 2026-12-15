"""Reproduz o ajuste de Eliana sem escrever no catálogo ou na base V1."""
import ast
import sys
from pathlib import Path
import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator

root = Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'gerador-v1'))
import generate as base
from capture import measure

sheet = root.parent/'assets/elianafolha1.webp'
front = cv2.imread(str(sheet))[:,:,::-1]
measured = measure(sheet)
reference = measure(base.GUIDE)
# A faixa branca é o envelope externo. As correções incluem a folga, a
# diferença de pose e o prior do manequim. Só a folha 1 define o corpo.
width = dict(head=1., chest=1., waist=1.04, hip=1.02, thigh=1.02, calf=1., arm=1.)
depth = dict(head=1., chest=.97, waist=1., hip=1., thigh=1., calf=1., arm=1.)
for axis,values in [('width',width),('depth',depth)]:
    for part in ('head','calf'):
        values[part] = round(measured[axis][part]/reference[axis][part],4)
scales = dict(width=width,depth=depth)
groups = base.read(base.SOURCE/'groups.json')
records = np.fromfile(base.SOURCE/'pigment.bin',dtype=base.RECORD)
base.reshape(records,groups,scales)
# Pigmento cutâneo apenas. Sardas em coordenadas da face, sem projeção da roupa.
x,y,z = records['xyz'].astype(float).T/32
y = 753-y
rgb = records['rgb'].astype(float)
rgb -= [2,12,16]
patch = (z>24)&(y>116)&(y<131)&(abs(x)<33)
u = np.rint(406+x[patch]*2.11).astype(int)
v = np.rint(292+(y[patch]-121)*1.9).astype(int)
detail = cv2.GaussianBlur(front,(9,9),2).astype(float)-front
spots = np.clip(detail[v,u,1]-2,0,33)
rgb[patch] -= spots[:,None]*[.76,1.1,1.15]
records['rgb'] = np.clip(rgb,0,255)
records.tofile(root/'body.bin')
iris = cv2.resize(front[267:290,437:461],(41,45),interpolation=cv2.INTER_CUBIC)
iris.tofile(root/'iris.bin')
# Em vez de repetir as tabelas anatômicas, extrair os marcos declarativos.
rails = {}
for call in ast.walk(ast.parse((base.SOURCE/'deposit.py').read_text())):
    if not isinstance(call,ast.Call) or getattr(call.func,'id','')!='paint':
        continue
    tag,rows = [ast.literal_eval(a) for a in call.args[:2]]
    if tag=='head':
        continue
    rows = np.array(rows,float)
    heights = np.arange(rows[0,0],rows[-1,0]+1)
    pairs = PchipInterpolator(rows[:,0],rows[:,1:])(heights).reshape(len(heights),-1,2)
    samples = np.zeros(pairs.size//2,dtype=base.RECORD)
    samples['xyz'][:,::2] = np.rint(32*pairs.reshape(-1,2))
    samples['xyz'][:,1] = np.repeat(32*(753-heights),pairs.shape[1])
    base.reshape(samples,[(tag,0,len(samples))],scales)
    rails[tag] = dict(start=int(heights[0]),rows=(samples['xyz'][:,::2]/32).reshape(pairs.shape).tolist())
base.write(root/'profile.json',dict(scales=scales,measurements=measured,groups=groups,
    inferred=['chest','waist','hip','thigh','arm'],source=sheet.name))
import json
(root/'rails.json').write_text(json.dumps(rails,separators=(',',':')))
