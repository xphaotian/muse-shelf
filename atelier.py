"""Personal, local-only media library. Never opens a catalogue or source file."""
import base64
import binascii
from contextlib import closing
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
from tempfile import NamedTemporaryFile
import time
from urllib.parse import parse_qs, unquote, urlsplit


# Reserve room for JSON and the title within a 24,000,000 byte POST.
MAX_BYTES = 17 * 1024 * 1024
_KEY = re.compile(r'[a-f0-9]{64}\.(?:jpg|png|gif|webp|avif|bmp)')
_ARTICLE = re.compile(r'[\w.-]{1,160}')


def _linked(path):
    # Path.resolve() can change mid-creation on Windows. The personal root
    # is trusted; every child below it is either fixed or a validated key.
    return path.is_symlink() or getattr(path, 'is_junction', lambda: False)()


def _text(value, length, name):
    if not isinstance(value, str) or len(value) > length or '\0' in value:
        raise ValueError(name + '格式或长度不正确')
    return value.strip()


def _source(value, kind):
    """Only accept existing app endpoints. Never resolve a client-supplied path."""
    url = _text(value, 8192, '素材地址')
    parts = urlsplit(url)
    path = unquote(parts.path)
    extensions = r'jpe?g|png|webp|avif|gif|bmp|svg' if kind == 'image' else r'mp4|mov|m4v|webm|ogv'
    ext = re.compile(r'\.(?:' + extensions + r')$', re.I)
    if (not url.startswith('/') or url.startswith('//') or parts.netloc or parts.fragment
            or '\\' in path or '//' in path or any(x in ('.', '..') for x in path.split('/'))
            or any(ord(c) < 32 for c in url + path)):
        raise ValueError('素材地址不正确')
    if not parts.query and re.fullmatch(r'/visual-file/[a-f0-9]{64}\.(?:jpg|jpeg|png|gif|bmp|avif|webp|mp4|webm|m4v|mov)',path) and ext.search(path):
        return url
    if parts.path == '/asset':
        values = parse_qs(parts.query, max_num_fields=4)
        if set(values) == {'f'} and len(values['f']) == 1 and ext.search(values['f'][0]):
            return url
    elif not parts.query:
        if kind == 'image' and (re.fullmatch(r'/cover/[\w.-]+', path)
                                or (path.startswith('/art/') and ext.search(path))):
            return url
        if re.fullmatch(r'/frame/[\w.-]+/.+', path) and ext.search(path):
            return url
    raise ValueError('请选择馆藏中的图片或视频')


def _seconds(value):
    if type(value) not in (float, int) or not 0 <= value <= 604800 or not math.isfinite(value):
        raise ValueError('视频时间无效')
    return round(value, 3)


def _clips(values):
    if not isinstance(values, list) or len(values) > 300:
        raise ValueError('每段视频最多保存 300 个片段')
    clips = {}
    for value in values:
        if not isinstance(value, dict):
            raise ValueError('视频片段无效')
        start, end = _seconds(value.get('start')), _seconds(value.get('end'))
        if end <= start:
            raise ValueError('终点必须晚于起点')
        clips[start, end] = dict(start=start, end=end, title=_text(value.get('title', ''), 100, '片段名'))
    return [clips[k] for k in sorted(clips)]


