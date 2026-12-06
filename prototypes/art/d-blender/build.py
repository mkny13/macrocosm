"""Prototype D: pre-rendered 3D sprites, the way Civ3 made its art.

Models a Natufian-era camp procedurally (no hand-made assets), renders each object as a transparent
isometric sprite with its own shadow, renders the terrain as one background, and writes a manifest
(sprite anchors + the world-to-screen projection) so the browser can place sprites anywhere.

Run headless with the `bpy` wheel:  python build.py [--fast] [--season spring|autumn|winter]
Outputs go to ./out/. Deterministic: every random choice comes from a seeded Random.
"""

import json
import math
import os
import random
import sys

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
FAST = '--fast' in sys.argv
SEASON = sys.argv[sys.argv.index('--season') + 1] if '--season' in sys.argv else 'spring'
OUT = os.path.join(HERE, 'out', SEASON)
os.makedirs(OUT, exist_ok=True)

PPM = 56  # pixels per metre in the 2x render (20 px/m on a 1000-px-wide scene)
SCENE_W, SCENE_H = 2000, 1240
SPRITE_PX = 512
CAM_ROT = (math.radians(60), 0.0, math.radians(45))  # classic 2:1-ish isometric

SEASONS = {
    'spring': {'grass': (0.20, 0.33, 0.09), 'grass2': (0.34, 0.40, 0.12), 'leaf': (0.10, 0.22, 0.05),
               'leaf2': (0.20, 0.32, 0.07), 'sun': (1.0, 0.95, 0.85)},
    'autumn': {'grass': (0.42, 0.33, 0.12), 'grass2': (0.55, 0.42, 0.16), 'leaf': (0.45, 0.20, 0.04),
               'leaf2': (0.62, 0.38, 0.08), 'sun': (1.0, 0.85, 0.65)},
    'winter': {'grass': (0.55, 0.56, 0.52), 'grass2': (0.75, 0.76, 0.74), 'leaf': (0.16, 0.20, 0.14),
               'leaf2': (0.26, 0.28, 0.22), 'sun': (0.85, 0.90, 1.0)},
}
PAL = SEASONS[SEASON]


# ---------------------------------------------------------------- scene setup

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24 if FAST else 96
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    world = bpy.data.worlds.new('world')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.55, 0.62, 0.75, 1)
    bg.inputs[1].default_value = 1.1
    sun_data = bpy.data.lights.new('sun', 'SUN')
    sun_data.energy = 4.2
    sun_data.angle = math.radians(4)
    sun_data.color = PAL['sun']
    sun = bpy.data.objects.new('sun', sun_data)
    sun.rotation_euler = (0.0, math.radians(-38), math.radians(-28))  # from screen upper-left
    sc.collection.objects.link(sun)
    return sc


def camera(sc, width_px, height_px, target):
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(width_px, height_px) / PPM
    cam_data.clip_end = 500
    cam = bpy.data.objects.new('cam', cam_data)
    cam.rotation_euler = CAM_ROT
    direction = Vector((0, 0, -1))
    direction.rotate(cam.rotation_euler)
    cam.location = Vector(target) - direction * 100
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = width_px
    sc.render.resolution_y = height_px
    return cam


def mat(name, color, rough=0.8, noise_scale=0.0, noise_mix=0.0, color2=None, bump=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    if noise_scale:
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = noise_scale
        tex.inputs['Detail'].default_value = 8
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].color = (*(color2 or color), 1)
        ramp.color_ramp.elements[0].position = 0.5 - noise_mix
        ramp.color_ramp.elements[1].position = 0.5 + noise_mix
        nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
        if bump:
            b = nt.nodes.new('ShaderNodeBump')
            b.inputs['Strength'].default_value = bump
            nt.links.new(tex.outputs['Fac'], b.inputs['Height'])
            nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    return m


