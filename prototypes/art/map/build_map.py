"""Prototype map terrain: the Levant as a relief model seen from the south at a tilt, shaped around the
game's places, in the camp's style (CC0 Poly Haven photo textures and tree models, the same seasons).

Coordinates are the game's map space (PLACE_COORDS, 1000 x 620). One Blender unit = 10 map px.
Run: python build_map.py [--fast] [--season spring|autumn|winter]
  ->  out/<season>/terrain.png (2000 x 1240) and out/<season>/manifest.json (projection, heights)
"""

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh
import json
import math
import os
import random
import sys

from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'd-blender'))
import build as D  # noqa: E402  the camp's textures, models and seasons
FAST = D.FAST
SEASON = D.SEASON
OUT = os.path.join(HERE, 'out', SEASON)
os.makedirs(OUT, exist_ok=True)
LIFT = 2.4  # vertical exaggeration of the model, so relief reads from above as on a raised-relief map
TILT = math.radians(35)  # camera tilt from straight down, looking north: hills stand up, north stays at the top
MW, MH = 1000, 620
# The Jordan: out of the freshwater sea, down the rift, into the salt lake (Lake Lisan, the Dead Sea's larger
# ancestor 12,000 years ago), ending in a small delta.
_RIVER_KEYS = [(625, 205), (606, 255), (582, 320), (574, 390), (560, 455), (553, 482)]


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
LAKE = (620, 172, 62, 40)  # the freshwater sea (Sea of Galilee, about 21 x 12 km at ~6 map px per km)
SALT_LAKE = (551, 600, 38, 100)  # runs off the bottom of the map
DELTA = [[(553, 482), (546, 492), (540, 503)], [(553, 482), (556, 494), (562, 504)], [(553, 482), (552, 504)]]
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
    salt_lake = ((u - SALT_LAKE[0]) / SALT_LAKE[2]) ** 2 + ((v - SALT_LAKE[1]) / SALT_LAKE[3]) ** 2 + n2(u, v, 0.04, 13) * 0.35
    h -= max(0.0, 1.0 - salt_lake) ** 0.5 * 2.6
    for arm in DELTA:  # the river splits into channels across its own silt as it reaches the lake
        h -= max(0.0, 1 - seg_dist(u, v, arm) / 5) ** 0.6 * 0.7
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


def season_color(c, u, v, h):
    """The land's colour for the season: autumn browns the green, winter greys it."""
    dry = min(1.0, max(0.0, (u - 640) / 120))
    g = (1 - dry) * 0.75
    if SEASON == 'autumn':
        c = [c[0] * (1 + 0.45 * g), c[1] * (1 + 0.05 * g), c[2] * (1 - 0.35 * g)]
    if SEASON == 'winter':
        lum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
        c = [x * 0.55 + lum * 0.45 for x in c]
    return [max(0.0, min(1.0, x)) for x in c]


def snow_cover(u, v, h, slope):
    """Winter only: snow on the high ground, thinning with height, sliding off the steepest slopes."""
    if SEASON != 'winter':
        return 0.0
    k = min(1.0, max(0.0, (h - 3.2) / 1.6))
    k += min(0.35, max(0.0, (h - 2.2) / 3.0)) * max(0.0, n2(u, v, 0.04, 21) + 0.4)
    return max(0.0, min(1.0, k * (1 - min(1.0, slope * 0.8))))


def _texture_gain(asset):
    """1 / mean colour (linear) of a texture, so it can carry detail without changing the land's colour."""
    import numpy as np
    from PIL import Image
    im = np.asarray(Image.open(D.fetch(asset)['diff']).convert('RGB'), dtype=np.float64) / 255
    lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)  # as Blender reads it (sRGB)
    return tuple(float(1 / max(m, 1e-3)) for m in lin.reshape(-1, 3).mean(axis=0)) + (1,)


