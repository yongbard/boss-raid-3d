"""모래 여왕: 3D 모델에 뼈대(모래 치마·몸·머리·왕관·팔)를 넣고 대기·이동(walk)·공격을 GLB 로 낸다 (Blender 안에서 돎).

blender.exe -b -t 3 -P src/tools/blend/queen.py -- {TripoSR 폴더} {원화} {out}
키 2: 치마 0 ~ 0.8 (모래가 끌림), 몸 0.8 ~ 1.3, 머리 1.3 ~ 1.65, 왕관 1.65 ~ 2. 손은 모양에서(z 0.85 ~ 1.15 에서 가장 바깥)
"""
import math, sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import common

tsr, art, out, opt = common.args()
ANIMS = {'idle': 3, 'walk': 1.4, 'attack': 0.9}  # 동작 길이(초)

m = common.load(tsr, art)
x, y, z, co = m.x, m.y, m.z, m.co
def side(sx):
    band = (z > 0.85) & (z < 1.15) & (x * sx > 0)
    edge = np.percentile(x[band] * sx, 97)
    sel = band & (x * sx > edge - 0.08)
    return Vector(co[sel].mean(0)) if sel.sum() > 10 else Vector((0.5 * sx, 0, 1.0))
hand_l, hand_r = side(1), side(-1)
print('landmarks hand', hand_r[:], hand_l[:])

arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm)
bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None, connect=False):
    b = arm.edit_bones.new(name); b.head, b.tail = Vector(head), Vector(tail); b.roll = 0
    if parent: b.parent = arm.edit_bones[parent]; b.use_connect = connect
bone('hips', (0, 0, 0.8), (0, 0, 1.0))
bone('robe', (0, 0, 0.8), (0, 0, 0.05), 'hips')
bone('spine', (0, 0, 1.0), (0, 0, 1.3), 'hips', True)
bone('head', (0, 0, 1.3), (0, 0, 1.65), 'spine', True)
bone('crown', (0, 0, 1.65), (0, 0, 2.0), 'head', True)
for sd, hand in (('L', hand_l), ('R', hand_r)):
    sx = 1 if sd == 'L' else -1
    bone(f'arm.{sd}', (0.2 * sx, 0, 1.45), (hand.x, hand.y, hand.z), 'spine')
bpy.ops.object.mode_set(mode='OBJECT')
common.skin(m, rig, skip=('robe',))
# 치마(아래쪽)는 허리에서 멀수록 치마 뼈로: 이동할 때 뒤로 끌리고 대기 때 출렁임. 손이 닿는 바깥은 팔에 둔다
groups = list(m.obj.vertex_groups); vg = {g.name: g for g in groups}
if 'robe' not in vg: vg['robe'] = m.obj.vertex_groups.new(name='robe')
handzone = (np.abs(x) > 0.45) & (z > 0.8)
for i in np.nonzero((z < 0.85) & ~handzone)[0].tolist():
    c = float(np.clip((0.85 - z[i]) / 0.55, 0, 1))
    for g in groups: g.remove([i])
    vg['robe'].add([i], c, 'REPLACE'); vg['hips'].add([i], 1 - c + 1e-3, 'REPLACE')

pb = rig.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def pose(name, p):
    """뼈 X축: 아래를 향한 치마·팔 뼈는 -X 가 앞, 위를 향한 몸 뼈는 +X 가 앞으로 숙임"""
    for b in pb: b.rotation_euler = (0, 0, 0); b.scale = (1, 1, 1)
    rig.location = (0, 0, 0)
    w = math.sin(2 * math.pi * p)
    if name == 'idle':  # 떠 있듯 오르내리고 치마가 출렁, 팔이 살짝
        rig.location.z = 0.02 * w
        pb['robe'].rotation_euler.z = math.radians(4 * w)
        pb['robe'].scale = (1 + 0.03 * w, 1 + 0.03 * w, 1)
        pb['head'].rotation_euler.y = math.radians(3 * w)
        for sd, sg in (('L', 1), ('R', -1)): pb[f'arm.{sd}'].rotation_euler.x = math.radians(-6 - 5 * w * sg)
    elif name == 'walk':  # 미끄러지듯: 앞으로 숙이고 치마가 뒤로 끌리며 물결, 팔은 뒤로
        pb['hips'].rotation_euler.x = math.radians(6)
        pb['robe'].rotation_euler.x = math.radians(14 + 5 * w)
        pb['robe'].rotation_euler.z = math.radians(5 * math.sin(4 * math.pi * p))
        for sd in 'LR': pb[f'arm.{sd}'].rotation_euler.x = math.radians(18 + 6 * w)
        rig.location.z = 0.03 * abs(w)
    elif name == 'attack':  # 두 팔을 높이 들었다가(앞 절반) 앞으로 내리치며 숙임(뒤 절반)
        k = min(1.0, p * 2); rel = max(0.0, (p - 0.5) * 2)
        pb['spine'].rotation_euler.x = math.radians(-10 * k * (1 - rel) + 18 * rel)
        pb['head'].rotation_euler.x = math.radians(-8 * k * (1 - rel))
        for sd in 'LR': pb[f'arm.{sd}'].rotation_euler.x = math.radians(-110 * k * (1 - rel) - 35 * rel)
        pb['robe'].scale = (1 + 0.08 * rel, 1 + 0.08 * rel, 1)
        rig.location.z = 0.05 * k * (1 - rel)

common.bake_and_export(m, rig, pose, ANIMS, out)
print('queen done', out)
