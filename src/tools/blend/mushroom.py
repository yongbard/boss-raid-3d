"""버섯왕: 3D 모델에 뼈대(다리·몸·얼굴·갓·팔)를 넣고 대기·돌진(walk)·공격을 GLB 로 낸다 (Blender 안에서 돎).

blender.exe -b -t 3 -P src/tools/blend/mushroom.py -- {TripoSR 폴더} {원화} {out}
뼈 자리는 원화 비율(키 2: 발 0, 사타구니 0.32, 목 주름 0.9 ~ 1.1, 얼굴 1.1 ~ 1.55, 갓 1.3 ~ 2)에서, 손은 모양에서 찾는다
"""
import math, sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import common

tsr, art, out, opt = common.args()
ANIMS = {'idle': 2.6, 'walk': 0.7, 'attack': 0.9}  # 동작 길이(초)

m = common.load(tsr, art)
x, y, z, co = m.x, m.y, m.z, m.co
def mean(mask, fallback):
    return Vector(co[mask].mean(0)) if mask.sum() > 20 else Vector(fallback)
hand_r = mean((x < -0.45) & (z > 0.35) & (z < 0.75), (-0.6, 0, 0.55))
hand_l = mean((x > 0.45) & (z > 0.35) & (z < 0.75), (0.6, 0, 0.55))
foot_r = mean((z < 0.1) & (x < 0), (-0.22, 0, 0.05)); foot_l = mean((z < 0.1) & (x > 0), (0.22, 0, 0.05))
print('landmarks hand', hand_r[:], hand_l[:], 'foot', foot_r[:], foot_l[:])

arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm)
bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None, connect=False):
    b = arm.edit_bones.new(name); b.head, b.tail = Vector(head), Vector(tail); b.roll = 0
    if parent: b.parent = arm.edit_bones[parent]; b.use_connect = connect
bone('hips', (0, 0, 0.32), (0, 0, 0.7))
bone('spine', (0, 0, 0.7), (0, 0, 1.1), 'hips', True)
bone('head', (0, 0, 1.1), (0, 0, 1.5), 'spine', True)
bone('cap', (0, 0, 1.5), (0, 0, 2.0), 'head', True)
for sd, hand, foot in (('L', hand_l, foot_l), ('R', hand_r, foot_r)):
    sx = 1 if sd == 'L' else -1
    bone(f'arm.{sd}', (0.42 * sx, hand.y / 2, 1.0), (hand.x, hand.y, hand.z), 'spine')
    bone(f'leg.{sd}', (foot.x, foot.y, 0.36), (foot.x, foot.y, 0.04), 'hips')
bpy.ops.object.mode_set(mode='OBJECT')
common.skin(m, rig)
# 갓은 통째로 갓 뼈에만: 가장자리가 팔·얼굴 뼈를 따라 늘어나지 않게 (위쪽, 또는 얼굴보다 바깥으로 처진 가장자리)
cap = (z > 1.45) | ((z > 1.2) & (np.sqrt(x ** 2 + y ** 2) > 0.42))
groups = list(m.obj.vertex_groups); cg = m.obj.vertex_groups['cap']
for i in np.nonzero(cap)[0].tolist():
    for g in groups: g.remove([i])
    cg.add([i], 1.0, 'REPLACE')
print('cap verts', int(cap.sum()), '/', m.nv)

pb = rig.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def pose(name, p):
    """뼈 X축: 아래를 향한 팔·다리 뼈는 -X 가 앞, 위를 향한 몸 뼈는 +X 가 앞으로 숙임"""
    for b in pb: b.rotation_euler = (0, 0, 0); b.scale = (1, 1, 1)
    rig.location = (0, 0, 0)
    w = math.sin(2 * math.pi * p)
    if name == 'idle':  # 숨쉬기: 배·갓이 부풀었다 줄고 팔이 살짝
        pb['spine'].scale = (1 + 0.02 * w, 1 + 0.02 * w, 1)
        pb['cap'].scale = (1 - 0.015 * w, 1 - 0.015 * w, 1 + 0.03 * w)
        pb['head'].rotation_euler.y = math.radians(2 * w)
        for sd in 'LR': pb[f'arm.{sd}'].rotation_euler.x = math.radians(3 * w)
    elif name == 'walk':  # 돌진: 앞으로 숙이고 다리를 크게, 팔은 반대로, 통통 튀며 갓이 출렁임
        for sd, ph in (('L', 0), ('R', math.pi)):
            ww = math.sin(2 * math.pi * p + ph)
            pb[f'leg.{sd}'].rotation_euler.x = math.radians(32 * ww)
            pb[f'arm.{sd}'].rotation_euler.x = math.radians(-28 * ww)
        pb['hips'].rotation_euler.x = math.radians(12)
        pb['hips'].rotation_euler.z = math.radians(6 * w)
        rig.location.z = 0.06 * abs(math.cos(2 * math.pi * p)) - 0.02
        pb['cap'].rotation_euler.x = math.radians(-5 + 4 * math.sin(4 * math.pi * p))
        pb['cap'].scale = (1, 1, 1 - 0.04 * abs(math.cos(2 * math.pi * p)))
    elif name == 'attack':  # 내려찍기: 웅크리며 팔을 들고(앞 절반) → 솟으며 팔을 내리치고 갓이 부풂(뒤 절반)
        k = min(1.0, p * 2); rel = max(0.0, (p - 0.5) * 2)
        rig.location.z = -0.1 * k * (1 - rel) + 0.06 * math.sin(math.pi * rel)
        pb['hips'].rotation_euler.x = math.radians(-8 * k * (1 - rel) + 14 * rel)
        pb['cap'].scale = (1 + 0.06 * k * (1 - rel) + 0.1 * math.sin(math.pi * rel),) * 2 + (0.88 + 0.12 * rel,)
        for sd in 'LR': pb[f'arm.{sd}'].rotation_euler.x = math.radians(-70 * k * (1 - rel) + 20 * rel)

common.bake_and_export(m, rig, pose, ANIMS, out)
print('mushroom done', out)
