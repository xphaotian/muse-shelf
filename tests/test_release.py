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

    def test_feedback_and_reader_storage_follow_the_release(self):
        version = release_version()
        self.assertIn('灵感收藏馆 '+version+' ·', (ROOT/'zabu.js').read_text('utf8'))
        ignored = (ROOT/'.gitignore').read_text('utf8').splitlines()
        for folder in ('收藏夹', '.muse-reading'):
            self.assertIn('/'+folder+'/',ignored)
        for lang in ('','.en'):
            path = 'docs/upgrade-'+version+lang+'.md'
            self.assertIn(path,(ROOT/'serve.py').read_text('utf8'))
            self.assertIn('自由阅读.json',(ROOT/path).read_text('utf8'))

    def test_setup_instructions_keep_desktop_launch_manual(self):
        version = release_version()
        for lang, instruction in [('', '由我在文件夹双击'), ('.en', 'I will double-click')]:
            guide = (ROOT/f'docs/upgrade-{version}{lang}.md').read_text('utf8')
            readme = (ROOT/f'README{lang}.md').read_text('utf8')
            job = readme.split('```text')[1].split('```')[0]
            self.assertIn(job, guide)
            self.assertIn(instruction, job)
            self.assertIn(f'/releases/tag/v{version}', job)
            self.assertIn('MUSE_SHELF_DATA', guide)
            self.assertIn('.muse-library.json', guide)

    def test_startup_sources_in_both_build_paths(self):
        inventory = runpy.run_path(str(ROOT/'desktop/独立版文件.py'))['FILES']
        for f in ('LocalService.cs', 'Startup.cs', 'Reader.cs', 'ReaderPass.cs', 'Recovery.cs'):
            self.assertIn('desktop/'+f, inventory)
            for builder in ('编译.ps1', 'build.py'):
                self.assertIn(f, (ROOT/'desktop'/builder).read_text('utf-8-sig'))

    def test_standalone_is_self_contained(self):
        inventory = runpy.run_path(str(ROOT/'desktop/独立版文件.py'))['FILES']
        self.assertEqual(len(inventory),len(set(inventory)))
        self.assertTrue({'LICENSE','VERSION','灵感素材馆.exe','fonts/README.md'} <= set(inventory))
        for name in inventory:
            self.assertNotIn(Path(name).parts[0], {
                'data','inbox','个人数据','素材目录.txt','我的素材','library.py','serve.py',
                'catalog.py','index.html','reading_store.py','free-read.js','free-read.css','examples','skills','vendor','tests','灵感收藏馆.exe'})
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
