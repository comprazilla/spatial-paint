"""Converte a caminhada da Bandai Namco para os pivôs da Luna (Y acima, +Z frente)."""
import json
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
from scipy.ndimage import gaussian_filter1d

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / 'src/Bandai-Namco-Research-Motiondataset-master/dataset/Bandai-Namco-Research-Motiondataset-1/data/dataset-1_walk_normal_001.bvh'


def fk():
    header, motion = SOURCE.read_text().split('MOTION')
    stack, joints = [], []
    for line in header.splitlines():
        part = line.split()
        if not part:
            continue
        if part[0] in ('ROOT', 'JOINT', 'End'):
            name = part[1]
        elif part[0] == '{':
            stack.append(name)
        elif part[0] == '}':
            stack.pop()
        elif part[0] == 'CHANNELS':
            assert part[1:] == '6 Xposition Yposition Zposition Zrotation Xrotation Yrotation'.split()
            joints.append((name, stack[-2] if len(stack)>1 else None))
    count, step, raw = motion.strip().split('\n', 2)
    assert abs(float(step.split()[-1])*30-1)<1e-4
    values = np.fromstring(raw, sep=' ').reshape(int(count.split()[-1]), len(joints), 6)
    pos, rot = {}, {}
    for i, (name, parent) in enumerate(joints):
        # Estes canais já incluem o deslocamento do osso. Somar OFFSET duplicaria o comprimento.
        t = values[:,i,:3]
        q = R.from_euler('ZXY', values[:,i,3:], degrees=True)
        pos[name] = pos[parent]+rot[parent].apply(t) if parent else t
        rot[name] = rot[parent]*q if parent else q
    return pos

START, END = 73, 105


def normalize(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def swing(rest, goal):
    a, b = normalize(rest), normalize(goal)
    return R.from_quat(np.column_stack((np.cross(a, b), 1 + b @ a)))


def convert():
    import re
    viewer = (HERE.parent/'luna/viewer.js').read_text()
    pivots = np.array(json.loads(re.search(r'const pivots=(\[.*?\])\.map', viewer)[1]))*[1,-1,1]
    p = fk()
    def direction(a, b):
        d = p[b]-p[a]
        # Mescla duas passadas adjacentes perto da emenda, sem duplicar o quadro final.
        cycle = d[START:END].copy()
        for j in range(-4,4):
            w = (1+np.sin(np.pi*j/8))/2
            cycle[j] = w*d[START+j]+(1-w)*d[END+j]
        return gaussian_filter1d(cycle, .65, axis=0, mode='wrap')

    pose = [R.identity(END-START)]*17
    hip = pose[0] = swing(np.array([1,0,0]), direction('UpperLeg_R','UpperLeg_L'))
    line = direction('UpperArm_R','UpperArm_L')
    lean = normalize(direction('Hips','Neck'))
    chest = R.from_euler('YXZ', np.column_stack((
        -np.arctan2(line[:,2],line[:,0]), lean[:,2], -lean[:,0])))
    pose[1] = hip.inv()*chest
    pose[2] = chest.inv()*R.from_rotvec(.32*chest.as_rotvec())
    for side, sign, arm, leg in [('_R',-1,3,9),('_L',1,6,12)]:
        for joint, parent, bones in [
            (arm,chest,['UpperArm','LowerArm','Hand']),
            (leg,hip,['UpperLeg','LowerLeg','Foot'])]:
            for i, (a,b) in enumerate(zip(bones,bones[1:])):
                idx = joint+i
                goal = normalize(direction(a+side,b+side))
                # Reservar espaço para a roupa e a largura dos tênis da Luna.
                if joint == arm:
                    goal[:,0] = sign*np.maximum(.18,sign*goal[:,0])
                else:
                    goal[:,0] *= .58
                rest = pivots[idx+1]-pivots[idx]
                pose[idx] = swing(rest,parent.inv().apply(goal))
                parent = parent*pose[idx]
        toe = direction('Foot'+side,'Toes'+side)
        pitch = np.arctan2(-toe[:,1],toe[:,2])
        flat = np.median(pitch[p['Foot'+side][START:END,1] < 12.1])
        pose[leg+2] = parent.inv()*R.from_euler('x', np.clip(pitch-flat,-.42,.74)[:,None])
    frames = np.stack([q.as_quat() for q in pose], axis=1)
    assert np.allclose(np.linalg.norm(frames,axis=2),1)
    delta = 2*np.arccos(np.clip(np.abs((frames*np.roll(frames,1,axis=0)).sum(axis=2)),0,1))
    print('Passo angular máximo (graus), por junta:', np.rad2deg(delta.max(axis=0)).round(2))
    print('Emenda (graus):', np.rad2deg(delta[0]).round(2))
    assert delta.max()<np.deg2rad(40)
    data = dict(fps=30,source=SOURCE.name,start=START,end=END,
                attribution='Bandai Namco Research Inc. • CC BY-NC 4.0 • https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset • retarget Luna, loop in-place',
                frames=frames.round(7).tolist())
    (HERE/'walk.json').write_text(json.dumps(data,separators=(',',':'),allow_nan=False)+'\n')


if __name__ == '__main__':
    convert()
