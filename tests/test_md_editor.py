"""Regression tests for md_editor.py. No catalogue or real data is loaded."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import md_editor as md


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


class MarkdownEditorTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='mde-')
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.entry, self.full = root/'文章.md', root/'全本.markdown'
        self.original = '\ufeff# 标题\r\n\r\n保留行尾空格  \n\n真实正文\r\n'.encode()
        self.entry.write_bytes(self.original)
        self.full.write_text('全文', encoding='utf-8')
        self.note, self.card = root/'蒸馏/蒸馏.md', root/'蒸馏/认知.json'
        self.note.parent.mkdir()
        self.note.write_bytes('\ufeff# 结论\r\n\r\n保留两行  \r\n<!-- distilled:WX_016 -->'.encode())
        self.meta = dict(id='WX_016', schema='muse.note/1', mdHash=sha(self.note.read_bytes()),
                         sourceHash=sha(self.original), custom=[1,'二'])
        self.card.write_bytes(json.dumps(self.meta).encode())
        self.local = dict(entry=str(self.entry),full=str(self.full),note=str(self.note))
        self.cat = SimpleNamespace(state_root=root/'personal', entries={'WX_016':dict(local=self.local, hasNote=True)},
                                   folders={'WX_016':root})

    def call(self, op='open', kind='entry', key='WX_016', **args):
        return md.handle(dict(id=key, kind=kind, op=op, **args), self.cat)

    def test_identity_noop_mixed_newlines_and_restore(self):
        x = self.call()
        self.assertFalse(self.cat.state_root.exists())
        self.assertFalse(self.call('save', text=x['text'], revision=x['revision'])['changed'])
        self.assertFalse(self.cat.state_root.exists())
        y = self.call('save', text=x['text'].replace('正文','文章'), revision=x['revision'], path=str(self.full))
        self.assertTrue(y['changed'])
        self.assertEqual(self.entry.read_bytes(), self.original.replace('正文'.encode(),'文章'.encode()))
        self.assertEqual(self.full.read_bytes(),'全文'.encode())
        self.assertTrue(self.call('save', kind='full', text='不同文档', revision=x['revision'])['conflict'])
        z = self.call('rollback', revision=y['revision'], backupId=y['backups'][0]['id'])
        self.assertEqual(z['revision'],x['revision'])
        self.assertEqual(self.entry.read_bytes(),self.original)

    def test_new_markdown_first_save_and_explicit_restore(self):
        key = 'MS_1123456789012345678'
        for file, initial in ((self.entry, b''), (self.full, b'\xef\xbb\xbf \r\n')):
            file.write_bytes(initial)
            registered = SimpleNamespace(opened={key: (file, file.parent)})
            with patch.dict(sys.modules, shelf_files=registered):
                x = self.call(key=key)
                self.assertFalse(x['text'].strip())
                self.assertEqual(file.read_bytes(), initial)
                y = self.call('save', key=key, revision=x['revision'], text='第一段\n第二段')
                self.assertEqual(self.call(key=key)['text'], '第一段\n第二段')
                if initial:
                    self.assertTrue(file.read_bytes().startswith(b'\xef\xbb\xbf'))
                    self.assertIn(b'\r\n', file.read_bytes())
                with self.assertRaises(ValueError):
                    self.call('save', key=key, text='', revision=y['revision'])
                self.assertTrue(self.call('save', key=key, text='过期', revision=x['revision'])['conflict'])
                z = self.call('rollback', key=key, revision=y['revision'], backupId=y['backups'][0]['id'])
                self.assertEqual(file.read_bytes(), initial)
                self.assertEqual(z['revision'], x['revision'])
                self.call('save', key=key, revision=z['revision'], text='再写一行')
                self.assertEqual(file.read_text('utf-8-sig'), '再写一行')

    def test_validation(self):
        for kind in ('folder','recap','trans','digest','literal','raw'):
            with self.assertRaises(ValueError):
                self.call(kind=kind)
        for key in ('WX_888','../文章','MS_123',[]):
            with self.assertRaises(ValueError):
                self.call(key=key,path=str(self.entry))
        revision = self.call()['revision']
        for value in (' \n ','a\x00b',None,'x'*(md._MAX_TEXT+1)):
            with self.assertRaises(ValueError):
                self.call('save',text=value,revision=revision)
        with patch.dict(sys.modules,library=SimpleNamespace()):
            with self.assertRaises(ValueError):
                self.call('save',text='<!-- 2026-02-30 | test -->\n\n正文',revision=revision)
        self.assertEqual(self.entry.read_bytes(),self.original)
        self.local['entry'] = str(self.entry.with_suffix('.txt'))
        with self.assertRaises(ValueError):
            self.call()
        self.local['entry'] = str(self.note)
        with self.assertRaises(ValueError):
            self.call()

    def test_temporary_registration(self):
        key = 'MS_1123456789012345678'
        registered = SimpleNamespace(opened={key:(self.entry,self.entry.parent)})
        with patch.dict(sys.modules,shelf_files=registered):
            x = self.call(key=key)
            self.call('save',key=key,text='已打开',revision=x['revision'])
            self.assertEqual(self.entry.read_text('utf-8-sig'),'已打开')
            registered.opened[key] = self.entry,self.note.parent
            with self.assertRaises(ValueError):
                self.call(key=key)
            registered.opened.clear()
            with self.assertRaises(ValueError):
                self.call(key=key,path=str(self.entry))

    def test_hardlink_and_malformed_utf8(self):
        self.entry.write_bytes(b'\xff\x80')
        with self.assertRaises(ValueError):
            self.call()
        self.entry.write_bytes(self.original)
        try:
            os.link(self.entry,self.entry.with_name('linked.md'))
        except OSError:
            self.skipTest('hardlinks unavailable')
        with self.assertRaises(ValueError):
            self.call()

    def test_note_identity_marker_and_generation_guard(self):
        self.local.pop('note')  # external collection uses cat.folders
        note, card = self.note.read_bytes(), self.card.read_bytes()
        x = self.call(kind='note')
        self.assertNotIn('distilled',x['text'])
        self.assertFalse(self.call('save','note',text=x['text'],revision=x['revision'])['changed'])
        with self.assertRaises(ValueError):
            self.call('save','note',text='正文\n<!-- distilled:WX_016 -->',revision=x['revision'])
        lock = self.note.parent/'.生成中'
        lock.touch()
        with self.assertRaises(ValueError):
            self.call('save','note',text='新文',revision=x['revision'])
        lock.unlink()
        for change in (dict(id='bad'),dict(sourceHash='invalid'),dict(mdHash='wrong'),dict(schema='bad')):
            self.card.write_bytes(json.dumps(dict(self.meta,**change)).encode())
            with self.assertRaises(ValueError):
                self.call(kind='note')
        self.card.write_bytes(card)
        y = self.call('save','note',text='更新',revision=x['revision'])
        self.assertEqual(self.note.read_bytes(),'\ufeff更新\r\n<!-- distilled:WX_016 -->'.encode())
        self.assertEqual(json.loads(self.card.read_bytes()),dict(self.meta,mdHash=sha(self.note.read_bytes())))
        z = self.call('rollback','note',revision=y['revision'],backupId=y['backups'][0]['id'])
        self.assertEqual((self.note.read_bytes(),self.card.read_bytes()),(note,card))
        self.assertEqual(z['revision'],x['revision'])
        self.assertFalse(lock.exists())

    def test_preserve_newer_annotations_on_rollback(self):
        x = self.call(kind='note')
        y = self.call('save','note',text='更新',revision=x['revision'])
        data = json.loads(self.card.read_bytes())
        self.card.write_bytes(json.dumps(dict(data,custom='later')).encode())
        self.assertTrue(self.call('rollback','note',revision=y['revision'],backupId=y['backups'][0]['id'])['conflict'])
        self.call('rollback','note',revision=self.call(kind='note')['revision'],backupId=y['backups'][0]['id'])
        self.assertEqual(json.loads(self.card.read_bytes()),dict(self.meta,custom='later'))

    def test_disk_race_after_snapshot(self):
        x = self.call()
        real = md._snapshot
        def race(*args):
            real(*args)
            self.entry.write_bytes(b'external')
        with patch.object(md,'_snapshot',race):
            self.assertTrue(self.call('save',text='mine',revision=x['revision'])['conflict'])
        self.assertEqual(self.entry.read_bytes(),b'external')

    def test_partial_failure_restores_note_and_removes_guard(self):
        x = self.call(kind='note')
        replace = os.replace
        def fail(src,dst):
            if dst == self.card:
                raise PermissionError('read-only')
            return replace(src,dst)
        with patch.object(md.os,'replace',fail):
            with self.assertRaises(PermissionError):
                self.call('save','note',text='失败',revision=x['revision'])
        self.assertEqual(self.call(kind='note')['revision'],x['revision'])
        self.assertFalse(list(self.note.parent.glob('*.tmp')))
        self.assertFalse((self.note.parent/'.生成中').exists())

    def test_retention_and_backup_validation(self):
        x = self.call()
        for i in range(12):
            x = self.call('save',text=f'版本 {i}',revision=x['revision'])
        self.assertEqual(len(x['backups']),10)
        files = list(self.cat.state_root.rglob('*.json'))
        self.assertEqual(len(files),10)
        name = x['backups'][0]['id']
        f = next(f for f in files if f.name==name)
        f.write_text(json.dumps(dict(json.loads(f.read_bytes()),document='ZmFrZQ==')),encoding='utf8')
        for backup in (name,'../other',None):
            with self.assertRaises(ValueError):
                self.call('rollback',backupId=backup,revision=x['revision'])
        self.assertEqual(self.call()['revision'],x['revision'])


if __name__=='__main__':
    unittest.main()
