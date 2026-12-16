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
        sample = json.loads(self.command('skills/muse-recap/scripts/muse.py','IDEA_002'))
        self.assertTrue(sample['recap'] and not sample['note'])
        self.assertFalse((self.data/'个人数据').exists())

    def test_recap3_publish_and_legacy_compatibility(self):
        self.command('catalog.py')
        skill = ROOT/'skills/muse-recap'
        script = skill/'scripts/muse.py'
        render = skill/'scripts/render.py'
        key = 'IDEA_001'
        entry = json.loads(self.command(script, 'read', key, '0', '8000').splitlines()[0])
        folder = Path(entry['folder'])
        self.assertTrue(folder.is_relative_to(self.data))
        page = folder/'纪要.html'
        plan = folder/'蒸馏/图解.json'
        meta = folder/'蒸馏/认知.json'
        sources = [Path(entry['source']), meta, meta.with_name('蒸馏.md')]
        before = {p: p.read_bytes() for p in sources + [page, plan]}
        self.command(render, key, plan)  # legacy blocks
        example = skill/'references/example.json'
        draft = json.loads(example.read_text('utf8'))
        for field in ('id','sourceHash','noteHash'):
            self.assertEqual(draft[field], entry[field])
        self.command(render, key, example, '--preview', self.data.parent/'preview.html')
        self.assertEqual(before, {p: p.read_bytes() for p in before})
        self.command(render, key, example, '--publish')
        result = json.loads(plan.read_text('utf8'))
        self.assertEqual((result['renderer'],result['schema']), ('3.0','muse.recap/1'))
        self.assertEqual(result['htmlHash'], hashlib.sha256(page.read_bytes()).hexdigest())
        self.assertEqual(result['noteHash'], entry['noteHash'])
        self.assertIn('class="mod practice"', page.read_text('utf8'))
        self.assertTrue(json.loads(self.command(script, key))['recap'])
        history, = (folder/'蒸馏/历史').iterdir()
        for p in (page, plan):
            self.assertEqual((history/p.name).read_bytes(), before[p])
        for p in sources:
            self.assertEqual(p.read_bytes(), before[p])
        self.command('-c', 'from catalog import Catalogue; e=Catalogue().entries["IDEA_001"]; '
                     'assert e["hasRecap"] and not e["archived"] and not e["recapStale"]')
        self.assertFalse((self.data/'个人数据').exists())

    def test_recap3_unavailable_note_and_bad_evidence(self):
        self.command('catalog.py')
        skill = ROOT/'skills/muse-recap'
        script = skill/'scripts/muse.py'
        key = 'IDEA_001'
        info = json.loads(self.command(script, key))
        folder = Path(info['folder'])
        self.assertTrue(folder.is_relative_to(self.data))
        (folder/'蒸馏/认知.json').rename(self.data.parent/'held.json')
        entry = json.loads(self.command(script, key))
        self.assertFalse(entry['note'])
        self.assertEqual(entry['noteHash'], '')
        draft = json.loads((skill/'references/example.json').read_text('utf8'))
        draft['noteHash'] = ''
        saved = [folder/'纪要.html', folder/'蒸馏/图解.json']
        original = [p.read_bytes() for p in saved]
        path = self.data.parent/'draft.json'
        path.write_text(json.dumps(draft), 'utf8')
        self.command(skill/'scripts/render.py', key, path)
        for field, invalid in [('evidence', ['引用并不存在于这篇原文。'] * 3), ('noteHash', info['noteHash'])]:
            path.write_text(json.dumps({**draft, field: invalid}), 'utf8')
            proc = subprocess.run([sys.executable, '-B', '-X', 'utf8', skill/'scripts/render.py',
                                   key, path, '--publish'], cwd=ROOT, env=self.env, capture_output=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertEqual([p.read_bytes() for p in saved], original)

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
