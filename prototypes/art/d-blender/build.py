"""Prototype D: pre-rendered 3D sprites, the way Civ3 made its art.

Models a Natufian-era camp procedurally, textures it with CC0 photo-scanned materials from Poly Haven,
renders each object as a transparent isometric sprite with its own shadow, renders the terrain as one
background, and writes a manifest (sprite anchors + the world-to-screen projection) so the browser can
place sprites anywhere.

Run headless with the `bpy` wheel:  python build.py [--fast] [--season spring|autumn|winter]
Outputs go to ./out/<season>/, downloaded textures to ./cache/. Deterministic: every random choice
comes from a seeded Random.
"""

import hashlib
import json
import math
import os
import random
import re
import sys
import threading
import time

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from polyhaven import fetch, fetch_model  # noqa: E402
import mh  # noqa: E402
from mh import make_person  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
FAST = '--fast' in sys.argv
SEASON = sys.argv[sys.argv.index('--season') + 1] if '--season' in sys.argv else 'spring'
OUT_ROOT = os.environ.get('MACROCOSM_ART_OUT') or os.path.join(HERE, 'out')
OUT = os.path.join(OUT_ROOT, SEASON)
os.makedirs(OUT, exist_ok=True)
WINTER = SEASON == 'winter'

PPM = 56  # pixels per metre in the 2x render (28 px/m on the 1000-px-wide scene)
SCENE_W, SCENE_H = 2000, 1240
SPRITE_PX = 512
CAM_ROT = (math.radians(60), 0.0, math.radians(45))  # classic 2:1-ish isometric

# Per-season look. Ground textures carry most of the colour; these tune light and foliage.
SEASONS = {
    'spring': {'ground': ('aerial_grass_rock', 7.0), 'patch': ('sparse_grass', 3.0), 'patch_mix': 0.5,
               'gtint': (0.82, 1.08, 0.62), 'fol': (0.5, 1.0, 1.0),
               'leaf': (0.10, 0.20, 0.05), 'leaf2': (0.22, 0.32, 0.08), 'bush': (0.12, 0.22, 0.06),
               'tuft': (0.20, 0.30, 0.08), 'sun': (1.0, 0.94, 0.84), 'sun_e': 4.0, 'sky': (0.55, 0.65, 0.80),
               'sky_e': 1.2, 'exposure': 0.0, 'flowers': True},
    'autumn': {'ground': ('aerial_grass_rock', 7.0), 'patch': ('dry_decay_leaves', 3.0), 'patch_mix': 0.5,
               'gtint': (1.12, 0.86, 0.58), 'fol': (0.36, 1.25, 0.95),
               'leaf': (0.32, 0.09, 0.02), 'leaf2': (0.48, 0.24, 0.03), 'bush': (0.22, 0.10, 0.03),
               'tuft': (0.40, 0.32, 0.14), 'sun': (1.0, 0.82, 0.62), 'sun_e': 3.6, 'sky': (0.62, 0.62, 0.66),
               'sky_e': 1.1, 'exposure': 0.0, 'flowers': False},
    'winter': {'ground': ('snow_02', 3.0), 'patch': ('snow_field_aerial', 7.0), 'patch_mix': 0.35,
               'fol': (0.5, 0.4, 0.45),
               'leaf': (0.07, 0.13, 0.07), 'leaf2': (0.14, 0.20, 0.12), 'bush': (0.10, 0.15, 0.10),
               'tuft': (0.45, 0.45, 0.40), 'sun': (0.86, 0.91, 1.0), 'sun_e': 3.2, 'sky': (0.62, 0.70, 0.82),
               'sky_e': 1.0, 'exposure': -0.55, 'flowers': False},
}
PAL = SEASONS[SEASON]


# ---------------------------------------------------------------- scene setup

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24 if FAST else 128
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Base Contrast'
    sc.view_settings.exposure = PAL['exposure']
    world = bpy.data.worlds.new('world')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (*PAL['sky'], 1)
    bg.inputs[1].default_value = PAL['sky_e']
    sun_data = bpy.data.lights.new('sun', 'SUN')
    sun_data.energy = PAL['sun_e']
    sun_data.angle = math.radians(9)  # a wide sun gives soft-edged shadows
    sun_data.color = PAL['sun']
    sun = bpy.data.objects.new('sun', sun_data)
    sun.rotation_euler = (0.0, math.radians(-40), math.radians(-28))  # from screen upper-left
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


# ---------------------------------------------------------------- materials

def _node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def _mix(nt, fac, a, b, blend='MIX'):
    """Colour mix node: returns its output socket. fac may be a socket or a float."""
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    m.blend_type = blend
    if isinstance(fac, float):
        m.inputs['Factor'].default_value = fac
    else:
        nt.links.new(fac, m.inputs['Factor'])
    for idx, s in ((6, a), (7, b)):
        if isinstance(s, tuple):
            m.inputs[idx].default_value = (*s, 1) if len(s) == 3 else s
        else:
            nt.links.new(s, m.inputs[idx])
    return m.outputs[2]


def tex_layer(nt, asset, size_m, coord, tint=(1, 1, 1), sat=1.0, val=1.0, offset=(0, 0, 0)):
    """Box-projected Poly Haven texture: returns sockets {'color', 'nor', 'rough'}."""
    paths = fetch(asset)
    mapping = _node(nt, 'ShaderNodeMapping', Scale=(1 / size_m,) * 3, Location=offset)
    nt.links.new(coord, mapping.inputs['Vector'])
    out = {}
    for key, path in paths.items():
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(path, check_existing=True)
        if key != 'diff':
            t.image.colorspace_settings.name = 'Non-Color'
        t.projection = 'BOX'
        t.projection_blend = 0.3
        nt.links.new(mapping.outputs['Vector'], t.inputs['Vector'])
        out[key] = t.outputs['Color']
    hs = _node(nt, 'ShaderNodeHueSaturation', Saturation=sat, Value=val)
    nt.links.new(out['diff'], hs.inputs['Color'])
    out['color'] = _mix(nt, 1.0, hs.outputs['Color'], tint, 'MULTIPLY')
    return out


def snow_factor(nt, lo=0.45, hi=0.8):
    """1 on upward-facing surfaces, 0 on walls: where snow settles."""
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Normal'], sep.inputs['Vector'])
    mr = _node(nt, 'ShaderNodeMapRange', **{'From Min': lo, 'From Max': hi})
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    return mr.outputs['Result']


