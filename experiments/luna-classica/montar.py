"""Executar em Blender 5.3 em segundo plano após repouso.mjs e malha.py."""
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
base = Path(__file__).resolve().parent
sys.path.insert(0,str(base))
import rig, saco

assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
arm=rig.criar()
bag=saco.criar()
arm.location.z=.00272436
bag.location.z+=arm.location.z
paint=bag.data.materials[0].copy()
paint.name='Luna | pigmentos'
next(n for n in paint.node_tree.nodes if n.type=='VERTEX_COLOR').layer_name='Tinta'
for name in ('Corpo','Rosto','Cabelo','Cauda'):
    data=np.load('/tmp/luna-classica/'+name+'.npz')
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(data['v'].tolist(),[],data['f'].tolist())
    mesh.update()
    attr=mesh.color_attributes.new('Tinta','BYTE_COLOR','POINT')
    rgba=np.column_stack((data['color']/255,np.ones(len(mesh.vertices))))
    attr.data.foreach_set('color_srgb',rgba.astype('f').ravel())
    mesh.materials.append(paint)
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    obj.parent=arm
    w=data['w'].astype(int)
    w[np.arange(len(w)),w.argmax(1)]+=255-w.sum(1)
    for i,col in enumerate(w.T):
        if not col.any(): continue
        group=obj.vertex_groups.new(name=f'B{i:02}')
        for val in np.unique(col[col>0]):
            group.add(np.flatnonzero(col==val).tolist(),val/255,'REPLACE')
    mod=obj.modifiers.new('Luna','ARMATURE')
    mod.object=arm
    mod.use_deform_preserve_volume=True
    if name=="Corpo":
        # Uniformizar a transição entre ombro e lateral do top.
        x,y,z=data['v'].T
        side=obj.vertex_groups.new(name="Laterais")
        fade=np.clip((.135-abs(z-1.208))/.065,0,1)*np.clip((abs(x)-.068)/.04,0,1)
        levels=np.rint(fade*20)
        for k in range(1,21):
            side.add(np.flatnonzero(levels==k).tolist(),k/20,'REPLACE')
        blend=obj.modifiers.new("Axilas","SMOOTH")
        blend.vertex_group=side.name
        blend.iterations=18
        blend.factor=.65
        relax=obj.modifiers.new("Dobras","CORRECTIVE_SMOOTH")
        relax.factor=.65
        relax.iterations=8
        relax.smooth_type="LENGTH_WEIGHTED"

cam=bpy.data.objects.new('Perfil',bpy.data.cameras.new('Estudo'))
scene.collection.objects.link(cam)
scene.camera=cam
cam.data.type='ORTHO'
cam.data.ortho_scale=2.12
offset=Vector((-4,-1.35,.42))
cam.location=Vector((0,-.325,.934))+offset
cam.rotation_euler=(-offset).to_track_quat('-Z','Y').to_euler()
scene.world=bpy.data.worlds.new('Marfim')
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.896,.88,.839,1)
scene.view_settings.view_transform='Standard'
scene.render.engine='CYCLES'
scene.cycles.samples=4
scene.cycles.use_denoising=False
scene.render.resolution_x=800
scene.render.resolution_y=800
scene.render.resolution_percentage=100
scene.render.fps=30
scene.frame_end=30
for f,label in [(1,'Guarda'),(6,'Carga'),(13,'Impacto'),(18,'Balanço'),(25,'Recuperação'),(31,'Fecho')]:
    scene.timeline_markers.new(label,frame=f)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        s=area.spaces.active
        s.region_3d.view_perspective='CAMERA'
        s.overlay.show_overlays=False
        s.shading.light='FLAT'
        s.shading.color_type='VERTEX'
scene.frame_set(13)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(base/'Luna.blend'),compress=True)
