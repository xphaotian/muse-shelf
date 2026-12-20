"""Local quote tables shared with jinju-collect. Only update() writes files.

The Markdown tables own the text. Personal data holds anchors, numbering,
insertion order and the link from a locally saved draft to an agent's JJ row.
"""
import hashlib
import json
import os
import re
import tempfile
import threading
import unicodedata
import uuid
from contextlib import contextmanager
from datetime import date
from difflib import SequenceMatcher
from pathlib import Path


_TAGS = (
    ('#认知判断', '认知、判断与决策'),
    ('#商业交易', '产品、价值与交易'),
    ('#权力结构', '利益、分配与组织'),
    ('#人性关系', '人性、关系与沟通'),
    ('#成长行动', '成长、行动与取舍'),
    ('#表达传播', '表达、写作与传播'),
    ('#人生心境', '人生、得失与心境'),
)
_COLUMNS = ['编号', '日期', '标签', '金句', '语境/原句', '来源']
_TABLE = '\n## 总表\n\n| ' + ' | '.join(_COLUMNS) + ' |\n|---|---|---|---|---|---|\n'
_FORMAL = (
    '# 金句库\n\n> 保留原文，先查重。编号从 JJ_001 顺延。选 1–2 个登记标签，用「、」分隔。\n'
    '\n## 标签词表（受控增补，新标签先在此登记再使用）\n\n| 标签 | 覆盖范围 |\n|---|---|\n'
    + ''.join(f'| {tag} | {scope} |\n' for tag, scope in _TAGS) + _TABLE
)
_QUEUE = (
    '# 金句待整理\n\n> P_ 编号仅用于待整理。请先查金句库.md 的总表和词表。\n'
    '> 保留金句、日期、语境和来源，补上标签，用新的 JJ_ 编号追加到正式总表。\n'
    '> 已有相同金句时不要重复追加。核对正式记录完整后，再从此表移除对应行。\n'
    + _TABLE
)
_LOCK = threading.RLock()
_STALE = '金句已在其他窗口或外部文件中更新，请刷新后重试'


class QuoteConflict(ValueError):
    """A stale revision or competing writer. Refresh before retrying."""


def _normal(text):
    text = unicodedata.normalize('NFKC', text)
    return ''.join(c for c in text if not c.isspace() and
                   not unicodedata.category(c).startswith('P') and c not in '|~')


def _match(items, text, exclude, force):
    key = _normal(text)
    if not key:
        raise ValueError('请填写金句正文')
    similar = None
    matcher = SequenceMatcher(None, '', key)
    for item in items:
        if item['id'] == exclude:
            continue
        other = _normal(item['text'])
        if key == other:
            return {'duplicateId': item['id']}
        if not other or force or similar:
            continue
        if key in other or other in key:
            similar = item['id']
        else:
            # A lexical warning only. Never merge two non-identical sentences.
            matcher.set_seq1(other)
            if matcher.real_quick_ratio() >= .8 and matcher.quick_ratio() >= .8 and matcher.ratio() >= .8:
                similar = item['id']
    return {'similarId': similar} if similar else {}


def _cell(value):
    if value is None:
        return ''
    if not isinstance(value, str) or '\0' in value:
        raise ValueError('金句字段需要文本')
    clean = ' '.join(value.strip().splitlines()).replace('|', '｜')
    return '' if clean == '—' else clean


def _quote(value):
    text = _cell(value)
    pairs = {'“': '”', '‘': '’', '「': '」', '『': '』', '"': '"', "'": "'"}
    if len(text) >= 2 and pairs.get(text[0]) == text[-1] and text[-1] not in text[1:-1]:
        text = text[1:-1].strip()
    return text


def _anchor(value):
    if value is None:
        return None
    keys = {'article', 'mode', 'exact', 'before', 'after', 'heading', 'path'}
    if isinstance(value, dict) and value.get('mode') == 'book':
        keys = (keys - {'path'}) | {'part', 'start', 'bookTitle', 'author', 'format', 'stamp'}
        if (not re.fullmatch(r'BK_[a-f0-9]{64}', str(value.get('article'))) or
                not all(re.fullmatch(r'[0-9]{1,12}', str(value.get(k))) for k in ('part', 'start'))):
            raise ValueError('书籍定位信息不完整')
    if (not isinstance(value, dict) or not value.keys() <= keys
            or any(not isinstance(v, str) for v in value.values())
            or not value.get('article') or not value.get('exact')):
        raise ValueError('金句定位信息不完整')
    # Paths are opaque UI data and are never opened by this module.
    return dict(value)


