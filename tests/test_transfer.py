import unittest
from unittest.mock import patch

from transfer import Transfer


class ReadingTransfer(unittest.TestCase):
    def setUp(self):
        self.bridge = Transfer()
        self.key = '1' * 32

    def send(self, op, **fields):
        return self.bridge.exchange(dict(key=self.key, op=op, **fields))

    def test_once(self):
        with self.assertRaises(ValueError):
            self.send('put', value={})
        self.send('begin')
        self.assertIsNone(self.send('take'))
        sample = {'recent': ['IDEA_001']}
        self.send('put', value=sample)
        with self.assertRaises(ValueError):
            self.send('put', value={'recent': []})
        self.assertEqual(self.send('take'), sample)
        with self.assertRaises(ValueError):
            self.send('take')

    def test_expiry(self):
        with patch('transfer.time.monotonic', return_value=1):
            self.send('begin')
            self.send('put', value={'cancelled': True})
        with patch('transfer.time.monotonic', return_value=182):
            with self.assertRaises(ValueError):
                self.send('take')
        self.assertFalse(self.bridge.pending)
