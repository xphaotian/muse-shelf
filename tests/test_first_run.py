"""Exercise the public welcome flow and agent handoff with disposable homes."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
import json
import os
import subprocess
import sys

from install_zabu import BUNDLE, FILES, install

ROOT = Path(__file__).resolve().parents[1]


class PrivateInstall(TestCase):
    def test_skill_retries_without_replacing_any_files(self):
        with TemporaryDirectory() as work:
            home = Path(work).resolve()
            with self.assertRaises(ValueError):
                install(home)
            (home/'.workbuddy').mkdir()
            install(home)
            dest = home/'.workbuddy/skills/muse-zabu'
            self.assertEqual({p.relative_to(dest).as_posix() for p in dest.rglob('*') if p.is_file()},set(FILES))
            for f in FILES:
                self.assertEqual((dest/f).read_bytes(),(BUNDLE/f).read_bytes())
            self.assertIn('未改动',install(home))
            (dest/'SKILL.md').write_text('custom','utf8')
            with self.assertRaises(ValueError):
                install(home)
            self.assertEqual((dest/'SKILL.md').read_text('utf8'),'custom')

    def test_expert_setup_is_public_and_documented(self):
        text = (ROOT/'维护/扎布专家.txt').read_text('utf8')
        for item in ('藏书人','zhabu','muse-zabu','【书房接入·4.3】'):
            self.assertIn(item,text)
        self.assertNotRegex(text,r'松烟-[0-9]{6}')
        version = (ROOT/'VERSION').read_text('utf8').strip()
        for path in ['README.md','README.en.md',f'docs/upgrade-{version}.md',f'docs/upgrade-{version}.en.md']:
            t = (ROOT/path).read_text('utf8')
            for item in ['SHA256SUMS.txt','MuseShelf-Windows-x64.zip','install_zabu.py','扎布专家.txt','藏书人','核对并连接']:
                self.assertIn(item,t,path)

    def test_filed_source_visible_to_both_skills_without_archiving(self):
        with TemporaryDirectory() as work:
            base = Path(work).resolve()
            data = base/'馆'
            data.mkdir()
            source = base/'收件/文章.md'
            source.parent.mkdir()
            source.write_text('# 一幅画\n\n一个虚构例子，用来测试。','utf8')
            env = dict(os.environ,MUSE_SHELF_DATA=str(data),MUSE_SHELF_ROOT=str(ROOT))
            def run(*args):
                return subprocess.check_output([sys.executable,'-B','-X','utf8',*args],env=env,cwd=ROOT,encoding='utf8')
            result = json.loads(run('-c', """
import json,sys
from catalog import Catalogue
from zabu_filing import handle
a=Catalogue()
p=dict(root=sys.argv[1],rel='写作/来稿')
items=handle(dict(p,op='preview',items=[{'path':sys.argv[2]}]),a)['plans']
item=handle(dict(p,op='commit',items=items),a)['moved'][0]
b=Catalogue(a)
assert not b.entries[item['id']]['archived']
print(json.dumps(item))
""",source.parent,source))
            for skill in ('muse-distill','muse-recap'):
                row = json.loads(run('skills/'+skill+'/scripts/muse.py',result['id']))
                self.assertTrue(Path(row['source']).is_relative_to(data/'library/写作'))
            run('-c',"""
import sys,shelf_files
from catalog import Catalogue
a=Catalogue()
shelf_files.handle(dict(op='undo',log=sys.argv[1]),a)
assert not Catalogue(a).entries
""",result['log'])
            self.assertTrue(source.exists())
