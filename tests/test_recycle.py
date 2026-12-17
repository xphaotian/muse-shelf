"""Only temporary local media. Each real Shell operation has a matching restore."""
import base64
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from atelier import AtelierStore
from visual_http import media_reader
from visual_library import VisualLibrary

if sys.platform == 'win32':
    import win_recycle

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')


@unittest.skipUnless(sys.platform == 'win32','Windows Shell only')
class RecycleTests(unittest.TestCase):
    def setUp(self):
        t = TemporaryDirectory(prefix='muse-bin-')
        self.addCleanup(t.cleanup)
        self.kb = Path(t.name).resolve()
        self.state = self.kb/'state'
        self.store = AtelierStore(self.state)
        self.lib = VisualLibrary(self.state,self.kb,self.store)
        self.d = self.lib.directory('ref','示例')
        self.addCleanup(self.recover)

    def recover(self):
        for space,stack in self.lib.undo.items():
            while stack:
                token = stack[-1][0]
                restored = self.lib.restore(space,token)
                if restored['token']==token:
                    self.fail(restored['problem'])
        self.assertEqual(list(self.kb.rglob('.muse-*.keep')),[])

    def action(self, op='list', **fields):
        return self.lib.handle(dict(op=op,**fields),None)

    def photo(self,name='图 #1.png'):
        p = self.d/name
        p.write_bytes(PNG)
        return p

    def test_exact_source_metadata_and_active_stream(self):
        p = self.d/'片段 A #1.mp4'
        p.write_bytes(b'\0\0\0\x1cftypmp42'+bytes(4096))
        note = p.with_suffix('.md')
        note.write_text('说明','utf8')
        cover = self.photo('片段 A #1.cover.png')
        item, = self.action()['items']
        self.store.handle(dict(**{k:item[k] for k in ('url','version','kind','title')},
                               op='update',liked=True,coverTime=0,clips=[dict(start=.5,end=1,title='落日')]))
        self.action('attach',items=self.action()['items'],name='关联')
        before = self.action()
        stat = p.stat()
        with media_reader(p) as stream:
            result = self.action('recycle',items=before['items'])
            self.assertFalse(p.exists())
            self.assertEqual(stream.read(8),b'\0\0\0\x1cftyp')
            self.assertEqual(self.action()['items'],[])
            self.assertTrue(note.is_file() and cover.is_file())
            other = VisualLibrary(self.state,self.kb,AtelierStore(self.state))
            self.assertEqual(other.snapshot(None)['items'],[])
            self.assertEqual(result['token'],self.action()['undo']['ref'])
            self.assertEqual(self.action('restore',token=result['token'])['count'],1)
            self.assertTrue(os.path.samestat(stat,p.stat()))
            self.assertEqual(before,self.action())

    def test_batch_lifo_and_independent_spaces(self):
        a,b,c = [self.photo(name+'.png') for name in 'ABC']
        ai = self.lib.directory('ai','短片')/'A.png'
        ai.write_bytes(PNG)
        rows=self.action()['items']
        one=self.action('recycle',items=rows[:2])
        two=self.action('recycle',items=[rows[2]])
        three=self.action('recycle',items=[rows[3]],space='ai')
        self.assertEqual(self.action()['items'],[])
        with self.assertRaises(ValueError):
            self.action('restore',token=one['token'])
        self.action('restore',token=two['token'])
        self.assertEqual([p.is_file() for p in (a,b,c,ai)],[False,False,True,False])
        self.assertEqual(self.action('restore',token=one['token'])['count'],2)
        self.action('restore',space='ai',token=three['token'])
        with self.assertRaises(ValueError):
            self.action('restore',token=one['token'])
        self.assertEqual(rows,self.action()['items'])

    def test_collision_is_retryable_and_never_overwrites(self):
        a=self.photo()
        token=self.action('recycle',items=self.action()['items'])['token']
        a.write_bytes(b'new content')
        blocked=self.action('restore',token=token)
        self.assertEqual((blocked['count'],blocked['token'],a.read_bytes()),(0,token,b'new content'))
        a.rename(self.d/'另存.png')
        self.assertEqual(self.action('restore',token=token)['count'],1)
        self.assertEqual(a.read_bytes(),PNG)

    def test_missing_folder_is_not_recreated(self):
        p=self.photo()
        token=self.action('recycle',items=self.action()['items'])['token']
        moved=self.d.rename(self.d.with_name('临时换名'))
        try:
            self.assertIn('原目录',self.action('restore',token=token)['problem'])
            self.assertFalse(self.d.exists())
        finally:
            moved.rename(self.d)
        self.action('restore',token=token)
        self.assertEqual(p.read_bytes(),PNG)

    def test_preflight_unauthorized_paths_replacements_and_duplicates(self):
        a=self.photo()
        item,=self.action()['items']
        for fake in [dict(item,path='../other.png'),dict(item,url='/asset?f=doc.png'),
                     dict(item,url=str(a)),dict(item,version=9),dict(item,url='/atelier/a.png')]:
            with self.assertRaises(ValueError):
                self.action('recycle',items=[item,fake])
        with self.assertRaises(ValueError):
            self.action('recycle',items=[item,item])
        with self.assertRaises(ValueError):
            self.action('recycle',items=[item],space='ai')
        a.rename(self.d/'原文件.png')
        a.write_bytes(b'replacement')
        with self.assertRaises(ValueError):
            self.action('recycle',items=[item])
        self.assertEqual(a.read_bytes(),b'replacement')
        self.assertEqual((self.d/'原文件.png').read_bytes(),PNG)

    def test_failed_shell_does_not_fall_back_to_removal(self):
        a=self.photo()
        sink=win_recycle._Progress(a,a.stat())
        self.assertLess(sink.before(None,0,None),0)
        items=self.action()['items']
        with patch('win_recycle._operation',side_effect=OSError('No bin')), self.assertRaises(ValueError):
            self.action('recycle',items=items)
        self.assertEqual(a.read_bytes(),PNG)
        with patch('win_recycle.os.link',side_effect=OSError('Not supported')), self.assertRaises(ValueError):
            self.action('recycle',items=items)
        self.assertEqual(a.read_bytes(),PNG)
        self.assertFalse(self.action()['undo'])

    def test_partial_batch_can_be_undone(self):
        a,b = self.photo('A.png'),self.photo('B.png')
        real=win_recycle.recycle
        def stop_second(path,stat):
            if path==b:
                raise ValueError('busy')
            return real(path,stat)
        with patch('win_recycle.recycle',side_effect=stop_second):
            result=self.action('recycle',items=self.action()['items'])
        self.assertEqual((result['count'],result['problem']),(1,'busy'))
        self.assertFalse(a.is_file())
        self.assertEqual(b.read_bytes(),PNG)
        self.action('restore',token=result['token'])
        self.assertEqual(a.read_bytes(),PNG)

    def test_legacy_import_keeps_star_and_does_not_leave_missing_tile(self):
        self.store.handle(dict(op='import',base64=base64.b64encode(PNG).decode(),title='旧图片'))
        rows=self.action()['items']
        token=self.action('recycle',items=rows)['token']
        self.assertEqual(self.action()['items'],[])
        self.action('restore',token=token)
        self.assertEqual(rows,self.action()['items'])


if __name__=='__main__':
    unittest.main()
