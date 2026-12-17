"""VideoTools integration against synthesized files in output/v33/engine."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from visual_library import VisualLibrary
from video_tools import VideoTools, _run, _tool, _WORKERS


ENGINE = Path(__file__).resolve().parents[2] / 'output' / 'v33' / 'engine'


class VideoToolsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ffmpeg, cls.ffprobe = _tool('ffmpeg'), _tool('ffprobe')
        if not cls.ffmpeg or not cls.ffprobe:
            raise unittest.SkipTest('Synthetic video tests require FFmpeg and FFprobe')
        ENGINE.mkdir(parents=True, exist_ok=True)
        scratch = TemporaryDirectory(prefix='video-tools-', dir=ENGINE)
        cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name).resolve()
        cls.synthetic = cls.root / 'synthetic.mp4'
        cls.image = cls.root / 'synthetic.png'
        cls.embedded = cls.root / 'embedded.mp4'
        cls.webm = cls.root / 'silent.webm'
        cls._ff('-f', 'lavfi', '-i', 'color=black:s=96x64:r=25:d=3', '-f', 'lavfi',
                '-i', 'sine=f=733:r=48000:d=3', '-vf',
                "drawbox=c=red:t=fill:enable='gte(t,0.6)',drawbox=c=blue:t=fill:enable='gte(t,1.8)'",
                '-c:v', 'libx264', '-g', '100', '-c:a', 'aac', '-shortest', str(cls.synthetic))
        cls._ff('-f', 'lavfi', '-i', 'color=lime:s=80x60', '-frames:v', '1', str(cls.image))
        cls._ff('-i', str(cls.synthetic), '-i', str(cls.image), '-map', '0', '-map', '1:v',
                '-c', 'copy', '-disposition:v:1', 'attached_pic', str(cls.embedded))
        cls._ff('-i', str(cls.synthetic), '-an', '-c:v', 'libvpx-vp9', str(cls.webm))

    @classmethod
    def _ff(cls, *args):
        return _run([cls.ffmpeg, '-hide_banner', '-nostdin', '-v', 'error', '-filter_threads',
                     '1', *args], 20, diagnostics=True).stdout

    def setUp(self):
        scratch = TemporaryDirectory(dir=self.root)
        self.addCleanup(scratch.cleanup)
        self.base = Path(scratch.name).resolve()
        self.personal = self.base / '个人数据'
        self.visual = VisualLibrary(self.personal, self.base, None)
        self.tools = VideoTools(self.visual)
        self.board = self.visual.roots['ai'] / '测试 画板'
        self.board.mkdir(parents=True)
        self.video = self.board / '演示 #1.mp4'
        shutil.copyfile(self.synthetic, self.video)

    def url(self, path):
        rows, _ = self.visual.discover()
        name = path.relative_to(self.visual.roots['ai']).as_posix()
        for row in rows:
            if row['path'] == name:
                return row['url']
            sidecar = row.get('sidecar')
            if sidecar and self.visual.file(sidecar.rsplit('/', 1)[1]) == path:
                return sidecar
        self.fail(f'Fixture did not register {name}')

    def handle(self, op='poster', **data):
        return self.tools.handle({'op': op, 'url': self.url(self.video), **data})

    def cover(self, result):
        self.assertTrue(result['poster'].startswith('/video-cover/'))
        path = self.tools.file(result['poster'].rsplit('/', 1)[1])
        self.assertTrue(path.is_file())
        return path

    def pixel(self, path):
        data = self._ff('-i', str(path), '-vf', 'scale=1:1', '-frames:v', '1', '-pix_fmt',
                        'rgb24', '-f', 'rawvideo', 'pipe:1')
        self.assertEqual(len(data), 3)
        return tuple(data)

    def test_manual_zero_sidecar_embedded_then_auto(self):
        shutil.copyfile(self.embedded, self.video)
        side = self.video.with_suffix('.cover.png')
        shutil.copyfile(self.image, side)
        side_url = self.url(side)
        manual = self.handle(time=0, sidecar=side_url)
        self.assertEqual((manual['source'], manual['time']), ('manual', 0))
        self.assertLess(max(self.pixel(self.cover(manual))), 15)
        manual = self.handle(time=0.81, sidecar=side_url)
        self.assertEqual(manual['source'], 'manual')
        self.assertAlmostEqual(manual['time'], 0.84, places=5)
        self.assertGreater(self.pixel(self.cover(manual))[0], 200)
        sidecar = self.handle(time=None, sidecar=side_url)
        self.assertEqual((sidecar['source'], sidecar['poster'], sidecar['time']), ('sidecar', side_url, None))
        embedded = self.handle()
        self.assertEqual((embedded['source'], embedded['time']), ('embedded', None))
        self.assertGreater(self.pixel(self.cover(embedded))[1], 200)

    def test_automatic_is_stable_avoids_black_and_reuses_disk_cache(self):
        with patch('video_tools.random.Random') as random_source:
            random_source.return_value.uniform.return_value = 0.1
            auto = self.handle()
        self.assertEqual((auto['source'], auto['width'], auto['height']), ('auto', 96, 64))
        self.assertAlmostEqual(auto['duration'], 3, places=2)
        self.assertTrue(auto['exportable'])
        self.assertGreaterEqual(auto['time'], 0.6)
        self.assertGreater(max(self.pixel(self.cover(auto))), 200)
        self.tools = VideoTools(self.visual)
        with patch('video_tools._read_frame', side_effect=AssertionError('decoded a cached cover')):
            self.assertEqual(self.handle(), auto)
        shutil.copyfile(self.embedded, self.video)
        replaced = self.handle()
        self.assertEqual(replaced['source'], 'embedded')
        self.assertNotEqual(replaced['poster'], auto['poster'])

    def test_webm_end_frame_and_export_without_audio(self):
        self.video = self.board / '演示.webm'
        shutil.copyfile(self.webm, self.video)
        ending = self.handle(time=3)
        self.assertEqual(ending['source'], 'manual')
        self.assertAlmostEqual(ending['time'], 2.96, places=5)
        self.assertGreater(self.pixel(self.cover(ending))[2], 200)
        clip = self.handle('export', start=0.8, end=1.2)
        tracks = _run([self.ffprobe, '-v', 'error', '-show_entries', 'stream=codec_type',
                       '-of', 'csv=p=0', clip['path']], 10).stdout.decode().splitlines()
        self.assertEqual(tracks, ['video'])
        self.assertGreater(self.pixel(clip['path'])[0], 200)

    def test_cover_file_rejects_link_and_truncated_jpeg(self):
        generated = self.cover(self.handle(time=0.8))
        copy = self.base / 'outside.jpg'
        shutil.copyfile(generated, copy)
        generated.write_bytes(b'\xff\xd8\xff' + bytes(20))
        self.assertIsNone(self.tools.file(generated.name))
        generated.unlink()
        try:
            generated.symlink_to(copy)
        except OSError as error:
            if getattr(error, 'winerror', None) != 1314:
                raise
            self.skipTest('Creating symbolic links requires Windows developer mode or privilege')
        self.assertIsNone(self.tools.file(generated.name))

    def test_player_duration_drift_is_clamped_to_actual_end(self):
        self.assertEqual(self.handle(time=3.018), self.handle(time=3))
        clip = self.handle('export', start=2.5, end=3.018)
        length = _run([self.ffprobe, '-v', 'error', '-show_entries', 'format=duration',
                       '-of', 'csv=p=0', clip['path']], 10).stdout
        self.assertAlmostEqual(float(length), .5, delta=.041)
        with self.assertRaisesRegex(ValueError, '超出'):
            self.handle(time=3.08)
        with self.assertRaisesRegex(ValueError, '超出'):
            self.handle('export', start=2.5, end=3.08)

    def test_sidecar_constraints_and_missing_tools(self):
        generic = self.board / 'poster.png'
        unrelated = self.board / 'unrelated.png'
        outside = self.board / 'nested' / self.video.with_suffix('.poster.png').name
        outside.parent.mkdir()
        for p in (generic, unrelated, outside):
            shutil.copyfile(self.image, p)
        with patch('video_tools._tool', return_value=None):
            self.assertEqual(self.handle(sidecar=self.url(generic))['source'], 'sidecar')
            generic.unlink()
            generic = self.board / 'cover.webp'
            self._ff('-i', str(self.image), str(generic))
            self.assertEqual(self.handle(sidecar=self.url(generic))['source'], 'sidecar')
            self.assertEqual(self.handle(sidecar=self.url(unrelated))['source'], 'none')
            self.assertEqual(self.handle(sidecar=self.url(outside))['source'], 'none')
            second = self.board / '另一份.mp4'
            shutil.copyfile(self.synthetic, second)
            self.assertEqual(self.handle(sidecar=self.url(generic)),
                             dict(poster='', duration=0, width=0, height=0, time=None,
                                  source='none', exportable=False))
            with self.assertRaisesRegex(ValueError, 'FFmpeg 和 FFprobe'):
                self.handle('export', start=0, end=1)
        self.assertFalse(self.personal.exists())

    def test_export_cuts_non_keyframe_preserves_audio_and_never_overwrites(self):
        digest = hashlib.sha256(self.video.read_bytes()).digest()
        payload = {'op': 'export', 'url': self.url(self.video), 'start': 1.85, 'end': 2.65, 'name': '片段.mp4'}
        with ThreadPoolExecutor(max_workers=2) as executor:
            exports = list(executor.map(self.tools.handle, (payload, payload)))
        self.assertEqual({item['name'] for item in exports}, {'片段.mp4', '片段 - 2.mp4'})
        for result in exports:
            clip = Path(result['path'])
            self.assertEqual(clip.parent, self.personal / '素材馆' / '片段导出')
            self.assertEqual(clip.name, result['name'])
            probe = json.loads(_run([self.ffprobe, '-v', 'error', '-show_streams', '-show_format',
                                     '-of', 'json', str(clip)], 10).stdout)
            self.assertEqual({s['codec_name'] for s in probe['streams']}, {'h264', 'aac'})
            self.assertAlmostEqual(float(probe['format']['duration']), 0.8, delta=0.041)
            self.assertGreater(self.pixel(clip)[2], 200)
        self.assertEqual(set(clip.parent.iterdir()), {Path(result['path']) for result in exports})
        self.assertEqual(hashlib.sha256(self.video.read_bytes()).digest(), digest)

    def test_invalid_requests_and_manifest_disguised_as_video(self):
        url = self.url(self.video)
        for bad in ('https://example.invalid' + url, url + '?raw=1', str(self.video),
                    '/visual-file/' + '0' * 64 + '.mp4', '/visual-file/../outside.mp4'):
            with self.subTest(url=bad), self.assertRaises(ValueError):
                self.tools.handle(dict(op='poster', url=bad))
        self.assertIsNone(self.tools.file('../演示 #1.mp4'))
        self.assertIsNone(self.tools.file(url.rsplit('/', 1)[-1]))
        for value in (True, '0', -1, float('nan'), float('inf'), 4):
            with self.subTest(time=value), self.assertRaises(ValueError):
                self.handle(time=value)
        for bounds in ((-1, 1), (1, 1), (2, 1), (0, 4), (False, 1)):
            with self.subTest(bounds=bounds), self.assertRaises(ValueError):
                self.handle('export', start=bounds[0], end=bounds[1])
        for name in ('../逃逸', 'C:\\abc', 'NUL.mp4', 'CONOUT$.mp4'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.handle('export', start=0, end=1, name=name)
        self.assertFalse(self.personal.exists())
        self.video.write_text('ffconcat version 1.0\nfile http://example.invalid/file.mp4\n', encoding='utf8')
        self.assertEqual(self.handle()['source'], 'none')

    def test_export_failure_cleans_partial_output_and_reveal_opens_folder(self):
        self.assertTrue(self.handle()['exportable'])

        def fail_after_write(command, timeout):
            Path(command[-1]).write_bytes(b'incomplete')
            raise OSError('simulated disk failure')

        with patch('video_tools._run', side_effect=fail_after_write), self.assertRaisesRegex(ValueError, '无法生成'):
            self.handle('export', start=0, end=1)
        folder = self.personal / '素材馆' / '片段导出'
        self.assertEqual(list(folder.iterdir()), [])
        if sys.platform == 'win32':
            with patch.object(os, 'startfile') as opener:
                self.assertEqual(self.tools.handle(dict(op='reveal-exports')), dict(ok=True))
                opener.assert_called_once_with(folder)
        else:
            with patch('video_tools.subprocess.Popen') as opener:
                self.assertEqual(self.tools.handle(dict(op='reveal-exports')), dict(ok=True))
                self.assertEqual(opener.call_args.args[0][-1], str(folder))

    def test_playback_copy_is_separate_and_lazy(self):
        before = self.handle()
        self.assertNotIn('playback',before)
        self.assertIsNone(self.tools.playback_file('../no.mp4'))
        url = self.handle('playback')['playback']
        cache = self.tools.playback_file(url.split('/')[-1])
        self.assertTrue(cache.is_file() and cache.is_relative_to(self.personal/'素材馆'/'播放缓存'))
        self.assertEqual(self.handle()['playback'], url)
        with patch('video_tools._run', side_effect=AssertionError('duplicate transcode')):
            self.assertEqual(self.handle('playback')['playback'],url)
        self.assertEqual(self.video.read_bytes(), self.synthetic.read_bytes())
        self.assertFalse((self.personal/'素材馆'/'片段导出').exists())

    def test_limits_in_flight_work(self):
        self.assertTrue(_WORKERS.acquire(blocking=False))
        self.addCleanup(_WORKERS.release)
        self.assertTrue(_WORKERS.acquire(blocking=False))
        self.addCleanup(_WORKERS.release)
        with self.assertRaisesRegex(ValueError, '繁忙'):
            self.handle()


if __name__ == '__main__':
    unittest.main()
