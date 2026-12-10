"""用 Blender 生成一批植物资产：草丛 / 蕨叶 / 小花，带顶点色，导出 GLB。

运行：
  blender.exe -b --factory-startup --python tools/blender/make_plants.py
输出：
  assets/models/proc/plants.glb
"""
import bpy
import bmesh
import math
import os
import random

random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)


def new_mesh(name, verts, faces, colors):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i, c in enumerate(colors):
        attr.data[i].color = (c[0], c[1], c[2], 1.0)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def blade(origin, height, width, bend, hue):
    """一片叶子：4 行、左右对称，尖端收针，向前弯。"""
    ox, oy, oz = origin
    rows = 5
    verts = []
    colors = []
    for i in range(rows):
        t = i / (rows - 1)
        w = width * (0.18 + 0.9 * math.sin(math.pi * min(1.0, t * 0.92 + 0.06)))
        y = oy + t * height
        z = oz + bend * t * t
        verts.append((ox - w, y, z))
        verts.append((ox + w, y, z))
        # 根深尖亮，中脉略暗
        v = 0.42 + 0.45 * t
        colors.append((hue[0] * v, hue[1] * v, hue[2] * v))
        colors.append((hue[0] * v * 0.92, hue[1] * v * 0.92, hue[2] * v * 0.92))
    faces = []
    for i in range(rows - 1):
        a = i * 2
        faces.append((a, a + 1, a + 3, a + 2))
    return verts, faces, colors


def build_grass():
    verts, faces, colors = [], [], []
    for i in range(6):
        a = i / 6 * math.tau + random.uniform(-0.2, 0.2)
        ox = math.cos(a) * 0.05
        oz = math.sin(a) * 0.05
        v, f, c = blade((ox, 0, oz), random.uniform(0.75, 1.15), 0.10,
                        random.uniform(0.10, 0.28), (0.30, 0.52, 0.20))
        base = len(verts)
        verts += v
        faces += [tuple(x + base for x in face) for face in f]
        colors += c
    return new_mesh("GrassTuft", verts, faces, colors)


def build_fern():
    verts, faces, colors = [], [], []
    for i in range(7):
        a = i / 7 * math.tau
        length = random.uniform(0.55, 0.9)
        ox = math.cos(a) * 0.06
        oz = math.sin(a) * 0.06
        tilt = random.uniform(0.35, 0.75)
        rows = 6
        v = []
        c = []
        for r in range(rows):
            t = r / (rows - 1)
            w = 0.09 * (0.25 + math.sin(math.pi * min(1.0, t * 0.95 + 0.06)))
            d = t * length
            x = ox + math.cos(a) * d
            z = oz + math.sin(a) * d
            y = tilt * d * (1.0 - d / (length * 2.2))
            v.append((x - math.sin(a) * w, y, z + math.cos(a) * w))
            v.append((x + math.sin(a) * w, y, z - math.cos(a) * w))
            g = 0.34 + 0.34 * t
            c.append((0.20 * g, 0.46 * g, 0.18 * g))
            c.append((0.18 * g, 0.42 * g, 0.16 * g))
        f = []
        for r in range(rows - 1):
            b = r * 2
            f.append((b, b + 1, b + 3, b + 2))
        base = len(verts)
        verts += v
        faces += [tuple(x + base for x in face) for face in f]
        colors += c
    return new_mesh("Fern", verts, faces, colors)


def build_flower():
    verts, faces, colors = [], [], []
    # 茎：三棱柱
    stem_h = 0.55
    for i in range(3):
        a = i / 3 * math.tau
        x = math.cos(a) * 0.022
        z = math.sin(a) * 0.022
        verts.append((x, 0, z))
        colors.append((0.16, 0.34, 0.14))
        verts.append((x, stem_h, z))
        colors.append((0.18, 0.38, 0.15))
    for i in range(3):
        a = i * 2
        b = ((i + 1) % 3) * 2
        faces.append((a, b, b + 1, a + 1))
    # 花瓣：5 片，环形铺开
    cx, cy, cz = 0.0, stem_h, 0.0
    for i in range(5):
        a = i / 5 * math.tau
        px, pz = math.cos(a) * 0.055, math.sin(a) * 0.055
        base = len(verts)
        verts += [(cx, cy, cz), (cx + px * 0.4, cy + 0.01, cz + pz * 0.4),
                  (cx + px, cy + 0.02, cz + pz), (cx + px * 1.5, cy + 0.01, cz + pz * 1.5)]
        colors += [(0.95, 0.82, 0.32), (0.98, 0.88, 0.42), (1.0, 0.92, 0.52), (0.98, 0.88, 0.42)]
        faces.append((base, base + 1, base + 2))
        faces.append((base + 1, base + 3, base + 2))
    # 花心
    base = len(verts)
    verts.append((cx, cy + 0.03, cz))
    colors.append((0.85, 0.55, 0.12))
    for i in range(5):
        a = i / 5 * math.tau
        verts.append((cx + math.cos(a) * 0.03, cy + 0.02, cz + math.sin(a) * 0.03))
        colors.append((0.9, 0.62, 0.16))
    for i in range(5):
        faces.append((base, base + 1 + i, base + 1 + (i + 1) % 5))
    return new_mesh("Flower", verts, faces, colors)


build_grass()
build_fern()
build_flower()

# 材质：顶点色 → Base Color
mat = bpy.data.materials.new("PlantVertexColor")
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes["Principled BSDF"]
attr = nt.nodes.new("ShaderNodeVertexColor")
attr.layer_name = "Col"
nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.85
for obj in bpy.context.scene.objects:
    obj.data.materials.append(mat)

out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models", "proc"))
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, "plants.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True,
                          export_vertex_color="MATERIAL")
print(f"PLANTS_OK bytes={os.path.getsize(out)} objects={len(bpy.context.scene.objects)}")