def tex_mat(name, asset, size_m, tint=(1, 1, 1), sat=1.0, val=1.0, nor=1.0, rough=None, snow=False,
            offset=(0, 0, 0), vary=0.0):
    """A full material from one texture. snow: in winter, snow settles on its upward faces.
    vary: per-object brightness variation so instances of one sprite are not identical."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    lay = tex_layer(nt, asset, size_m, coord, tint, sat, val, offset)
    color, nmap, rmap = lay['color'], lay['nor'], lay['rough']
    if vary:
        info = nt.nodes.new('ShaderNodeObjectInfo')
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = (1 - vary, 1 - vary, 1 - vary, 1)
        ramp.color_ramp.elements[1].color = (1 + vary * 0.5,) * 3 + (1,)
        nt.links.new(info.outputs['Random'], ramp.inputs['Fac'])
        color = _mix(nt, 1.0, color, ramp.outputs['Color'], 'MULTIPLY')
    if snow and WINTER:
        sn = tex_layer(nt, 'snow_02', 2.0, coord)
        f = snow_factor(nt)
        color = _mix(nt, f, color, sn['color'])
        nmap = _mix(nt, f, nmap, sn['nor'])
        rmap = _mix(nt, f, rmap, sn['rough'])
    nt.links.new(color, bsdf.inputs['Base Color'])
    if rough is None:
        nt.links.new(rmap, bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Roughness'].default_value = rough
    nm = _node(nt, 'ShaderNodeNormalMap', Strength=nor)
    nt.links.new(nmap, nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def mat(name, color, rough=0.8, noise_scale=0.0, noise_mix=0.0, color2=None, bump=0.0, emit=0.0, snow=False,
        vary=0.0):
    """Procedural material (foliage, flames, water, skin)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    col = (*color, 1)
    out = None
    if noise_scale:
        tex = _node(nt, 'ShaderNodeTexNoise', Scale=noise_scale, Detail=8.0)
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = col
        ramp.color_ramp.elements[1].color = (*(color2 or color), 1)
        ramp.color_ramp.elements[0].position = 0.5 - noise_mix
        ramp.color_ramp.elements[1].position = 0.5 + noise_mix
        nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
        out = ramp.outputs['Color']
        if bump:
            b = _node(nt, 'ShaderNodeBump', Strength=bump)
            nt.links.new(tex.outputs['Fac'], b.inputs['Height'])
            nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    if vary:
        info = nt.nodes.new('ShaderNodeObjectInfo')
        ramp2 = nt.nodes.new('ShaderNodeValToRGB')
        ramp2.color_ramp.elements[0].color = (1 - vary, 1 - vary, 1 - vary, 1)
        ramp2.color_ramp.elements[1].color = (1 + vary * 0.5,) * 3 + (1,)
        nt.links.new(info.outputs['Random'], ramp2.inputs['Fac'])
        out = _mix(nt, 1.0, out if out is not None else color, ramp2.outputs['Color'], 'MULTIPLY')
    if snow and WINTER:
        out = _mix(nt, snow_factor(nt, 0.55, 0.9), out if out is not None else color, (0.92, 0.94, 0.97))
    if out is not None:
        nt.links.new(out, bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = col
    if emit:
        bsdf.inputs['Emission Color'].default_value = col
        bsdf.inputs['Emission Strength'].default_value = emit
    return m


def assign(obj, m):
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return obj


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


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


def shadow_catcher(size=14):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    p = active()
    p.is_shadow_catcher = True
    return p


def cyl(r, depth, loc, rot=(0, 0, 0), m=None, verts=8):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = active()
    if m:
        assign(o, m)
    return o


def stick(a, b, r, m, verts=7):
    """A cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    o = cyl(r, d.length, (a + b) / 2, m=m, verts=verts)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return o


def ball(r, loc, m, scale=(1, 1, 1), sub=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc)
    o = assign(active(), m)
    o.scale = scale
    return shade_smooth(o)


# ---------------------------------------------------------------- shared materials (built per sprite)

# ---------------------------------------------------------------- CC0 models from Poly Haven

WOODY = ('bark', 'trunk', 'branch', 'wood', 'stem', 'twig')


def season_model_materials(objs, foliage=True):
    """Recolour a Poly Haven model for the season: hue-shift the leaves (Hue/Sat/Value from PAL['fol'])
    and, in winter, settle snow on upward-facing surfaces. Each material is changed once."""
    done = set()
    for o in objs:
        for m in (o.data.materials if o.type == 'MESH' else []):
            if m is None or m.name in done or m.node_tree is None:
                continue
            done.add(m.name)
            nt = m.node_tree
            leafy = foliage and not any(w in m.name.lower() for w in WOODY)
            for link in list(nt.links):
                if link.to_socket.name not in ('Base Color', 'Diffuse') or link.from_node.type != 'TEX_IMAGE':
                    continue
                src, dst = link.from_socket, link.to_socket
                out = src
                if leafy:
                    h, sat, val = PAL['fol']
                    hs = _node(nt, 'ShaderNodeHueSaturation', Hue=h, Saturation=sat, Value=val)
                    nt.links.new(out, hs.inputs['Color'])
                    out = hs.outputs['Color']
                if WINTER:
                    out = _mix(nt, snow_factor(nt, 0.35, 0.75), out, (0.86, 0.89, 0.94, 1))
                if out is not src:
                    nt.links.new(out, dst)


def ph_model(asset, names, loc=(0, 0, 0), rot=0.0, scale=1.0, foliage=True, link=True):
    """Append objects from a Poly Haven CC0 model, placed, scaled and seasoned. Returns the objects."""
    path = fetch_model(asset)
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in names]
    objs = [o for o in dst.objects if o is not None]
    for o in objs:
        if link:
            bpy.context.scene.collection.objects.link(o)
        o.location = Vector(loc)
        o.rotation_euler = (0, 0, rot)
        o.scale = (scale, scale, scale)
    season_model_materials(objs, foliage)
    return objs


def M():
    """Materials used across models. Rebuilt after each scene reset."""
    return {
        'stone': tex_mat('stone', 'rock_boulder_dry', 1.2, tint=(0.72, 0.68, 0.62), snow=True, vary=0.2),
        'thatch': tex_mat('thatch', 'reed_roof_04', 6.0, tint=(0.95, 0.88, 0.75), sat=0.85, nor=1.3, snow=True,
                          offset=(0.5, 0.5, -0.45), vary=0.1),
        'bark': tex_mat('bark', 'jolcham_oak_bark_01', 1.0, tint=(0.8, 0.72, 0.62), sat=0.6, snow=True),
        'wood': tex_mat('wood', 'jolcham_oak_bark_01', 0.6, tint=(0.75, 0.62, 0.48), sat=0.5),
        'hide': tex_mat('hide', 'brown_leather', 0.8, tint=(1.25, 1.1, 0.95), val=1.1, rough=0.75, vary=0.2),
        'hide_dark': tex_mat('hide_dark', 'brown_leather', 0.8, tint=(0.85, 0.75, 0.65), rough=0.75),
        'weave': tex_mat('weave', 'reed_roof_04', 0.6, tint=(1.0, 0.85, 0.62), sat=0.8, nor=1.5),
        'skin': mat('skin', (0.42, 0.26, 0.17), rough=0.55, vary=0.25),
        'hair': mat('hair', (0.05, 0.035, 0.025), rough=0.6),
        'dark': mat('dark', (0.02, 0.015, 0.01), rough=1.0),
        'grain': mat('grain', (0.78, 0.62, 0.32), noise_scale=90, noise_mix=0.25, color2=(0.6, 0.45, 0.2), bump=1.2),
        'flint': mat('flint', (0.25, 0.25, 0.27), rough=0.35),
        # council dress (dress_role)
        'pelt': mat('pelt', (0.62, 0.4, 0.15), rough=0.9, noise_scale=28, noise_mix=0.03, color2=(0.07, 0.045, 0.03)),
        'ochre': mat('ochre', (0.6, 0.12, 0.04), rough=0.7),
        'feather': mat('feather', (0.07, 0.05, 0.035), rough=0.6),
        'shell': mat('shell', (0.9, 0.86, 0.78), rough=0.35),
        'robe': tex_mat('robe', 'brown_leather', 0.8, tint=(1.7, 0.6, 0.38), sat=1.25, val=1.05, rough=0.8),  # ochre-dyed
    }


# ---------------------------------------------------------------- models

def model_hut(rng, mm, rot=0.0, decay=0.0):
    """Round brush-and-reed hut on a low stone wall. Natufian houses were round and partly sunken.
    rot turns it (the door is at 315 degrees before turning); decay 0..1 thins the thatch to show the frame."""
    before = set(bpy.context.scene.objects)
    r = rng.uniform(1.6, 2.25)
    # Low wall of stacked fieldstones, two courses.
    protos = [ph_model('rock_07', ['rock_07_LOD2'], (0, 0, -50), link=False, foliage=False)[0],
              ph_model('stone_01', ['stone_01_LOD2'], (0, 0, -50), link=False, foliage=False)[0]]
    for course, z in enumerate((0.0, 0.16)):
        n = 30
        for i in range(n):
            a = (i + course * 0.5 + rng.uniform(-0.2, 0.2)) / n * math.tau
            rr = r + 0.06 - course * 0.05
            p = protos[rng.random() < 0.35]
            s = bpy.data.objects.new('wallstone', p.data)
            bpy.context.scene.collection.objects.link(s)
            k = rng.uniform(1.3, 1.7) * (1.0 if p is protos[0] else 2.6)
            s.scale = (k, k, k * rng.uniform(0.9, 1.3))
            s.location = (math.cos(a) * rr, math.sin(a) * rr, z)
            s.rotation_euler = (rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), a + math.radians(90) + rng.uniform(-0.3, 0.3))
    # Dome of thatch.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=r, location=(0, 0, 0.3))
    dome = active()
    dome.scale = (1, rng.uniform(0.93, 1.0), rng.uniform(0.78, 0.9))
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.02], context='VERTS')
    bm.to_mesh(dome.data)
    bm.free()
    dome.scale.z *= 1 - decay * 0.15  # old huts sag
    if decay > 0:  # holes in the thatch where it has rotted or blown away
        bm = bmesh.new()
        bm.from_mesh(dome.data)
        off = Vector((rng.uniform(0, 50), rng.uniform(0, 50), 0))
        gone = [f for f in bm.faces if f.calc_center_median().z > 0.25 * r
                and noise.noise(f.calc_center_median() * 1.3 + off) > 0.55 - decay * 0.5]
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        bm.to_mesh(dome.data)
        bm.free()
        dome.modifiers.new('thick', 'SOLIDIFY').thickness = 0.08
        # The bent-pole frame shows through the holes.
        hz = r * dome.scale.z
        for k in range(9):
            a = k / 9 * math.tau
            pts = [Vector((math.cos(a) * r * 0.97 * math.cos(t), math.sin(a) * r * 0.97 * math.cos(t) * dome.scale.y,
                           0.3 + hz * 0.97 * math.sin(t))) for t in [j / 6 * math.pi / 2 for j in range(7)]]
            for p0, p1 in zip(pts, pts[1:]):
                stick(p0, p1, 0.035, mm['wood'], verts=5)
    displace(dome, 0.1, 0.3, seed=rng.randint(1, 99))
    displace(dome, 0.22, 1.1, seed=rng.randint(100, 199))  # lumpy, hand-laid bundles
    shade_smooth(assign(dome, mm['thatch']))
    # Brushwood laid over the thatch to hold it down (Poly Haven dry branches).
    for i in range(rng.randint(3, 9)):
        a = rng.uniform(0, math.tau)
        el = rng.uniform(0.25, 0.75)
        z = 0.3 + r * dome.scale.z * math.sin(el)
        rr = r * math.cos(el) + 0.05
        o = ph_model('dry_branches_medium_01', [f"dry_branches_medium_01_{'abc'[i % 3]}"],
                     (math.cos(a) * rr, math.sin(a) * rr, z), a, rng.uniform(1.2, 1.6), foliage=False)[0]
        o.rotation_euler = (0, -el - rng.uniform(-0.2, 0.2), a)
    # Binding ropes: two rings of dark cord around the dome.
    top = 0.3 + r * dome.scale.z
    for frac in (0.45, 0.75)[:rng.choice((1, 2, 2))]:
        z = 0.3 + (top - 0.3) * frac
        rr = r * math.sqrt(max(0.0, 1 - frac * frac)) + 0.03
        bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.018, location=(0, 0, z))
        assign(active(), mm['hide_dark'])
    # Crown: a tied bundle of reeds sticking up.
    for i in range(16):
        a = rng.uniform(0, math.tau)
        stick((0, 0, top - 0.2), (math.cos(a) * rng.uniform(0.15, 0.4), math.sin(a) * rng.uniform(0.15, 0.4),
                                  top + rng.uniform(0.3, 0.6)), 0.018, mm['thatch'], verts=4)
    # Doorway toward the camera (+x, -y), with a hide flap tied half open.
    da = math.radians(315)
    dx, dy = math.cos(da), math.sin(da)
    d = cyl(0.42, 0.5, (dx * (r - 0.05), dy * (r - 0.05), 0.55), (math.radians(90), 0, da + math.radians(90)),
            mm['dark'], verts=20)
    d.scale = (1, 1.45, 1)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(dx * (r + 0.12) + dy * 0.3, dy * (r + 0.12) - dx * 0.3, 0.7))
    flap = assign(active(), mm['hide'])
    flap.scale = (0.45, 0.65, 1)
    flap.rotation_euler = (math.radians(90), 0, da + math.radians(100))
    # Firewood leaning by the wall on some huts.
    if rng.random() < 0.6:
        for i in range(5):
            a = da + math.radians(40) + i * 0.08
            base = Vector((math.cos(a) * (r + 0.5), math.sin(a) * (r + 0.5), 0))
            stick(base, base * 0.8 + Vector((0, 0, 1.1)), 0.04, mm['wood'])
    if decay > 0.5:  # fallen poles and brush lying by the wall
        for i in range(3):
            a = da + math.radians(rng.uniform(60, 160))
            base = Vector((math.cos(a) * (r + 0.4), math.sin(a) * (r + 0.4), 0.05))
            ph_model('dry_branches_medium_01', [f"dry_branches_medium_01_{'abc'[i]}"], base, a + rng.uniform(-1, 1),
                     rng.uniform(1.3, 1.8), foliage=False)
    if decay <= 0.5 and rng.random() < 0.4:  # a hide thrown over the roof to dry or to patch it
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, top - 0.1))
        hd = assign(active(), mm['hide'])
        hd.scale = (1.2, 0.8, 1)
        hd.rotation_euler = (rng.uniform(-0.4, 0.4), rng.uniform(0.2, 0.5), rng.uniform(0, 6))
        sd = hd.modifiers.new('drape', 'SIMPLE_DEFORM')
        sd.deform_method, sd.angle = 'BEND', math.radians(70)
    if rot:
        pivot = bpy.data.objects.new('pivot', None)
        bpy.context.scene.collection.objects.link(pivot)
        for o in set(bpy.context.scene.objects) - before:
            if o is not pivot and o.parent is None:
                o.parent = pivot
        pivot.rotation_euler = (0, 0, rot)


def model_person(rng, mm, tunic, pose='stand', scale=1.0, rot=0.0, prop_pose=None, role=None):
    """A MakeHuman (CC0) figure in a hide tunic, posed by mh.py, with what it holds. Faces +x before rot.

    An animation frame's pose is named 'kind@n'; the props follow the kind. role dresses a council member for
    their office (see dress_role), so the advisors can be told apart at a glance."""
    before = set(bpy.context.scene.objects)
    h = rng.uniform(1.58, 1.74) * scale
    if role == 'huntmaster':
        h = 1.8  # the tallest in camp
    hair, robe = mm['hair'], None
    if role == 'elder':  # grey, in a pale robe to the ankles
        hair, tunic = mat('hair_grey', (0.5, 0.48, 0.45), rough=0.7), mm['robe']
        robe = mh._load()['joints']['l-ankle'].y + 1.1
    _, j = make_person(pose, h, mm['skin'], tunic, hair, hair_len=rng.uniform(0.02, 0.05), tunic_to=robe,
                       prop_pose=prop_pose, loose=0.06 if robe else 0.02)
    if role:
        dress_role(role, pose, h, j, mm, hair)
    kind, _, idx = pose.partition('@')
    if idx:  # an animation frame: the tool touches what it works on in every frame
        _anim_props(kind, int(idx), j, h, mm)
        pose = 'carry' if kind in ('carry', 'carrystand') else ''
    if pose == 'spear':
        hand = j['r-hand']
        stick(hand + Vector((0, 0, -1.0)), hand + Vector((0.04, 0, 1.0)), 0.016, mm['wood'])
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.035, depth=0.16, location=hand + Vector((0.045, 0, 1.08)))
        assign(active(), mm['flint'])
    if pose == 'carry':  # a basket on the head, held up by both hands
        ph_model('wicker_basket_02', ['wicker_basket_02_base'], j['head'] + Vector((0, 0, 0.12 * scale)),
                 rng.uniform(0, 6), 1.9, foliage=False)
    if pose == 'kneel':  # grinding at a stone mortar in front
        cyl(0.22, 0.3, (0.62 * scale, 0, 0.15), m=mm['stone'], verts=16)
        cyl(0.16, 0.02, (0.62 * scale, 0, 0.3), m=mm['grain'], verts=16)
        mid = (j['l-hand'] + j['r-hand']) / 2  # the pestle stands in the mortar, lifted with the hands
        stick(Vector((0.62 * scale, 0, max(0.2, mid.z - 0.5 * scale))), Vector((0.62 * scale, 0, mid.z + 0.06)), 0.035,
              mm['stone'])
    if pose == 'crouch':  # a cooking stick held out over the fire
        hand = (j['l-hand'] + j['r-hand']) / 2
        stick(hand - Vector((0.25, 0, 0.05)), hand + Vector((0.75, 0, -0.35)), 0.015, mm['wood'])
    if pose == 'sit_work':  # a stick being shaped across the knees
        hand = (j['l-hand'] + j['r-hand']) / 2
        stick(hand + Vector((-0.1, -0.45, 0.1)), hand + Vector((0.15, 0.45, -0.05)), 0.018, mm['wood'])
    if rot:
        pivot = bpy.data.objects.new('pivot', None)
        bpy.context.scene.collection.objects.link(pivot)
        for o in set(bpy.context.scene.objects) - before:
            if o is not pivot:
                o.parent = pivot
        pivot.rotation_euler = (0, 0, rot)


def dress_role(role, pose, h, j, mm, hair):
    """What marks out a council office, big enough to read at the size people are drawn.
    huntmaster: a spotted cat pelt over the shoulders with its tail down the back, an ochre headband, two feathers.
    elder: a grey beard, a shell necklace, and a tall knobbed staff."""
    k = mh.posed_joints(pose, h, ('l-shoulder', 'r-shoulder', 'neck', 'head', 'l-hand'))
    neck, head = k['neck'], k['head']
    if role == 'huntmaster':
        mid = (k['l-shoulder'] + k['r-shoulder']) / 2
        ball(0.2, mid + Vector((-0.02, 0, -0.06)), mm['pelt'], scale=(0.85, 1.45, 0.85), sub=3)  # draped shoulders
        stick(mid + Vector((-0.17, 0, -0.1)), Vector((mid.x - 0.24, mid.y + 0.03, mid.z - 0.75)), 0.035, mm['pelt'])  # the tail
        bpy.ops.mesh.primitive_torus_add(major_radius=0.108, minor_radius=0.026, location=head + Vector((0, 0, 0.04)))
        assign(active(), mm['ochre'])
        for dy, tilt in ((-0.03, 0.25), (0.035, -0.2)):  # two feathers standing up at the back of the head
            base = head + Vector((-0.08, dy, 0.08))
            f = ball(0.03, base + Vector((-0.02, tilt * 0.3, 0.13)), mm['feather'], scale=(0.35, 0.6, 3.2))
            f.rotation_euler = (tilt, -0.25, 0)
    if role == 'elder':
        ball(0.06, head + Vector((0.08, 0, -0.1)), hair, scale=(0.8, 1.0, 1.4))  # beard
        for i in range(11):  # shells on a cord
            a = math.radians(-80 + i * 16)
            ball(0.017, neck + Vector((0.1 * math.cos(a), 0.11 * math.sin(a), -0.07 - 0.04 * math.cos(a))), mm['shell'])
        hand = k['l-hand']
        foot = Vector((hand.x + 0.06, hand.y, 0))
        top = hand + Vector((0.02, 0, 0.55))
        stick(foot, top, 0.022, mm['wood'])
        ball(0.05, top, mm['wood'])
        ball(0.025, top + Vector((0.02, 0.0, -0.1)), mm['shell'], scale=(1, 1, 1.8))  # a pale binding of hide


def _anim_props(kind, i, j, h, mm):
    f = math.tau * i / FRAMES
    mid = (j['l-hand'] + j['r-hand']) / 2
    if kind == 'cook':  # the stick's tip stays in the embers, stirring small circles as the hands work it
        tip = Vector((1.0 + 0.07 * math.cos(f), 0.07 * math.sin(f), 0.1))
        d = (tip - mid).normalized()
        stick(mid - d * 0.25, tip, 0.015, mm['wood'])
    if kind == 'grind':  # the mortar sits under the hands' lowest point; the pestle lands in its bowl
        low = mh.posed_joints('grind@0', h)
        c = (low['l-hand'] + low['r-hand']) / 2
        bowl = Vector((max(c.x, 0.45), c.y, 0.27))
        cyl(0.22, 0.3, (bowl.x, bowl.y, 0.15), m=mm['stone'], verts=16)
        cyl(0.16, 0.02, (bowl.x, bowl.y, 0.29), m=mm['grain'], verts=16)
        top = mid + Vector((0, 0, 0.06))
        length = (c + Vector((0, 0, 0.06)) - bowl).length
        stick(top + (bowl - top).normalized() * length, top, 0.035, mm['stone'])
    if kind == 'sharpen':  # the left hand holds the stick; it runs through the right hand, which works a flint along it
        lh, rh = j['l-hand'], j['r-hand']
        u = (rh - lh).normalized()
        stick(lh - u * 0.12, rh + u * 0.3, 0.018, mm['wood'])
        ball(0.03, j['r-hand'], mm['flint'])


def model_tree(rng, mm, crown_mat):
    """An evergreen oak / terebinth: short twisting trunk, spreading limbs, a broad lumpy crown."""
    h = rng.uniform(1.6, 2.1)
    pts = [Vector((0, 0, 0))]
    for i in range(3):
        pts.append(pts[-1] + Vector((rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), h / 3)))
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        shade_smooth(stick(a, b, 0.2 - i * 0.04, mm['bark'], verts=10))
    limbs = []
    for i in range(rng.randint(4, 5)):
        a = i / 5 * math.tau + rng.uniform(-0.3, 0.3)
        end = pts[-1] + Vector((math.cos(a) * rng.uniform(0.9, 1.5), math.sin(a) * rng.uniform(0.9, 1.5),
                                rng.uniform(0.4, 0.9)))
        shade_smooth(stick(pts[-2], end, 0.08, mm['bark'], verts=8))
        limbs.append(end)
    for end in limbs + [pts[-1] + Vector((0, 0, 0.6))]:
        for i in range(rng.randint(3, 4)):
            off = Vector((rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(-0.1, 0.4)))
            c = ball(rng.uniform(0.45, 0.7), end + off, crown_mat, scale=(1, 1, 0.72), sub=3)
            displace(c, 0.28, 0.18, seed=rng.randint(1, 999))


def model_rock(rng, mm):
    r = ball(rng.uniform(0.45, 0.8), (0, 0, 0.12), mm['stone'], sub=3)
    r.scale = (1, rng.uniform(0.7, 1), rng.uniform(0.45, 0.65))
    displace(r, 0.25, 0.5, seed=rng.randint(1, 999))


def model_baskets(rng, mm, full):
    for i, (x, y) in enumerate([(0, 0), (0.62, 0.15), (0.25, 0.68), (-0.45, 0.45)]):
        k = rng.uniform(2.4, 2.9)  # Poly Haven's wicker basket, scaled up to a storage basket
        hgt = 0.2 * k
        ph_model('wicker_basket_02', ['wicker_basket_02_base'], (x, y, 0), rng.uniform(0, math.tau), k, foliage=False)
        if not full and i < 2:
            ph_model('wicker_basket_02', ['wicker_basket_02_lid'], (x + 0.05, y - 0.32, 0.02), rng.uniform(0, 6), k,
                     foliage=False)
        if full and i < 3:
            g = ball(0.105 * k, (x, y, hgt - 0.03), mm['grain'], scale=(1, 1, 0.42), sub=3)
            g.name = 'grain'


def model_hearth(rng, mm):
    proto = ph_model('stone_01', ['stone_01_LOD2'], (0, 0, -50), link=False, foliage=False)[0]
    for i in range(13):  # a ring of fire-blackened fieldstones
        a = i / 13 * math.tau + rng.uniform(-0.08, 0.08)
        o = bpy.data.objects.new('hearthstone', proto.data)
        bpy.context.scene.collection.objects.link(o)
        k = rng.uniform(2.6, 3.4)
        o.scale = (k, k, k * 1.3)
        o.location = (math.cos(a) * 0.8, math.sin(a) * 0.8, 0)
        o.rotation_euler = (0, 0, a + math.radians(90) + rng.uniform(-0.3, 0.3))
    ash = mat('ash', (0.05, 0.045, 0.04), noise_scale=30, noise_mix=0.3, color2=(0.16, 0.15, 0.14))
    cyl(0.65, 0.04, (0, 0, 0.02), m=ash, verts=24)
    embers = mat('embers', (1.0, 0.3, 0.05), emit=1.4, noise_scale=25, noise_mix=0.4, color2=(0.1, 0.05, 0.03))
    cyl(0.38, 0.05, (0, 0, 0.04), m=embers, verts=20)
    for i in range(5):
        a = i / 5 * math.pi
        stick((math.cos(a) * 0.5, math.sin(a) * 0.5, 0.06), (-math.cos(a) * 0.1, -math.sin(a) * 0.1, 0.32),
              0.06, mm['wood'])
    # Flames are not baked in: the browser draws live, flickering ones over the embers.
    glow = mat('glowcoal', (1.0, 0.45, 0.1), emit=2.5, noise_scale=12, noise_mix=0.5, color2=(0.3, 0.06, 0.01))
    for i in range(9):
        ball(rng.uniform(0.05, 0.09), (rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), 0.08), glow, sub=1)
    light = bpy.data.lights.new('fire', 'POINT')
    light.energy = 30
    light.shadow_soft_size = 0.5
    light.color = (1.0, 0.52, 0.18)
    lo = bpy.data.objects.new('fire', light)
    lo.location = (0, 0, 0.8)
    bpy.context.scene.collection.objects.link(lo)


def model_reeds(rng, mm):
    m = mat('reed', (0.36, 0.42, 0.16) if not WINTER else (0.5, 0.46, 0.32), noise_scale=8, noise_mix=0.3,
            color2=(0.6, 0.56, 0.28))
    head = mat('reedhead', (0.35, 0.22, 0.12))
    for i in range(70):
        a = rng.uniform(0, math.tau)
        d = math.sqrt(rng.random()) * 1.1
        hgt = rng.uniform(1.1, 2.4)
        base = Vector((math.cos(a) * d, math.sin(a) * d, 0))
        tip = base + Vector((rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), hgt))
        stick(base, tip, 0.016, m, verts=4)
        if rng.random() < 0.3:
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.035, depth=0.22, location=tip)
            assign(active(), head)


def model_rack(rng, mm):
    for y in (-1.0, 1.0):
        stick((0, y, 0), (0, y * 0.95, 1.85), 0.05, mm['wood'])
    stick((0, -1.1, 1.75), (0, 1.1, 1.75), 0.04, mm['wood'])
    for y in (-0.5, 0.45):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y, 1.3))
        hd = assign(active(), mm['hide'])
        hd.rotation_euler = (0, math.radians(90), 0)
        hd.scale = (0.85, 0.75, 1)


def model_spears(rng, mm):
    for i in range(6):
        a = i / 6 * math.tau
        base = Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 0))
        tip = Vector((math.cos(a) * 0.04, math.sin(a) * 0.04, 2.35))
        stick(base, tip, 0.022, mm['wood'])
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.05, depth=0.22, location=tip + Vector((0, 0, 0.1)))
        assign(active(), mm['flint'])


def model_woodpile(rng, mm):
    for layer in range(3):
        for i in range(5 - layer):
            y = (i - (4 - layer) / 2) * 0.2
            o = cyl(0.09, 1.3, (0, y, 0.09 + layer * 0.16), (0, math.radians(90), rng.uniform(-0.1, 0.1)),
                    mm['wood'], verts=9)
            shade_smooth(o)
    for j, n in enumerate(('a', 'b', 'c')):
        ph_model('dry_branches_medium_01', [f'dry_branches_medium_01_{n}'], (0.1 * j - 0.1, 0.25 * j - 0.6, 0.02),
                 rng.uniform(-0.4, 0.4) + math.radians(90), 1.0, foliage=False)


def model_mortars(rng, mm):
    """Natufian bedrock mortars and pestles: grinding wild grain was the heart of the camp."""
    for x, y in ((0, 0), (0.8, 0.35)):
        o = cyl(0.32, 0.4, (x, y, 0.2), m=mm['stone'], verts=18)
        shade_smooth(o)
        cyl(0.2, 0.02, (x, y, 0.4), m=mm['dark'], verts=16)
    stick((0.25, -0.3, 0.05), (0.5, -0.45, 0.12), 0.05, mm['stone'])
    stick((0.85, 0.35, 0.35), (0.95, 0.4, 0.85), 0.045, mm['stone'])


def model_hide_frame(rng, mm):
    """A hide pegged out flat on the ground to dry."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.03))
    hd = assign(active(), mm['hide'])
    hd.scale = (1.4, 1.0, 1)
    for x, y in ((-0.7, -0.5), (0.7, -0.5), (-0.7, 0.5), (0.7, 0.5), (0, 0.55), (0, -0.55)):
        stick((x, y, 0), (x * 1.05, y * 1.05, 0.22), 0.025, mm['wood'])


# ---------------------------------------------------------------- sprite rendering

def anchor_of(sc, cam):
    """Pixel position (in the sprite image) of the world origin, i.e. where the object stands."""
    v = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
    return [round(v.x * SPRITE_PX, 2), round((1 - v.y) * SPRITE_PX, 2)]


ONLY = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None


def _matches_only(name):
    return ONLY is not None and (name in ONLY or re.sub(r'_[a-z]+\d*(_\d+)?$', '', name) in ONLY)


PERSON_BORDER = (0.36, 0.76, 0.2, 0.72)  # a figure and its shadow fill only this part of the frame (x, then y up)


def render_sprite(name, build, target_z=1.2, border=None):
    if ONLY is not None and not _matches_only(name):  # keep the last build's sprite (for quick iteration)
        with open(os.path.join(OUT, 'manifest.json')) as f:
            anchors = json.load(f)['anchors']
        return anchors.get(name) or anchors['p0']  # every person sprite shares the same camera, so the same anchor
    sc = reset()
    shadow_catcher()
    build(M())
    cam = camera(sc, SPRITE_PX, SPRITE_PX, (0, 0, target_z))
    sc.render.use_border = border is not None  # render only where the figure is: several times faster
    if border:
        sc.render.use_crop_to_border = False
        sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = border
    tmp = os.path.join(OUT, f'{name}.tmp.png')
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    os.replace(tmp, os.path.join(OUT, f'{name}.png'))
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


def ground_material():
    """Season ground, macro patches, trampled camp floor and wet banks, all from photo textures."""
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    gt = PAL.get('gtint', (1, 1, 1))
    g = tex_layer(nt, PAL['ground'][0], PAL['ground'][1], coord, tint=gt)
    p = tex_layer(nt, PAL['patch'][0], PAL['patch'][1], coord, tint=gt, val=1.25, offset=(0.3, 0.7, 0))
    dirt = tex_layer(nt, 'brown_mud_dry', 2.5, coord, tint=(1.0, 0.95, 0.88))
    mud = tex_layer(nt, 'brown_mud', 2.0, coord, tint=(0.75, 0.68, 0.6))
    # Large soft noise decides where the patch texture shows, breaking up visible tiling.
    pn = _node(nt, 'ShaderNodeTexNoise', Scale=0.08, Detail=4.0)
    nt.links.new(coord, pn.inputs['Vector'])
    pr = _node(nt, 'ShaderNodeMapRange', **{'From Min': 0.5 - PAL['patch_mix'] * 0.2,
                                            'From Max': 0.5 + PAL['patch_mix'] * 0.2})
    nt.links.new(pn.outputs['Fac'], pr.inputs['Value'])
    pf = pr.outputs['Result']
    wear = nt.nodes.new('ShaderNodeAttribute')
    wear.attribute_name = 'wear'
    wet = nt.nodes.new('ShaderNodeAttribute')
    wet.attribute_name = 'wet'
    wear_f = wear.outputs['Fac']
    if WINTER:  # snow lies on the camp floor too, trodden thin
        wm = nt.nodes.new('ShaderNodeMath')
        wm.operation = 'MULTIPLY'
        wm.inputs[1].default_value = 0.55
        nt.links.new(wear_f, wm.inputs[0])
        wear_f = wm.outputs[0]
    layers = []
    for key in ('color', 'nor', 'rough'):
        s = _mix(nt, pf, g[key], p[key])
        s = _mix(nt, wear_f, s, dirt[key])
        s = _mix(nt, wet.outputs['Fac'], s, mud[key])
        layers.append(s)
    # Gentle large-scale brightness variation, like cloud shadow and soil change.
    vn = _node(nt, 'ShaderNodeTexNoise', Scale=0.03, Detail=2.0)
    nt.links.new(coord, vn.inputs['Vector'])
    vr = nt.nodes.new('ShaderNodeValToRGB')
    vr.color_ramp.elements[0].color = (0.85, 0.85, 0.85, 1)
    vr.color_ramp.elements[1].color = (1.08, 1.08, 1.05, 1)
    nt.links.new(vn.outputs['Fac'], vr.inputs['Fac'])
    color = _mix(nt, 1.0, layers[0], vr.outputs['Color'], 'MULTIPLY')
    nt.links.new(color, bsdf.inputs['Base Color'])
    nt.links.new(layers[2], bsdf.inputs['Roughness'])
    nm = _node(nt, 'ShaderNodeNormalMap', Strength=1.2)
    nt.links.new(layers[1], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def water_material():
    m = bpy.data.materials.new('water')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.05, 0.09, 0.07, 1) if not WINTER else (0.10, 0.14, 0.16, 1)
    bsdf.inputs['Roughness'].default_value = 0.22
    bsdf.inputs['Specular IOR Level'].default_value = 0.12
    rip = _node(nt, 'ShaderNodeTexNoise', Scale=6.0, Detail=3.0)
    b = _node(nt, 'ShaderNodeBump', Strength=0.12)
    nt.links.new(rip.outputs['Fac'], b.inputs['Height'])
    nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def scatter(sc, proto, count, rng, area, keep, scale=(0.6, 1.4), zscale=(0.8, 1.2), tilt=0.0, sink=0.0):
    for i in range(count):
        x, y = rng.uniform(-area, area), rng.uniform(-area, area)
        if not keep(x, y):
            continue
        o = bpy.data.objects.new(f'{proto.name}{i}', proto.data)
        sc.collection.objects.link(o)
        s = rng.uniform(*scale)
        o.scale = (s, s, s * rng.uniform(*zscale))
        o.rotation_euler = (rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), rng.uniform(0, math.tau))
        o.location = (x, y, terrain_height(x, y) - sink)


