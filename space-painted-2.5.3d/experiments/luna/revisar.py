"""Compara capturas do navegador sob as mesmas câmeras de qa.mjs --anatomia."""
from pathlib import Path
import json
import cv2
import numpy as np

here=Path(__file__).resolve().parent

def cells(path):
    sheet=cv2.imread(str(path))
    h,w=sheet.shape[:2]
    assert (w,h)==(4*394,4*514)
    return [sheet[y+2:y+512,x+2:x+392] for y in range(0,h,514) for x in range(0,w,394)]

def compare(tiles):
    # Faixa central da nuca, sem o contorno nem as orelhas.
    patch=tiles[0][147:229,170:218].astype(float)
    gradient=np.abs(np.diff(np.median(patch,axis=1),axis=0))
    # Os dois cantos e a linha média da boca em pose neutra.
    lips=tiles[2][190:355,115:275].astype(float)
    mask=lips[:,:,2]-lips[:,:,0]>98
    centers=[]
    for col in np.array_split(mask,5,axis=1):
        y,x=np.nonzero(col)
        centers.append(round(float(np.median(y)),2) if y.size else None)
    return dict(maior_salto_rgb_nuca=float(gradient.max()),linha_labios_px=centers)

before=cells(here/'revisao/anatomia.jpg')
after=cells(here/'anatomia.jpg')
metrics={'anterior':compare(before),'atual':compare(after)}
print(metrics)
assert metrics['atual']['maior_salto_rgb_nuca']<metrics['anterior']['maior_salto_rgb_nuca']
(here/'revisao/medidas.json').write_text(json.dumps(metrics,indent=2))
rows=[]
for indices in [[0,1,3,7],[8,9,14,15]]:
    for shots in (before,after):
        rows.append(np.hstack([shots[i] for i in indices]))
cv2.imwrite(str(here/'revisao/contraste.jpg'),np.vstack(rows),[cv2.IMWRITE_JPEG_QUALITY,96])
