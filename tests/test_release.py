"""Offline checks for the two distributions. No running library required."""
from pathlib import Path
import os
import re
import runpy
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from desktop.build import ROOT, release_version
import serve_visual


class Release(TestCase):
    def test_downloads_point_at_the_same_release(self):
        v = release_version()
        for name in ('README.md', 'README.en.md'):
            text = (ROOT/name).read_text('utf8')
            for product in ('MuseShelf', 'MuseVisual'):
                self.assertIn(f'/releases/download/v{v}/{product}-Windows-x64.zip', text)
            for path in re.findall(r'\]\(([^):#]+)(?:#[^)]*)?\)', text):
                self.assertTrue((ROOT/path).exists(), path)
        self.assertIn(v, (ROOT/'灵感素材馆使用说明.md').read_text('utf8'))
        self.assertIn(v, (ROOT/'验收清单.html').read_text('utf8'))

    def test_standalone_is_self_contained(self):
        inventory = runpy.run_path(str(ROOT/'desktop/独立版文件.py'))['FILES']
        self.assertEqual(len(inventory),len(set(inventory)))
        self.assertTrue({'LICENSE','VERSION','灵感素材馆.exe','fonts/README.md'} <= set(inventory))
        for name in inventory:
            self.assertNotIn(Path(name).parts[0], {
                'data','inbox','个人数据','素材目录.txt','我的素材','library.py','serve.py',
                'catalog.py','index.html','examples','skills','vendor','tests','灵感收藏馆.exe'})
            if not name.startswith(('runtime/', '灵感素材馆.exe')):
                self.assertTrue((ROOT/name).is_file(), name)
        for name in re.findall(r'(?:href|src)="([^"]+)"',(ROOT/'visual.html').read_text('utf8')):
            self.assertIn(name,serve_visual.STATIC)

    def test_standalone_root_precedence(self):
        with TemporaryDirectory() as d, patch.dict(os.environ,{'MUSE_KB':''}):
            root = Path(d).resolve()
            with patch.object(serve_visual,'HERE',root):
                self.assertEqual(serve_visual.media_root(),root/'我的素材')
                (root/'素材目录.txt').write_text('test-media\n',encoding='utf-8-sig')
                self.assertEqual(serve_visual.media_root(),root/'test-media')
                os.environ['MUSE_KB'] = str(root/'external')
                self.assertEqual(serve_visual.media_root(),root/'external')
                self.assertFalse((root/'data').exists())