def render_terrain(rng):
    sc = reset()
    size, res = 110, 260
    mesh = bpy.data.meshes.new('ground')
    bm = bmesh.new()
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
    wear, wet = [], []
    for v in mesh.vertices:
        x, y = v.co.x, v.co.y
        dc = math.hypot(x, y)
        path = abs(y - x * 0.2 + 1) if x < 0 else 9  # the path out west toward the spring
        w = max(0, 1 - dc / 11.5) * 1.1 + max(0, 1 - path / 1.2) * 0.75
        w += noise.noise(Vector((x * 0.5, y * 0.5, 5))) * 0.35
        wear.append(max(0.0, min(1.0, w)))
        dw = min(dist_to_river(x, y), math.hypot(x - SPRING[0], y - SPRING[1]) - 0.5)
        k = max(0.0, 1 - (dw - 1.4) / 1.6) + noise.noise(Vector((x * 0.8, y * 0.8, 9))) * 0.2
        wet.append(max(0.0, min(1.0, k)))
    mesh.attributes.new('wear', 'FLOAT', 'POINT').data.foreach_set('value', wear)
    mesh.attributes.new('wet', 'FLOAT', 'POINT').data.foreach_set('value', wet)
    ground = bpy.data.objects.new('ground', mesh)
    sc.collection.objects.link(ground)
    shade_smooth(ground)
    ground.data.materials.append(ground_material())

    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, -0.55))
    assign(active(), water_material())

    mm = M()
    outside = lambda r: (lambda x, y: math.hypot(x, y) > r and dist_to_river(x, y) > 2.6  # noqa: E731
                         and math.hypot(x - SPRING[0], y - SPRING[1]) > 2.8)
    # Low scrub, pebbles and grass tufts, instanced.
    for n in 'abcd':  # Poly Haven shrubs, instanced
        bush = ph_model('shrub_02', [f'shrub_02_{n}_LOD2'], (0, 0, -50), link=False)[0]
        scatter(sc, bush, 180, rng, 45, outside(12.5), scale=(0.7, 1.5), zscale=(0.8, 1.1))
    for n in 'abcdefg':
        sb = ph_model('searsia_lucida', [f'searsia_lucida_{n}_LOD2'], (0, 0, -50), link=False)
        if sb:
            scatter(sc, sb[0], 40, rng, 45, outside(13), scale=(0.9, 1.6))
    peb = ph_model('stone_01', ['stone_01_LOD3'], (0, 0, -50), link=False, foliage=False)[0]
    scatter(sc, peb, 1400, rng, 35, lambda x, y: dist_to_river(x, y) > 1.8, scale=(1.0, 3.0), zscale=(0.7, 1.0),
            sink=0.04)
    bpy.ops.mesh.primitive_cone_add(vertices=5, radius1=0.12, depth=0.34, location=(0, 0, -50))
    tuft = assign(active(), mat('tuft', PAL['tuft'], noise_scale=3, noise_mix=0.35, color2=PAL['leaf2'], vary=0.3))
    tuft.name = 'tuft'
    scatter(sc, tuft, 9000 if not FAST else 3000, rng, 30, outside(9.5), tilt=0.35)
    if PAL['flowers']:
        for color in ((0.95, 0.92, 0.85), (0.95, 0.75, 0.15), (0.75, 0.22, 0.2)):
            f = ball(0.07, (0, 0, -50), mat('flower', color, rough=0.5), sub=1)
            f.name = 'flower'
            scatter(sc, f, 700, rng, 30, outside(11), scale=(0.7, 1.2), zscale=(0.6, 0.8))

    cam = camera(sc, SCENE_W, SCENE_H, (2, 2, 0))
    sc.render.film_transparent = False
    tmp = os.path.join(OUT, 'terrain.tmp.png')
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    os.replace(tmp, os.path.join(OUT, 'terrain.png'))

    def px(p):  # affine world->screen for the browser (pixels in the 2x render)
        v = world_to_camera_view(sc, cam, Vector(p))
        return Vector((v.x * SCENE_W, (1 - v.y) * SCENE_H))
    o = px((0, 0, 0))
    return {'origin': list(o), 'ex': list(px((1, 0, 0)) - o), 'ey': list(px((0, 1, 0)) - o),
            'ez': list(px((0, 0, 1)) - o)}