def _decode(value):
    if not isinstance(value, str) or len(value) > 4 * ((MAX_BYTES + 2) // 3):
        raise ValueError('单张图片不能超过 17 MiB')
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError('图片编码不正确') from None
    if not 16 <= len(raw) <= MAX_BYTES:
        raise ValueError('图片不完整或过大')
    # The browser decodes before upload. Ignore the supplied filename / MIME.
    if raw.startswith(b'\x89PNG\r\n\x1a\n') and raw[12:16] == b'IHDR':
        ext = 'png'
    elif raw.startswith(b'\xff\xd8\xff') and b'\xff\xd9' in raw[-4096:]:
        ext = 'jpg'
    elif raw[:6] in (b'GIF87a', b'GIF89a'):
        ext = 'gif'
    elif raw.startswith(b'RIFF') and raw[8:16] in (b'WEBPVP8 ', b'WEBPVP8L', b'WEBPVP8X'):
        ext = 'webp'
    elif raw[4:8] == b'ftyp' and raw[8:12] in (b'avif', b'avis'):
        ext = 'avif'
    elif raw.startswith(b'BM') and len(raw) >= 26 and int.from_bytes(raw[2:6], 'little') == len(raw):
        ext = 'bmp'
    else:
        raise ValueError('仅支持 JPG、PNG、GIF、WebP、AVIF、BMP 图片')
    return hashlib.sha256(raw).hexdigest() + '.' + ext, raw


class AtelierStore:
    """Instantiate with STATE.parent. No I/O on construction or empty list."""
    def __init__(self, personal):
        self.root = Path(personal).absolute() / '素材馆'
        self.db = self.root / 'atelier.sqlite3'
        self.files = self.root / 'images'

    def file(self, key):
        if not isinstance(key, str) or not _KEY.fullmatch(key):
            raise ValueError('图片标识不正确')
        target = self.files / key
        if any(map(_linked, (self.root, self.files, target))):
            raise ValueError('图片位置不正确')
        return target

    def _write_image(self, key, raw):
        path = self.file(key)
        self.files.mkdir(parents=True, exist_ok=True)
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == key.split('.')[0]:
            return
        temp = NamedTemporaryFile(dir=self.files, prefix='atelier-', delete=False)
        try:
            with temp:
                temp.write(raw)
                temp.flush()
                os.fsync(temp.fileno())
            os.replace(temp.name, path)
        finally:
            Path(temp.name).unlink(missing_ok=True)

    def video_covers(self, remember=()):
        """A dedicated video cover remains a companion when its movie is recycled."""
        if _linked(self.root) or _linked(self.db):
            raise ValueError('素材目录不正确')
        if not remember and not self.db.is_file():
            return set()
        if remember:
            self.root.mkdir(parents=True,exist_ok=True)
        with closing(sqlite3.connect(self.db,timeout=8)) as con, con:
            if remember:
                con.execute('CREATE TABLE IF NOT EXISTS video_covers (identity TEXT PRIMARY KEY)')
                con.executemany('INSERT OR IGNORE INTO video_covers VALUES (?)', [(key,) for key in remember])
            elif not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='video_covers'").fetchone():
                return set()
            return {row[0] for row in con.execute('SELECT identity FROM video_covers')}

    def handle(self, data):
        """list -> {items}; collect/import/update -> {item, duplicate}."""
        if not isinstance(data, dict) or data.get('op') not in ('list', 'collect', 'import', 'update'):
            raise ValueError('未知素材操作')
        op = data['op']
        if _linked(self.root) or _linked(self.db):
            raise ValueError('素材目录不正确')
        if op == 'list' and not self.db.exists():
            return {'items': []}
        if op == 'import':
            key, raw = _decode(data.get('base64'))
            url = '/atelier/' + key
        elif op != 'list':
            url = _text(data.get('url'), 8192, '素材地址')
        self.root.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.db, timeout=8)) as con, con:
            con.execute('CREATE TABLE IF NOT EXISTS items (url TEXT PRIMARY KEY, body TEXT NOT NULL)')
            if op == 'list':
                return {'items': [json.loads(r[0]) for r in con.execute('SELECT body FROM items')]}
            con.execute('BEGIN IMMEDIATE')
            row = con.execute('SELECT body FROM items WHERE url=?', (url,)).fetchone()
            if row:
                item = json.loads(row[0])
            else:
                kind = 'image' if op == 'import' else data.get('kind', 'image')
                if kind not in ('image', 'video'):
                    raise ValueError('素材类型不正确')
                if op != 'import':
                    _source(url, kind)
                item = dict(url=url, kind=kind, title='', articleId='', liked=False, reason='',
                            albums=[], hidden=False, version=0)
            old = item.copy()
            if op == 'update':
                if data.get('version') != item['version']:
                    raise ValueError('素材已在别处修改，请刷新后再试')
                for name in ('liked', 'hidden', 'split', 'filed', 'collected'):
                    if name in data:
                        if type(data[name]) is not bool:
                            raise ValueError('收藏状态不正确')
                        item[name] = data[name]
                if 'boardIds' in data:
                    ids=data['boardIds']
                    if not isinstance(ids,list) or len(ids)>100 or any(not isinstance(k,str) or not re.fullmatch(r'[a-f0-9]{64}',k) for k in ids):
                        raise ValueError('请检查关联画板')
                    item['boardIds']=list(dict.fromkeys(ids))
                for field,limit in [('recipe',16000),('model',160),('seriesId',300),('parentUrl',8192),('cropRect',300)]:
                    if field in data:
                        item[field]=_text(data[field],limit,'创作资料')
                if 'coverTime' in data or 'clips' in data:
                    if item['kind'] != 'video':
                        raise ValueError('请在视频上保存封面或片段')
                    if 'coverTime' in data:
                        at = data['coverTime']
                        item['coverTime'] = _seconds(at) if at is not None else None
                    if 'clips' in data:
                        item['clips'] = _clips(data['clips'])
                if 'frameTime' in data:
                    if item['kind'] != 'image' or not item.get('parentUrl', '').startswith('/visual-file/'):
                        raise ValueError('请指定截帧的来源视频')
                    _source(item['parentUrl'], 'video')
                    item['frameTime'] = _seconds(data['frameTime'])
                if 'reason' in data:
                    item['reason'] = _text(data['reason'], 1000, '喜欢原因')
                if 'albums' in data:
                    albums = data['albums']
                    if not isinstance(albums, list) or len(albums) > 50:
                        raise ValueError('一份素材最多加入 50 个专辑')
                    names = [_text(x, 60, '专辑名') for x in albums]
                    if '' in names:
                        raise ValueError('请填写专辑名')
                    item['albums'] = list(dict.fromkeys(names))
            else:
                item.update(liked=True, hidden=False)
            if not item['articleId'] and data.get('articleId'):
                article = _text(data['articleId'], 160, '原文编号')
                if not _ARTICLE.fullmatch(article):
                    raise ValueError('原文编号不正确')
                item['articleId'] = article
            if not item['title'] or ('title' in data and op == 'update'):
                item['title'] = _text(data.get('title', ''), 300, '标题') or (
                    '未命名图片' if item['kind'] == 'image' else '未命名视频')
            if op == 'import':
                self._write_image(key, raw)
            if not row or old != item:
                item['version'] += 1
                item['updated'] = time.time_ns() // 1_000_000
                con.execute('INSERT OR REPLACE INTO items VALUES (?,?)',
                            (url, json.dumps(item, ensure_ascii=False)))
            return {'item': item, 'duplicate': bool(row)}
