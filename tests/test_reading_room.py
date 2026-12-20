"""Book locations are additive, never a substitute for existing quote metadata."""
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from book_assets import is_book_asset, READER
from quotes_store import QuoteStore


class ReadingRoomTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.store = QuoteStore(base/'金句', base/'个人')
        self.anchor = dict(mode='book', article='BK_'+'f'*64, part='2', start='145',
                           exact='一朵花。', heading='第 2 页', before='遇到', after='向阳。',
                           bookTitle='隔离读物', author='示范', format='pdf', stamp='2026-12-16T00:00:00Z')

    def save(self, **kw):
        return self.store.update(dict(op='save', revision=self.store.snapshot()['revision'], **kw))

    def test_promote_and_comment_keep_original_anchor(self):
        draft = self.save(text=self.anchor['exact'], anchor=self.anchor, source='《隔离读物》')
        note = self.save(id=draft['savedId'], tags=['#认知判断'], context='这是我的想法')
        edit = self.save(id=note['savedId'], context='后来补上的想法')
        self.assertEqual(edit['items'][0]['tags'], ['#认知判断'])
        self.assertEqual(edit['items'][0]['anchor'], self.anchor)
        self.assertEqual(self.store.snapshot()['items'][0]['context'], '后来补上的想法')

    def test_invalid_anchor_cannot_replace_valid_one(self):
        saved = self.save(text=self.anchor['exact'], anchor=self.anchor)
        for change in [dict(path='local.pdf'), dict(article='OTHER'), dict(part='-1'),
                       dict(start='3.5'), dict(part=0), dict(start=None)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.save(id=saved['savedId'], anchor={**self.anchor, **change})
        self.assertEqual(self.store.snapshot()['items'], saved['items'])

    def test_duplicate_in_different_book_keeps_first_source(self):
        saved = self.save(text=self.anchor['exact'], anchor=self.anchor)
        hit = self.save(text=self.anchor['exact'], anchor={**self.anchor, 'article':'BK_'+'a'*64})
        self.assertEqual(hit['duplicateId'], saved['savedId'])
        self.assertEqual(self.store.snapshot()['items'], saved['items'])

    def test_static_assets_never_include_private_documents_or_native_helper(self):
        root = Path(__file__).resolve().parents[1]
        for f in READER:
            self.assertTrue((root/'books'/f).is_file(), f)
            self.assertTrue(is_book_asset(root, root/'books'/f))
        for f in ('books/draft.epub', 'books/test.pdf', 'desktop/ReadingTask.ps1', '个人数据/金句定位.json'):
            self.assertFalse(is_book_asset(root, root/f))
