"""Persistent home pins and local cover images, independent of favorites and sources."""
from pathlib import Path
import hashlib, json, re


class Home:
    def __init__(self, personal):
        self.path = Path(personal) / '首页.json'
        self.folder = self.path.parent / '封面'

    def read(self):
        if not self.path.exists():
            return dict(pins={}, covers={}, revision=0)
        return json.loads(self.path.read_text(encoding='utf-8-sig'))

    def image(self, name):
        if not re.fullmatch(r'[0-9a-f]{64}\.webp', name):
            raise ValueError('无效的图片名')
        return self.folder / name

    def update(self, data, entries, raw=None):
        state = self.read()
        if state['revision'] != int(data['revision']):
            raise ValueError('首页已在其他窗口更新，请刷新后重试')
        key = data['id']
        if key not in entries:
            raise ValueError('找不到这篇文章')
        pins, covers, op = state['pins'], state['covers'], data['op']
        old = covers.get(key)
        if op == 'pin':
            index = str(data['slot'])
            if index not in ('0','1','2','3','4'):
                raise ValueError('无效的推荐位置')
            state['pins'] = {k:v for k,v in pins.items() if v != key}
            state['pins'][index] = key
        elif op == 'unpin':
            state['pins'] = {k:v for k,v in pins.items() if v != key}
        elif op == 'reset':
            covers.pop(key, None)
        elif op == 'cover':
            if not raw or raw[:4] != b'RIFF' or raw[8:12] != b'WEBP' or len(raw)>4000000:
                raise ValueError('封面格式不正确或过大')
            name = hashlib.sha256(raw).hexdigest()+'.webp'
            self.folder.mkdir(parents=True,exist_ok=True)
            image = self.image(name)
            if not image.exists():
                scratch = image.with_suffix('.tmp')
                scratch.write_bytes(raw)
                scratch.replace(image)
            covers[key] = name
        else:
            raise ValueError('未知的首页操作')
        state['revision'] += 1
        self.path.parent.mkdir(parents=True,exist_ok=True)
        tmp = self.path.with_suffix('.tmp')
        tmp.write_text(json.dumps(state,ensure_ascii=False,indent=2),encoding='utf8')
        tmp.replace(self.path)
        if old and old not in covers.values():
            try:
                self.image(old).unlink(missing_ok=True)
            except OSError:
                pass  # The previous image may still be open in another window.
        return state
