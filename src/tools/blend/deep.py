"""심해 군주: 3D 모델에 뼈대(몸·왕관·촉수 8)를 넣고 대기·이동(walk)·공격을 GLB 로 낸다 (Blender 안에서 돎).

blender.exe -b -t 3 -P src/tools/blend/deep.py -- {TripoSR 폴더} {원화} {out} [--thick 1.8]
키 2: 촉수가 뻗어 나오는 가운데 z 1.0, 머리 ~ 1.6, 왕관 ~ 2. 촉수 점은 가운데에서 본 정면 각도로 8칸에 나눠 칸마다 뼈 하나 (이웃 칸과 섞음)
"""
import math, sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import common

tsr, art, out, opt = common.args()
ANIMS = {'idle': 3, 'walk': 1.4, 'attack': 0.9}  # 동작 길이(초)
CZ, N = 1.0, 8

m = common.load(tsr, art)
# 앞모습 한 장으로 만든 문어는 앞뒤로 얇아 옆에서 보면 판처럼 보임: 앞뒤로 늘림
THICK = float(opt.get('--thick', 1.8))
m.obj.data.transform(Matrix.Diagonal((1, THICK, 1, 1)))
m.co = np.array([v.co[:] for v in m.me.vertices]); m.y = m.co[:, 1]
m.radius = float(np.hypot(m.x, m.y).max()); m.extent = max(m.extent, float(m.y.max() - m.y.min()))
x, y, z, co = m.x, m.y, m.z, m.co
print('depth', float(y.min()), float(y.max()))
d = np.hypot(x, z - CZ)
tent = (z < CZ) | ((d > 0.55) & (z < 1.3))  # 아래쪽 전부 + 옆으로 말려 올라간 끝
ang = np.arctan2(z - CZ, x)  # 0 = 오른쪽(+X), -pi/2 = 아래
pos = (ang + math.pi) / (2 * math.pi) * N - 0.5  # 칸 번호(실수): 칸 s 의 가운데 각도 = -pi + (s + 0.5) * 2pi / N
s0 = np.floor(pos).astype(int) % N; s1 = (s0 + 1) % N; f = pos - np.floor(pos)
tips = {}
for s in range(N):
    sel = tent & (s0 == s) & (d > 0.35)
    if sel.sum() > 30: tips[s] = co[sel].mean(0)
print('tentacle sectors', sorted(tips))

arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm)
bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None, connect=False):
    b = arm.edit_bones.new(name); b.head, b.tail = Vector(head), Vector(tail); b.roll = 0
    if parent: b.parent = arm.edit_bones[parent]; b.use_connect = connect
bone('body', (0, 0, 0.9), (0, 0, 1.6))
bone('crown', (0, 0, 1.6), (0, 0, 2.0), 'body', True)
for s, t in tips.items(): bone(f't{s}', (0, 0, CZ), t, 'body')
bpy.ops.object.mode_set(mode='OBJECT')

# 무게: 몸·왕관은 높이로, 촉수는 가운데에서 멀수록 촉수 뼈(이웃 두 칸을 각도로 섞음). 뼈가 없는 칸은 몸
obj = m.obj
bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); rig.select_set(True)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.parent_set(type='ARMATURE_NAME')
vg = {g.name: g for g in obj.vertex_groups}
wt = np.clip((d - 0.15) / 0.5, 0, 1) * tent
for i in range(m.nv):
    c = float(np.clip((z[i] - 1.55) / 0.15, 0, 1)) * (1 - wt[i])  # 왕관
    rest = 1 - float(wt[i]) - c
    if c > 0: vg['crown'].add([i], c, 'REPLACE')
    for s, ww in ((s0[i], (1 - f[i]) * wt[i]), (s1[i], f[i] * wt[i])):
        if ww <= 0: continue
        if s in tips: vg[f't{s}'].add([i], float(ww), 'ADD')
        else: rest += float(ww)
    if rest > 0: vg['body'].add([i], rest, 'REPLACE')

pb = rig.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def pose(name, p):
    """촉수 뼈는 가운데에서 바깥으로: X·Z 로 돌리면 끝이 원을 그리며 물결. 칸마다 위상을 밀어 차례로 움직임"""
    for b in pb: b.rotation_euler = (0, 0, 0); b.scale = (1, 1, 1)
    rig.location = (0, 0, 0)
    w = math.sin(2 * math.pi * p)
    amp, lift, lean = {'idle': (9, 0, 0), 'walk': (16, 0, 10)}.get(name, (10, 0, 0))
    if name == 'attack':  # 촉수를 모두 들어 올렸다가(앞 절반) 앞으로 내리침(뒤 절반), 몸이 부풀었다 줄어듦
        k = min(1.0, p * 2); rel = max(0.0, (p - 0.5) * 2)
        lift = -30 * k * (1 - rel) + 20 * rel; lean = -8 * k * (1 - rel) + 14 * rel
        s_ = 1 + 0.08 * k * (1 - rel)
        pb['body'].scale = (s_, s_, s_)
    pb['body'].rotation_euler.x = math.radians(lean)
    pb['crown'].rotation_euler.y = math.radians(3 * w)
    for s in tips:
        ph = 2 * math.pi * p + s * 2 * math.pi / N
        pb[f't{s}'].rotation_euler.x = math.radians(amp * math.sin(ph) + lift)
        pb[f't{s}'].rotation_euler.z = math.radians(amp * 0.6 * math.cos(ph))
    if name == 'idle': rig.location.z = 0.015 * w
    if name == 'walk': rig.location.z = 0.03 * abs(math.cos(2 * math.pi * p))

common.bake_and_export(m, rig, pose, ANIMS, out)
print('deep done', out)
