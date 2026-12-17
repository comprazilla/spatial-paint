"""Recover stroke boundaries from the unchanged generator, never overwrite the original."""
from pathlib import Path
import numpy as np, json, tempfile
base=Path('../maya-pigment')
with tempfile.TemporaryDirectory(dir='..') as tmp:
    env={'__file__':str(Path(tmp)/'deposit.py')}
    exec(compile((base/'deposit.py').read_text(),'deposit.py','exec'),env)
    assert (Path(tmp)/'pigment.bin').read_bytes()==(base/'pigment.bin').read_bytes()
    groups=[]
    start=0
    for batch in env['batches']:
        stop=start+len(env['deposit']([batch]))
        groups.append([batch[0],start,stop])
        start=stop
    assert start*10==(base/'pigment.bin').stat().st_size
    Path('groups.json').write_text(json.dumps(groups,ensure_ascii=False))
