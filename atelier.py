"""Personal, local-only media library. Never opens a catalogue or source file."""
import base64
import binascii
from contextlib import closing
import hashlib
import json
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
                for name in ('liked', 'hidden'):
                    if name in data:
                        if type(data[name]) is not bool:
                            raise ValueError('收藏状态不正确')
                        item[name] = data[name]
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
