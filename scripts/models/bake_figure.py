"""Run with Blender in background mode on one of the editable figure files.
The source on disk keeps its separate parts, collections and modifiers.
"""

import math
from pathlib import Path

import bpy as b
from mathutils import Vector


def bake():
    output = Path(__file__).resolve().parent / "raw"
    output.mkdir(exist_ok=True)
    slug = Path(b.data.filepath).stem
    root = next(obj for obj in b.context.scene.objects if obj.type == "EMPTY" and obj.children)
    label = root.name
    b.ops.object.select_all(action="DESELECT")
    parts = list(root.children)
    for part in parts:
        part.select_set(True)
    b.context.view_layer.objects.active = next(p for p in parts if p.type == "MESH")
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    model = b.context.object
    b.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    b.ops.object.transform_apply(location=True, rotation=True, scale=True)
    model.name = label
    model.data.calc_loop_triangles()
    reduce = model.modifiers.new("Web mesh", "DECIMATE")
    reduce.ratio = min(1, 86000 / len(model.data.loop_triangles))
    b.ops.object.modifier_apply(modifier=reduce.name)

    # Bake broad occlusion into the cast, including cloth turnbacks and the mask inside the hood.
    import bmesh
    from mathutils.bvhtree import BVHTree

    d = model.data
    bm = bmesh.new()
    bm.from_mesh(d)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.000015)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(d)
    bm.free()
    d.update()
    tree = BVHTree.FromPolygons([v.co for v in d.vertices], [f.vertices[:] for f in d.polygons])
    attr = d.color_attributes.new(name="Wash", type="BYTE_COLOR", domain="POINT")
    d.color_attributes.active_color = attr
    N = 20
    dirs = []
    for i in range(N):
        z = (i + 0.5) / N
        r = math.sqrt(1 - z * z)
        dirs.append(Vector((r * math.cos(i * 2.39996), r * math.sin(i * 2.39996), z)))
    for i, v in enumerate(d.vertices):
        p = v.co
        n = v.normal
        origin = p + n * 0.0008
        rot = n.to_track_quat("Z", "Y")
        occluded = 0
        for vec in dirs:
            h = tree.ray_cast(origin, rot @ vec, 0.205)[3]
            if h is not None:
                occluded += (1 - h / 0.205) ** 0.66
        ao = 0.108 + 0.892 * max(0, 1 - occluded / N) ** 2.44
        attr.data[i].color = (ao, ao**1.09, ao**1.13, 1)
    b.ops.export_scene.gltf(
        filepath=str(output / (slug + ".glb")),
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
    )


if __name__ == "__main__":
    bake()
