"""Medições do manequim em A, de frente e de perfil sobre fundo claro."""
import cv2
import numpy as np

# Faixas relativas à altura, sem margens da folha. Cada vista tem escala própria.
BANDS = {
    'head': (.045, .094), 'chest': (.273, .299), 'waist': (.342, .364),
    'hip': (.448, .484), 'thigh': (.544, .575), 'calf': (.748, .786),
    'arm': (.292, .328),
}


def _silhouettes(image):
    h, w = image.shape[:2]
    border = np.concatenate((image[0], image[-1], image[:, 0], image[:, -1]))
    bg = np.median(border, axis=0)
    if bg.mean() < 150:
        raise ValueError('Use fundo claro e uniforme nas margens da folha.')
    # Mantém a linha de contorno escura mesmo quando a pele se aproxima do fundo.
    mask = cv2.bitwise_not(cv2.inRange(image, bg - 20, bg + 20))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    views = []
    for contour in contours:
        x, y, width, height = cv2.boundingRect(contour)
        if height < max(160, h * .52) or cv2.contourArea(contour) < .038 * height**2:
            continue
        section = np.zeros((height, width), np.uint8)
        cv2.drawContours(section, [contour], -1, 1, cv2.FILLED, offset=(-x, -y))
        views.append(((x, y, width, height), section))
    views.sort(key=lambda view: view[0][0])
    if len(views) < 2:
        raise ValueError('Separe frente e perfil em duas figuras inteiras, sem linhas de grade.')
    front, side = [view[0] for view in views[:2]]
    for x, y, width, height in (front, side):
        if x == 0 or y == 0 or x + width == w or y + height == h:
            raise ValueError('Uma das vistas toca a borda. Adicione margens à folha.')
    if (front[0] + front[2] > side[0] or
            not .23 < front[2] / front[3] < .85 or
            not .085 < side[2] / side[3] < .35):
        raise ValueError('Esperada frente em A à esquerda e perfil de corpo inteiro à direita.')
    return views[:2]


def _spans(row):
    edges = np.flatnonzero(np.diff(np.pad(row, 1))).reshape(-1, 2)
    return [int(b - a) for a, b in edges if b - a >= 2]


def _section(mask, name, frontal):
    h = len(mask)
    lo, hi = BANDS[name]
    rows = mask[round(h * lo):round(h * hi)]
    samples = []
    for row in rows:
        spans = _spans(row)
        if not spans:
            continue
        if name == 'arm':
            # No perfil com braço sobreposto, o contorno pertence ao tronco.
            if len(spans) == 3 and frontal:
                samples.append((spans[0] + spans[-1]) / 2)
            elif len(spans) == 2 and not frontal:
                samples.append(min(spans))
        elif frontal and name in ('chest', 'waist', 'hip'):
            if len(spans) == 3:
                samples.append(spans[1])
        elif frontal and name in ('thigh', 'calf'):
            if len(spans) == 2:
                samples.append(sum(spans) / 2)
        else:
            samples.append(max(spans))
    if len(samples) < .4 * len(rows):
        return None
    median = np.median(samples)
    if not .012 < median / h < .29 or np.median(np.abs(samples - median)) > .16 * median:
        return None
    return round(float(median * 708 / h), 3)


def measure(path):
    """Retorna dimensões em px para 708 px de altura. None indica oclusão ou ambiguidade."""
    image = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f'Não foi possível ler a folha {path}.')
    result = {'warnings': [], 'bounds_xywh': {}, 'height_px': 708}
    for axis, (box, mask) in zip(('width', 'depth'), _silhouettes(image)):
        result['bounds_xywh'][axis] = list(box)
        values = {name: _section(mask, name, axis == 'width') for name in BANDS}
        if values['head'] is None or sum(v is not None for v in values.values()) < 4:
            raise ValueError(f'Poucas seções mensuráveis em {axis}. Verifique a pose e o fundo.')
        result[axis] = values
        for name, value in values.items():
            if value is None:
                result['warnings'].append(f'{axis}.{name} sem medida confiável por sobreposição ou recorte.')
    return result