def assign(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return obj


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def displace(obj, strength, scale, seed=0):
    tex = bpy.data.textures.new(f'disp{seed}{obj.name}', 'CLOUDS')
    tex.noise_scale = scale
    tex.noise_depth = 2
    mod = obj.modifiers.new('disp', 'DISPLACE')
    mod.texture = tex
    mod.strength = strength
    mod.texture_coords = 'GLOBAL' if seed == 0 else 'OBJECT'
    if seed:
        empty = bpy.data.objects.new(f'tc{seed}', None)
        empty.location = (seed * 3.1, seed * 1.7, seed * 0.9)
        bpy.context.scene.collection.objects.link(empty)
        mod.texture_coords_object = empty
    return mod


def active():
    return bpy.context.view_layer.objects.active


def shadow_catcher(size=12):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    p = active()
    p.is_shadow_catcher = True
    return p


# ---------------------------------------------------------------- models

def model_hut(rng, roof_mat, stone_mat, dark_mat):
    """Round brush hut on a low stone footing (Natufian houses were round and partly sunken)."""
    r = rng.uniform(1.7, 2.1)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=14, radius=r, location=(0, 0, 0.25))
    dome = active()
    dome.scale = (1, rng.uniform(0.9, 1.0), rng.uniform(0.72, 0.85))
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.05], context='VERTS')
    bm.to_mesh(dome.data)
    bm.free()
    displace(dome, 0.12, 0.25, seed=rng.randint(1, 99))
    assign(dome, roof_mat)
    shade_smooth(dome)
    # Thatch tufts: short sticks poking out of the crown.
    for i in range(10):
        a = rng.uniform(0, math.tau)
        bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.025, depth=0.6,
                                            location=(math.cos(a) * 0.25, math.sin(a) * 0.25, r * 0.8 + 0.3))
        s = active()
        s.rotation_euler = (rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), 0)
        assign(s, roof_mat)
    # Stone footing ring.
    for i in range(22):
        a = i / 22 * math.tau
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.16, 0.24),
                                              location=(math.cos(a) * (r + 0.05), math.sin(a) * (r + 0.05), 0.08))
        st = active()
        st.scale = (1, 1, 0.6)
        assign(st, stone_mat)
    # Doorway facing the viewer (camera looks from -x,-y toward +x,+y).
    door_a = math.radians(315)  # toward the camera (+x, -y)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.45, depth=0.3,
                                        location=(math.cos(door_a) * (r - 0.05), math.sin(door_a) * (r - 0.05), 0.45))
    d = active()
    d.rotation_euler = (math.radians(90), 0, door_a + math.radians(90))
    d.scale = (1, 1.5, 1)
    assign(d, dark_mat)


def model_person(rng, tunic, skin, hair, pose='stand'):
    h = rng.uniform(1.55, 1.75)
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.26, radius2=0.14, depth=h * 0.55,
                                    location=(0, 0, h * 0.42))
    body = assign(active(), tunic)
    shade_smooth(body)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.055, depth=h * 0.3,
                                            location=(0.0, side * 0.09, h * 0.14))
        assign(active(), skin)
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.05, depth=h * 0.33,
                                            location=(0.0, side * 0.2, h * 0.53))
        arm = assign(active(), skin)
        arm.rotation_euler = (side * (0.15 if pose == 'stand' else -0.9), 0, 0)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.13, location=(0, 0, h * 0.8))
    shade_smooth(assign(active(), skin))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.14, location=(0.02, 0, h * 0.83))
    hcap = assign(active(), hair)
    hcap.scale = (1, 1, 0.8)
    if pose == 'spear':
        bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.02, depth=2.2, location=(0, 0.25, h * 0.55))
        sp = assign(active(), mat('shaft', (0.35, 0.22, 0.1)))
        sp.rotation_euler = (0.12, 0, 0)
    if pose == 'carry':
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.2, depth=0.22, location=(0, 0, h * 0.97))
        assign(active(), mat('carrybasket', (0.55, 0.40, 0.2), noise_scale=40, noise_mix=0.2,
                             color2=(0.4, 0.28, 0.12)))


