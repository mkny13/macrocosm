"""People from the MakeHuman base mesh (CC0: https://github.com/makehumancommunity/mpfb2, assets licence).

The mesh is downloaded once into cache/makehuman/. Posing uses a few hand-placed "bones" (shoulders,
elbows, hips, knees) found from MakeHuman's joint helper groups, with smooth weights: crude next to a
real rig, but enough for a figure that is 45 pixels tall. A tunic and a hair mass are grown from the
body surface. Output is in Blender units (metres), standing on z=0 and facing +x.
"""

import math
import os
import subprocess

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('MACROCOSM_ART_CACHE') or os.path.join(HERE, 'cache')
OBJ = os.path.join(CACHE, 'makehuman', 'base.obj')
URL = 'https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/src/mpfb/data/3dobjs/base.obj'

_cache = {}


def _load():
    if _cache:
        return _cache
    if not os.path.exists(OBJ) or os.path.getsize(OBJ) == 0:
        os.makedirs(os.path.dirname(OBJ), exist_ok=True)
        part = OBJ + '.part'
        subprocess.run(['curl', '-sSfL', '-o', part, URL], check=True)
        os.replace(part, OBJ)
    verts, faces, groups, cur = [], {}, {}, None
    for line in open(OBJ):
        if line.startswith('v '):
            verts.append(Vector(tuple(map(float, line.split()[1:4]))))
        elif line.startswith('g '):
            cur = line.split()[1]
        elif line.startswith('f '):
            f = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
            faces.setdefault(cur, []).append(f)
            groups.setdefault(cur, set()).update(f)
    joints = {g[6:]: sum((verts[i] for i in ids), Vector()) / len(ids)
              for g, ids in groups.items() if g.startswith('joint-')}
    _cache.update(verts=verts, faces=faces, joints=joints)
    return _cache