def _cells(line):
    line = line.strip()
    if '|' not in line:
        return []
    return [s.strip().replace(r'\|', '|') for s in
            re.split(r'(?<!\\)\|', line.removeprefix('|').removesuffix('|'))]


class _Sheet:
    """Edit only target rows, preserving BOM, unrelated lines and line endings."""

    def __init__(self, raw, pending):
        self.prefix = 'P' if pending else 'JJ'
        self.bom = b'\xef\xbb\xbf' if raw and raw.startswith(b'\xef\xbb\xbf') else b''
        template = _QUEUE if pending else _FORMAL
        text = template if raw is None else raw.decode('utf-8-sig')
        if pending and not text.strip():
            text = _QUEUE  # An agent may have emptied the entire queue.
        self.lines = text.splitlines(keepends=True)
        headers = [i for i, line in enumerate(self.lines) if _cells(line) == _COLUMNS]
        if len(headers) != 1:
            raise ValueError('请检查金句总表的六列标题，无法安全读写')
        self.start = self._start(headers[0], 6)
        self.tags = [tag for tag, _ in _TAGS] if pending else self._tags()
        self.rows = {}
        self.positions = {}
        self.end = self.start
        for pos in range(self.start, len(self.lines)):
            if not self.lines[pos].strip():
                continue  # An append may include an extra leading newline.
            fields = _cells(self.lines[pos])
            if not fields or (pos > self.end and not fields[0].startswith(self.prefix + '_')):
                break
            if len(fields) != 6 or not re.fullmatch(self.prefix + r'_[0-9]+', fields[0]):
                raise ValueError(f'金句总表第 {pos+1} 行格式异常，请检查')
            key, day, labels, text, context, source = ('' if s == '—' else s for s in fields)
            if key in self.rows:
                raise ValueError(f'金句编号重复：{key}')
            self.positions[key] = pos
            self.end = pos + 1
            tags = [tag.strip() for tag in labels.split('、')] if labels else []
            self.rows[key] = dict(id=key, date=day, tags=tags,
                                  text=text, context=context, source=source,
                                  pending=pending, anchor=None)

    def _start(self, header, width):
        sep = _cells(self.lines[header + 1]) if header + 1 < len(self.lines) else []
        if len(sep) != width or not all(re.fullmatch(r':?-+:?', c) for c in sep):
            raise ValueError('金句表格分隔行异常，请检查')
        return header + 2

    def _tags(self):
        for i, line in enumerate(self.lines):
            head = _cells(line)
            if len(head) != 2 or head[0] != '标签':
                continue
            tags = []
            for row in self.lines[self._start(i, 2):]:
                cells = _cells(row)
                if not cells:
                    break
                if not re.fullmatch(r'#[^\s#、]+', cells[0]) or cells[0] in tags:
                    raise ValueError('金句标签词表异常，请检查')
                tags.append(cells[0])
            if not tags:
                raise ValueError('金句标签词表为空')
            return tags
        return [tag for tag, _ in _TAGS]

    def render(self, item=None, remove=()):
        lines = self.lines.copy()
        for key in remove:
            if key in self.positions:
                lines[self.positions[key]] = ''
        if item:
            fields = [item['id'], item['date'], '、'.join(item['tags']),
                      item['text'], item['context'], item['source']]
            row = '| ' + ' | '.join(s or '—' for s in fields) + ' |'
            pos = self.positions.get(item['id'])
            if pos is None:
                prev = lines[self.end-1]
                newline = '\r\n' if '\r\n' in self.lines[self.start-1] else '\n'
                if not prev.endswith(('\n', '\r')):
                    lines[self.end-1] += newline
                lines.insert(self.end, row + newline)
            else:
                old = self.lines[pos]
                lines[pos] = row + old[len(old.rstrip('\r\n')):]
        return self.bom + ''.join(lines).encode('utf-8')


