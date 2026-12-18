"""blender -b --factory-startup --python-exit-code 1 -P blender.py -- [--render]"""
import json
import resource
import sys
import time
from pathlib import Path
from time import perf_counter as now

import bpy
import numpy as np
from mathutils import Vector

base = Path('/tmp/luna-mov')
output = Path(__file__).parent
render = '--render' in sys.argv
size, span = 640, 1.9
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
start = now()
points = np.fromfile(base / 'points.bin', '<f4').reshape(-1, 10)
poses = np.array(json.loads((base / 'matrices.json').read_text()), np.float32)
# Three.js armazena por colunas. Converte saída (x, y, z) para (x, -z, y).
poses = poses.reshape(-1, 17, 4, 4).transpose(0, 1, 3, 2)[:, :, [0, 2, 1], :].copy()
poses[:, :, 1] *= -1
n = len(points)
assert n and len(poses) >= 4 and np.isfinite(points).all() and np.isfinite(poses).all()
assert np.all((points[:, 7:9] >= 0) & (points[:, 7:9] < 17))
assert np.all((points[:, 9] >= 0) & (points[:, 9] <= 1))

# Agrupar pesos uma vez evita expandir uma matriz 4x4 por ponto e quadro.
only_parent = points[:, 9] == 1
points[only_parent, 7] = points[only_parent, 8]
points[only_parent, 9] = 0
rigid = points[:, 9] == 0
points[rigid, 8] = points[rigid, 7]
points = points[np.lexsort((points[:, 8], points[:, 7]))]
pairs = points[:, 7:9].astype(int)
cuts = np.flatnonzero(np.any(np.diff(pairs, axis=0), axis=1)) + 1
xyz = np.empty((n, 3), np.float32)
scratch = np.empty_like(xyz)
rest = np.ones((n, 4), np.float32)
rest[:, :3] = points[:, :3]
groups = []
for a, b in zip(np.r_[0, cuts], np.r_[cuts, n]):
    w = points[a:b, 9:10]
    groups.append((*pairs[a], rest[a:b] * (1-w), rest[a:b] * w if w.any() else None,
                   xyz[a:b], scratch[a:b]))


def deform(matrices):
    for child, parent, first, second, dest, temp in groups:
        np.matmul(first, matrices[child].T, out=dest)
        if second is not None:
            np.matmul(second, matrices[parent].T, out=temp)
            dest += temp


mesh = bpy.data.meshes.new('Depósitos')
mesh.vertices.add(n)
obj = bpy.data.objects.new('Luna', mesh)
scene.collection.objects.link(obj)
rgba = np.ones((n, 4), np.float32)
rgba[:, :3] = points[:, 3:6]
mesh.color_attributes.new('tinta', 'FLOAT_COLOR', 'POINT').data.foreach_set('color_srgb', rgba.ravel())
radius = np.maximum(1.8, points[:, 6] * size / span + .65) * (span / size / 2)
mesh.attributes.new('raio', 'FLOAT', 'POINT').data.foreach_set('value', radius)
mat = bpy.data.materials.new('Tinta')
tree = mat.node_tree
tree.nodes.clear()
attr = tree.nodes.new('ShaderNodeAttribute')
attr.attribute_name = 'tinta'
emit = tree.nodes.new('ShaderNodeEmission')
tree.links.new(attr.outputs['Color'], emit.inputs['Color'])
tree.links.new(emit.outputs[0], tree.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
mesh.materials.append(mat)

gn = bpy.data.node_groups.new('Tinta espacial', 'GeometryNodeTree')
for side in ['INPUT', 'OUTPUT']:
    gn.interface.new_socket(name='Geometry', in_out=side, socket_type='NodeSocketGeometry')
cloud = gn.nodes.new('GeometryNodeMeshToPoints')
attr = gn.nodes.new('GeometryNodeInputNamedAttribute')
attr.data_type = 'FLOAT'
attr.inputs['Name'].default_value = 'raio'
gn.links.new(attr.outputs['Attribute'], cloud.inputs['Radius'])
gn.links.new(gn.nodes.new('NodeGroupInput').outputs[0], cloud.inputs['Mesh'])
assign = gn.nodes.new('GeometryNodeSetMaterial')
assign.inputs['Material'].default_value = mat
gn.links.new(cloud.outputs[0], assign.inputs[0])
gn.links.new(assign.outputs[0], gn.nodes.new('NodeGroupOutput').inputs[0])
obj.modifiers.new('Tinta', 'NODES').node_group = gn
camera = bpy.data.objects.new('Câmera', bpy.data.cameras.new('Ortográfica'))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = 'ORTHO'
camera.data.ortho_scale = span
offset = Vector((2, -3**.5*2, 0))
camera.location = Vector((0, 0, .85)) + offset
camera.rotation_euler = (-offset).to_track_quat('-Z', 'Y').to_euler()
scene.world = bpy.data.worlds.new('Fundo')
scene.world.color = tuple(((v/255+.055)/1.055)**2.4 for v in (243, 241, 236))
scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (*scene.world.color, 1)
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = scene.render.resolution_y = size
scene.render.resolution_percentage = 100
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 1
scene.eevee.use_shadows = False
scene.render.image_settings.file_format = 'PNG'


def update(frame):
    t0 = now()
    deform(poses[frame])
    t1 = now()
    mesh.attributes['position'].data.foreach_set('vector', xyz.ravel())
    mesh.update_tag()
    bpy.context.view_layer.update()
    t2 = now()
    return [(t1-t0)*1000, (t2-t1)*1000, (t2-t0)*1000]


def peak():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


report = dict(blender=bpy.app.version_string, points=n, frames=len(poses),
              setup_ms=(now()-start)*1000, peak_setup_MiB=peak())
for i in range(4):
    update(i)
timings = np.array([update(i) for i in range(len(poses))])
for label, column in zip(['skin', 'mesh_depsgraph', 'total'], timings.T):
    report[label+'_ms'] = dict(zip(['median', 'p95'], np.percentile(column, [50, 95])))
report['peak_cpu_stage_MiB'] = peak()
print(report, flush=True)
if render:
    report.update(engine=scene.render.engine, samples=1, size=size, renders=[])
    for i in range(4):
        frame = i * len(poses) // 4
        update(frame)
        start = now()
        bpy.ops.render.render()
        end = now()
        bpy.data.images['Render Result'].save_render(str(base / f'blender-{i}.png'))
        report['renders'].append(dict(frame=frame, render_ms=(end-start)*1000, png_ms=(now()-end)*1000))
        time.sleep(.06)
    report['peak_render_MiB'] = peak()
    report['warm_median_ms'] = float(np.median([r['render_ms'] for r in report['renders'][1:]]))
path = output / 'blender.json' if render else base / 'blender-cpu.json'
path.write_text(json.dumps(report, indent=2) + '\n')
print(report)

# Prévia na sessão interativa, reutilizando os dados sem assar milhões
# de coordenadas em shape keys. O handler é descartado ao trocar de arquivo.
if not bpy.app.background:
    scene.frame_start, scene.frame_end = 1, len(poses)
    scene.render.fps = 30
    scene.render.use_lock_interface = True

    def animate(current, depsgraph=None):
        if current != scene:
            return
        deform(poses[(current.frame_current - 1) % len(poses)])
        mesh.attributes['position'].data.foreach_set('vector', xyz.ravel())
        mesh.update_tag()

    bpy.app.handlers.frame_change_pre.append(animate)
    scene.frame_set(1)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_perspective = 'CAMERA'
            view.overlay.show_overlays = False
            view.shading.type = 'RENDERED'