def land_material():
    """Region colour (vertex colours) times photographic detail: grass-and-rock where it is green, dry dirt
    where it is steppe, bare rock on steep slopes, snow fields in winter."""
    m = bpy.data.materials.new('land')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.95
    coord = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']

    def attr(name):
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = name
        return a

    col, mix = attr('col'), attr('mix')
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(mix.outputs['Color'], sep.inputs['Color'])
    dry, rock, snow = sep.outputs[0], sep.outputs[1], sep.outputs[2]

    def layer(asset, size):
        lay = D.tex_layer(nt, asset, size, coord)
        return D._mix(nt, 1.0, lay['color'], _texture_gain(asset), 'MULTIPLY'), lay['nor']

    grass, n_grass = layer('aerial_grass_rock', 9.0)
    dirt, n_dirt = layer('dry_ground_01', 6.0)
    stone, n_stone = layer('rock_boulder_dry', 4.0)
    detail = D._mix(nt, dry, grass, dirt)
    detail = D._mix(nt, rock, detail, stone)
    detail = D._mix(nt, 0.6, (1, 1, 1, 1), detail)  # detail, not a new colour: soften the photo's own contrast
    color = D._mix(nt, 1.0, col.outputs['Color'], detail, 'MULTIPLY')
    nor = D._mix(nt, dry, n_grass, n_dirt)
    nor = D._mix(nt, rock, nor, n_stone)
    if SEASON == 'winter':
        sn, n_sn = layer('snow_field_aerial', 10.0)
        white = D._mix(nt, 1.0, sn, (0.9, 0.92, 0.96, 1), 'MULTIPLY')
        color = D._mix(nt, snow, color, white)
        nor = D._mix(nt, snow, nor, n_sn)
    nm = D._node(nt, 'ShaderNodeNormalMap', Strength=0.8)
    nt.links.new(nor, nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    nt.links.new(color, bsdf.inputs['Base Color'])
    return m


def water_material():
    m = bpy.data.materials.new('water')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.07, 0.17, 0.22, 1) if SEASON != 'winter' else (0.09, 0.15, 0.19, 1)
    b.inputs['Roughness'].default_value = 0.12
    tex = D._node(nt, 'ShaderNodeTexNoise', Scale=40.0, Detail=6.0)
    bump = D._node(nt, 'ShaderNodeBump', Strength=0.08)
    nt.links.new(tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def trees(rng):
    """Real (CC0) trees, exaggerated in size as maps do, where forest_density says; scrub on the dry edges."""
    sc = bpy.context.scene
    protos = []
    for size in ('medium', 'large'):
        protos += D.ph_model('searsia_burchellii', [f'searsia_burchellii_{size}_LOD2'], (0, 0, -50), link=False)
    scrub = []
    for n in ('a', 'c', 'e'):
        scrub += D.ph_model('searsia_lucida', [f'searsia_lucida_{n}_LOD2'], (0, 0, -50), link=False)
    count = 0
    for _ in range(26000 if not FAST else 14000):
        u, v = rng.uniform(-40, 1040), rng.uniform(-120, 680)
        h = height(u, v)
        f = forest_density(u, v, h)
        p, s = None, 0
        if rng.random() < f:
            p, s = rng.choice(protos), rng.uniform(0.22, 0.34)
        elif h > 0.4 and rng.random() < 0.05 * (1 - abs(min(1.0, max(0.0, (u - 640) / 120)) - 0.4) * 2):
            p, s = rng.choice(scrub), rng.uniform(0.25, 0.4)
        if p is None:
            continue
        o = bpy.data.objects.new('t', p.data)
        sc.collection.objects.link(o)
        o.scale = (s, s, s * rng.uniform(0.9, 1.15))
        o.rotation_euler = (0, 0, rng.uniform(0, math.tau))
        o.location = (u / 10, -v / 10, h * LIFT - 0.02)
        count += 1
    print('trees', count)


def _grouped(build, scale, loc=(0, 0, 0)):
    """Build something at real size, then shrink it as a map symbol (huts a few pixels across)."""
    before = set(bpy.context.scene.objects)
    build()
    g = bpy.data.objects.new('g', None)
    bpy.context.scene.collection.objects.link(g)
    for o in set(bpy.context.scene.objects) - before:
        if o is not g and o.parent is None:
            o.parent = g
    g.scale = (scale,) * 3
    g.location = loc


def render_marker(name, build, size_u=8.0):
    """A map symbol, rendered with the terrain's camera and light so it sits on the land: transparent PNG plus
    the pixel where its ground point falls. 20 px per Blender unit, as the terrain."""
    sc = D.reset()
    sc.cycles.samples = 16 if FAST else 64
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    for o in sc.objects:
        if o.type == 'LIGHT':
            o.rotation_euler = (math.radians(50), 0, math.radians(-135))
            o.data.energy = D.PAL['sun_e'] * 0.7
            o.data.angle = math.radians(3)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.4 * D.PAL['sky_e']
    D.shadow_catcher()
    build(D.M())
    px = int(size_u * 20)
    cam_d = bpy.data.cameras.new('cam')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = size_u
    cam = bpy.data.objects.new('cam', cam_d)
    cam.rotation_euler = (TILT, 0, 0)
    d = Vector((0, 0, -1))
    d.rotate(cam.rotation_euler)
    cam.location = Vector((0, 0, 0.6)) - d * 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.render.film_transparent = True
    sc.render.filepath = os.path.join(OUT, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    q = D.world_to_camera_view(sc, cam, Vector((0, 0, 0)))
    return [round(q.x * px, 2), round((1 - q.y) * px, 2)]


def markers():
    """Camps (yours and other clans') and a herd, as small rendered symbols the page places on the map."""
    def camp(n, seed):
        def build(mm):
            rng = random.Random(seed)
            for i in range(n):
                a = i / n * math.tau + rng.uniform(-0.3, 0.3)
                r = 0.75 if n > 1 else 0
                _grouped(lambda: D.model_hut(rng, mm, a + math.pi, 0.0), 0.16, (r * math.cos(a), r * math.sin(a), 0))
        return build

    def herd(mm):
        rng = random.Random(5)
        hide = D.mat('gazelle', (0.55, 0.36, 0.17), rough=0.8)
        belly = D.mat('belly', (0.85, 0.8, 0.7), rough=0.8)
        for _ in range(9):  # gazelles, much enlarged: body, pale belly, neck and head
            x, y, a = rng.uniform(-1.2, 1.2), rng.uniform(-0.7, 0.7), rng.uniform(0, math.tau)
            ca, sa = math.cos(a), math.sin(a)
            D.ball(0.09, (x, y, 0.15), hide, scale=(1.7, 0.8, 0.8)).rotation_euler = (0, 0, a)
            D.ball(0.07, (x, y, 0.12), belly, scale=(1.6, 0.7, 0.5)).rotation_euler = (0, 0, a)
            D.ball(0.05, (x + 0.16 * ca, y + 0.16 * sa, 0.27), hide, scale=(1.3, 0.8, 0.9))
            for dx, dy in ((0.09, 0.04), (0.09, -0.04), (-0.09, 0.04), (-0.09, -0.04)):
                D.stick((x + dx * ca - dy * sa, y + dx * sa + dy * ca, 0), (x + dx * ca - dy * sa, y + dx * sa + dy * ca, 0.14), 0.012, hide)
    return {'camp': render_marker('camp', camp(5, 3)), 'clan_camp': render_marker('clan_camp', camp(3, 8)),
            'herd': render_marker('herd', herd, 6.0)}


def main():
    rng = random.Random(21)
    sc = D.reset()
    sc.cycles.samples = 16 if FAST else 64
    sc.view_settings.view_transform = 'Standard'  # the land colours are painted for a plain view, not AgX
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = -0.2 if SEASON == 'winter' else 0.0
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.4 * D.PAL['sky_e']
    for o in sc.objects:
        if o.type == 'LIGHT':
            o.data.energy = D.PAL['sun_e'] * 0.7
            o.data.angle = math.radians(3)
    world = sc.world
    sun = [o for o in sc.objects if o.type == 'LIGHT']
    for o in sun:  # light from the north-west, as on old maps
        o.rotation_euler = (math.radians(50), 0, math.radians(-135))

    step = 4.0 if FAST else 2.5
    us = [-60 + k * step for k in range(int(1120 / step) + 1)]
    vs = [-160 + k * step for k in range(int(960 / step) + 1)]
    mesh = bpy.data.meshes.new('land')
    bm = bmesh.new()
    hs = [[height(u, v) for u in us] for v in vs]
    grid = [[bm.verts.new((u / 10, -v / 10, hs[j][i] * LIFT)) for i, u in enumerate(us)] for j, v in enumerate(vs)]
    for j in range(len(vs) - 1):
        for i in range(len(us) - 1):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(mesh)
    bm.free()
    col = mesh.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    mixa = mesh.color_attributes.new('mix', 'FLOAT_COLOR', 'POINT')
    nu = len(us)
    for k in range(len(mesh.vertices)):
        i, j = k % nu, k // nu
        u, v, h = us[i], vs[j], hs[j][i]
        hx = hs[j][min(i + 1, nu - 1)] - h
        hy = hs[min(j + 1, len(vs) - 1)][i] - h
        slope = math.hypot(hx, hy) * 2.5 * 2.5 / step
        c = season_color(land_color(u, v, h, slope), u, v, h)
        col.data[k].color = (*c, 1)
        dry = min(1.0, max(0.0, (u - 640) / 120)) * 0.8 + max(0.0, 1 - seg_dist(u, v, RIVER) / 30) * -0.4
        dry = max(dry, math.exp(-((u - (600 - (v - 300) * 0.08)) / 55) ** 2) * 0.6)  # the rift floor is dry
        mixa.data[k].color = (max(0.0, min(1.0, dry)), min(1.0, slope * 1.2), snow_cover(u, v, h, slope), 1)
    land = bpy.data.objects.new('land', mesh)
    sc.collection.objects.link(land)
    for p in mesh.polygons:
        p.use_smooth = True
    land.data.materials.append(land_material())

    bpy.ops.mesh.primitive_plane_add(size=1, location=(MW / 20, -MH / 20 + 1, -0.05 * LIFT))
    water = bpy.context.view_layer.objects.active
    water.scale = (120, 90, 1)
    water.data.materials.append(water_material())

    trees(rng)

    cam_d = bpy.data.cameras.new('cam')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = MW / 10
    cam_d.clip_end = 1000
    cam = bpy.data.objects.new('cam', cam_d)
    cam.rotation_euler = (TILT, 0, 0)
    d = Vector((0, 0, -1))
    d.rotate(cam.rotation_euler)
    cam.location = Vector((MW / 20, -MH / 20 - 1.5, 1.0)) - d * 300
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 2000, 1240
    sc.render.film_transparent = False
    sc.render.filepath = os.path.join(OUT, 'terrain.png')
    bpy.ops.render.render(write_still=True)

    def px(p):
        q = D.world_to_camera_view(sc, cam, Vector(p))
        return Vector((q.x * 2000, (1 - q.y) * 1240))
    o = px((0, 0, 0))
    proj = {'origin': list(o), 'ex': list(px((1, 0, 0)) - o), 'ey': list(px((0, 1, 0)) - o), 'ez': list(px((0, 0, 1)) - o)}
    anchors = markers()
    heights = [[round(max(0.0, height(u, v)) * LIFT, 3) for u in range(0, MW + 1, 10)] for v in range(0, MH + 1, 10)]
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump({'season': SEASON, 'projection': proj, 'units': 'map px / 10 per Blender unit; heights in the same units', 'heights': heights,
                   'anchors': anchors, 'credits': 'Textures and models: Poly Haven (polyhaven.com), CC0.'}, f)
    print('done', OUT)


main()
