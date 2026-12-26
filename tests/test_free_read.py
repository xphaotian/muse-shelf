"""v5 document copy semantics. No live HTTP, OS associations or personal directories."""
import hashlib
import os
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import reading_store as store
import zabu_setup
import shelf_files


class ReadingTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
        self.home=self.root/'work'
        self.home.mkdir()
        self.state=self.home/'state'
        self.default=self.home/'收藏夹'
        self.src=self.root/'source'
        self.src.mkdir()
        self.data=store.load_index(self.state)
        self.text='野渡无人舟自横。'.encode()
        self.file=self.src/'文章 1.md'
        self.file.write_bytes(self.text)
        self.key=store.identity(self.file)
        for m in [patch.multiple(store,ROOT=self.home,DEFAULT=self.default),
                  patch.object(shelf_files,'opened',{'MS_1':(self.file,self.src)})]:
            m.start()
            self.addCleanup(m.stop)

    def act(self,op,**kw):
        key=kw.pop('key',self.key)
        raw=kw.pop('raw',self.text)
        return store.update(self.data,dict(op=op,key=key,**kw),io.BytesIO(raw),len(raw),True)

    def test_read_or_like_never_imports(self):
        self.assertFalse(self.state.exists())
        self.act('like',value=True,title='野渡',name=self.file.name)
        self.assertTrue(self.data['items'][self.key]['liked'])
        self.assertFalse(self.default.exists())
        with self.assertRaises(ValueError):
            self.act('read')

    def test_copy_not_move_and_undo(self):
        self.act('copy',name='文件.pdf')
        dest=self.act('read')
        self.act('remove')
        self.assertEqual(dest.read_bytes(),self.text)
        with self.assertRaises(ValueError):
            self.act('read')
        self.act('restore')
        self.assertEqual(self.act('read'),dest)
        self.assertEqual(self.file.read_bytes(),self.text)

    def test_duplicates_collision_and_old_location(self):
        self.default.mkdir()
        (self.default/'示例.epub').write_bytes(b'other')
        self.act('copy',name='示例.epub')
        p=self.act('read')
        self.assertEqual(p.name,'示例 (2).epub')
        self.act('group',group=' 稍后读 ')
        self.act('like',value=True)
        self.act('folder',folder=str(self.src))
        self.act('copy',name='renamed.epub')
        self.assertEqual(self.act('read'),p)
        self.assertFalse((self.src/'renamed.epub').exists())
        self.assertEqual((self.default/'示例.epub').read_bytes(),b'other')
        self.assertEqual(self.data['items'][self.key]['group'],'稍后读')
        new=b'another'
        key=store.fingerprint(io.BytesIO(new),len(new))
        self.act('copy',name='资料.docx',key=key,raw=new)
        self.assertEqual(self.act('read',key=key).parent,self.src)
        self.act('folder',folder='')
        self.assertFalse(self.data['folder'])

    def test_changed_copy_and_invalid_name(self):
        for name in ('../a.pdf','x.js','x.pdf:extra','C:/files/x.pdf','aux.pdf'):
            with self.assertRaises(ValueError):
                self.act('copy',name=name)
        with self.assertRaises(ValueError):
            self.act('copy',name='a.pdf',raw=b'changed')
        self.assertFalse(self.data['items'])
        self.act('copy',name='abc.pdf')
        dest=self.act('read')
        dest.write_bytes(b'now different')
        with self.assertRaises(ValueError):
            self.act('read')
        self.act('copy',name='abc.pdf')
        self.assertEqual(self.act('read').read_bytes(),self.text)
        self.assertEqual(dest.read_bytes(),b'now different')

    def test_pre_library_collection_is_not_onboarding(self):
        self.act('copy',name='a.pdf')
        with patch.object(zabu_setup,'HERE',self.home), patch.dict(os.environ,MUSE_SHELF_DATA=''):
            pending = zabu_setup.reading_state()
            store.persist(pending,self.data)
            self.assertFalse(zabu_setup.location().exists())
            new = zabu_setup.create(str(self.home/'data'))
            self.assertEqual(zabu_setup.location(),new)
            self.assertEqual(store.load_index(new/'个人数据'),self.data)
            self.assertFalse((pending/store.INDEX).exists())
            self.assertEqual(self.act('read').read_bytes(),self.text)

    def test_external_onboarding_keeps_favorites_and_examples(self):
        with patch.object(zabu_setup,'HERE',self.home), patch.dict(os.environ,MUSE_SHELF_DATA=''):
            for folder in ['library','config']:
                (self.home/'examples'/folder).mkdir(parents=True)
            (self.home/'examples/library/EX_1.md').write_bytes(self.text)
            self.act('like',value=True)
            store.persist(zabu_setup.reading_state(),self.data)
            external = self.root/'external'
            zabu_setup.create(str(external),examples=True)
            self.assertEqual(zabu_setup.location(),external)
            self.assertFalse((self.home/'data').exists())
            self.assertEqual((external/'library/EX_1.md').read_bytes(),self.text)
            self.assertEqual(store.load_index(external/'个人数据'),self.data)
            self.assertFalse(self.default.exists())
            with self.assertRaises(ValueError):
                zabu_setup.create(str(self.root/'second'))
            (self.home/'data').mkdir()
            with self.assertRaises(ValueError):
                zabu_setup.location()

    def test_reject_nonempty_target_keeps_pending_index(self):
        with patch.object(zabu_setup,'HERE',self.home), patch.dict(os.environ,MUSE_SHELF_DATA=''):
            self.act('like',value=True)
            pending = zabu_setup.reading_state()
            store.persist(pending,self.data)
            with self.assertRaises(ValueError):
                zabu_setup.create(str(self.src))
            self.assertEqual(store.load_index(pending),self.data)
            self.assertEqual(self.file.read_bytes(),self.text)
            self.assertFalse(zabu_setup.location().exists())

    def test_md_snapshot_keeps_local_media(self):
        (self.src/'图').mkdir()
        pic=self.src/'图/01.png'
        pic.write_bytes(b'img')
        self.file.write_text('![小桥](图/01.png)\n','utf8')
        self.key=store.identity(self.file)
        self.act('article',id='MS_1')
        copy=self.act('read')
        self.assertNotEqual(copy,self.file)
        self.assertEqual((copy.parent/'图/01.png').read_bytes(),pic.read_bytes())
        store.persist(self.state,self.data)
        self.file.write_bytes(b'changed original')
        store.edited_copy(self.state,self.file,store.identity(self.file))
        self.assertEqual(store.load_index(self.state),self.data)
        copy.write_bytes(b'edited snapshot')
        new=store.identity(copy)
        store.edited_copy(self.state,copy,new)
        self.assertIn(new,store.load_index(self.state)['items'])
        self.assertEqual(pic.read_bytes(),b'img')

    def test_cross_chunk_identity(self):
        raw=b'x'*(8*1024**2)+b'y'
        want=hashlib.sha256((str(len(raw))+':'+hashlib.sha256(raw[:-1]).hexdigest()+
                             hashlib.sha256(raw[-1:]).hexdigest()).encode()).hexdigest()
        self.assertEqual(store.fingerprint(io.BytesIO(raw),len(raw)),want)
        with self.assertRaises(ValueError):
            store.fingerprint(io.BytesIO(b'short'),10)


if __name__=='__main__':
    unittest.main()
