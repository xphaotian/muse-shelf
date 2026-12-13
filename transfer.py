"""Single-use, memory-only transfer between the local browser and desktop reader."""
import time
import re


class Transfer:
    def __init__(self):
        self.pending = {}

    def exchange(self, body):
        now = time.monotonic()
        self.pending = {k:v for k,v in self.pending.items() if v[0] > now}
        key = body.get('key', '')
        if not re.fullmatch('[a-f0-9]{32}', key):
            raise ValueError('无效的导入请求')
        op = body['op']
        if op == 'begin' and key not in self.pending and len(self.pending) < 8:
            self.pending[key] = (now + 180, None)
            return True
        if key not in self.pending:
            raise ValueError('请回到桌面版重新发起导入')
        expiry, value = self.pending[key]
        if op == 'put' and value is None and isinstance(body['value'], dict):
            self.pending[key] = (expiry, body['value'])
            return True
        if op == 'take':
            if value is not None:
                del self.pending[key]
            return value
        raise ValueError('本次导入已结束')
