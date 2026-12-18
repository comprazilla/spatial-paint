"""Saco de treino. Malha de quatro painéis, origem na suspensão, poses no Blender."""
import bpy
from math import exp
from mathutils import Vector


def criar():
    vertices, faces, cores = [], [], []
    couro, fivela, linha, marfim = (151, 42, 57), (37, 30, 44), (211, 146, 84), (255, 228, 180)

    def ponto(x, y, z):
        vertices.append((x, y, z - 2.2))
        return len(vertices) - 1

    def face(indices, cor, luz=1):
        faces.append(indices)
        rgba = [min(1, luz*c/255) for c in cor] + [1.]
        cores.extend(rgba * len(indices))

    # Moldes cúbicos costurados pelas bordas. A linha de 1,29 m passa pelo punho.
    largura = 40
    base = ponto(0, 0, .48)
    topo = ponto(0, 0, 1.78)
    paineis = []
    for lado in range(4):
        for col in range(largura):
            u = col/largura
            v = 1-u
            x = v**3 + 3*v*v*u + 1.64*v*u*u
            y = u**3 + 3*u*u*v + 1.64*u*v*v
            for _ in range(lado):
                x, y = -y, x
            perfil = []
            for fila in range(131):
                z = .48 + fila*.01
                margem = min(fila, 130-fila)
                raio = .18 - (.022, .009, .003, 0)[min(margem, 3)]
                if margem in (7, 10):
                    raio -= .002
                perfil.append(ponto(raio*x, raio*y, z))
            paineis.append(perfil)

    for i, a in enumerate(paineis):
        b = paineis[(i+1) % len(paineis)]
        face((base, b[0], a[0]), fivela)
        face((topo, a[-1], b[-1]), fivela)
        j = i % largura
        x, y, _ = vertices[a[80]]
        costura = min(j, largura-1-j)
        aba = abs(j-19.5)
        for k in range(130):
            margem = min(k, 129-k)
            z = .485 + k*.01
            tom = couro
            luz = .76 + .24*k/130 + .85*x + .63*y + .11*exp(-.036*(j-11)**2)
            if margem < 7 or (k >= 111 and aba < 3):
                tom = fivela
            if margem in (8, 11) or (costura == 1 and k % 4 < 2):
                tom = linha
            if k >= 111 and (aba == 2.5 and k % 3 or k == 112 and aba < 3):
                tom = linha
            if abs(y) < .061 and abs(x) > .15:
                chevron = z - 1.482 + abs(y)*.56
                if min(abs(chevron), abs(chevron-.041)) < .011:
                    tom = marfim
            face((a[k], b[k], b[k+1], a[k+1]), tom, luz)

    # Quatro tirantes espessos fechados, engastados no couro.
    for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        anterior = None
        for j in range(29):
            t = j/28
            r = .122*(1-t) + .016*t
            atual = []
            for d, w in ((-.003, -.012), (.003, -.012), (.003, .012), (-.003, .012)):
                atual.append(ponto(sx*(r+d)-sy*w, sy*(r+d)+sx*w, 1.73+.47*t))
            if anterior is None:
                face(tuple(reversed(atual)), fivela)
            else:
                for a in range(4):
                    b = (a+1) % 4
                    face((anterior[a], anterior[b], atual[b], atual[a]),
                         linha if a in (0, 2) and j % 3 == 0 else fivela)
            anterior = atual
        face(tuple(atual), fivela)

    malha = bpy.data.meshes.new('Couro costurado')
    malha.from_pydata(vertices, [], faces)
    malha.update()
    cor = malha.color_attributes.new('Couro', 'FLOAT_COLOR', 'CORNER')
    cor.data.foreach_set('color_srgb', cores)
    mat = bpy.data.materials.new('Saco | couro e pespontos')
    arvore = mat.node_tree
    arvore.nodes.clear()
    tinta = arvore.nodes.new('ShaderNodeVertexColor')
    tinta.layer_name = 'Couro'
    tinta.location.x = -260
    emissao = arvore.nodes.new('ShaderNodeEmission')
    saida = arvore.nodes.new('ShaderNodeOutputMaterial')
    saida.location.x = 240
    arvore.links.new(tinta.outputs['Color'], emissao.inputs['Color'])
    arvore.links.new(emissao.outputs[0], saida.inputs['Surface'])
    malha.materials.append(mat)
    saco = bpy.data.objects.new('Saco | suspensão', malha)
    bpy.context.collection.objects.link(saco)
    saco.location = (-.12, -.76, 2.2)
    saco.shape_key_add(name='Basis')
    contato = saco.shape_key_add(name='Impacto 63 mm', from_mix=False)
    onda = saco.shape_key_add(name='Retorno do couro', from_mix=False)
    for i, (x, y, z) in enumerate(vertices):
        h = z+.91
        alcance = max(0., min(1., y/.12))
        d = (x/.102)**2 + (h/.092)**2
        dobra = alcance*exp(-.8*(d-2.25)**2)
        contato.data[i].co += Vector((.12*x*dobra, -.063*alcance*exp(-.58*d), .12*h*dobra))
        onda.data[i].co += Vector((x*.075, -.024, .06*h))*exp(-h*h/.045)

    for chave, valores in [
        (contato, [(1,0), (11,0), (12,.502), (13,1), (14,.48), (16,0), (31,0)]),
        (onda, [(1,0), (13,0), (15,1), (19,0), (23,.24), (27,0), (31,0)])
    ]:
        for f, valor in valores:
            chave.value = valor
            chave.keyframe_insert('value', frame=f)
    for f, angulo in [(1,0), (13,0), (18,-.059), (24,.014), (28,-.003), (31,0)]:
        saco.rotation_euler.x = angulo
        saco.keyframe_insert('rotation_euler', index=0, frame=f)
    malha.shape_keys.animation_data.action.name = 'Saco | compressão e retorno'
    saco.animation_data.action.name = 'Saco | balanço'
    return saco