# ---------------------------------------------------------------- layout (what a game would compute)

def _facing(x, y, tx, ty):
    return math.atan2(ty - y, tx - x)


def _huts():
    """Seven huts in a loose ring, each a little different, doors turned toward the hearth."""
    rng = random.Random(41)
    out = []
    for i in range(7):
        a = math.radians(215) + i / 7 * math.tau * 0.88 + rng.uniform(-0.12, 0.12)
        d = rng.uniform(7.8, 9.4)
        x, y = math.cos(a) * d, math.sin(a) * d
        rot = _facing(x, y, 0, 0) - math.radians(315)  # the model's door is at 315 degrees
        out.append({'name': f'hut{i}', 'x': x, 'y': y, 'rot': rot, 'seed': 100 + i,
                    'decay': (0.0, 0.0, 0.7, 0.0, 0.35, 0.0, 0.9)[i]})
    return out


def _people():
    """Who is where, doing what. Poses from mh.py; facing is worked out from what they look at."""
    spec = [
        # Round the fire: two sit, one crouches over it cooking.
        ('sit', 1.4, -0.5, (0, 0), 0), ('sit_work', -0.5, 1.5, (0, 0), 2), ('crouch', -1.2, -0.7, (0, 0), 1),
        # Du the huntmaster with his spear, looking out east; Taaarar the elder talking with someone by the north huts.
        ('spear', 4.4, -1.2, (9, -4), 1, 'D'), ('elder', -3.4, 3.2, (-2.4, 4.0), 0, 'T'), ('stand', -2.4, 4.0, (-3.4, 3.2), 2),
        # Work: grinding at the mortars, sharpening a stick by the woodpile.
        ('kneel', 3.6, 2.6, (4.6, 2.6), 1), ('sit_work', 2.6, -3.9, (1.8, -3.6), 0),
        # Coming and going: water from the spring (walks there and back); someone watching the grinding.
        ('carry', -6.0, -0.4, (0, 0), 2), ('stand', 4.6, 0.8, (3.6, 2.6), 0),
        # Children: one watching the fire, one running.
        ('stand_child', 0.9, 1.9, (0, 0), 2), ('stand_child', -1.6, 3.0, (2, 6), 1),
        # Someone who lives in the west hut and comes and goes (see MOVERS).
        ('stand', -5.0, -4.0, (0, 0), 1),
        # More children, about two in five of the camp as in a real band: one listening to Taaarar, one watching
        # the grinding, one by the hide frame, and two who come and go (see MOVERS).
        ('stand_child', -3.9, 2.4, (-3.4, 3.2), 2), ('sit_child', 4.3, 3.4, (3.6, 2.6), 1),
        ('sit_child', -2.6, -4.0, (-3.2, -4.6), 0),
        ('stand_child', 3.0, -4.6, (0, 0), 2), ('stand_child', -3.0, 5.6, (0, 0), 0),
    ]
    out = []
    for k, row in enumerate(spec):
        pose, x, y, look, t = row[:5]
        p = {'name': f'p{k}', 'pose': pose, 'x': x, 'y': y, 'rot': _facing(x, y, *look), 'tunic': t, 'seed': 70 + k}
        if len(row) > 5:
            p['chip'] = row[5]
        out.append(p)
    return out


