"""No services or real catalogue: all paths are under TemporaryDirectory."""
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import json, os, sys, tempfile, unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import zabu_setup as welcome
import zabu_filing as z
import shelf_files as shelf

class HousekeeperTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name).resolve()
        self.kb,self.state,self.box=[self.root/name for name in ('馆','个人','收件')]
        self.app=self.root/'程序'
        self.app.mkdir()
        self.kb.mkdir()
        self.box.mkdir()
        self.catalog=SimpleNamespace(entries={})
        for p in [patch.object(z,'PERSONAL',self.state),
                  patch.multiple(shelf,KB=self.kb,INDEX=self.state/'阅读与标签.json',LOG=self.state/'移动记录'),
                  patch.object(welcome,'HERE',self.app),
                  patch.dict(os.environ,{'MUSE_SHELF_DATA':''})]:
            p.start()
            self.addCleanup(p.stop)
        self.a,self.b=self.box/'one.md',self.box/'two.markdown'
        self.a.write_text('一朵花。','utf8')
        self.b.write_text('一棵树。','utf8')

    def req(self,op,**kw):
        return z.handle({'op':op,'root':str(self.box),'rel':'认知/新收录',**kw},self.catalog)

    def preview(self,*files):
        return self.req('preview',items=[{'path':str(x)} for x in files])['plans']

    def test_new_home_persists_and_no_reinitialization(self):
        home=welcome.create(str(self.kb))
        self.assertEqual(welcome.location(),home)
        self.assertTrue((self.kb/'library').is_dir())
        self.assertFalse(any((self.kb/'library').iterdir()))
        self.assertEqual(welcome.prepare(),(None,False))
        with self.assertRaises(ValueError):welcome.create(str(self.root/'second'))
        self.assertEqual(self.a.read_text('utf8'),'一朵花。')

    def test_existing_install_or_damaged_configuration_not_replaced(self):
        (self.app/'data').mkdir()
        f=self.app/'data'/'original.md'
        f.write_text('old','utf8')
        self.assertEqual(welcome.prepare(),(None,False))
        for path in (str(self.kb),str(self.box),str(self.state),str(self.root),'.'):
            with self.assertRaises(ValueError):welcome.create(path)
        self.assertEqual(f.read_text('utf8'),'old')

    def test_unavailable_library_is_not_recreated(self):
        welcome.create(str(self.kb))
        self.kb.rename(self.root/'盘符失效')
        with self.assertRaises(ValueError):welcome.prepare()
        self.assertFalse(self.kb.exists())

    def test_only_new_empty_location_and_optional_examples(self):
        from shutil import copytree
        copytree(Path(__file__).resolve().parents[1]/'examples',self.app/'examples')
        for path in (self.box,self.root,self.app/'examples',self.app/'skills'):
            with self.assertRaises(ValueError):welcome.create(str(path),True)
        home=welcome.create(str(self.app/'data'),True)
        self.assertEqual(welcome.location(),home)
        self.assertTrue((home/'library/认知/IDEA_001.md').is_file())
        self.assertFalse((self.app/welcome.MARKER).exists())
        self.assertTrue(self.a.exists())

    def test_scan_and_preview_do_not_write(self):
        (self.box/'other.txt').write_text('不入馆','utf8')
        self.assertEqual(len(self.req('scan')['files']),2)
        self.assertEqual(len(self.preview(self.a)),1)
        self.assertFalse(self.state.exists())
        self.assertFalse(any(self.kb.iterdir()))
        self.assertTrue(self.a.exists())

    def test_invalid_roots_and_reserved_names(self):
        for root in (self.kb,self.root,Path(self.box.anchor)):
            with self.assertRaises(ValueError):self.req('scan',root=str(root))
        for rel in ('','..','../A','/','CON','图片素材','_工作台','金句','AI资产库','a/assets','A/./../B',str(self.box)):
            with self.subTest(rel=rel),self.assertRaises(ValueError):self.req('destination',rel=rel)
        self.assertEqual(self.req('destination',rel=str(self.kb/'认知'))['rel'],'认知')
        with self.assertRaises(ValueError):self.preview(self.a,self.a)
        with self.assertRaises(ValueError):self.preview(*([self.a]*21))

    def test_no_changes_if_any_plan_is_stale(self):
        plans=self.preview(self.a,self.b)
        self.b.write_text('不同了','utf8')
        with self.assertRaises(ValueError):self.req('commit',items=plans)
        self.assertTrue(self.a.exists())
        self.assertFalse(any(self.kb.iterdir()))

    def test_preview_cannot_be_reused_or_redirected(self):
        plans=self.preview(self.a)
        with self.assertRaises(ValueError):self.req('commit',items=plans,rel='其他')
        moved=self.req('commit',items=plans)['moved']
        self.assertEqual(len(moved),1)
        self.assertTrue(self.b.exists())
        self.assertFalse(self.a.exists())
        with self.assertRaises(ValueError):self.req('commit',items=plans)
        shelf.handle({'op':'undo','log':moved[0]['log']},self.catalog)
        self.assertEqual(self.a.read_text('utf8'),'一朵花。')
        self.assertFalse(shelf.data()['items'])

    def test_undo_refuses_changed_content_and_occupied_source(self):
        plans=self.preview(self.a,self.b)
        moved=self.req('commit',items=plans)['moved']
        self.a.write_text('占用','utf8')
        new=Path(plans[1]['dest'])/self.b.name
        new.write_text('馆内已修改','utf8')
        for row in moved:
            with self.assertRaises(ValueError):shelf.handle({'op':'undo','log':row['log']},self.catalog)
        self.assertEqual(new.read_text('utf8'),'馆内已修改')
        self.assertEqual(self.a.read_text('utf8'),'占用')

    def test_unresolved_and_modified_attachment(self):
        self.a.write_text('![图](image.png)','utf8')
        with self.assertRaises(ValueError):self.preview(self.a)
        picture=self.box/'image.png'
        picture.write_bytes(b'1')
        plans=self.preview(self.a)
        self.assertEqual(plans[0]['count'],2)
        picture.write_bytes(b'2')
        with self.assertRaises(ValueError):self.req('commit',items=plans)
        self.assertTrue(self.a.exists())

    def test_pair_can_move_and_undo_without_touching_other_files(self):
        pack=self.box/'整包'
        pack.mkdir()
        md=pack/'整包.md'
        md.write_text('![参考](image/a.png)','utf8')
        (pack/'image').mkdir()
        (pack/'image/a.png').write_bytes(b'img')
        plans=self.preview(md)
        self.assertTrue(plans[0]['whole'])
        result=self.req('commit',items=plans)
        self.assertFalse(pack.exists())
        shelf.handle({'op':'undo','log':result['moved'][0]['log']},self.catalog)
        self.assertEqual((pack/'image/a.png').read_bytes(),b'img')
        self.assertTrue(self.a.exists())

    def test_index_failure_restores_source_and_reports_partial_batch(self):
        plans=self.preview(self.a,self.b)
        real=shelf.store
        def fail_second(p,d):
            if p==shelf.INDEX and len(d['items'])==2:raise OSError('模拟磁盘空间不足')
            real(p,d)
        with patch.object(shelf,'store',fail_second):
            result=self.req('commit',items=plans)
        self.assertIn('磁盘',result['stopped'])
        self.assertEqual(len(result['moved']),1)
        self.assertEqual(self.b.read_text('utf8'),'一棵树。')
        shelf.handle({'op':'undo','log':result['moved'][0]['log']},self.catalog)
        self.assertEqual(self.a.read_text('utf8'),'一朵花。')
