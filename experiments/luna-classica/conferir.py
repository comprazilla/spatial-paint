import bpy, numpy as np, json
from pathlib import Path
from mathutils.bvhtree import BVHTree
scene=bpy.context.scene
body=scene.objects['Corpo']
bag=scene.objects['Saco | suspensão']
def coords(o):
    ob=o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v=np.empty((len(ob.data.vertices),3),'f')
    ob.data.vertices.foreach_get('co',v.ravel())
    return v@np.array(ob.matrix_world)[:3,:3].T+np.array(ob.matrix_world)[:3,3]
def group(name):
    i=body.vertex_groups[name].index
    return np.array([v.index for v in body.data.vertices if any(g.group==i and g.weight>.999 for g in v.groups)])
feet=np.r_[group('B11'),group('B14')]
hand=group('B05')
report=[]
for f in range(1,32):
    scene.frame_set(f)
    v=coords(body)
    assert np.isfinite(v).all()
    if f==1: start=v
    item=dict(frame=f,sole_mm=v[:,2].min()*1000,feet_mm=np.linalg.norm(v[feet]-start[feet],axis=1).max()*1000)
    if 10<=f<=16:
        tree=BVHTree.FromPolygons(coords(bag),[p.vertices[:] for p in bag.data.polygons])
        def gap(p):
            q,n,_,d=tree.find_nearest(p)
            return d if (p-q).dot(n)>=0 else -d
        item['gap_mm']=1000*min(map(gap,v[hand]))
    if f==31: item['loop_mm']=1000*np.linalg.norm(v-start,axis=1).max()
    report.append(item)
Path(bpy.path.abspath('//controle.json')).write_text(json.dumps(report,indent=2,default=float))