def _smooth(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


# Pose: rotations (in MakeHuman space: x = the person's left, y = up, z = forward) per bone.
# 'arm'/'fore' are about the shoulder/elbow, 'thigh'/'shin' about the hip/knee; l and r sides.
POSES = {
    'stand': {'arm': (('Z', -36), None), 'thigh': (('Z', -5), None)},
    'spear': {'arm_l': (('Z', -36), None), 'arm_r': (('Z', -40), ('X', -30)), 'fore_r': ('X', -80),
              'thigh': (('Z', -5), None)},
    'carry': {'arm': (('Z', -30), ('X', -150)), 'fore': ('X', -60), 'thigh': (('Z', -5), None)},
    'sit': {'arm': (('Z', -30), ('X', -55)), 'fore': ('X', -35), 'thigh': (('Z', 12), ('X', -80)),
            'shin': ('X', 120)},
    'talk': {'arm_l': (('Z', -36), None), 'arm_r': (('Z', -32), ('X', -40)), 'fore_r': ('X', -70),
             'thigh': (('Z', -5), None)},
    'walk': {'arm_l': (('Z', -36), ('X', 22)), 'arm_r': (('Z', -36), ('X', -22)),
             'thigh_l': (('Z', -4), ('X', -26)), 'thigh_r': (('Z', -4), ('X', 18)), 'shin_r': ('X', 30)},
    'crouch': {'arm': (('Z', -28), ('X', -55)), 'fore': ('X', -30), 'thigh': (('Z', 14), ('X', -105)),
               'shin': ('X', 135), 'lean': 25},
    'sit_work': {'arm': (('Z', -26), ('X', -38)), 'fore': ('X', -62), 'thigh': (('Z', 12), ('X', -80)),
                 'shin': ('X', 120), 'lean': 12},
    'kneel': {'arm': (('Z', -30), ('X', -60)), 'fore': ('X', -20), 'thigh': (('Z', -5), ('X', -10)),
              'shin': ('X', 95), 'lean': 22},
}


def _side_spec(pose, key, s):
    p = POSES[pose]
    return p.get(f'{key}_{"l" if s > 0 else "r"}', p.get(key))


def _mat(spec, s):
    """spec: one (axis, deg) or a pair applied in order; Z angles mirror for the right side (s=-1)."""
    if spec is None:
        return Matrix.Identity(3)
    if isinstance(spec[0], str):
        spec = (spec,)
    m = Matrix.Identity(3)
    for part in spec:
        if part is None:
            continue
        axis, deg = part
        m = _rot(axis, deg * (s if axis in 'ZY' else 1)) @ m
    return m


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def _arm_dist(p, side):
    J = _load()['joints']
    chain = [J[f'{side}-shoulder'], J[f'{side}-elbow'], J[f'{side}-hand'], J[f'{side}-finger-3-4']]
    return min(_seg_dist(p, a, b) for a, b in zip(chain, chain[1:]))


def _posed_positions(pose):
    d = _load()
    J = d['joints']
    out = []
    lean = POSES[pose].get('lean', 0)
    pelvis = J['pelvis']
    for p in d['verts']:
        q = p.copy()
        s = 1 if p.x >= 0 else -1
        side = 'l' if s > 0 else 'r'
        sh, el = J[f'{side}-shoulder'], J[f'{side}-elbow']
        hip, kn = J[f'{side}-upper-leg'], J[f'{side}-knee']
        # Arms: weight by distance out from the shoulder along x; forearm beyond the elbow.
        # Distance from the arm's own line (shoulder-elbow-hand-fingertip) keeps hips out and fingers in.
        w_arm = _smooth(s * p.x, s * sh.x - 0.25, s * sh.x + 0.45) * (1 - _smooth(_arm_dist(p, side), 0.9, 1.4))
        if w_arm > 0:
            ua = (el - sh).normalized()
            w_fore = _smooth((p - el).dot(ua), -0.35, 0.35)
            mf = _mat(_side_spec(pose, 'fore', s), s)
            ma = _mat(_side_spec(pose, 'arm', s), s)
            r = el + mf @ (q - el) if w_fore else q
            r = q.lerp(r, w_fore)
            r = sh + ma @ (r - sh)
            q = q.lerp(r, w_arm)
        # Legs: below the hip, split by side near the crotch; shin beyond the knee.
        w_leg = _smooth(hip.y + 0.35 - p.y, 0.0, 0.9) * _smooth(s * p.x, 0.0, 0.55)
        if w_leg > 0:
            ta = (kn - hip).normalized()
            w_shin = _smooth((p - kn).dot(ta), -0.45, 0.45)
            ms = _mat(_side_spec(pose, 'shin', s), s)
            mt = _mat(_side_spec(pose, 'thigh', s), s)
            r = q.lerp(kn + ms @ (q - kn), w_shin)
            r = hip + mt @ (r - hip)
            q = q.lerp(r, w_leg)
        if lean:  # bend the trunk forward at the pelvis (everything above it)
            w = _smooth(p.y, pelvis.y - 0.2, pelvis.y + 1.2)
            q = q.lerp(pelvis + _rot('X', lean) @ (q - pelvis), w)
        out.append(q)
    return out


def _to_blender(v, k):
    return Vector((v.z * k, v.x * k, v.y * k))


def _mesh(name, positions, faces, k, push=0.0, drop=0.0):
    bm = bmesh.new()
    idx = {}
    for f in faces:
        for i in f:
            if i not in idx:
                idx[i] = bm.verts.new(_to_blender(positions[i], k))
    for f in faces:
        try:
            bm.faces.new([idx[i] for i in f])
        except ValueError:
            pass
    bm.normal_update()
    if push:
        for v in bm.verts:
            v.co += v.normal * push
    for v in bm.verts:
        v.co.z -= drop
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    return o


def make_person(pose, height_m, skin, tunic, hair, hair_len=0.03, tunic_to=None, prop_pose=None, loose=0.02):
    """Body, tunic and hair for one figure. Returns (objects, joint positions in Blender space).

    prop_pose: take the returned joints from this pose instead, so a held tool can stay put while an
    animation frame moves the arm that works on it. loose: how far the garment stands off the body (metres)."""
    d = _load()
    P = _posed_positions_cached(pose)
    body_ids = [i for f in d['faces']['body'] for i in f]
    ymin = min(P[i].y for i in body_ids)
    k = height_m / 16.66  # MakeHuman units: the base adult is 16.66 units tall
    drop = ymin * k
    J = d['joints']
    objs = [_mesh('body', P, d['faces']['body'], k, drop=drop)]
    objs[0].data.materials.append(skin)
    # Tunic: a loose hide garment as the convex hull of the posed torso, from just above the knees to the
    # shoulders. A hull hides the body's shape the way a stiff hide does, and covers the lap when seated.
    lo = tunic_to if tunic_to is not None else J['l-knee'].y + 0.9
    hi = J['l-shoulder'].y + 0.1
    sh_x = J['l-shoulder'].x + 0.1
    ids = [i for i in body_ids if lo < d['verts'][i].y < hi and abs(d['verts'][i].x) < sh_x
           and _arm_dist(d['verts'][i], 'l' if d['verts'][i].x >= 0 else 'r') > 0.55]
    bm = bmesh.new()
    for i in set(ids):
        bm.verts.new(_to_blender(P[i], k) - Vector((0, 0, drop)))
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * loose
    me = bpy.data.meshes.new('tunic')
    bm.to_mesh(me)
    bm.free()
    t = bpy.data.objects.new('tunic', me)
    bpy.context.scene.collection.objects.link(t)
    sm = t.modifiers.new('soft', 'SMOOTH')
    sm.factor, sm.iterations = 0.6, 4
    for p_ in me.polygons:
        p_.use_smooth = True
    t.data.materials.append(tunic)
    objs.append(t)
    # Shoulder length at the back, cut above the brow at the front so the face shows.
    brow = J['l-eye'].y + 0.25
    hf = [f for f in d['faces']['helper-hair']
          if all(d['verts'][i].y > J['neck'].y + 0.2 and (d['verts'][i].y > brow or d['verts'][i].z < J['head'].z - 0.2)
                 for i in f)]
    h = _mesh('hair', P, hf, k, push=hair_len, drop=drop)
    h.data.materials.append(hair)
    objs.append(h)
    joints = posed_joints(prop_pose or pose, height_m)
    return objs, joints


JOINTS = ('l-hand', 'r-hand', 'head', 'l-ankle', 'r-ankle')


def posed_joints(pose, height_m, names=JOINTS):
    """Where a pose puts some joints, in Blender metres with the figure standing on z=0 (as make_person builds it)."""
    d = _load()
    P = _posed_positions_cached(pose)
    k = height_m / 16.66
    drop = min(P[i].y for f in d['faces']['body'] for i in f) * k
    return {n: _to_blender(_posed_joint(n, pose), k) - Vector((0, 0, drop)) for n in names}


def _posed_joint(name, pose):
    """Pose a joint centre with the same weights as the mesh (nearest body vertex's displacement)."""
    d = _load()
    J = d['joints']
    target = J[name]
    best = min(range(len(d['verts'])), key=lambda i: (d['verts'][i] - target).length_squared)
    P = _posed_positions_cached(pose)
    return target + (P[best] - d['verts'][best])


_posed = {}


def _posed_positions_cached(pose):
    if pose not in _posed:
        _posed[pose] = _posed_positions(pose)
    return _posed[pose]
