"""Gerador de variantes do manequim Sora. Uma pasta por identidade."""
import argparse
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / 'sora-manequim'
GUIDE = HERE.parents[1] / 'src/assets/images/sora_datasheet_3views_1797003051879.jpg'
LIB = HERE / 'personagens'
AXES = ('width', 'depth')
PARTS = ('head', 'chest', 'waist', 'hip', 'thigh', 'calf', 'arm')
# Restringir o ajuste ao envelope das articulações fixas da V1.
LIMITS = dict.fromkeys(PARTS, (.82, 1.18))
LIMITS.update(head=(.88, 1.12), hip=(.92, 1.10), thigh=(.91, 1.10))
RECORD = np.dtype([('xyz','<i2',3), ('rgb','u1',3), ('step','u1')])


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)+'\n', encoding='utf-8')


def identifier(value):
    if not re.fullmatch('[a-z][a-z0-9_-]{0,47}', value):
        raise ValueError('Use um identificador como heroi-01, começando com letra minúscula.')
    return value


def fit(base, sheet, overrides):
    scales = {a: dict(base[a]) for a in AXES}
    warnings = []
    capture = None
    if sheet:
        from capture import measure
        ref = measure(GUIDE)
        capture = ref if sheet.resolve() == GUIDE.resolve() else measure(sheet)
        warnings.extend(capture['warnings'])
        for a in AXES:
            for part in PARTS:
                v, v0 = capture[a][part], ref[a][part]
                if v and v0:
                    scales[a][part] = v/v0
                elif a == 'depth' and part == 'arm':
                    scales[a][part] = base[a][part]*scales['width'][part]/base['width'][part]
                else:
                    warnings.append(f'{a}.{part} sem leitura confiável. Valor herdado.')
    for a, changes in overrides.items():
        if a not in AXES or not isinstance(changes, dict):
            raise ValueError('Use width ou depth com medidas por região.')
        for part, value in changes.items():
            if part not in PARTS or type(value) not in (int,float) or not np.isfinite(value) or value <= 0:
                raise ValueError(f'Medida inválida para {a}.{part}')
            scales[a][part] = value
    for a in AXES:
        for part, value in scales[a].items():
            low, high = LIMITS[part]
            bounded = round(min(high, max(low, value)), 6)
            if not low <= value <= high:
                warnings.append(f'{a}.{part} limitado de {value:.3f} para {bounded}.')
            scales[a][part] = bounded
    return scales, warnings, capture


def reshape(records, groups, scales):
    # Não escalar o rosto aqui. modelFace mede a profundidade no espaço original.
    for tag, start, end in groups:
        if tag in ('head', 'ear'):
            continue
        xyz = records['xyz'][start:end]
        x, y, z = xyz.astype(float).T / 32
        y = 753-y
        for axis, col, coord in [('width',0,x), ('depth',2,z)]:
            s = scales[axis]
            if tag == 'arm':
                # Eixo local do braço em A. O encaixe da mão permanece fixo.
                pivot = np.interp(y,[180,196,245,285,320,361],
                                  [44,52,69,87,105,130] if col==0 else [-5,-5,-9,-8,-3,3])
                if col == 0:
                    pivot *= np.sign(x)
                factor = PchipInterpolator([180,210,305,358,371],
                                            [1,s['arm'],s['arm'],1,1])(y)
                result = pivot + (coord-pivot)*factor
            else:
                # Um único campo para tronco e pernas preserva a junção da pelve.
                factor = PchipInterpolator(
                    [128,161,195,237,294,332,370,398,449,542,596,684,699],
                    [1,1,1+.5*(s['chest']-1),s['chest'],s['waist'],
                     (s['waist']+s['hip'])/2,s['hip'],s['hip'],s['thigh'],1,s['calf'],1,1])(y)
                pivot = 0
                if tag == 'leg' and col == 0:
                    pivot = np.sign(x)*np.interp(y,[398,466,540,600,684],[0,30,25,29,22])
                result = pivot + (coord-pivot)*factor
            if not np.isfinite(result).all() or np.max(np.abs(result)) >= 1024:
                raise ValueError(f'Coordenadas fora da faixa em {tag}')
            xyz[:,col] = np.rint(result*32)


def generate(key, name, parent=None, sheet=None, overrides=None):
    key = identifier(key)
    dest = LIB / key
    if dest.exists():
        raise ValueError(f'{key} já existe. Use outro id e --base {key} para derivar.')
    if not re.fullmatch(r'[\w .-]{1,48}', name) or not name.strip():
        raise ValueError('Nome inválido.')
    base = {a: dict.fromkeys(PARTS, 1.) for a in AXES}
    if parent:
        base = read(LIB / identifier(parent) / 'profile.json')['scales']
    scales, warnings, capture = fit(base, sheet, overrides or {})
    groups = read(SOURCE / 'groups.json')
    records = np.fromfile(SOURCE / 'pigment.bin', dtype=RECORD)
    if len(records) != groups[-1][2] or len(records) != 840608:
        raise ValueError('Base incompatível. Confira a reprodução da Sora Manequim V1.')
    reshape(records, groups, scales)
    profile = dict(id=key, name=name, base=parent, template='sora-manequim-v1',
                   heightMeters=1.68, scales=scales, warnings=warnings, measurements=capture,
                   guide=sheet.name if sheet else None,
                   sha256=hashlib.sha256(sheet.read_bytes()).hexdigest() if sheet else None)
    LIB.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=LIB) as tmp:
        path = Path(tmp)/key
        path.mkdir()
        records.tofile(path / 'pigment.bin')
        for filename in ('groups.json', 'iris.bin'):
            shutil.copyfile(SOURCE / filename, path / filename)
        write(path / 'profile.json', profile)
        write(path / 'recipe.json', {'width':scales['width'], 'depth':scales['depth']})
        path.rename(dest)
        catalog = []
        for p in sorted(LIB.glob('*/profile.json')):
            item = read(p)
            catalog.append({k:item[k] for k in ('id','name')})
        index = Path(tmp)/'catalog.json'
        write(index, catalog)
        index.replace(HERE / 'catalog.json')
    return profile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('id')
    parser.add_argument('--name', help='Nome exibido')
    parser.add_argument('--sheet', type=Path, help='Folha de corpo inteiro com frente e perfil')
    parser.add_argument('--base', help='Herdar medidas de outro id')
    parser.add_argument('--recipe', type=Path, help='JSON com width e/ou depth por região')
    args = parser.parse_args()
    try:
        if not any((args.sheet, args.base, args.recipe)):
            args.sheet = GUIDE
        changes = read(args.recipe) if args.recipe else {}
        if not isinstance(changes, dict):
            raise ValueError('A receita deve ser um objeto JSON.')
        p = generate(args.id, args.name or args.id.capitalize(), args.base, args.sheet, changes)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print(json.dumps(p['scales'], ensure_ascii=False))
    for warning in p['warnings']:
        print('Aviso:', warning)
    print('/experiments/gerador-v1/index.html?id='+args.id)


if __name__ == '__main__':
    main()