def model_tree(rng, leaf, leaf2, bark):
    h = rng.uniform(1.8, 2.5)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.22, radius2=0.1, depth=h, location=(0, 0, h / 2))
    trunk = assign(active(), bark)
    trunk.rotation_euler = (rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0)
    m = mat(f'leaf{rng.random()}', leaf, noise_scale=9, noise_mix=0.3, color2=leaf2, bump=0.9)
    for i in range(3):
        a = rng.uniform(0, math.tau)
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.07, depth=1.4,
                                            location=(math.cos(a) * 0.4, math.sin(a) * 0.4, h * 0.8))
        br = assign(active(), bark)
        br.rotation_euler = (math.sin(a) * -0.8, math.cos(a) * 0.8, 0)
    for i in range(rng.randint(11, 15)):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(0.0, 1.4)
        rad = rng.uniform(0.4, 0.75)
        z = h + rng.uniform(-0.3, 0.9) - d * 0.25
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=rad,
                                              location=(math.cos(a) * d, math.sin(a) * d, z))
        c = assign(active(), m)
        c.scale = (1, 1, 0.7)
        displace(c, 0.3, 0.2, seed=rng.randint(1, 999))
        shade_smooth(c)


def model_rock(rng, stone):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=rng.uniform(0.4, 0.8), location=(0, 0, 0.1))
    r = assign(active(), stone)
    r.scale = (1, rng.uniform(0.7, 1), rng.uniform(0.45, 0.7))
    displace(r, 0.25, 0.5, seed=rng.randint(1, 999))
    shade_smooth(r)


def model_baskets(rng, full):
    weave = mat('weave', (0.58, 0.43, 0.22), noise_scale=60, noise_mix=0.25, color2=(0.38, 0.26, 0.12), bump=0.8)
    grain = mat('grain', (0.80, 0.66, 0.34), noise_scale=80, noise_mix=0.2, color2=(0.62, 0.48, 0.2), bump=1)
    for i, (x, y) in enumerate([(0, 0), (0.6, 0.15), (0.25, 0.65), (-0.45, 0.45)]):
        hgt = rng.uniform(0.35, 0.5)
        bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=0.22, radius2=0.3, depth=hgt, location=(x, y, hgt / 2))
        shade_smooth(assign(active(), weave))
        if full and i < 3:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.27, location=(x, y, hgt - 0.02))
            g = assign(active(), grain)
            g.scale = (1, 1, 0.45)


def model_hearth(rng, stone):
    for i in range(11):
        a = i / 11 * math.tau
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.17, 0.24),
                                              location=(math.cos(a) * 0.75, math.sin(a) * 0.75, 0.08))
        s = assign(active(), stone)
        s.scale = (1, 1, 0.65)
    ash = mat('ash', (0.12, 0.10, 0.09), noise_scale=30, noise_mix=0.3, color2=(0.3, 0.28, 0.26))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.62, depth=0.04, location=(0, 0, 0.02))
    assign(active(), ash)
    log_m = mat('log', (0.25, 0.15, 0.08))
    for i in range(4):
        bpy.ops.mesh.primitive_cylinder_add(vertices=7, radius=0.06, depth=0.9, location=(0, 0, 0.18))
        lg = assign(active(), log_m)
        lg.rotation_euler = (math.radians(70), 0, i * math.pi / 4)
    flame = mat('flame', (1.0, 0.45, 0.08), emit=12)
    flame2 = mat('flame2', (1.0, 0.8, 0.3), emit=18)
    for i, (rad, d, m) in enumerate([(0.28, 0.8, flame), (0.18, 0.55, flame2), (0.14, 0.5, flame)]):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=rad, depth=d,
                                        location=(0.08 * (i - 1), 0.05 * (1 - i), 0.2 + d / 2))
        f = assign(active(), m)
        displace(f, 0.08, 0.15, seed=i + 7)
    light = bpy.data.lights.new('fire', 'POINT')
    light.energy = 25
    light.shadow_soft_size = 0.6
    light.color = (1.0, 0.55, 0.2)
    lo = bpy.data.objects.new('fire', light)
    lo.location = (0, 0, 0.8)
    bpy.context.scene.collection.objects.link(lo)