# Children of different ages (relative to an adult's height); the rest are 0.62.
CHILD_SIZE = {'p13': 0.5, 'p14': 0.56, 'p15': 0.44, 'p16': 0.74, 'p17': 0.58}


def person_scale(p):
    return CHILD_SIZE.get(p['name'], 0.62) if p['pose'].endswith('_child') else 1.0


HUTS = _huts()
PEOPLE = _people()

# ---------------------------------------------------------------- animation
# A few people loop one simple activity. Each is a short cycle of frames, posed by the same code as the
# still figures (one mh.py pose per frame) and played back by the page. Named advisors stay still.
FRAMES = 16


def _anim_poses(kind, i):
    f = math.tau * i / FRAMES
    sn, cs = math.sin(f), math.cos(f)
    if kind == 'cook':  # stirring the pot with the stick: the hands go round
        return {'arm': (('Z', -28), ('X', -55 + 16 * sn)), 'fore': ('X', -30 - 20 * cs),
                'thigh': (('Z', 14), ('X', -105)), 'shin': ('X', 135), 'lean': 25 + 3 * sn}
    if kind == 'grind':  # pestle lifted steadily, then brought down hard (frame 0 is the strike)
        p = i / FRAMES
        up = 0.5 - 0.5 * math.cos(math.pi * p / 0.7) if p < 0.7 else 1 - ((p - 0.7) / 0.3) ** 2
        return {'arm': (('Z', -30), ('X', -60 - 32 * up)), 'fore': ('X', -20 - 28 * up),
                'thigh': (('Z', -5), ('X', -10)), 'shin': ('X', 95), 'lean': 22 - 10 * up}
    if kind == 'sharpen':  # the right hand draws a flint along the stick; the left holds it
        return {'arm_l': (('Z', -26), ('X', -38)), 'fore_l': ('X', -62),
                'arm_r': (('Z', -26), ('X', -38)), 'fore_r': (('X', -62), ('Y', 35 * sn)),
                'thigh': (('Z', 12), ('X', -80)), 'shin': ('X', 120), 'lean': 12 + 2 * sn}
    if kind in ('carry', 'walk'):
        tl, kl = _leg(i / FRAMES)
        tr, kr = _leg(i / FRAMES + 0.5)
        legs = {'thigh_l': (('Z', -4), ('X', tl)), 'thigh_r': (('Z', -4), ('X', tr)),
                'shin_l': ('X', kl), 'shin_r': ('X', kr), 'lean': 5}
        if kind == 'carry':  # one hand steadies the basket on the head, the other swings against its leg
            return {'arm_l': (('Z', -30), ('X', -150)), 'fore_l': ('X', -60),
                    'arm_r': (('Z', -38), ('X', -0.8 * tr)), 'fore_r': ('X', -12), **legs}
        return {'arm_l': (('Z', -36), ('X', -0.8 * tl)), 'arm_r': (('Z', -36), ('X', -0.8 * tr)),
                'fore': ('X', -15), **legs}
    if kind == 'sitdown':  # standing (0) to sitting on the ground (3), leaning forward on the way down
        t = i / 3
        return {'arm': (('Z', -36 + 6 * t), ('X', -55 * t)), 'fore': ('X', -35 * t),
                'thigh': (('Z', -5 + 17 * t), ('X', -80 * t)), 'shin': ('X', 120 * t), 'lean': 18 * math.sin(math.pi * t)}
    raise ValueError(kind)


