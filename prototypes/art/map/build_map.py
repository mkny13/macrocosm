"""Prototype map terrain: one top-down relief render of the Levant, shaped around the game's places.

Coordinates are the game's map space (PLACE_COORDS, 1000 x 620). One Blender unit = 10 map px.
Run: python build_map.py [--fast]   ->  out/terrain.png (2000 x 1240)
"""

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh
import math
import os
import random
import sys

from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
FAST = '--fast' in sys.argv
MW, MH = 1000, 620
_RIVER_KEYS = [(625, 205), (606, 255), (582, 320), (574, 390), (560, 455), (552, 480)]


def _meander(keys, steps=12):
    pts = []
    for (ax, ay), (bx, by) in zip(keys, keys[1:]):
        for k in range(steps):
            t = k / steps
            x, y = ax + (bx - ax) * t, ay + (by - ay) * t
            pts.append((x + math.sin(y * 0.11) * 6 + math.sin(y * 0.031) * 5, y))
    pts.append(keys[-1])
    return pts


RIVER = _meander(_RIVER_KEYS)
LAKE = (620, 175, 42, 30)
SALT = (552, 500, 70, 40)


def seg_dist(px, py, pts):
    best = 1e9
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
        best = min(best, math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
    return best


def n2(u, v, f, z=0.0):
    return noise.noise(Vector((u * f, v * f, z)))


def height(u, v):
    """Height in Blender units at map pixel (u, v). Sea level is 0."""
    coast = 120 + n2(0, v, 0.012, 1) * 40 + n2(0, v, 0.05, 2) * 10
    if u < coast:
        return -1.0 - (coast - u) * 0.01
    h = min(1.0, (u - coast) / 90) * 0.4  # coastal plain rising
    hills = math.exp(-((u - 390) / 150) ** 2) * 3.2  # central highlands
    hills *= 0.75 + n2(u, v, 0.008, 3) * 0.6
    h += hills + abs(n2(u, v, 0.03, 4)) * 1.2 * (hills / 3.2) + n2(u, v, 0.08, 5) * 0.12
    rift = math.exp(-((u - (600 - (v - 300) * 0.08)) / 55) ** 2)
    h -= rift * 2.6
    east = max(0.0, (u - 640) / 120)
    h += min(1.0, east) * 1.5 + n2(u, v, 0.02, 6) * 0.25 * min(1.0, east)
    gorge = math.exp(-(((u - 360) / 14) ** 2 + ((v - 500) / 60) ** 2))
    h -= gorge * 1.8
    floor = 0.3 + n2(u, v, 0.04, 8) * 0.2
    h = (h + floor + math.sqrt((h - floor) ** 2 + 0.04)) / 2 * 1.8  # smooth max: no flat clamp  # dry land stays above the water plane; exaggerate relief for shading
    river = seg_dist(u, v, RIVER)
    h -= max(0.0, 1 - river / 9) ** 0.6 * 0.8
    lake = ((u - LAKE[0]) / LAKE[2]) ** 2 + ((v - LAKE[1]) / LAKE[3]) ** 2 + n2(u, v, 0.05, 12) * 0.5
    h -= max(0.0, 1.0 - lake) ** 0.5 * 2.0
    return h


def land_color(u, v, h, slope):
    """Vertex colour by region: sand, green coast/valleys, forested hills, dry steppe, dark basalt."""
    dry = min(1.0, max(0.0, (u - 640) / 120))
    coast = 120 + n2(0, v, 0.012, 1) * 40 + n2(0, v, 0.05, 2) * 10
    sand = max(0.0, 1 - (u - coast) / 22)
    wet = max(0.0, 1 - seg_dist(u, v, RIVER) / 30) + max(0.0, 1 - math.hypot((u - LAKE[0]) / 1.6, v - LAKE[1]) / 70)
    rift = math.exp(-((u - (600 - (v - 300) * 0.08)) / 55) ** 2)
    base = (0.36, 0.45, 0.20)
    steppe = (0.62, 0.55, 0.33)
    c = [base[i] * (1 - dry) + steppe[i] * dry for i in range(3)]
    c = [c[i] * (1 - rift * 0.6) + (0.66, 0.58, 0.40)[i] * rift * 0.6 for i in range(3)]
    k = min(1.0, wet)
    c = [c[i] * (1 - k) + (0.22, 0.38, 0.12)[i] * k for i in range(3)]
    salt = ((u - SALT[0]) / SALT[2]) ** 2 + ((v - SALT[1]) / SALT[3]) ** 2
    if salt < 1:
        k = (1 - salt) ** 0.6
        c = [c[i] * (1 - k) + (0.86, 0.83, 0.76)[i] * k for i in range(3)]
    bas = ((u - 745) / 70) ** 2 + ((v - 120) / 50) ** 2
    if bas < 1:
        k = (1 - bas) ** 0.5
        c = [c[i] * (1 - k) + (0.22, 0.21, 0.2)[i] * k for i in range(3)]
    c = [c[i] * (1 - sand) + (0.80, 0.72, 0.52)[i] * sand for i in range(3)]
    rock = min(1.0, slope * 1.6)
    c = [c[i] * (1 - rock * 0.5) + (0.55, 0.50, 0.44)[i] * rock * 0.5 for i in range(3)]
    jitter = n2(u, v, 0.05, 9) * 0.06
    return [max(0.0, min(1.0, x + jitter)) for x in c]


def forest_density(u, v, h):
    if h < 1.2:
        return 0.0
    ridge = max(0.0, n2(u, v, 0.015, 11) + 0.25)
    near_oak = math.exp(-(((u - 310) / 110) ** 2 + ((v - 170) / 90) ** 2))
    near_cedar = math.exp(-(((u - 480) / 90) ** 2 + ((v - 80) / 60) ** 2))
    dry = max(0.0, (u - 640) / 80)
    return max(0.0, min(1.0, ridge * 0.9 + near_oak * 0.8 + near_cedar * 0.9 - dry))


def main():
    rng = random.Random(21)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 16 if FAST else 64
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.66, 0.75, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.45
    sun_d = bpy.data.lights.new('sun', 'SUN')
    sun_d.energy = 3.2
    sun_d.angle = math.radians(3)
    sun = bpy.data.objects.new('sun', sun_d)
    sun.rotation_euler = (math.radians(55), 0, math.radians(-135))  # light from the north-west
    sc.collection.objects.link(sun)

    res_u, res_v = (250, 155) if FAST else (400, 248)
    mesh = bpy.data.meshes.new('land')
    bm = bmesh.new()
    grid = []
    hs = {}
    for j in range(res_v + 1):
        row = []
        for i in range(res_u + 1):
            u, v = MW * i / res_u, MH * j / res_v
            h = height(u, v)
            hs[(i, j)] = h
            row.append(bm.verts.new((u / 10, -v / 10, h)))
        grid.append(row)
    for j in range(res_v):
        for i in range(res_u):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(mesh)
    bm.free()
    col = mesh.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for k, vtx in enumerate(mesh.vertices):
        i, j = k % (res_u + 1), k // (res_u + 1)
        u, v = MW * i / res_u, MH * j / res_v
        h = hs[(i, j)]
        hx = hs.get((min(i + 1, res_u), j), h) - h
        hy = hs.get((i, min(j + 1, res_v)), h) - h
        slope = math.hypot(hx, hy) * 2.5
        c = land_color(u, v, h, slope)
        col.data[k].color = (*c, 1)
    land = bpy.data.objects.new('land', mesh)
    sc.collection.objects.link(land)
    for p in mesh.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('land')
    m.use_nodes = True
    nt = m.node_tree
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'col'
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.95
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = 3
    tex.inputs['Detail'].default_value = 12
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.25
    nt.links.new(tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    land.data.materials.append(m)

    # Sea and inland water share one level plane at 0 (lake and river bed sit below it).
    bpy.ops.mesh.primitive_plane_add(size=1, location=(MW / 20, -MH / 20, -0.05))
    water = bpy.context.view_layer.objects.active
    water.scale = (MW / 10 + 4, MH / 10 + 4, 1)
    wm = bpy.data.materials.new('water')
    wm.use_nodes = True
    wb = wm.node_tree.nodes['Principled BSDF']
    wb.inputs['Base Color'].default_value = (0.12, 0.27, 0.34, 1)
    wb.inputs['Roughness'].default_value = 0.15
    water.data.materials.append(wm)

    # Forests: small instanced trees where forest_density says so.
    leaf = bpy.data.materials.new('leaf')
    leaf.use_nodes = True
    leaf.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.10, 0.20, 0.06, 1)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.35, location=(0, 0, -50))
    proto = bpy.context.view_layer.objects.active
    proto.data.materials.append(leaf)
    count = 0
    for _ in range(26000 if not FAST else 12000):
        u, v = rng.uniform(0, MW), rng.uniform(0, MH)
        h = height(u, v)
        if rng.random() > forest_density(u, v, h):
            continue
        o = bpy.data.objects.new('t', proto.data)
        sc.collection.objects.link(o)
        s = rng.uniform(0.7, 1.3)
        o.scale = (s, s, s * 1.2)
        o.location = (u / 10, -v / 10, h + 0.25)
        count += 1
    print('trees', count)

    cam_d = bpy.data.cameras.new('cam')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = MW / 10
    cam = bpy.data.objects.new('cam', cam_d)
    cam.location = (MW / 20, -MH / 20, 60)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 2000, 1240
    sc.render.filepath = os.path.join(OUT, 'terrain.png')
    bpy.ops.render.render(write_still=True)
    print('done')


main()
