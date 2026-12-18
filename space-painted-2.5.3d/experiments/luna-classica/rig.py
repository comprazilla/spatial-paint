"""Luna em FK. Somente a construção das poses usa o solucionador de dois elos.
A ação final é nativa do Blender, com os pés presos aos controles de apoio.
"""
import bpy
from math import radians
from mathutils import Quaternion, Vector as V

PARENT = [-1,0,1,1,3,4,1,6,7,0,9,10,0,12,13,2,15]
PIVOTS = [(249,412,-11),(249,330,6),(249,154,-20),
          (184,211,-32),(164,328,-60),(119,445,-96),
          (314,211,-32),(334,328,-60),(379,445,-96),
          (202,432,-12),(198,630,-15),(188,811,-31),
          (296,432,-12),(300,630,-15),(310,811,-31),
          (249,154,-20),(261,40,-44)]
P = [V((x-249,-z,890-y))*(1.68/856) for x,y,z in PIVOTS]
FEET = {11: ('Apoio.R', -.169, .240, -21), 14: ('Apoio.L', .153, -.035, 5)}

# Poses de bloqueio e passagem. Distâncias em metros e ângulos em graus.
# Quadro, pelve (deslocamento), giro da pelve, giro e inclinação do tronco,
# punho de ataque (posição mundial), inclinação da mão, atraso do cabelo.
GUARDA = ((0,.056,-.065),-10,-18,5,(-.160,-.079,1.31),-154,0)
POSES = {
    1: GUARDA,
    6: ((-.004,.086,-.089),-10,-25,5,(-.17,-.039,1.300),-150,5),
    9: ((.006,.06,-.069),-2,-6,7,(-.18,-.210,1.285),-124,1),
   12: ((.017,-.003,-.054),14,26,10,(-.125,-.508,1.289),-93,-9),
   13: ((.018,-.006,-.053),15,28,10,(-.120,-.534,1.290),-90,-6),
   14: ((.018,-.006,-.054),15,28,10,(-.12,-.519,1.294),-91,-2),
   16: ((.015,.004,-.056),11,20,9,(-.14,-.409,1.301),-103,5),
   21: ((.002,.049,-.066),-7,-13,6,(-.17,-.095,1.32),-148,8),
   25: ((0,.059,-.068),-11,-19,5,(-.16,-.073,1.307),-155,2),
   31: GUARDA
}


def turn(axis, angle):
    return Quaternion(axis, radians(angle))


def pose(key):
    offset,hip,yaw,tilt,wrist,pitch,hair = key
    x, z = (1,0,0), (0,0,1)
    rot = {0:turn(z,hip), 1:turn(x,tilt) @ turn(z,yaw),
           2:turn(x,7) @ turn(z,.1*yaw), 5:turn(x,pitch),
           8:turn(z,12) @ turn(x,-149), 16:turn(x,hair+7)}
    rot[15] = rot[2]
    origin = P[0]+V(offset)
    chest = origin + rot[0] @ (P[1]-P[0])

    def bend(index, start, end, pole):
        first = P[index+1]-P[index]
        second = P[index+2]-P[index+1]
        line = V(end)-start
        d = line.length
        if d >= first.length + second.length:
            raise ValueError(f'Alvo fora de alcance B{index:02}: {d}')
        along = (first.length_squared - second.length_squared + d*d)/(2*d)
        transverse = V(pole)-V(pole).project(line)
        segment = line.normalized()*along + transverse.normalized()*(first.length_squared-along**2)**.5
        rot[index] = first.rotation_difference(segment)
        rot[index+1] = second.rotation_difference(line-segment)

    bend(3, chest + rot[1] @ (P[3]-P[1]), wrist, (-.38,.20,-1))
    bend(6, chest + rot[1] @ (P[6]-P[1]), (.137,-.132-yaw*.0007,1.304), (.38,.17,-1))
    for i,(_,a,b,_) in FEET.items():
        bend(i-2, origin + rot[0] @ (P[i-2]-P[0]), (a,b,P[i].z), (a,-1,0))
    return rot


def criar():
    arm = bpy.data.armatures.new('Luna · Esqueleto')
    obj = bpy.data.objects.new('Luna · FK', arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    arm.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, head, tail):
        b = arm.edit_bones.new(name)
        b.head, b.tail = head, tail
        b.align_roll(V((0,-1,0)))
        return b

    ends = {2:(0,0,.16), 5:(0,0,-.10125), 8:(0,0,-.10125),
            11:(0,-.16,-.09), 14:(0,-.16,-.09), 16:(0,.23,-.42)}
    for i, p in enumerate(P):
        tail = p+V(ends[i]) if i in ends else P[i+1]
        b = bone(f'B{i:02}',p,tail)
        if i:
            b.parent = arm.edit_bones[f'B{PARENT[i]:02}']
            b.use_connect = i in (1,2,4,5,7,8,10,13,16)
    for i,(name,_,_,_) in FEET.items():
        ctrl = bone(name,P[i],P[i]+V(ends[i]))
        ctrl.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    bones = [obj.pose.bones[f'B{i:02}'] for i in range(len(P))]
    rest = [b.bone.matrix_local.to_quaternion() for b in bones]
    for i,(name,a,b,angle) in FEET.items():
        ctrl = obj.pose.bones[name]
        ctrl.location = rest[i].inverted() @ (V((a,b,P[i].z))-P[i])
        ctrl.rotation_quaternion = rest[i].inverted() @ turn((0,0,1),angle) @ rest[i]
        lock = bones[i].constraints.new('COPY_TRANSFORMS')
        lock.target,lock.subtarget = obj,name
    last = {}
    for frame, key in POSES.items():
        world = pose(key)
        bones[0].location = rest[0].inverted() @ V(key[0])
        bones[0].keyframe_insert('location',frame=frame,group='B00')
        for i,q in world.items():
            if i == 15:
                continue
            local = world[PARENT[i]].inverted() @ q if i else q
            quat = rest[i].inverted() @ local @ rest[i]
            if i in last:
                quat.make_compatible(last[i])
            last[i] = quat
            bones[i].rotation_quaternion = quat
            bones[i].keyframe_insert('rotation_quaternion',frame=frame,group=bones[i].name)
    action = obj.animation_data.action
    action.name = 'Luna · Direto'
    action.use_fake_user = True
    bpy.context.scene.frame_set(1)
    return obj