STEP = 0.33  # how far ahead of the hip a foot lands, in metres
LEG = 0.8  # hip to ankle


def _leg(p):
    """Thigh and knee angles for one leg at phase p of a stride. For the first half the foot is on the ground and
    travels back at an even rate under a straight leg (so the body moves at an even speed); for the second it
    swings forward with the knee lifting. Negative thigh angles are forward."""
    p %= 1.0
    if p < 0.5:
        x, lift = STEP * (1 - 4 * p), 0.0
    else:
        q = (p - 0.5) / 0.5
        x, lift = -STEP + 2 * STEP * (0.5 - 0.5 * math.cos(math.pi * q)), math.sin(math.pi * q)
    return -math.degrees(math.asin(x / LEG)), 4 + 50 * lift


for _k in ('cook', 'grind', 'sharpen', 'carry', 'walk'):
    for _i in range(FRAMES):
        mh.POSES[f'{_k}@{_i}'] = _anim_poses(_k, _i)
for _i in range(4):
    mh.POSES[f'sitdown@{_i}'] = _anim_poses('sitdown', _i)
# Standing still with the basket on the head (ends of the water carrier's route, and turning round).
mh.POSES['carrystand@0'] = {'arm_l': (('Z', -30), ('X', -150)), 'fore_l': ('X', -60), 'arm_r': (('Z', -38), None),
                             'fore_r': ('X', -12), 'thigh': (('Z', -5), None)}
