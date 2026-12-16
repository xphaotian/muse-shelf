"""Isolated tests for personal project files and selected exports."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from zipfile import ZipFile
from io import BytesIO
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from project_store import ProjectStore


class ProjectTests(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.db = ProjectStore(self.root/'state')
        self.data = self.db.handle(dict(op='create', title='测试', revision=0))
        self.project = self.data.pop('current')

    def update(self, op, **args):
        self.data = self.db.handle(dict(op=op, revision=self.data['revision'],
                                        project=self.project, **args))
        self.assertEqual(self.data.pop('current'), self.project)
        return self.data['projects'][0]['items'] if self.data['projects'] else []

    def test_order_and_conflict(self):
        note = dict(kind='note', title='随手记', text='今天试试')
        first = self.update('add',item=note)[0]
        with self.assertRaises(ValueError):
            self.update('add',item=note)
        with self.assertRaises(ValueError):
            self.db.handle(dict(op='delete', project=self.project, revision=1))
        second = self.update('add',item=dict(note,text='另一个角度'))[1]
        self.assertEqual(self.update('move',id=second['id'],step=-1), [second,first])
        self.assertEqual(self.update('remove',id=first['id']),[second])
        self.assertEqual(ProjectStore(self.db.file.parent).read(),self.data)
        self.assertTrue(self.db.file.with_suffix('.bak.json').is_file())
        self.assertEqual(self.update('delete'),[])

    def test_only_selected_media(self):
        f = self.root/'original.png'
        f.write_bytes(b'unmodified')
        x = self.update('add',item=dict(kind='image', title='插画', url='/asset?f=one'))[0]
        self.update('add',item=dict(kind='image', title='未选择', url='/asset?f=other'))
        d = dict(project=self.project, revision=3, body='只打包勾选的图片', selected=[x['id']])
        with ZipFile(BytesIO(self.db.bundle(d,{'one':f},None))) as z:
            self.assertEqual(set(z.namelist()),{'任务资料.md','media/01.png'})
            self.assertEqual(z.read('media/01.png'),b'unmodified')
        with self.assertRaises(ValueError):
            self.db.bundle(d,{},None)
        self.assertEqual(f.read_bytes(),b'unmodified')

    def test_unregistered_sources(self):
        for url in ['https://example.org/a.png', 'file:///C:/image.png','']:
            with self.assertRaises(ValueError):
                self.update('add',item=dict(kind='image',title='示例',url=url))
        self.assertEqual(self.data,self.db.read())

    def test_board_import_is_atomic_and_reuses_media(self):
        pics = [dict(kind='image', title=str(i), url='/asset?f='+str(i)) for i in range(13)]
        self.update('add', item=pics[0])
        for invalid in [pics, [pics[1], dict(pics[2], url='')]]:
            with self.assertRaises(ValueError):
                self.update('add', items=invalid)
            self.assertEqual(self.db.read(), self.data)
        rows = self.update('add', items=[pics[1], dict(pics[0], text='新的喜欢理由'), pics[2]])
        self.assertEqual([x['title'] for x in rows], ['0', '1', '2'])
        self.assertEqual(rows[0]['text'], '')
        self.assertEqual(self.data['revision'], 3)
