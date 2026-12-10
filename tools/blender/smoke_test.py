"""Blender 冒烟测试：建一片叶形草叶、给材质、导出 GLB。
运行：
  "C:\\Users\\Ann-Y\\tools\\blender\\blender-4.2.9-windows-x64\\blender.exe" -b --factory-startup --python tools/blender/smoke_test.py
"""
import bpy
import os
import math

bpy.ops.wm.read_factory_settings(use_empty=True)

# 叶形草叶：底窄、中段宽、尖端收针，带一点向前的弯
rows = 7
half_w = 0.035
verts = []
faces = []
for i in range(rows):
    t = i / (rows - 1)
    w = half_w * (0.25 + 0.95 * math.sin(math.pi * min(1.0, t * 0.9 + 0.08)))
    y = t
    z = t * t * 0.35
    verts.append((-w, y, z))
    verts.append((w, y, z))
for i in range(rows - 1):
    a = i * 2
    faces.append((a, a + 1, a + 3, a + 2))

mesh = bpy.data.meshes.new("GrassBlade")
mesh.from_pydata(verts, [], faces)
mesh.update()

obj = bpy.data.objects.new("GrassBlade", mesh)
bpy.context.collection.objects.link(obj)

mat = bpy.data.materials.new("GrassBladeMat")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.22, 0.42, 0.18, 1.0)
bsdf.inputs["Roughness"].default_value = 0.9
obj.data.materials.append(mat)

out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "_out"))
os.makedirs(out_dir, exist_ok=True)
out = os.path.join(out_dir, "grass_blade_test.glb")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=False)
size = os.path.getsize(out)
print(f"SMOKE_OK verts={len(mesh.vertices)} faces={len(mesh.polygons)} glb={out} bytes={size}")