# The elder: a little stooped, one hand on a tall staff, the other out as they talk.
mh.POSES['elder'] = {'arm_l': (('Z', -24), ('X', -28)), 'fore_l': ('X', -38), 'arm_r': (('Z', -32), ('X', -40)),
                     'fore_r': ('X', -70), 'thigh': (('Z', -5), None), 'lean': 9}

# Person -> what they do, frames a second, and (walkers) the two ends of their path, in metres.
ANIM = {
    'p2': {'kind': 'cook', 'fps': 16},
    'p6': {'kind': 'grind', 'fps': 15},
    'p7': {'kind': 'sharpen', 'fps': 18},
    'p8': {'kind': 'carry', 'walk': [(-3.6, -0.2), (-10.2, -0.9)], 'fps': 14},
}
# People who come and go: out of their hut and back, on errands, to the fire to sit when the camp gathers.
# Each has a walk (16 frames), standing and sitting down (4 frames) in each of 8 directions.
MOVERS = {'p9': {'home': 3, 'fps': 14}, 'p11': {'home': 5, 'fps': 18}, 'p12': {'home': 0, 'fps': 14},
          'p16': {'home': 2, 'fps': 18}, 'p17': {'home': 6, 'fps': 18}}
DIRS = 8


def _walk_advance(p, kind):
    """How far forward the body is, frame by frame, if the foot bearing the weight stays where it is on the
    ground. The page moves the walker by exactly this, so feet plant instead of sliding."""
    scale = person_scale(p)
    h = random.Random(p['seed']).uniform(1.58, 1.74) * scale  # model_person's first draw: the same height
    js = [mh.posed_joints(f'{kind}@{i}', h, ('l-ankle', 'r-ankle')) for i in range(FRAMES)]
    out, x = [0.0], 0.0
    for i in range(FRAMES):
        a, b = js[i], js[(i + 1) % FRAMES]
        # the weight is on the foot travelling backward under the body (the other is swinging forward)
        side = max(('l-ankle', 'r-ankle'), key=lambda n: a[n].x - b[n].x)
        x += a[side].x - b[side].x
        out.append(round(x, 4))
    return out  # FRAMES + 1 values: the last is one full stride


def _places():
    """Where people who come and go can be: hut doorways (and just inside), places to sit at the fire, and spots
    where errands are run. A facing is one of the DIRS sprite directions (0 = +x, counting anticlockwise)."""
    def facing(dx, dy):
        return round(math.atan2(dy, dx) / (math.tau / DIRS)) % DIRS

    huts = []
    for h in HUTS:
        d = math.hypot(h['x'], h['y'])
        ux, uy = -h['x'] / d, -h['y'] / d  # toward the hearth
        huts.append({'door': [round(h['x'] + ux * 2.0, 2), round(h['y'] + uy * 2.0, 2)],
                     'inside': [round(h['x'] + ux * 0.8, 2), round(h['y'] + uy * 0.8, 2)], 'face': facing(ux, uy)})
    seats = []
    for deg in (0, 45, 135, 180, 270, 315):  # gaps between the people already at the fire
        a = math.radians(deg)
        seats.append({'at': [round(2.05 * math.cos(a), 2), round(2.05 * math.sin(a), 2)], 'face': facing(-math.cos(a), -math.sin(a))})
    spots = [  # [x, y], what it faces, and whether they stoop (pick something up) or just stand a while
        {'at': [1.8, -2.7], 'face': facing(0, -1), 'stoop': True},  # the woodpile
        {'at': [-9.3, 0.8], 'face': facing(-1, -0.7), 'stoop': True},  # the spring (beside where the carrier fills up)
        {'at': [2.5, 3.5], 'face': facing(0.3, 0.9), 'stoop': True},  # the baskets
        {'at': [-4.0, 4.1], 'face': facing(-0.4, 0.8), 'stoop': False},  # the drying rack
        {'at': [4.4, 1.3], 'face': facing(0.6, 0.9), 'stoop': False},  # watching the grinding
        {'at': [3.6, -2.6], 'face': facing(1, -0.2), 'stoop': True},  # the spears
    ]
    return {'huts': huts, 'seats': seats, 'spots': spots, 'ring': 3.4}


def _heights():
    """Ground height on a 1 m grid round the camp, so the page can put a walking figure on the ground anywhere."""
    n, x0 = 33, -16
    return {'x0': x0, 'y0': x0, 'step': 1, 'n': n,
            'z': [[round(terrain_height(x0 + i, x0 + j), 3) for i in range(n)] for j in range(n)]}


def layout(rng):
    items = []
    for h in HUTS:
        items.append({'sprite': h['name'], 'x': h['x'], 'y': h['y']})
    items += [
        {'sprite': 'hearth', 'x': 0, 'y': 0},
        {'sprite': 'baskets_full', 'x': 2.8, 'y': 4.4},
        {'sprite': 'mortars', 'x': 5.0, 'y': 2.2},
        {'sprite': 'rack', 'x': -4.4, 'y': 5.0},
        {'sprite': 'hide_ground', 'x': -3.2, 'y': -4.6},
        {'sprite': 'woodpile', 'x': 1.8, 'y': -3.6},
        {'sprite': 'spears', 'x': 4.8, 'y': -2.8},
        {'sprite': 'reeds', 'x': SPRING[0] - 1.0, 'y': SPRING[1] + 2.6},
        {'sprite': 'reeds', 'x': SPRING[0] + 0.6, 'y': SPRING[1] - 2.7},
    ]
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
    for p in PEOPLE:
        it = {'sprite': p['name'], 'x': p['x'], 'y': p['y'], 'person': True}
        if 'chip' in p:
            it['chip'] = p['chip']
        a = ANIM.get(p['name'])
        if a and 'walk' in a:
            (ax, ay), (bx, by) = a['walk']
            it.update(x=ax, y=ay, frames=[f"{p['name']}_out{i}" for i in range(FRAMES)],
                      framesBack=[f"{p['name']}_back{i}" for i in range(FRAMES)],
                      walk={'a': [ax, ay, terrain_height(ax, ay)], 'b': [bx, by, terrain_height(bx, by)],
                            'fps': a['fps'], 'advance': _walk_advance(p, a['kind'])},
                      stand=[f"{p['name']}_standout", f"{p['name']}_standback"], turn=[f"{p['name']}_turn{k}" for k in (1, 2, 3)])
        elif a:
            it.update(frames=[f"{p['name']}_f{i}" for i in range(FRAMES)], fps=a['fps'])
        mv = MOVERS.get(p['name'])
        if mv:
            n = p['name']
            it.update(sprite=f'{n}_s0', mover={
                'home': mv['home'], 'fps': mv['fps'], 'child': p['pose'].endswith('_child'),
                'advance': _walk_advance(p, 'walk'),
                'walk': [[f'{n}_w{k}_{i}' for i in range(FRAMES)] for k in range(DIRS)],
                'stand': [f'{n}_s{k}' for k in range(DIRS)],
                'sit': [[f'{n}_d{k}_{i}' for i in range(4)] for k in range(DIRS)]})
        items.append(it)
    for it in items:
        it['z'] = terrain_height(it['x'], it['y'])
    return items


RESUME_PATH = os.path.join(OUT, 'resume.json')


def _file_sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def _fingerprint():
    payload = json.dumps({
        'season': SEASON,
        'fast': FAST,
        'build.py': _file_sha256(os.path.join(HERE, 'build.py')),
        'mh.py': _file_sha256(os.path.join(HERE, 'mh.py')),
        'polyhaven.py': _file_sha256(os.path.join(HERE, 'polyhaven.py')),
    }, sort_keys=True)
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def _write_json_atomic(path, data):
    tmp = f'{path}.tmp'
    with open(tmp, 'w') as f:
        json.dump(data, f, indent=1)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def _load_resume(fp, resume_flag):
    if resume_flag and os.path.exists(RESUME_PATH):
        try:
            with open(RESUME_PATH) as f:
                data = json.load(f)
            if isinstance(data, dict) and data.get('fingerprint') == fp and isinstance(data.get('anchors'), dict):
                return {'fingerprint': fp, 'anchors': data['anchors'], 'projection': data.get('projection')}
        except (OSError, ValueError):
            pass
    state = {'fingerprint': fp, 'anchors': {}, 'projection': None}
    _write_json_atomic(RESUME_PATH, state)
    return state


def _parse_minutes():
    if '--minutes' not in sys.argv:
        return None
    idx = sys.argv.index('--minutes')
    if idx + 1 >= len(sys.argv):
        raise ValueError('--minutes requires a positive number')
    val = float(sys.argv[idx + 1])
    if not (val > 0 and math.isfinite(val)):
        raise ValueError('--minutes must be a positive number')
    return val