def model_reeds(rng):
    m = mat('reed', (0.42, 0.5, 0.18), noise_scale=8, noise_mix=0.3, color2=(0.62, 0.6, 0.3))
    for i in range(46):
        a = rng.uniform(0, math.tau)
        d = math.sqrt(rng.random()) * 1.0
        hgt = rng.uniform(1.0, 2.2)
        bpy.ops.mesh.primitive_cylinder_add(vertices=4, radius=0.018, depth=hgt,
                                            location=(math.cos(a) * d, math.sin(a) * d, hgt / 2))
        r = assign(active(), m)
        r.rotation_euler = (rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), 0)


def model_rack(rng):
    pole = mat('pole', (0.33, 0.21, 0.1))
    hide = mat('hide', (0.62, 0.44, 0.28), noise_scale=12, noise_mix=0.25, color2=(0.48, 0.3, 0.18), bump=0.5)
    for y in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.05, depth=1.8, location=(0, y, 0.9))
        assign(active(), pole)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.04, depth=2.2, location=(0, 0, 1.75))
    bar = assign(active(), pole)
    bar.rotation_euler = (math.radians(90), 0, 0)
    for y in (-0.5, 0.45):
        bpy.ops.mesh.primitive_plane_add(size=0.8, location=(0, y, 1.3))
        hd = assign(active(), hide)
        hd.rotation_euler = (0, math.radians(90), 0)
        hd.scale = (1.1, 0.9, 1)


def model_spears(rng):
    shaft = mat('shaft2', (0.36, 0.24, 0.12))
    tip = mat('flint', (0.3, 0.3, 0.32), rough=0.4)
    for i in range(5):
        a = i / 5 * math.tau
        bpy.ops.mesh.primitive_cylinder_add(vertices=5, radius=0.02, depth=2.4,
                                            location=(math.cos(a) * 0.3, math.sin(a) * 0.3, 1.15))
        s = assign(active(), shaft)
        s.rotation_euler = (-math.sin(a) * 0.25, math.cos(a) * 0.25, 0)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.05, depth=0.22,
                                        location=(math.cos(a) * 0.02, math.sin(a) * 0.02, 2.4))
        assign(active(), tip)


# ---------------------------------------------------------------- sprite rendering

def anchor_of(sc, cam):
    """Pixel position (in the sprite image) of the world origin, i.e. where the object stands."""
    v = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
    return [round(v.x * SPRITE_PX, 2), round((1 - v.y) * SPRITE_PX, 2)]


