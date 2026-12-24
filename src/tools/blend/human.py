"""사람 모양 3D 모델에 뼈대를 넣고 대기·걷기·공격·기술·쓰러짐을 만들어 GLB 로 낸다 (Blender 안에서 돎). 공통 부분은 common.py

blender.exe -b -t 3 -P src/tools/blend/human.py -- {TripoSR 폴더} {원화} out_dir [--kind archer|guard|astro] [--bow x,y[,r];...] [--hands rx,ry;lx,ly]
- TripoSR 폴더: mesh.obj + texture.png (--bake-texture). obj 는 Z 가 위, 정면이 +X
- 원화: 정면 A자 원화. 앞을 보는 면에는 원화를 그대로 입히고(선명), 옆·뒤는 AI 가 구운 색
- --kind: 공격·기술 자세와 소품을 쥔 손. archer = 왼손 활, guard = 오른손 칼(손을 따라 돎), astro = 오른손 지팡이
- --bow: 원화에서 소품(활·칼·지팡이)을 따라 찍은 점들(원화 픽셀, r = 그 점 둘레 넓이 픽셀). 그 근처의 가장 앞쪽 면을 떼어 손에 붙인다
- --hands: 원화에서 찍은 오른손·왼손(원화 픽셀, 원화의 왼쪽이 오른손). 없으면 모양에서 찾음(궁수 기준)
나오는 것: 동작 idle·walk·attack·cast·death 가 든 GLB 하나
"""
import math, sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import common

tsr, art, out, opt = common.args()
bow_px = [tuple(map(float, p.split(','))) for p in opt['--bow'].split(';')] if '--bow' in opt else []
kind = opt.get('--kind', 'archer')
prop_side = 'L' if kind == 'archer' else 'R'
ANIMS = {'idle': 2.4, 'walk': 0.62, 'attack': 0.6, 'cast': 0.6, 'death': 0.8}  # 동작 길이(초)

m = common.load(tsr, art)
bow_obj = common.split_prop(m, bow_px)
obj, me, co, nv, x, y, z, loop_v = m.obj, m.me, m.co, m.nv, m.x, m.y, m.z, m.loop_v
img_ai, ai_uv = m.img_ai, m.ai_uv
bow = np.zeros(nv, bool)


# AI 색 (망토 찾기용): 꼭짓점마다 AI 텍스처 색
TW, TH = img_ai.size
tp = np.empty(TW * TH * 4, np.float32); img_ai.pixels.foreach_get(tp); tp = tp.reshape(TH, TW, 4)
uv_ai = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[ai_uv].data.foreach_get('uv', uv_ai); uv_ai = uv_ai.reshape(-1, 2)
vuv = np.zeros((nv, 2)); vuv[loop_v] = uv_ai
col = tp[np.clip((vuv[:, 1] * TH).astype(int), 0, TH - 1), np.clip((vuv[:, 0] * TW).astype(int), 0, TW - 1), :3]
green = (col[:, 1] > col[:, 0] + 0.02) & (col[:, 1] > col[:, 2] + 0.02)
cloak = green & (z < 1.38) & (z > 0.25) & (y > -0.02)
cape = green & (z >= 1.38)  # 어깨 망토·두건: 팔을 들 때 따라 늘어나지 않게
print('cloak verts', cloak.sum(), '/', nv)

# ---- 손·발 위치 (모양에서)
def mean(mask, fallback):
    return Vector(co[mask].mean(0)) if mask.sum() > 20 else Vector(fallback)
body = ~bow
foot_r = mean(body & (z < 0.12) & (x < 0), (-0.22, 0, 0.05)); foot_l = mean(body & (z < 0.12) & (x > 0), (0.22, 0, 0.05))
hand_r = mean(body & (x < -0.45) & (z > 0.75) & (z < 1.15), (-0.55, 0, 0.95))
hand_l = mean(body & (x > 0.32) & (x < 0.52) & (z > 0.9) & (z < 1.25), (0.45, 0, 1.07))
if '--hands' in opt:
    hand_r, hand_l = (Vector((hx, 0, hz)) for hx, hz in (m.img_to_mesh(*map(float, h.split(','))) for h in opt['--hands'].split(';')))
print('landmarks foot', foot_r[:], foot_l[:], 'hand', hand_r[:], hand_l[:])

# ---- 뼈대
arm_data = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None, connect=False):
    b = arm_data.edit_bones.new(name); b.head, b.tail = Vector(head), Vector(tail); b.roll = 0
    if parent: b.parent = arm_data.edit_bones[parent]; b.use_connect = connect
    return b
