"""Standard-library checks. Run from the checkout with python -m unittest discover -s tests."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class Shelf(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / 'library-test'
        self.inbox = Path(tmp.name) / 'incoming'
        self.env = dict(os.environ, MUSE_SHELF_DATA=str(self.data),
                        MUSE_SHELF_ROOT=str(ROOT), MUSE_SHELF_WETYPE=str(self.inbox))

    def command(self, *args):
        return subprocess.check_output([sys.executable, '-B', '-X', 'utf8', *args],
                                       env=self.env, cwd=ROOT, encoding='utf8')

    def test_samples_and_skills(self):
        self.command('catalog.py')
        for name in ['muse-distill','muse-recap']:
            result = json.loads(self.command(f'skills/{name}/scripts/muse.py', 'IDEA_001'))
            self.assertTrue(result['note'] and result['recap'])
            self.assertTrue(Path(result['source']).is_relative_to(self.data))
        self.command('-c', 'from catalog import Catalogue; c=Catalogue(); '
                     'assert len(c.entries)==10 and not any(e["archived"] for e in c.entries.values())')
        self.assertFalse((self.data/'个人数据').exists())

    def test_voice_sync(self):
        folder = self.inbox/'01_2026-06-01_Sample'
        folder.mkdir(parents=True)
        source = folder/'transcript.txt'
        source.write_bytes(b'Sample transcript')
        (folder/'recap.html').write_bytes(b'<html><body>Recap</body></html>')
        self.command('wetype_sync.py')
        target, = (self.data/'voice').glob('*/transcript.txt')
        before = target.stat().st_mtime_ns
        self.assertEqual(source.read_bytes(),target.read_bytes())
        self.command('wetype_sync.py')
        self.assertEqual(before,target.stat().st_mtime_ns)
        source.write_bytes(b'Changed')
        self.command('wetype_sync.py')
        self.assertEqual(target.read_bytes(),b'Changed')
        self.command('-c', 'from catalog import Catalogue; c=Catalogue(); '
                     'v,=[r for r in c.entries.values() if r["expDir"]]; '
                     'assert v["hasFrame"] and v["transcript"]=="Changed" and v["date"]=="2026-06-01"')

    def test_extraction(self):
        self.command('-c', '''from catalog import Catalogue
from extraction import Archive
c=Catalogue(); a=Archive()
a.act(c,dict(op='create',topic='Topic',question='Why?',selectedIds=['IDEA_001','IDEA_002','IDEA_003']))
''')
        folder, = (self.data/'个人数据/萃取').iterdir()
        body = b'Check [IDEA_001] against [IDEA_002].'
        (folder/'成果.md').write_bytes(body)
        ids = ['IDEA_001','IDEA_002']
        result = dict(schema='muse.extract.result/1', status='completed', batchId=folder.name,
                      resultHash='bad', includedIds=ids, skipped=[dict(id='IDEA_003', reason='out of scope')],
                      contributions=[dict(id=k,contribution='test',locator='paragraph one') for k in ids])
        file = folder/'结果.json'
        file.write_text(json.dumps(result),encoding='utf8')
        poll = 'from catalog import Catalogue; from extraction import Archive; c=Catalogue();a=Archive();a.poll(c);'
        self.command('-c', poll+'assert not a.view()["reasons"]')
        result['resultHash'] = hashlib.sha256(body).hexdigest()
        file.write_text(json.dumps(result),encoding='utf8')
        self.command('-c',poll+f'assert sorted(a.view()["reasons"])=={ids!r};a.act(c,dict(op="undo",batchId="{folder.name}"))')
        self.command('-c',poll+'assert not a.view()["reasons"]')