def render_sprite(name, build, target_z=1.2):
    sc = reset()
    shadow_catcher()
    build()
    cam = camera(sc, SPRITE_PX, SPRITE_PX, (0, 0, target_z))
    sc.render.filepath = os.path.join(OUT, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    return anchor_of(sc, cam)


# ---------------------------------------------------------------- terrain

RIVER = [(-40, -6), (-25, -4), (-14, -9), (-4, -13), (6, -10), (16, -14), (28, -20), (40, -22)]
SPRING = (-12.5, -1.0)


def dist_to_river(x, y):
    best = 1e9
    for (ax, ay), (bx, by) in zip(RIVER, RIVER[1:]):
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
        best = min(best, math.hypot(x - (ax + t * dx), y - (ay + t * dy)))
    return best


def terrain_height(x, y):
    h = 0.5 + noise.noise(Vector((x * 0.04, y * 0.04, 0.3))) * 0.5 + noise.noise(Vector((x * 0.15, y * 0.15, 2))) * 0.15
    d = dist_to_river(x, y)
    h -= max(0.0, 1 - d / 2.6) ** 0.7 * 1.6
    ds = math.hypot(x - SPRING[0], y - SPRING[1])
    h -= max(0.0, 1 - ds / 2.4) ** 0.7 * 1.4
    t = (x + y) - 24
    hill = math.log1p(math.exp(t * 0.3)) / 0.3 * 0.22  # soft ridge, no crease
    return h + hill


def render_terrain(rng):
    sc = reset()
    size, res = 110, 220
    mesh = bpy.data.meshes.new('ground')
    bm = bmesh.new()
    wear = []
    grid = []
    for j in range(res + 1):
        row = []
        for i in range(res + 1):
            x = -size / 2 + size * i / res
            y = -size / 2 + size * j / res
            row.append(bm.verts.new((x, y, terrain_height(x, y))))
        grid.append(row)
    for j in range(res):
        for i in range(res):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.attributes.new('wear', 'FLOAT', 'POINT')
    for k, v in enumerate(mesh.vertices):
        dc = math.hypot(v.co.x, v.co.y)
        path = min(abs(v.co.y - v.co.x * 0.2 + 1) if v.co.x < 0 else 9, 9)
        w = max(0, 1 - dc / 11) * 0.9 + max(0, 1 - path / 1.1) * 0.6
        w += noise.noise(Vector((v.co.x * 0.4, v.co.y * 0.4, 5))) * 0.25
        wear.append(max(0, min(1, w)))
    attr.data.foreach_set('value', wear)
    ground = bpy.data.objects.new('ground', mesh)
    sc.collection.objects.link(ground)
    for p in mesh.polygons:
        p.use_smooth = True

    m = bpy.data.materials.new('groundmat')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.95
    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 0.6
    n1.inputs['Detail'].default_value = 10
    grass = nt.nodes.new('ShaderNodeValToRGB')
    grass.color_ramp.elements[0].color = (*PAL['grass'], 1)
    grass.color_ramp.elements[1].color = (*PAL['grass2'], 1)
    grass.color_ramp.elements[0].position = 0.4
    grass.color_ramp.elements[1].position = 0.6
    nt.links.new(n1.outputs['Fac'], grass.inputs['Fac'])
    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 3.0
    n2.inputs['Detail'].default_value = 6
    dirt = nt.nodes.new('ShaderNodeValToRGB')
    dirt.color_ramp.elements[0].color = (0.34, 0.25, 0.15, 1)
    dirt.color_ramp.elements[1].color = (0.52, 0.41, 0.27, 1)
    nt.links.new(n2.outputs['Fac'], dirt.inputs['Fac'])
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'wear'
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(at.outputs['Fac'], mix.inputs['Factor'])
    nt.links.new(grass.outputs['Color'], mix.inputs[6])
    nt.links.new(dirt.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    n3 = nt.nodes.new('ShaderNodeTexNoise')
    n3.inputs['Scale'].default_value = 25
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.35
    nt.links.new(n3.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    ground.data.materials.append(m)

    # Water: one plane at river level, only visible where the ground dips below it.
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, -0.55))
    water = active()
    wm = mat('water', (0.10, 0.22, 0.26), rough=0.08)
    wm.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0.8
    assign(water, wm)

    # Scrub: low bushes and stones scattered outside the camp, inside the frame.
    bush_m = mat('bush', PAL['leaf'], noise_scale=4, noise_mix=0.3, color2=PAL['leaf2'], bump=0.5)
    pebble_m = mat('pebble', (0.55, 0.52, 0.46), noise_scale=10, noise_mix=0.2, color2=(0.42, 0.4, 0.36))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.35)
    bush_proto = active()
    assign(bush_proto, bush_m)
    bush_proto.location = (0, 0, -50)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.18)
    peb_proto = active()
    assign(peb_proto, pebble_m)
    peb_proto.location = (0, 0, -50)
    for i in range(900):
        x, y = rng.uniform(-45, 45), rng.uniform(-45, 45)
        if math.hypot(x, y) < 13 or dist_to_river(x, y) < 2.4:
            continue
        proto = bush_proto if rng.random() < 0.55 else peb_proto
        o = bpy.data.objects.new(f's{i}', proto.data)
        sc.collection.objects.link(o)
        s = rng.uniform(0.6, 1.6)
        o.scale = (s, s, s * 0.7)
        o.location = (x, y, terrain_height(x, y))

    # Grass tufts: thousands of tiny instanced cones give the ground texture at close range.
    tuft_m = mat('tuft', PAL['grass2'], noise_scale=3, noise_mix=0.35, color2=PAL['leaf2'])
    bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.14, depth=0.32)
    tuft = assign(active(), tuft_m)
    tuft.location = (0, 0, -50)
    for i in range(6000):
        x, y = rng.uniform(-30, 30), rng.uniform(-30, 30)
        if math.hypot(x, y) < 9 + rng.random() * 4 or dist_to_river(x, y) < 2.0:
            continue
        o = bpy.data.objects.new(f't{i}', tuft.data)
        sc.collection.objects.link(o)
        s = rng.uniform(0.6, 1.4)
        o.scale = (s, s, s * rng.uniform(0.8, 1.5))
        o.rotation_euler = (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0)
        o.location = (x, y, terrain_height(x, y))

    cam = camera(sc, SCENE_W, SCENE_H, (2, 2, 0))
    sc.render.film_transparent = False
    sc.render.filepath = os.path.join(OUT, 'terrain.png')
    bpy.ops.render.render(write_still=True)
    # Affine world->screen for the browser: screen = origin + x*ex + y*ey + z*ez (pixels, 2x render).
    def px(p):
        v = world_to_camera_view(sc, cam, Vector(p))
        return Vector((v.x * SCENE_W, (1 - v.y) * SCENE_H))
    o = px((0, 0, 0))
    proj = {'origin': list(o), 'ex': list(px((1, 0, 0)) - o), 'ey': list(px((0, 1, 0)) - o),
            'ez': list(px((0, 0, 1)) - o)}
    return proj


