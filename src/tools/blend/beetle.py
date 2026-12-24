"""풍뎅이(모래 여왕 탄): 뼈 없이 통통 튀며 기어가는(walk) 것을 GLB 로 낸다 (Blender 안에서 돎).

blender.exe -b -t 3 -P src/tools/blend/beetle.py -- {TripoSR 폴더} {원화} {out} [--yaw 도]
- 원화가 비스듬한 모습이라 머리가 -Y(정면)를 보도록 --yaw 만큼 돌린다
"""
import math, sys
from pathlib import Path

import bpy
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).parent))
import common

tsr, art, out, opt = common.args()
m = common.load(tsr, art)
m.obj.data.transform(Matrix.Rotation(math.radians(float(opt.get('--yaw', 0))), 4, 'Z'))
root = bpy.data.objects.new('root', None); bpy.context.scene.collection.objects.link(root)
m.obj.parent = root

def pose(name, p):  # 다리가 없어 몸을 빠르게 오르내리고 좌우로 흔들어 기는 느낌
    root.location.z = 0.04 * abs(math.sin(2 * math.pi * p))
    root.rotation_euler = (0, math.radians(4 * math.sin(2 * math.pi * p)), 0)

common.bake_and_export(m, root, pose, {'walk': 4}, out)
print('beetle done', out)