def _json(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def _fingerprint(text):
    return hashlib.sha256(_normal(text).encode('utf-8')).hexdigest()


def _metadata(raw):
    if raw is None:
        return dict(version=1, last={'JJ': 0, 'P': 0}, order=[], anchors={}, pending={})
    state = json.loads(raw.decode('utf-8-sig'))
    if (not isinstance(state, dict) or state.get('version') != 1
            or not all(isinstance(state.get(k), dict) for k in ('last', 'anchors', 'pending'))
            or not all(isinstance(state['last'].get(k), int) for k in ('JJ', 'P'))
            or not isinstance(state.get('order'), list)
            or not all(isinstance(k, str) for k in state['order'])
            or not all(re.fullmatch(r'P_[0-9]+', k) and isinstance(v, dict)
                       and isinstance(v.get('hash'), str) for k, v in state['pending'].items())):
        raise ValueError('请检查金句定位.json，无法安全更新编号和定位')
    return state


class _Book:
    def __init__(self, formal, queue, meta):
        self.formal = _Sheet(formal, False)
        self.queue = _Sheet(queue, True)
        self.meta = meta = _metadata(meta)
        self.rows = rows = {**self.formal.rows, **self.queue.rows}
        order = dict.fromkeys(k for k in meta['order'] if k in rows)
        for key in sorted(rows, key=lambda k: int(k.split('_')[1])):
            prefix, number = key.split('_')
            meta['last'][prefix] = max(int(number), meta['last'][prefix])
            order[key] = None
            rows[key]['anchor'] = _anchor(meta['anchors'].get(key))
        meta['order'] = list(order)

        # Agents may append JJ rows before or after removing the corresponding
        # P rows. Never write during a read, and never infer a match by similarity.
        self.shadows = {}
        official = {_fingerprint(row['text']): key for key, row in self.formal.rows.items()
                    if _normal(row['text'])}
        for key, item in self.queue.rows.items():
            meta['pending'][key] = dict(hash=_fingerprint(item['text']),
                                        context=item['context'], source=item['source'])
        for key, info in meta['pending'].items():
            target = official.get(info['hash'])
            if target:
                self.shadows.setdefault(target, []).append(key)
                rows.pop(key, None)
                item = rows[target]
                for field in ('context', 'source'):
                    item[field] = item[field] or _cell(info.get(field))
                item['anchor'] = item['anchor'] or _anchor(meta['anchors'].get(key))
        rank = {key: i for i, key in enumerate(order)}
        self.items = sorted(rows.values(), key=lambda r: (r['date'], rank[r['id']]), reverse=True)

    def snapshot(self, revision):
        return dict(revision=revision, tags=self.formal.tags, items=self.items)

    def prepare(self, data):
        """Validate before creating a lock file or staging any changes."""
        op, key = data.get('op'), data.get('id')
        if op not in ('save', 'remove'):
            raise ValueError('未知的金句操作')
        if key is not None and not isinstance(key, str):
            raise ValueError('金句编号无效')
        old = self.rows.get(key)
        if (key or op == 'remove') and not old:
            raise ValueError('找不到该金句，请刷新后重试')
        if op == 'remove':
            return None, {}

        fields = {**(old or {}), **data}
        tags = fields.get('tags', [])
        if (not isinstance(tags, list) or len(tags) > 2
                or any(tag not in self.formal.tags for tag in tags) or len(set(tags)) != len(tags)):
            raise ValueError('请从金句词表中选取最多两个不同标签')
        if old and not old['pending'] and not tags:
            raise ValueError('正式金句至少需要一个标签')
        force = data.get('force', False)
        if not isinstance(force, bool):
            raise ValueError('请确认是否保留相似金句')
        text = _quote(data.get('text')) if 'text' in data or not old else _cell(old['text'])
        hit = _match(self.items, text, key, force)
        if hit:
            return None, hit

        if not old or (old['pending'] and tags):
            prefix = 'JJ' if tags else 'P'
            self.meta['last'][prefix] += 1
            key = f"{prefix}_{self.meta['last'][prefix]:03d}"
        return dict(id=key, date=old['date'] if old else date.today().isoformat(),
                    tags=tags, text=text, context=_cell(fields.get('context')),
                    source=_cell(fields.get('source')), anchor=_anchor(fields.get('anchor')),
                    pending=not tags), {}

    def changes(self, key, item):
        """Return only changed documents. Write a promotion before removing its draft."""
        old = self.rows.get(key)
        remove = list(self.shadows.get(key, ()))
        if old and (not item or key != item['id']):
            remove.append(key)
        for deleted in remove:
            self.meta['pending'].pop(deleted, None)
            self.meta['anchors'].pop(deleted, None)
        self.meta['order'] = [k for k in self.meta['order'] if k not in remove]
        if item:
            new = item['id']
            if new not in self.meta['order']:
                self.meta['order'].append(new)
            if item['anchor']:
                self.meta['anchors'][new] = item['anchor']
            else:
                self.meta['anchors'].pop(new, None)
            if item['pending']:
                self.meta['pending'][new] = dict(hash=_fingerprint(item['text']),
                                                 context=item['context'], source=item['source'])

        result = {'meta': _json(self.meta)}
        if (item and not item['pending']) or key in self.formal.rows:
            result['formal'] = self.formal.render(item, remove)
        if (item and item['pending']) or any(k in self.queue.rows for k in remove):
            result['queue'] = self.queue.render(item if item and item['pending'] else None, remove)
        return result


def _read(path):
    if path.is_symlink():
        raise ValueError('金句数据文件不能是符号链接')
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None


def _revision(files):
    # Hash the contents, including the tag vocabulary and the anchor sidecar.
    # A same-size edit on a filesystem with coarse timestamps must invalidate it.
    version = hashlib.sha256()
    for name in ('formal', 'queue', 'meta'):
        data = files[name]
        version.update(b'-' if data is None else b'+' + hashlib.sha256(data).digest())
    return version.hexdigest()


@contextmanager
def _writer(personal):
    """Serialize separate desktop/server processes using the same personal data."""
    personal.mkdir(parents=True, exist_ok=True)
    with (personal / '.金句.lock').open('a+b') as handle:
        try:
            if os.name == 'nt':
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise QuoteConflict('金句正在写入，请刷新后重试') from exc
        yield  # Closing the handle releases the lock, including on process exit.


def _atomic(path, data, guard):
    if data is None:  # rollback of a newly created file
        guard()
        path.unlink()
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.quotes-', suffix='.tmp')
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        guard()
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def _commit(paths, original, changes):
    """Guard the whole read set before each replace, including external edits."""
    expected = original.copy()
    completed = []

    def check(target):
        for name, value in expected.items():
            if name != target and _read(paths[name]) != value:
                raise QuoteConflict(_STALE)
        if _read(paths[target]) != expected[target]:
            raise QuoteConflict(_STALE)

    try:
        for name, data in changes.items():
            if data == expected[name]:
                continue
            _atomic(paths[name], data, lambda: check(name))
            completed.append(name)
            expected[name] = data
    except Exception:
        # Roll back only bytes we wrote. Never overwrite a newer agent edit.
        for name in reversed(completed):
            def unchanged():
                if _read(paths[name]) != expected[name]:
                    raise QuoteConflict('写入期间金句被外部修改，请核对金句表和个人数据')
            _atomic(paths[name], original[name], unchanged)
        raise


class QuoteStore:
    """QuoteStore(folder, personal). Reads are side-effect free, even on first use.

    update() requires snapshot()['revision']. A QuoteConflict is a ValueError
    suitable for HTTP 409. For recovery, use the trash file's "save" payload
    with the current revision. Restoring allocates a fresh ID.
    """

    def __init__(self, folder, personal):
        self.folder, self.personal = Path(folder), Path(personal)
        self._paths = dict(formal=self.folder / '金句库.md', queue=self.folder / '金句待整理.md',
                           meta=self.personal / '金句定位.json')

    def _read_all(self):
        return {key: _read(path) for key, path in self._paths.items()}

    def snapshot(self, since=None):
        with _LOCK:
            files = self._read_all()
            revision = _revision(files)
            if since == revision:
                return dict(revision=revision, unchanged=True)
            return _Book(**files).snapshot(revision)

    def update(self, data):
        if not isinstance(data, dict):
            raise ValueError('请提供金句操作')
        with _LOCK:
            files = self._read_all()
            revision = _revision(files)
            if data.get('revision') != revision:
                raise QuoteConflict(_STALE)
            book = _Book(**files)
            item, hit = book.prepare(data)
            if hit:
                return {**book.snapshot(revision), **hit}

            key = data.get('id')
            changes = book.changes(key, item)
            updated = {**files, **changes}
            result = _Book(**updated).snapshot(_revision(updated))
            paths = self._paths.copy()
            if item:
                result['savedId'] = item['id']
            extra = [book.queue.rows[k] for k in book.shadows.get(key, ())
                     if k in book.queue.rows]
            # Editing an agent-promoted quote also retires its old draft. Preserve
            # the draft in case its source or context differs from the agent's.
            if not item or extra:
                old = book.rows[key] if not item else extra.pop(0)
                save = {k: old[k] for k in ('text', 'tags', 'source', 'context', 'anchor')}
                backup = _json(dict(item=old, save=dict(op='save', **save), pendingRows=extra))
                paths['trash'] = self.personal / '金句回收站' / f"{old['id']}-{uuid.uuid4().hex}.json"
                files['trash'] = None
                changes = {'trash': backup, **changes}

            with _writer(self.personal):
                _commit(paths, files, changes)
            return result