# ---------------------------------------------------------------- layout (what a game would compute)

def layout(rng):
    items = []
    huts = 7
    for i in range(huts):
        a = math.radians(215) + i / huts * math.tau * 0.88
        x, y = math.cos(a) * 8.5, math.sin(a) * 8.5
        items.append({'sprite': f'hut{i % 3}', 'x': x, 'y': y})
    items.append({'sprite': 'hearth', 'x': 0, 'y': 0})
    items.append({'sprite': 'baskets_full', 'x': 3.5, 'y': 4.5})
    items.append({'sprite': 'rack', 'x': -4.2, 'y': 4.8})
    items.append({'sprite': 'spears', 'x': 4.6, 'y': -3.0})
    items.append({'sprite': 'reeds', 'x': SPRING[0] - 1.0, 'y': SPRING[1] + 2.6})
    items.append({'sprite': 'reeds', 'x': SPRING[0] + 0.6, 'y': SPRING[1] - 2.7})
    for i in range(20):
        while True:
            x, y = rng.uniform(-24, 26), rng.uniform(-22, 26)
            if math.hypot(x, y) > 14 and dist_to_river(x, y) > 3.5 and math.hypot(x - SPRING[0], y - SPRING[1]) > 5:
                break
        items.append({'sprite': f'tree{i % 3}', 'x': x, 'y': y})
    for i in range(6):
        x, y = rng.uniform(-25, 25), rng.uniform(-25, 25)
        if math.hypot(x, y) > 12 and dist_to_river(x, y) > 2.5:
            items.append({'sprite': f'rock{i % 2}', 'x': x, 'y': y})
    people = [('person_spear', 2.0, -1.8), ('person0', -1.6, 1.4), ('person1', 1.2, 2.0),
              ('person_carry', 3.0, 3.2), ('person2', -2.6, -1.0), ('person0', -5.0, 3.5),
              ('person1', 5.5, -1.0), ('person_carry', -1.0, -5.2)]
    for s, x, y in people:
        items.append({'sprite': s, 'x': x, 'y': y, 'person': True})
    for it in items:
        it['z'] = terrain_height(it['x'], it['y'])
    return items


