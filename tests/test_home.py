import tempfile
import unittest
from pathlib import Path
from home import Home


class HomeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Home(tmp.name)
        self.favorites = Path(tmp.name)/'精品.json'
        self.favorites.write_bytes(b'{}')

    def change(self, op, revision, key='A', raw=None, **fields):
        return self.home.update(dict(id=key, op=op, revision=revision, **fields), {'A', 'B'}, raw)

    def test_slots_and_revision(self):
        self.change('pin', 0, slot=2)
        self.assertEqual(self.change('pin', 1, slot=4)['pins'], {'4': 'A'})
        with self.assertRaises(ValueError):
            self.change('unpin', 1)
        self.assertEqual(self.home.read()['pins'], {'4': 'A'})
        self.assertEqual(self.change('unpin', 2)['pins'], {})
        self.assertEqual(self.favorites.read_bytes(), b'{}')

    def test_shared_cover_kept_until_last_reset(self):
        raw = (Path(__file__).resolve().parents[1]/'art/edition-00.webp').read_bytes()
        name = self.change('cover', 0, raw=raw)['covers']['A']
        self.change('cover', 1, 'B', raw)
        self.change('reset', 2)
        self.assertEqual(self.home.image(name).read_bytes(), raw)
        self.change('reset', 3, 'B')
        self.assertFalse(self.home.image(name).exists())
        self.assertEqual(self.favorites.read_bytes(), b'{}')

    def test_invalid_operations_leave_state_untouched(self):
        with self.assertRaises(ValueError):
            self.change('pin', 0, slot=5)
        with self.assertRaises(ValueError):
            self.change('pin', 0, 'unknown', slot=0)
        with self.assertRaises(ValueError):
            self.change('cover', 0, raw=b'not an image')
        self.assertEqual(self.home.read()['revision'], 0)
