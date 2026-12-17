"""Gera as guias de encaixe diretamente das curvas anatômicas da Sora."""
import ast
import json
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator

base = Path(__file__).resolve().parent
rails = {}
for call in ast.walk(ast.parse((base.parent/'sora-manequim/deposit.py').read_text())):
    if not isinstance(call, ast.Call) or getattr(call.func,'id','') != 'paint':
        continue
    name, rows = (ast.literal_eval(arg) for arg in call.args[:2])
    rows = np.array(rows, float)
    heights = np.arange(rows[0,0], np.ceil(rows[-1,0])+1)
    samples = PchipInterpolator(rows[:,0], rows[:,1:])(np.minimum(heights,rows[-1,0]))
    rails[name] = dict(start=int(heights[0]),rows=samples.reshape(len(samples),-1,2).round(4).tolist())
(base/'rails.json').write_text(json.dumps(rails,separators=(',',':')))