def main():
    rng = random.Random(12000)
    sprites = {}
    stone = lambda: mat('stone', (0.56, 0.53, 0.47), noise_scale=8, noise_mix=0.25, color2=(0.40, 0.38, 0.34), bump=0.6)
    roof = lambda: mat('roof', (0.55, 0.42, 0.22), noise_scale=30, noise_mix=0.3, color2=(0.36, 0.26, 0.13), bump=1.2)
    dark = lambda: mat('dark', (0.04, 0.03, 0.02))
    for i in range(3):
        sprites[f'hut{i}'] = render_sprite(f'hut{i}', lambda: model_hut(random.Random(i), roof(), stone(), dark()))
    sprites['hearth'] = render_sprite('hearth', lambda: model_hearth(random.Random(5), stone()), 0.5)
    sprites['baskets_full'] = render_sprite('baskets_full', lambda: model_baskets(random.Random(6), True), 0.4)
    sprites['baskets_empty'] = render_sprite('baskets_empty', lambda: model_baskets(random.Random(6), False), 0.4)
    sprites['rack'] = render_sprite('rack', lambda: model_rack(random.Random(7)), 1.0)
    sprites['spears'] = render_sprite('spears', lambda: model_spears(random.Random(8)), 1.2)
    sprites['reeds'] = render_sprite('reeds', lambda: model_reeds(random.Random(9)), 0.9)
    bark = lambda: mat('bark', (0.22, 0.15, 0.09), noise_scale=20, noise_mix=0.2, color2=(0.15, 0.1, 0.06), bump=0.8)
    for i in range(3):
        sprites[f'tree{i}'] = render_sprite(
            f'tree{i}', lambda: model_tree(random.Random(20 + i), PAL['leaf'], PAL['leaf2'], bark()), 2.2)
    for i in range(2):
        sprites[f'rock{i}'] = render_sprite(f'rock{i}', lambda: model_rock(random.Random(30 + i), stone()), 0.3)
    skin = lambda: mat('skin', (0.47, 0.30, 0.20), rough=0.6)
    hair = lambda: mat('hair', (0.06, 0.04, 0.03))
    tunics = [(0.55, 0.40, 0.26), (0.38, 0.28, 0.18), (0.62, 0.52, 0.36)]
    for i, t in enumerate(tunics):
        sprites[f'person{i}'] = render_sprite(
            f'person{i}', lambda: model_person(random.Random(40 + i), mat('tunic', t, noise_scale=20, noise_mix=0.2,
                                                                         color2=(t[0] * 0.8, t[1] * 0.8, t[2] * 0.8)),
                                               skin(), hair()), 0.9)
    sprites['person_spear'] = render_sprite(
        'person_spear', lambda: model_person(random.Random(50), mat('tunicS', tunics[1]), skin(), hair(), 'spear'), 0.9)
    sprites['person_carry'] = render_sprite(
        'person_carry', lambda: model_person(random.Random(51), mat('tunicC', tunics[2]), skin(), hair(), 'carry'), 0.9)
    proj = render_terrain(random.Random(77))
    manifest = {'season': SEASON, 'ppm': PPM, 'scene': [SCENE_W, SCENE_H], 'spritePx': SPRITE_PX,
                'projection': proj, 'anchors': sprites, 'items': layout(random.Random(3))}
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    print('done', OUT)


main()
