"""Tests use a private disposable root; neither serve nor catalogue is imported."""
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from atelier import AtelierStore, MAX_BYTES


PNG = ('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk'
       '+A8AAQUBAScY42YAAAAASUVORK5CYII=')
URL = '/asset?f=collections%2F%E7%94%BB%20%231.jpg'


class AtelierTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='atelier-', dir=Path(__file__).resolve().parent)
        self.addCleanup(temp.cleanup)
        self.personal = Path(temp.name) / 'personal'
        self.store = AtelierStore(self.personal)
        self.call = self.store.handle

    def test_empty_is_read_only(self):
        self.assertEqual(self.call({'op': 'list'}), {'items': []})
        self.assertFalse(self.personal.exists())

    def test_collect_and_edit(self):
        req = dict(op='collect', url=URL, articleId='WX_001', title='山')
        original = self.call(req)['item']
        self.assertTrue(original['liked'])
        edited = self.call(dict(op='update', url=URL, version=original['version'],
                                title='雾', albums=[' 墨 ', '留白', '墨'], reason=' 色调 '))['item']
        self.assertEqual(edited['albums'], ['墨', '留白'])
        self.assertEqual(edited['reason'], '色调')
        self.assertEqual(self.call(req)['item'], edited)
        with self.assertRaises(ValueError):
            self.call(dict(op='update', version=original['version'], url=URL, liked=False))
        self.assertEqual(AtelierStore(self.personal).handle({'op': 'list'})['items'], [edited])

    def test_video_and_hidden(self):
        url = '/asset?f=clips%2Fwind.MOV'
        req = dict(op='update', url=url, version=0, kind='video', hidden=True, articleId='X_001')
        item = self.call(req)['item']
        self.assertEqual(item['kind'], 'video')
        req.update(version=item['version'], liked=True, hidden=False)
        self.assertFalse(self.call(req)['item']['hidden'])

    def test_upload_identity(self):
        req = dict(op='import', title='风景', base64=PNG)
        raw = base64.b64decode(PNG)
        key = hashlib.sha256(raw).hexdigest() + '.png'
        item = self.call(req)['item']
        self.assertEqual(item['url'], '/atelier/' + key)
        self.assertEqual(self.store.file(key).read_bytes(), raw)
        self.assertTrue(self.call(dict(req, title='另一个名字'))['duplicate'])
        self.assertEqual(len(self.call({'op': 'list'})['items']), 1)
        self.assertEqual(item, self.call(req)['item'])
        self.store.file(key).unlink()
        self.call(req)
        self.assertEqual(self.store.file(key).read_bytes(), raw)

    def test_bad_input(self):
        for key in ('..', '../' + 'b'*64 + '.png', 'a'*64 + '.svg', 'a'*64 + '.jpg/..', '', None):
            with self.assertRaises(ValueError):
                self.store.file(key)
        for url in ('https://example.org/a.png', '/asset?f=note.md', '//abc/a.jpg',
                    '/frame/x/../a.jpg', '/art/%2e%2e/a.jpg', '/atelier/no', 'javascript:alert(0)'):
            with self.assertRaises(ValueError):
                self.call(dict(op='collect', url=url))
        for value in ('***', base64.b64encode(b'<svg onload="test"></svg>').decode(),
                      'A' * (MAX_BYTES * 4 // 3 + 12)):
            with self.assertRaises(ValueError):
                self.call(dict(op='import', base64=value))
        for bad in (dict(albums=[' ']), dict(albums='A'), dict(reason='x'*1001), dict(liked=1)):
            with self.assertRaises(ValueError):
                self.call(dict(op='update', url=URL, version=0, **bad))
        self.assertEqual(self.call({'op': 'list'})['items'], [])

    def test_concurrent_writes(self):
        def write(n):
            return AtelierStore(self.personal).handle(dict(op='collect', url=f'/asset?f={n}.jpg'))
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(write, range(12)))
        self.assertEqual(len(self.call({'op': 'list'})['items']), 12)


if __name__ == '__main__':
    unittest.main()
