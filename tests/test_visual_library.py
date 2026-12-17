"""Folder-backed image and AI asset library; temporary files only."""
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from atelier import AtelierStore
from visual_library import VisualLibrary, INBOX

PIC = b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR' + b'\0'*16
VID = b'\0\0\0\x1cftypmp42' + b'\0'*18


class VisualTest(unittest.TestCase):
    def setUp(self):
        d = TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.kb = Path(d.name).resolve()
        self.store = AtelierStore(self.kb/'personal')
        self.lib = VisualLibrary(self.kb/'personal', self.kb, self.store)
        self.cat = SimpleNamespace(entries={'A_1':dict(title='读物',assetFiles=['图.png','片.mp4'])},
                                  files={'图.png':self.kb/'图.png','片.mp4':self.kb/'片.mp4'},
                                  folders={'A_1':self.kb})
        self.cat.files['图.png'].write_bytes(PIC)
        self.cat.files['片.mp4'].write_bytes(VID)

    def post(self, op='list', **kw):
        return self.lib.handle(dict(op=op, **kw), self.cat)

    def upload(self, data=PIC, name='稿件.png', board=INBOX, space='ref', **kw):
        return self.lib.upload(io.BytesIO(data), len(data), space, board, name, **kw)

    def test_scan_is_read_only_and_skips_unselected_article(self):
        self.assertEqual(self.post()['items'], [])
        self.assertFalse(self.store.db.exists())
        self.assertFalse(self.lib.roots['ref'].exists())
        d = self.lib.directory('ref','版画')
        (d/'海报.png').write_bytes(PIC)
        (d/'演示.mp4').write_bytes(VID)
        (d.parent/'无画板.png').write_bytes(PIC)
        rows = self.post()['items']
        self.assertEqual(len(rows), 2)
        row, = (r for r in rows if r['kind']=='image')
        video, = (r for r in rows if r['kind']=='video')
        self.assertEqual(self.lib.file(video['url'][13:]), d/'演示.mp4')
        self.assertEqual(row['effectiveBoards'], ['版画'])
        self.assertEqual(self.lib.file(row['url'][13:]), d/'海报.png')
        self.assertFalse(self.lib.roots['ai'].exists())

    def test_series_sidecar_and_revision(self):
        d = self.lib.directory('ref','画板')
        for n in (1,2,3):
            (d/f'山林 ({n}).png').write_bytes(PIC)
        doc = d/'山林 (1).md'
        doc.write_text('--sref 12345',encoding='utf-8-sig')
        before = self.post()
        self.assertEqual([r['caption'] for r in before['items']], ['--sref 12345']*3)
        self.assertEqual([r['rank'] for r in before['items']], [1,2,3])
        self.assertEqual(self.post(rev=before['rev']), dict(rev=before['rev']))
        doc.write_text('重写后的内容',encoding='utf8')
        (d/'山林 (2).md').write_text('单独说明',encoding='utf8')
        self.assertEqual([r['caption'] for r in self.post(rev=before['rev'])['items']],
                         ['重写后的内容','单独说明','重写后的内容'])

    def test_manifest_group_order_and_unlisted_files(self):
        d = self.lib.directory('ref', INBOX)/'采集'
        d.mkdir()
        for name in ('001.png','002.png','003.png'):
            (d/name).write_bytes(PIC)
        data = dict(schema='muse.capture/1',title='图集',platform='xiaohongshu',text='随图文字',
                    images=['002.png','001.png','../图.png'],sourceUrl='file:///not-a-url',
                    capturedAt='2026-01-01T00:00:00Z')
        (d/'muse.json').write_text(json.dumps(data),encoding='utf8')
        a,b,c = self.post()['items']
        self.assertEqual((a['rank'],b['rank']), (1,0))
        self.assertEqual(a['series'],b['series'])
        self.assertTrue(a['series'])
        self.assertEqual((a['sourceUrl'],a['platform'],b['caption'],a['taken']), ('','小红书','随图文字',1767225600000))
        self.assertFalse(c['series'] or c['caption'])

    def test_attach_rename_keep_one_copy_and_restore_inbox(self):
        init = self.upload()
        self.post('attach',name=INBOX,items=[init])
        self.post('attach',name='画板',items=self.post()['items'])
        row, = self.post()['items']
        self.assertFalse(row['liked'])
        self.assertEqual(row['effectiveBoards'],['画板'])
        self.store.handle(dict(op='update',url=row['url'],version=row['version'],liked=True,reason='喜欢'))
        root = self.lib.roots['ref']
        (root/'画板').rename(root/'灵感')
        (root/INBOX/'稿件.png').rename(root/INBOX/'改名.png')
        row, = self.post()['items']
        self.assertEqual((row['url'],row['liked'],row['reason'],row['effectiveBoards']),
                         (init['url'],True,'喜欢',['灵感']))
        self.assertEqual(len(list(root.rglob('*.png'))),1)
        (root/'灵感').rmdir()
        self.assertEqual(self.post()['items'][0]['effectiveBoards'],[INBOX])

    def test_ai_video_and_crop_metadata(self):
        self.assertEqual(self.upload(VID,'视频.mp4')['kind'],'video')
        item = self.upload(VID,'视频.mp4','练习','ai')
        self.store.handle(dict(**item,op='update',model='演示',recipe='海面'))
        row, = (r for r in self.post()['items'] if r['space']=='ai')
        self.assertEqual((row['space'],row['kind'],row['model'],row['recipe']), ('ai','video','演示','海面'))
        orig = self.upload()
        sub = self.upload(name='局部.png',derived=True)
        self.store.handle(dict(**sub,op='update',parentUrl=orig['url'],cropRect='{"x":1}'))
        self.assertEqual(next(r for r in self.post()['items'] if r['url']==sub['url'])['parentUrl'],orig['url'])

    def test_video_sidecars_and_series(self):
        d = self.lib.directory('ref','画板')
        for n in ('山 (1).mp4','山 (2).mp4','山 (2).cover.jpg','山 (1).png','cover.jpg'):
            (d/n).write_bytes(VID if n.endswith('.mp4') else PIC)
        rows = self.post()['items']
        self.assertEqual(len(rows),4)
        self.assertFalse(any(x['series'] for x in rows))
        videos = {x['title']:x for x in rows if x['kind']=='video'}
        self.assertEqual(self.lib.file(videos['山 (2)']['sidecar'][13:]),d/'山 (2).cover.jpg')
        self.assertEqual(self.lib.file(videos['山 (1)']['sidecar'][13:]),d/'山 (1).png')
        (d/'山 (1).png').unlink()
        self.assertTrue('sidecar' not in next(x for x in self.post()['items'] if x['title']=='山 (1)'))

    def test_video_overlay_is_shared_and_validated(self):
        entry = self.upload(VID, '短片.mp4')
        clip = dict(title='推镜', start=0, end=1.2345)
        self.store.handle(dict(**entry,op='update',coverTime=0,clips=[clip,clip]))
        standalone = VisualLibrary(self.kb/'personal', self.kb, AtelierStore(self.kb/'personal'))
        video, = standalone.handle(dict(op='list'), None)['items']
        self.assertEqual((video['coverTime'],len(video['clips'])), (0,1))
        self.assertEqual(video['clips'][0]['title'],'推镜')
        for bad in [dict(clips=[dict(start=1,end=1)]),dict(coverTime=-1),dict(coverTime=True),
                    dict(clips=[dict(start=0,end=float('nan'))]),dict(clips=['x'])]:
            with self.assertRaises(ValueError):
                self.store.handle(dict(op='update',url=video['url'],version=video['version'],**bad))
        with self.assertRaises(ValueError):
            self.store.handle(dict(**entry, op='update', clips=[]))
        png = self.upload()
        self.store.handle(dict(**png,op='update',parentUrl=entry['url'],frameTime=1))
        self.assertEqual(next(r for r in self.post()['items'] if r['kind']=='image')['frameTime'],1)

    def test_explicit_article_only_and_legacy_likes(self):
        row = dict(url='/asset?f=pic.png',kind='image',articleId='A_1',title='插图')
        self.post('attach',name='图文',items=[row])
        new, = self.post()['items']
        self.assertFalse(new['liked'])
        self.assertEqual(new['articleId'],'A_1')
        self.store.handle(dict(op='collect',url='/asset?f=old.png',title='旧收藏'))
        self.store.handle(dict(op='collect',url='/asset?f=old.mp4',kind='video'))
        self.assertEqual(len(self.post()['items']),2)
        self.assertEqual(self.lib.handle(dict(op='list'),None)['items'], [])
        self.assertEqual(len(self.store.handle(dict(op='list'))['items']),3)

    def test_conflict_duplicate_and_no_overwrite(self):
        entry=self.upload()
        dup=self.upload(name='其他名字.png')
        self.assertTrue(dup['duplicate'])
        self.assertEqual(dup['url'],entry['url'])
        different=self.upload(data=PIC+b'new')
        self.assertNotEqual(entry['url'],different['url'])
        self.assertEqual(self.lib.file(entry['url'][13:]).read_bytes(),PIC)
        self.store.handle(dict(**entry,op='update',liked=True))
        with self.assertRaises(ValueError):
            self.store.handle(dict(**entry,op='update',liked=False))

    def test_bad_paths_aborts_and_media(self):
        for name in ('..','.hidden','D:','a/b','a\\b','aux','abc.'):
            with self.assertRaises(ValueError):
                self.post('board',name=name)
        self.assertIsNone(self.lib.file('../图.png'))
        with self.assertRaises(ValueError):
            self.upload(b'bad media'*5)
        with self.assertRaises(ValueError):
            self.lib.upload(io.BytesIO(PIC),len(PIC)+5,'ref',INBOX,'test.png')
        self.assertFalse(list(self.lib.roots['ref'].rglob('*.png')))
        self.assertFalse(list(self.lib.roots['ref'].rglob('.import-*')))


if __name__ == '__main__':
    unittest.main()
