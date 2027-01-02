import json
import os
import sys
import tempfile
import types
import unittest
from unittest import mock


def _install_blender_stubs():
    bpy_mod = types.ModuleType('bpy')
    bpy_mod.ops = types.SimpleNamespace(wm=types.SimpleNamespace(), render=types.SimpleNamespace())
    bpy_mod.data = types.SimpleNamespace(materials=types.SimpleNamespace())
    bpy_mod.context = types.SimpleNamespace()

    bmesh_mod = types.ModuleType('bmesh')

    bpy_extras_mod = types.ModuleType('bpy_extras')
    object_utils_mod = types.ModuleType('bpy_extras.object_utils')
    object_utils_mod.world_to_camera_view = lambda *a, **kw: None
    bpy_extras_mod.object_utils = object_utils_mod

    mathutils_mod = types.ModuleType('mathutils')
    mathutils_mod.Vector = lambda v=(0, 0, 0): tuple(v)
    mathutils_mod.noise = types.SimpleNamespace(noise=lambda *a, **kw: 0.0)

    polyhaven_mod = types.ModuleType('polyhaven')
    polyhaven_mod.fetch = lambda *a, **kw: {}
    polyhaven_mod.fetch_model = lambda *a, **kw: {}

    mh_mod = types.ModuleType('mh')
    mh_mod.make_person = lambda *a, **kw: None
    mh_mod.POSES = {}
    mh_mod.posed_joints = lambda *a, **kw: {
        'l-ankle': types.SimpleNamespace(x=0.0),
        'r-ankle': types.SimpleNamespace(x=0.0),
    }

    return {
        'bpy': bpy_mod,
        'bmesh': bmesh_mod,
        'bpy_extras': bpy_extras_mod,
        'bpy_extras.object_utils': object_utils_mod,
        'mathutils': mathutils_mod,
        'polyhaven': polyhaven_mod,
        'mh': mh_mod,
    }


class TestBuildResumeWithOnly(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp_root = tempfile.TemporaryDirectory()
        cls._env_patch = mock.patch.dict(os.environ, {'MACROCOSM_ART_OUT': cls._tmp_root.name})
        cls._env_patch.start()
        cls._sys_modules_patch = mock.patch.dict(sys.modules, _install_blender_stubs())
        cls._sys_modules_patch.start()
        d_blender_dir = os.path.dirname(os.path.abspath(__file__))
        if d_blender_dir not in sys.path:
            sys.path.insert(0, d_blender_dir)
        import build  # noqa: E402
        cls.build = build

    @classmethod
    def tearDownClass(cls):
        cls._sys_modules_patch.stop()
        cls._env_patch.stop()
        cls._tmp_root.cleanup()

    def setUp(self):
        self.out_dir = tempfile.mkdtemp(dir=self._tmp_root.name)
        self.resume_path = os.path.join(self.out_dir, 'resume.json')
        self.jobs = [
            ('hut0', lambda mm: None, 1.2, None),
            ('hearth', lambda mm: None, 0.5, None),
            ('p0', lambda mm: None, 0.9, None),
            ('p0_out0', lambda mm: None, 0.9, None),
        ]
        self.initial_anchors = {name: [i + 1, i + 2] for i, (name, *_) in enumerate(self.jobs)}
        for name, *_ in self.jobs:
            with open(os.path.join(self.out_dir, f'{name}.png'), 'wb') as f:
                f.write(b'png-data')
        with open(os.path.join(self.out_dir, 'terrain.png'), 'wb') as f:
            f.write(b'terrain-png')

        self.proj = {'w': 2000, 'h': 1240}
        with open(os.path.join(self.out_dir, 'manifest.json'), 'w') as f:
            json.dump({'anchors': self.initial_anchors, 'projection': self.proj}, f)

        fp = self.build._fingerprint()
        with open(self.resume_path, 'w') as f:
            json.dump({'fingerprint': fp, 'anchors': dict(self.initial_anchors), 'projection': self.proj}, f)

    def test_matches_only_requires_an_explicit_matching_selection(self):
        with mock.patch.object(self.build, 'ONLY', None):
            self.assertFalse(self.build._matches_only('hut0'))
        with mock.patch.object(self.build, 'ONLY', ['hut0', 'p0']):
            self.assertTrue(self.build._matches_only('hut0'))
            self.assertTrue(self.build._matches_only('p0_out0'))
            self.assertFalse(self.build._matches_only('hearth'))

    def test_only_sprites_only_resume_rerenders_selected_sprite(self):
        rendered = []

        def fake_render_sprite(name, build_fn, target_z=1.2, border=None):
            rendered.append(name)
            return [99, 99]

        with (
            mock.patch.object(self.build, 'OUT', self.out_dir),
            mock.patch.object(self.build, 'RESUME_PATH', self.resume_path),
            mock.patch.object(self.build, 'ONLY', ['hut0']),
            mock.patch.object(self.build, 'sprite_jobs', return_value=self.jobs),
            mock.patch.object(self.build, 'render_sprite', side_effect=fake_render_sprite),
            mock.patch.object(sys, 'argv', ['build.py', '--only', 'hut0', '--sprites-only', '--resume']),
        ):
            self.build.main()

        self.assertEqual(rendered, ['hut0'])
        with open(os.path.join(self.out_dir, 'manifest.json')) as f:
            manifest = json.load(f)
        self.assertEqual(manifest['anchors']['hut0'], [99, 99])
        self.assertEqual(manifest['anchors']['hearth'], self.initial_anchors['hearth'])

    def test_resume_without_only_skips_checkpointed_sprites(self):
        rendered = []

        def fake_render_sprite(name, build_fn, target_z=1.2, border=None):
            rendered.append(name)
            return [99, 99]

        with (
            mock.patch.object(self.build, 'OUT', self.out_dir),
            mock.patch.object(self.build, 'RESUME_PATH', self.resume_path),
            mock.patch.object(self.build, 'ONLY', None),
            mock.patch.object(self.build, 'sprite_jobs', return_value=self.jobs),
            mock.patch.object(self.build, 'render_sprite', side_effect=fake_render_sprite),
            mock.patch.object(self.build, 'render_terrain', side_effect=AssertionError('should not render terrain')),
            mock.patch.object(sys, 'argv', ['build.py', '--resume']),
        ):
            self.build.main()

        self.assertEqual(rendered, [])


if __name__ == '__main__':
    unittest.main()