bone('hips', (0, -0.05, 1.0), (0, -0.05, 1.2))
bone('spine', (0, -0.05, 1.2), (0, -0.05, 1.45), 'hips', True)
bone('chest', (0, -0.05, 1.45), (0, -0.05, 1.6), 'spine', True)
bone('head', (0, -0.05, 1.6), (0, -0.05, 2.0), 'chest', True)
bone('cloak', (0, 0.12, 1.38), (0, 0.22, 0.45), 'spine')
for side, sx, hand in (('L', 1, hand_l), ('R', -1, hand_r)):
    sh = Vector((0.2 * sx, -0.05, 1.52)); el = (sh + Vector((hand.x, -0.05, hand.z))) / 2
    bone(f'upper_arm.{side}', sh, el, 'chest')
    bone(f'forearm.{side}', el, (hand.x, -0.05, hand.z), f'upper_arm.{side}', True)
    foot = foot_l if side == 'L' else foot_r
    hip = Vector((0.12 * sx, -0.05, 0.95)); knee = Vector(((hip.x + foot.x) / 2, -0.08, 0.52))
    bone(f'thigh.{side}', hip, knee, 'hips')
    bone(f'shin.{side}', knee, (foot.x, -0.05, 0.08), f'thigh.{side}', True)
hand_p = hand_l if prop_side == 'L' else hand_r
bb = bone('bow', hand_p, hand_p + Vector((0, 0, 0.3)), f'forearm.{prop_side}'); bb.use_inherit_rotation = kind == 'guard'  # 칼은 손을 따라 돎, 활·지팡이는 늘 세움 (높이 쥔 지팡이를 팔과 같이 돌리면 옆으로 눕는다)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- 살 붙이기: 자동 무게 뒤, 망토·활은 직접
common.skin(m, rig, skip=('cloak', 'bow'))
vg = {g.name: g for g in obj.vertex_groups}
for n in ('cloak', 'bow'):
    if n not in vg: vg[n] = obj.vertex_groups.new(name=n)
all_groups = list(vg.values())
for i in np.nonzero(cloak & ~bow)[0]:
    i = int(i); c = float(np.clip((1.38 - z[i]) / 0.7, 0, 1))
    for g in all_groups: g.remove([i])
    vg['cloak'].add([i], c, 'REPLACE'); vg['spine'].add([i], 1 - c + 1e-3, 'REPLACE')
for i in np.nonzero(cape & ~bow)[0]:
    i = int(i)
    for g in all_groups: g.remove([i])
    vg['head' if z[i] >= 1.62 else 'chest'].add([i], 1.0, 'REPLACE')
if bow_obj:
    bow_obj.parent = rig; bow_obj.parent_type = 'BONE'; bow_obj.parent_bone = 'bow'
    bb_ = arm_data.bones['bow']; bow_obj.matrix_parent_inverse = (rig.matrix_world @ bb_.matrix_local @ Matrix.Translation((0, bb_.length, 0))).inverted()  # 뼈 끝·방향 기준이라 되돌려 제자리에