def main():
    try:
        minutes = _parse_minutes()
    except ValueError as err:
        print(err, file=sys.stderr, flush=True)
        sys.exit(1)

    resume_flag = '--resume' in sys.argv
    terrain_only = '--terrain-only' in sys.argv
    sprites_only = '--sprites-only' in sys.argv
    fp = _fingerprint()
    resume_state = _load_resume(fp, resume_flag) if (not terrain_only and ONLY is None) or resume_flag else None

    jobs = [] if terrain_only else sprite_jobs()
    total = len(jobs) + (0 if sprites_only else 1)
    done = 0
    start = time.monotonic()
    last_progress = [start]
    progress_lock = threading.Lock()

    def report_progress(force=False):
        with progress_lock:
            now = time.monotonic()
            if force or now - last_progress[0] >= 30.0:
                print(f'{done}/{total} {SEASON}', flush=True)
                last_progress[0] = now

    def time_limit_hit():
        return minutes is not None and (time.monotonic() - start) >= minutes * 60.0

    stop_hb = threading.Event()

    def _heartbeat():
        while not stop_hb.is_set():
            with progress_lock:
                elapsed = time.monotonic() - last_progress[0]
                wait_for = max(0.1, 45.0 - elapsed)
            if stop_hb.wait(wait_for):
                return
            with progress_lock:
                now = time.monotonic()
                if now - last_progress[0] >= 45.0:
                    print(f'{done}/{total} {SEASON}', flush=True)
                    last_progress[0] = now

    hb = threading.Thread(target=_heartbeat, daemon=True)
    hb.start()
    try:
        report_progress(force=True)
        if terrain_only:  # reuse sprites from the last full build of this season
            with open(os.path.join(OUT, 'manifest.json')) as f:
                sprites = json.load(f)['anchors']
        else:
            sprites = {}
            for name, build_fn, target_z, border in jobs:
                png_path = os.path.join(OUT, f'{name}.png')
                if (resume_flag and resume_state is not None and not _matches_only(name)
                        and name in resume_state['anchors']
                        and os.path.exists(png_path) and os.path.getsize(png_path) > 0):
                    sprites[name] = resume_state['anchors'][name]
                    done += 1
                    report_progress()
                    continue
                if time_limit_hit():
                    if resume_state is not None:
                        _write_json_atomic(RESUME_PATH, resume_state)
                    report_progress(force=True)
                    sys.exit(2)
                anchor = render_sprite(name, build_fn, target_z, border)
                sprites[name] = anchor
                if resume_state is not None:
                    resume_state['anchors'][name] = anchor
                    _write_json_atomic(RESUME_PATH, resume_state)
                done += 1
                report_progress()

        if sprites_only:  # keep the last terrain render and its projection
            with open(os.path.join(OUT, 'manifest.json')) as f:
                proj = json.load(f)['projection']
        else:
            terrain_path = os.path.join(OUT, 'terrain.png')
            if (resume_flag and resume_state is not None and resume_state.get('projection') is not None
                    and os.path.exists(terrain_path) and os.path.getsize(terrain_path) > 0):
                proj = resume_state['projection']
                done += 1
                report_progress()
            else:
                if time_limit_hit():
                    if resume_state is not None:
                        _write_json_atomic(RESUME_PATH, resume_state)
                    report_progress(force=True)
                    sys.exit(2)
                proj = render_terrain(random.Random(77))
                if resume_state is not None:
                    resume_state['projection'] = proj
                    _write_json_atomic(RESUME_PATH, resume_state)
                done += 1
                report_progress()

        manifest = {'season': SEASON, 'ppm': PPM, 'scene': [SCENE_W, SCENE_H], 'spritePx': SPRITE_PX,
                    'projection': proj, 'anchors': sprites, 'items': layout(random.Random(3)),
                    'places': _places(), 'heights': _heights(),
                    'credits': 'Textures and models: Poly Haven (polyhaven.com), CC0. People: MakeHuman base mesh (makehumancommunity.org), CC0.'}
        _write_json_atomic(os.path.join(OUT, 'manifest.json'), manifest)
        report_progress(force=True)
        print('done', OUT, flush=True)
    finally:
        stop_hb.set()
        hb.join(timeout=1.0)


def sprite_jobs():
    jobs = []
    tunics = [(1.15, 1.0, 0.9), (0.8, 0.72, 0.62), (1.3, 1.2, 1.05)]

    def tunic(i):
        return tex_mat(f'tunic{i}', 'brown_leather', 0.7, tint=tunics[i % 3], rough=0.8, vary=0.15)

    for h in HUTS:
        jobs.append((h['name'], lambda mm, h=h: model_hut(random.Random(h['seed']), mm, h['rot'], h['decay']), 1.2, None))
    jobs.append(('hearth', lambda mm: model_hearth(random.Random(5), mm), 0.5, None))
    jobs.append(('baskets_full', lambda mm: model_baskets(random.Random(6), mm, True), 0.4, None))
    jobs.append(('baskets_empty', lambda mm: model_baskets(random.Random(6), mm, False), 0.4, None))
    jobs.append(('rack', lambda mm: model_rack(random.Random(7), mm), 1.0, None))
    jobs.append(('spears', lambda mm: model_spears(random.Random(8), mm), 1.2, None))
    jobs.append(('reeds', lambda mm: model_reeds(random.Random(9), mm), 0.9, None))
    jobs.append(('woodpile', lambda mm: model_woodpile(random.Random(10), mm), 0.3, None))
    jobs.append(('mortars', lambda mm: model_mortars(random.Random(11), mm), 0.3, None))
    jobs.append(('hide_ground', lambda mm: model_hide_frame(random.Random(12), mm), 0.1, None))
    # tree_small_02's leaf shader keeps its own green whatever the season tint, so winter swaps it for a sumac.
    trees = [('tree_small_02', 'tree_small_02_LOD1', 0.72) if not WINTER else
             ('searsia_burchellii', 'searsia_burchellii_medium_LOD1', 1.15), ('searsia_burchellii', 'searsia_burchellii_medium_LOD1', 1.25),
             ('searsia_burchellii', 'searsia_burchellii_medium_LOD1', 1.05)]
    for i, (asset, obj, sc) in enumerate(trees):
        jobs.append((f'tree{i}', lambda mm, asset=asset, obj=obj, sc=sc, i=i: ph_model(
            asset, [obj], rot=i * 2.1, scale=sc), 2.0, None))
    for i in range(2):
        jobs.append((f'rock{i}', lambda mm, i=i: ph_model(
            ('namaqualand_boulder_02', 'namaqualand_boulder_04')[i], [f"{('namaqualand_boulder_02', 'namaqualand_boulder_04')[i]}_LOD1"],
            rot=i * 1.3, scale=(0.5, 0.42)[i], foliage=False), 0.3, None))
    for p in PEOPLE:
        child = p['pose'].endswith('_child')
        pose = p['pose'].replace('_child', '')
        role = {'D': 'huntmaster', 'T': 'elder'}.get(p.get('chip'))
        jobs.append((p['name'], lambda mm, p=p, pose=pose, child=child, role=role: model_person(
            random.Random(p['seed']), mm, tunic(p['tunic']), pose, person_scale(p), p['rot'], role=role),
            1.0 if role else 0.9, None))
        a = ANIM.get(p['name'])
        if not a:
            continue
        if 'walk' in a:
            (ax, ay), (bx, by) = a['walk']
            runs = [('out', _facing(ax, ay, bx, by)), ('back', _facing(bx, by, ax, ay))]
        else:
            runs = [('f', p['rot'])]
        for tag, rot in runs:
            for i in range(FRAMES):
                n = f"{p['name']}_{tag}{i}"
                jobs.append((n, lambda mm, p=p, i=i, rot=rot, a=a: model_person(
                    random.Random(p['seed']), mm, tunic(p['tunic']), f"{a['kind']}@{i}", 1.0, rot), 0.9, PERSON_BORDER))
        if 'walk' in a:  # standing at each end, and three steps of turning round from out to back
            out = runs[0][1]
            for n, rot in [('standout', out), ('standback', out + math.pi)] + [(f'turn{k}', out + k * math.pi / 4) for k in (1, 2, 3)]:
                jobs.append((f"{p['name']}_{n}", lambda mm, p=p, rot=rot: model_person(
                    random.Random(p['seed']), mm, tunic(p['tunic']), 'carrystand@0', 1.0, rot), 0.9, PERSON_BORDER))
    for p in PEOPLE:
        if p['name'] not in MOVERS:
            continue
        sc = person_scale(p)
        for k in range(DIRS):
            rot = k * math.tau / DIRS
            poses = [(f"{p['name']}_w{k}_{i}", f'walk@{i}') for i in range(FRAMES)]
            poses += [(f"{p['name']}_s{k}", 'stand')] + [(f"{p['name']}_d{k}_{i}", f'sitdown@{i}') for i in range(4)]
            for n, pose in poses:
                jobs.append((n, lambda mm, p=p, pose=pose, rot=rot, sc=sc: model_person(
                    random.Random(p['seed']), mm, tunic(p['tunic']), pose, sc, rot), 0.9, PERSON_BORDER))
    return jobs


if __name__ == '__main__':  # the map's build imports this file for its textures and models
    main()
