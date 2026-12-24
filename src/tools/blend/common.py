"""Blender 공통: TripoSR 모델 불러오기·원화 입히기·소품 떼기·GLB 내보내기. 대상별 스크립트(human.py, mushroom.py)가 import 한다.

대상별 스크립트는 args() → load() → (split_prop) → 뼈대·무게 → bake_and_export(m, 뿌리, pose, ANIMS, out) 순서로 쓴다.
"""
import json, math, sys
from pathlib import Path
from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Matrix, Vector


def args():
    """blender.exe -b -P {스크립트} -- {TripoSR 폴더} {원화} {out} [--옵션 값 ...]"""
    argv = sys.argv[sys.argv.index('--') + 1:]
    tsr, art, out = Path(argv[0]).resolve(), Path(argv[1]).resolve(), Path(argv[2]).resolve()  # Blender 는 상대 경로를 드라이브 루트 기준으로 읽음
    return tsr, art, out, dict(zip(argv[3::2], argv[4::2]))


def load(tsr, art):
    """모델: 정면 -Y, 키 2, 발 z = 0, 가운데 원점, 면 수 줄이기. 앞을 보는 면에 원화, 나머지는 AI 색"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.obj_import(filepath=str(tsr / 'mesh.obj'), up_axis='Z', forward_axis='Y')
    obj = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
    bpy.context.view_layer.objects.active = obj; obj.select_set(True)
    obj.rotation_euler.z -= math.pi / 2  # TripoSR 정면 +X → -Y
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    co = np.array([v.co[:] for v in obj.data.vertices])
    lo, hi = co.min(0), co.max(0)
    s = 2 / (hi[2] - lo[2])
    obj.data.transform(Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-4)  # 텍스처 굽기로 UV 경계마다 갈라진 점을 합침 (자동 무게가 이어진 면을 봐야 함)
    bpy.ops.object.mode_set(mode='OBJECT')
    dec = obj.modifiers.new('dec', 'DECIMATE'); dec.ratio = min(1.0, 45000 / max(1, len(obj.data.polygons)))
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_smooth()
    me = obj.data
    co = np.array([v.co[:] for v in me.vertices]); nv = len(co)
    nrm = np.array([v.normal[:] for v in me.vertices])
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    bx0, bx1, bz0, bz1 = x.min(), x.max(), z.min(), z.max()

    # ---- 원화 ↔ 모델 정면: 두 테두리를 맞춘다 (원화 배경은 단색)
    img_art = bpy.data.images.load(str(art))
    W, H = img_art.size
    px = np.empty(W * H * 4, np.float32); img_art.pixels.foreach_get(px); px = px.reshape(H, W, 4)[::-1]  # 위가 0 인 줄 순서로
    bgc = px[2, 2, :3]
    fg = np.abs(px[..., :3] - bgc).max(-1) > 0.08
    rows, cols = np.nonzero(fg)
    iy0, iy1, ix0, ix1 = rows.min(), rows.max(), cols.min(), cols.max()
    def img_to_mesh(ix, iy):
        return bx0 + (ix - ix0) / (ix1 - ix0) * (bx1 - bx0), bz1 - (iy - iy0) / (iy1 - iy0) * (bz1 - bz0)
    print('art bbox', ix0, ix1, iy0, iy1, 'mesh', bx0, bx1, bz0, bz1)

    # 정면에서 보이는 점: 같은 (x, z) 칸에서 가장 앞(가장 작은 y)에 가까운 점
    cell = 0.02
    key = ((x - bx0) / cell).astype(int) * 10000 + ((z - bz0) / cell).astype(int)
    front_y = {}
    for k_, yy in zip(key, y):
        if yy < front_y.get(k_, 1e9): front_y[k_] = yy
    visible = np.array([yy <= front_y[k_] + 0.06 for k_, yy in zip(key, y)])
    facing = np.clip((-nrm[:, 1] - 0.15) / 0.45, 0, 1)  # 정면(-Y)을 볼수록 1
    # 원화 가장자리에서는 배경색을 집으므로 전경을 8px 안쪽으로 깎은 곳에서만 원화를 쓴다
    er = fg.copy()
    for _ in range(8): er = er & np.roll(er, 1, 0) & np.roll(er, -1, 0) & np.roll(er, 1, 1) & np.roll(er, -1, 1)
    pix_x = np.clip(((x - bx0) / (bx1 - bx0) * (ix1 - ix0) + ix0).astype(int), 0, W - 1)
    pix_y = np.clip(((bz1 - z) / (bz1 - bz0) * (iy1 - iy0) + iy0).astype(int), 0, H - 1)
    frontw = facing * visible * er[pix_y, pix_x]

    # 정면 원화 UV (모든 꼭짓점을 정면으로 투영)
    ai_uv = me.uv_layers[0].name
    uv_front = me.uv_layers.new(name='front')
    u = ((x - bx0) / (bx1 - bx0) * (ix1 - ix0) + ix0) / W
    v = 1 - ((bz1 - z) / (bz1 - bz0) * (iy1 - iy0) + iy0) / H
    loop_v = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loop_v)
    uv_front.data.foreach_set('uv', np.stack([u[loop_v], v[loop_v]], 1).ravel().astype(np.float32))
    fw_attr = me.attributes.new('frontw', 'FLOAT', 'POINT'); fw_attr.data.foreach_set('value', frontw.astype(np.float32))

    # ---- 재질: AI 색과 원화를 섞음
    img_ai = bpy.data.images.load(str(tsr / 'texture.png'))
    mat = bpy.data.materials.new('body'); mat.use_nodes = True
    nt = mat.node_tree; N, L = nt.nodes, nt.links
    bsdf = N['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.85
    bsdf.inputs['Specular IOR Level'].default_value = 0.15
    def tex(img, uvname):
        t = N.new('ShaderNodeTexImage'); t.image = img
        m = N.new('ShaderNodeUVMap'); m.uv_map = uvname; L.new(m.outputs['UV'], t.inputs['Vector']); return t
    t_ai, t_front = tex(img_ai, ai_uv), tex(img_art, 'front')
    att = N.new('ShaderNodeAttribute'); att.attribute_name = 'frontw'
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    L.new(att.outputs['Fac'], mix.inputs['Factor']); L.new(t_ai.outputs['Color'], mix.inputs['A']); L.new(t_front.outputs['Color'], mix.inputs['B'])
    hsv = N.new('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 1.15; hsv.inputs['Value'].default_value = 1.05
    L.new(mix.outputs['Result'], hsv.inputs['Color']); L.new(hsv.outputs['Color'], bsdf.inputs['Base Color'])
    me.materials.clear(); me.materials.append(mat)
    radius = float(np.sqrt(x ** 2 + y ** 2).max())
    extent = float(max(bx1 - bx0, y.max() - y.min(), bz1 - bz0))
    return SimpleNamespace(obj=obj, me=me, co=co, nv=nv, x=x, y=y, z=z, nrm=nrm, visible=visible, loop_v=loop_v,
                           img_to_mesh=img_to_mesh, img_ai=img_ai, ai_uv=ai_uv, radius=radius, extent=extent)


def split_prop(m, px):
    """원화에서 따라 찍은 점(px, 원화 픽셀 (x, y) 또는 둘레 넓이까지 (x, y, r)) 근처의 정면에서 보이는 면을 따로 떼어 낸 물체. 없으면 None. m 의 점 배열을 다시 채운다"""
    obj, me, nv, x, z, visible, img_to_mesh, bow_px = m.obj, m.me, m.nv, m.x, m.z, m.visible, m.img_to_mesh, px
    # 활: 원화에서 찍은 선 근처의 정면에서 보이는 점. 두 끝 모두 r 을 주면 작은 쪽 넓이로 뒷면까지, 아니면 0.045 안의 앞에서 보이는 면
    bow = np.zeros(nv, bool)
    if bow_px:
        pts = np.array([img_to_mesh(*p[:2]) for p in bow_px])
        unit = img_to_mesh(1, 0)[0] - img_to_mesh(0, 0)[0]  # 원화 1픽셀 = 모델 길이
        wid = [p[2] * unit if len(p) > 2 else None for p in bow_px]
        xz = np.stack([x, z], 1)
        for a, b, wa, wb in zip(pts[:-1], pts[1:], wid[:-1], wid[1:]):
            ab = b - a; t_ = np.clip(((xz - a) @ ab) / (ab @ ab), 0, 1)
            near = np.linalg.norm(xz - (a + t_[:, None] * ab), axis=1) < (min(wa, wb) if wa and wb else 0.045)
            bow |= near if wa and wb else near & visible  # 넓이를 준 곳(몸 밖 지팡이 머리)은 뒷면까지, 아니면 앞에서 보이는 면만
    print('bow verts', bow.sum())

    # 활 점이 하나라도 있는 면을 따로 떼어 낸다 (몸과 이어진 면이 늘어나지 않게). 떼어 낸 활은 활 뼈에 단단히 붙임
    bow_obj = None
    if bow.any():
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        for poly in me.polygons: poly.select = bool(bow[list(poly.vertices)].any())
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
        bow_obj = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o is not obj][0]
        bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.delete_loose(); bpy.ops.object.mode_set(mode='OBJECT')
        me = obj.data
        co = np.array([vv.co[:] for vv in me.vertices]); nv = len(co)
        x, y, z = co[:, 0], co[:, 1], co[:, 2]
        loop_v = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', loop_v)
        bow = np.zeros(nv, bool)
        print('bow separated:', len(bow_obj.data.vertices), 'verts, body', nv)
        m.me, m.co, m.nv, m.x, m.y, m.z, m.loop_v = me, co, nv, x, y, z, loop_v
    return bow_obj

def skin(m, rig, skip=()):
    """뼈대에 살 붙이기: 자동 무게(bone heat), 실패하면 skip 을 뺀 가까운 뼈 둘에 거리 반비례로"""
    obj, me, co, nv, arm_data = m.obj, m.me, m.co, m.nv, rig.data
    bpy.ops.object.select_all(action='DESELECT'); obj.select_set(True); rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    empty = sum(1 for vv in me.vertices if not vv.groups)
    print('weights: verts without group', empty, '/', nv)
    if empty > nv * 0.05:  # 자동 무게 실패: 가까운 뼈 둘에 거리 반비례로
        for g in list(obj.vertex_groups): obj.vertex_groups.remove(g)
        segs = [(b.name, np.array(b.head_local[:]), np.array(b.tail_local[:])) for b in arm_data.bones if b.name not in skip]
        dist = np.stack([np.linalg.norm(co - (h + np.clip(((co - h) @ (t_ - h)) / ((t_ - h) @ (t_ - h)), 0, 1)[:, None] * (t_ - h)), axis=1) for _, h, t_ in segs], 1)
        groups = [obj.vertex_groups.new(name=n) for n, _, _ in segs]
        order = np.argsort(dist, 1)
        for i in range(nv):
            a_, b_ = order[i, 0], order[i, 1]; da, db = dist[i, a_] + 1e-4, dist[i, b_] + 1e-4
            wa = (1 / da) / (1 / da + 1 / db)
            if db > da * 2: wa = 1.0  # 두 번째가 훨씬 멀면 하나만
            groups[a_].add([i], float(wa), 'REPLACE')
            if wa < 1: groups[b_].add([i], float(1 - wa), 'REPLACE')
        print('weights: fallback nearest two bones')


def bake_and_export(m, root, pose, anims, out, size=2048):
    """원화 + AI 색을 텍스처 한 장으로 굽고, 뼈대 동작 anims {이름: 초} 를 pose(이름, 0 ~ 1) 로 심어 out(.glb) 로 낸다. root 가 뼈대가 아니면 동작 없음"""
    sc = bpy.context.scene
    meshes = [o for o in sc.objects if o.type == 'MESH']
    img = bpy.data.images.new('color', size, size)
    mat = bpy.data.materials['body']; N, L = mat.node_tree.nodes, mat.node_tree.links
    bsdf = N['Principled BSDF']; color = bsdf.inputs['Base Color'].links[0].from_socket
    emit = N.new('ShaderNodeEmission'); L.new(color, emit.inputs['Color']); L.new(emit.outputs[0], N['Material Output'].inputs['Surface'])
    t = N.new('ShaderNodeTexImage'); t.image = img; N.active = t
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(mat)
        o.data.uv_layers.active = o.data.uv_layers[m.ai_uv]
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = m.obj
    if root.type == 'ARMATURE': root.data.pose_position = 'REST'
    bpy.ops.object.bake(type='EMIT', margin=12, use_clear=True)
    N.remove(emit); L.new(t.outputs['Color'], bsdf.inputs['Base Color']); L.new(bsdf.outputs[0], N['Material Output'].inputs['Surface'])
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = m.ai_uv; L.new(uv.outputs['UV'], t.inputs['Vector'])
    for o in meshes:
        for l in [l.name for l in o.data.uv_layers if l.name != m.ai_uv]: o.data.uv_layers.remove(o.data.uv_layers[l])
        for a in [a.name for a in o.data.attributes if a.name == 'frontw']: o.data.attributes.remove(o.data.attributes[a])
    if root.type == 'ARMATURE':
        root.data.pose_position = 'POSE'; sc.render.fps = 30
        root.animation_data_create()
        for name, sec in anims.items():
            act = bpy.data.actions.new(name); act.use_fake_user = True; root.animation_data.action = act
            n = round(sec * 30)
            for i in range(n + 1):
                pose(name, i / n)
                root.keyframe_insert('location', frame=i)
                for b in root.pose.bones:
                    b.keyframe_insert('rotation_euler', frame=i); b.keyframe_insert('scale', frame=i)
        pose('idle', 0)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_animation_mode='ACTIONS', export_force_sampling=True,
                              export_optimize_animation_size=True, export_image_format='AUTO', export_apply=False)
    print('export done', out)