# ---- 동작 (뼈 X축 회전: 아래를 향한 팔·다리·망토 뼈는 -X 가 앞, +X 가 뒤)
pb = rig.pose.bones
for b in pb: b.rotation_mode = 'XYZ'
def pose(name, p):
    for b in pb: b.rotation_euler = (0, 0, 0)
    rig.location = (0, 0, 0)
    w = math.sin(2 * math.pi * p)
    if name == 'idle':  # 숨쉬기, 망토 살짝
        pb['chest'].rotation_euler.x = math.radians(2.5 * w); pb['head'].rotation_euler.x = math.radians(-2 * w)
        for sd in 'LR': pb[f'upper_arm.{sd}'].rotation_euler.x = math.radians(2 * w)
        pb['cloak'].rotation_euler.x = math.radians(3 + 2 * w)
        rig.location.z = -0.008 * (1 - w) / 2
    elif name == 'walk':  # 달리기: 다리를 크게 엇갈리고 팔은 반대로, 앞으로 숙이고 크게 오르내리며 망토가 뒤로 날림
        for sd, ph in (('L', 0), ('R', math.pi)):
            ww = math.sin(2 * math.pi * p + ph)
            pb[f'thigh.{sd}'].rotation_euler.x = math.radians(38 * ww)
            pb[f'shin.{sd}'].rotation_euler.x = math.radians(-62 * max(0.0, -math.cos(2 * math.pi * p + ph)))
            pb[f'upper_arm.{sd}'].rotation_euler.x = math.radians(-34 * ww)
            pb[f'forearm.{sd}'].rotation_euler.x = math.radians(-30 - 15 * max(0.0, ww))
        rig.location.z = 0.06 * abs(math.cos(2 * math.pi * p)) - 0.03
        pb['spine'].rotation_euler.x = math.radians(14)
        pb['hips'].rotation_euler.z = math.radians(10 * w)
        pb['chest'].rotation_euler.z = math.radians(-12 * w)
        pb['cloak'].rotation_euler.x = math.radians(26 + 8 * math.sin(4 * math.pi * p))
    elif name == 'death':  # 무릎 꿇고 앞으로 쓰러짐 (뒤로 누우면 테두리가 커져서 모든 그림이 작아짐)
        k = min(1.0, p / 0.8); k = k * k * (3 - 2 * k)
        for sd in 'LR':
            pb[f'thigh.{sd}'].rotation_euler.x = math.radians(-10 * k)
            pb[f'shin.{sd}'].rotation_euler.x = math.radians(90 * k)
            pb[f'upper_arm.{sd}'].rotation_euler.x = math.radians(-12 * k)
        pb['spine'].rotation_euler.x = math.radians(35 * k)
        pb['chest'].rotation_euler.x = math.radians(15 * k)
        pb['head'].rotation_euler.x = math.radians(20 * k)
        rig.location.z = -0.45 * k
        pb['bow'].rotation_euler.z = math.radians((60 if prop_side == 'L' else -60) * k)  # 소품도 바깥으로 쓰러짐
    elif kind == 'archer':  # 몸을 틀어 겨누고 활 든 왼팔을 반쯤 들고, 오른손으로 당겼다 놓기 (팔을 크게 들면 몸과 이어진 면이 늘어남). 기술은 뒤로 젖혀 위로 쏘기
        k = min(1.0, p * 2.5)
        release = max(0.0, (p - 0.66) / 0.34)
        pb['spine'].rotation_euler.z = math.radians(-12 * k)
        if name == 'cast': pb['spine'].rotation_euler.x = math.radians(-12 * k)
        pb['chest'].rotation_euler.z = math.radians(-10 * k)
        pb['upper_arm.L'].rotation_euler.x = math.radians(-50 * k)
        pb['forearm.L'].rotation_euler.x = math.radians(-20 * k)
        pb['upper_arm.R'].rotation_euler.x = math.radians(-22 * k)
        pb['forearm.R'].rotation_euler.x = math.radians(-75 * k * (1 - 0.6 * release))
        # 활은 돌리지 않는다: 얇은 활이 조각나 있어 돌리면 떨어져 보임
        pb['cloak'].rotation_euler.x = math.radians(5 + 6 * release)
    elif kind == 'guard' and name == 'attack':  # 칼을 들어 올렸다가 몸을 틀며 내리치기, 방패는 앞에
        up, down = min(1.0, p / 0.4), min(1.0, max(0.0, (p - 0.4) / 0.35))
        pb['upper_arm.R'].rotation_euler.x = math.radians(-75 * up + 85 * down)
        pb['forearm.R'].rotation_euler.x = math.radians(-40 * up + 30 * down)
        pb['spine'].rotation_euler.z = math.radians(-14 * up + 28 * down)
        pb['spine'].rotation_euler.x = math.radians(10 * down)
        pb['upper_arm.L'].rotation_euler.x = math.radians(-25 * min(1.0, p * 3))
    elif kind == 'guard':  # 기술(막기·철벽·반격): 웅크려 방패를 앞으로
        k = min(1.0, p * 3)
        pb['upper_arm.L'].rotation_euler.x = math.radians(-50 * k)
        pb['forearm.L'].rotation_euler.x = math.radians(-35 * k)
        pb['spine'].rotation_euler.z = math.radians(-15 * k)
        pb['spine'].rotation_euler.x = math.radians(8 * k)
        for sd in 'LR':
            pb[f'thigh.{sd}'].rotation_euler.x = math.radians(-20 * k)
            pb[f'shin.{sd}'].rotation_euler.x = math.radians(30 * k)
        rig.location.z = -0.05 * k
    elif name == 'attack':  # 점성술사: 지팡이를 앞으로 내밀기
        k = min(1.0, p * 3)
        pb['upper_arm.R'].rotation_euler.x = math.radians(-60 * k)
        pb['forearm.R'].rotation_euler.x = math.radians(-20 * k)
        pb['spine'].rotation_euler.z = math.radians(10 * k)
        pb['upper_arm.L'].rotation_euler.x = math.radians(-20 * k)
        pb['bow'].rotation_euler.x = math.radians(50 * k)
    else:  # 점성술사 기술: 지팡이를 높이 들고 왼팔을 벌리며 뒤로 젖힘
        k = min(1.0, p * 2.5)
        pb['upper_arm.R'].rotation_euler.x = math.radians(-95 * k)
        pb['forearm.R'].rotation_euler.x = math.radians(-15 * k)
        pb['upper_arm.L'].rotation_euler.x = math.radians(-45 * k)
        pb['chest'].rotation_euler.x = math.radians(-8 * k)
        pb['head'].rotation_euler.x = math.radians(-8 * k)

common.bake_and_export(m, rig, pose, ANIMS, out)
print('human done', out)
