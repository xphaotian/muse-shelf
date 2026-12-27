"""Safe, optimistic Markdown editing for the local Muse reader.

The HTTP adapter owns routing and locking. This module resolves a document
from the catalogue (or an already-open temporary shelf file), checks the byte
revision, writes private rollback snapshots, and atomically replaces it.
"""
from __future__ import annotations

import base64
from contextlib import contextmanager
from datetime import date, datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import sys
import tempfile
import threading

_LOCK = threading.RLock()
_MAX_BYTES = 4 * 1024 * 1024
_MAX_TEXT = 2 * 1024 * 1024
_MAX_BACKUPS = 10
_EXTENSIONS = {'.md', '.markdown'}
_ID = re.compile(r'[A-Z]+_[0-9]{1,32}\Z')
_REVISION = re.compile(r'[0-9a-f]{64}\Z')
_CONTROL = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]')
_PRIVATE_DIR = '.md-editor-backups'
_BACKUP_LIMIT = 3 * _MAX_BYTES


def _check(ok, message):
    if not ok:
        raise ValueError(message)


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _plain(path: Path, *, directory=False, missing=False):
    """Reject links/reparse points at every component, and hard-linked files."""
    _check(path.is_absolute() and '..' not in path.parts
           and not str(path).startswith(('\\\\', '//')), '仅支持本机绝对路径')
    current = Path(path.anchor)
    info = None
    for part in path.parts[1:]:
        current /= part
        try:
            info = current.lstat()
        except FileNotFoundError:
            if missing and current == path:
                return None
            raise ValueError('文档路径不存在')
        attrs = getattr(info, 'st_file_attributes', 0)
        _check(not stat.S_ISLNK(info.st_mode) and not (attrs & 0x400), '不支持链接或重解析路径')
        if current != path:
            _check(stat.S_ISDIR(info.st_mode), '文档路径不安全')
    if missing and info is None:
        return None
    if directory:
        _check(info is not None and stat.S_ISDIR(info.st_mode), '备份目录不可用')
    else:
        _check(info is not None and stat.S_ISREG(info.st_mode), '仅支持普通 Markdown 文件')
        _check(getattr(info, 'st_nlink', 1) == 1, '不支持硬链接文件')
    return info


def _read_file(path: Path, *, optional=False, limit=_MAX_BYTES) -> bytes | None:
    info = _plain(path, missing=optional)
    if info is None:
        return None
    _check(info.st_size <= limit, '文件超过安全读取上限')
    flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NOFOLLOW', 0)
    with os.fdopen(os.open(path, flags), 'rb') as stream:
        opened = os.fstat(stream.fileno())
        _check(stat.S_ISREG(opened.st_mode) and getattr(opened, 'st_nlink', 1) == 1
               and (opened.st_dev, opened.st_ino, opened.st_size) == (info.st_dev, info.st_ino, info.st_size),
               '文档正在被替换，请重试')
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    _check(len(raw) == info.st_size and len(raw) <= limit
           and (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns)
           == (opened.st_dev, opened.st_ino, opened.st_size, opened.st_mtime_ns),
           '文档正在被写入，请重试')
    _plain(path)
    return raw


def _decode(raw: bytes) -> str:
    # Both catalogues and the temporary reader consume UTF-8 with optional BOM.
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError as error:
        raise ValueError('仅支持 UTF-8 Markdown，请先检查文件编码') from error
    _check(not _CONTROL.search(text), '文档包含不可编辑的控制字符')
    return text


def _normal_newlines(text: str) -> str:
    return text.replace('\r\n', '\n').replace('\r', '\n')


def _encode(text: str, old: bytes) -> bytes:
    original = _decode(old)
    previous = _normal_newlines(original)
    if previous == text:
        return old
    breaks = re.findall(r'\r\n?|\n', original)
    newline = max(dict.fromkeys(breaks), key=breaks.count, default='\n')
    if len(set(breaks)) > 1:
        # Preserve mixed line endings around the edited range as well.
        before, after = previous.split('\n'), text.split('\n')
        a = b = 0
        while a < min(len(before), len(after)) - 1 and before[a] == after[a]:
            a += 1
        while b < min(len(before), len(after)) - a - 1 and before[-1-b] == after[-1-b]:
            b += 1
        middle = len(after) - 1 - a - b
        endings = breaks if len(before) == len(after) else breaks[:a] + [newline]*middle + breaks[len(breaks)-b:]
        text = ''.join(line + end for line, end in zip(after, endings)) + after[-1]
    elif newline != '\n':
        text = text.replace('\n', newline)
    data = text.encode('utf-8-sig' if old.startswith(b'\xef\xbb\xbf') else 'utf-8')
    _check(len(data) <= _MAX_BYTES, '文档超过 4 MiB，未保存')
    return data


def _revision(path: Path, raw: bytes, meta_path: Path | None, meta_raw: bytes | None) -> str:
    parts = [b'muse-md-editor-v1\0', str(path).casefold().encode('utf-8'), b'\0', raw]
    if meta_path is not None:
        parts.extend([b'\0meta\0', str(meta_path).casefold().encode('utf-8'), b'\0',
                      b'absent' if meta_raw is None else b'present\0' + meta_raw])
    return _sha(b''.join(parts))


def _resolve(data, cat):
    key, kind = data.get('id'), data.get('kind')
    _check(isinstance(key, str) and _ID.fullmatch(key), '条目编号格式有误')
    _check(kind in ('entry', 'full', 'note'), '当前阅读内容不是可编辑的 Markdown 文件')
    entries = getattr(cat, 'entries', {})
    record = entries.get(key) if isinstance(entries, dict) else None
    path_value = (record.get('local') or {}).get(kind) if isinstance(record, dict) else None
    if kind == 'note' and record and not path_value:
        folder = getattr(cat, 'folders', {}).get(key)
        if folder and record.get('hasNote'):
            path_value = str(folder / '蒸馏' / '蒸馏.md')
    scope = None
    # Temporary files must first have been registered by the existing /shelf open action.
    if record is None and kind == 'entry':
        shelf = sys.modules.get('shelf_files')
        opened = getattr(shelf, 'opened', {}) if shelf else {}
        if key in opened:
            file, scope = opened[key]
            _check(file.is_relative_to(scope) and scope != Path(scope.anchor), '临时阅读范围已失效')
            path_value = str(file)
    _check(isinstance(path_value, str) and path_value, '当前文档没有可编辑的本地 Markdown 文件')
    path = Path(path_value)
    _check(path.is_absolute() and path.suffix.lower() in _EXTENSIONS, '当前文件不是受支持的 Markdown 文档')
    _check(':' not in str(path)[2:] and '旧蒸馏待删除' not in path.parts
           and '/蒸馏/历史/' not in path.as_posix(), '不能编辑历史副本')
    _plain(path)
    _check(path.resolve(strict=True) == path, '不支持链接路径')
    if kind == 'note':
        marker = f'<!-- distilled:{key} -->'
        _check(path.name == '蒸馏.md' and path.parent.name == '蒸馏', '蒸馏文档路径不匹配')
        lock = path.parent / '.生成中'
        if lock.exists():
            _plain(lock)
            raise ValueError('蒸馏正在更新，请稍后重试')
        meta_path = path.parent / '认知.json'
    else:
        _check(not (path.parent.name == '蒸馏' and path.name.lower() == '蒸馏.md'),
               '请通过对应馆藏的蒸馏页编辑')
        meta_path, marker = None, ''
    title = (record.get('title') or key) if isinstance(record, dict) else path.stem
    if isinstance(record, dict) and '生成中' in str(record.get('issue', '')):
        raise ValueError('馆藏内容正在生成，请稍后重试')
    return dict(id=key, kind=kind, path=path, meta_path=meta_path,
                marker=marker, scope=scope, title=str(title)[:240])


def _bundle(doc):
    raw = _read_file(doc['path'])
    meta_path = doc['meta_path']
    meta_raw = _read_file(meta_path, optional=True) if meta_path else None
    meta = None
    if meta_raw is not None:
        _check(doc['kind'] == 'note', '文档元数据不可用')
        try:
            meta = json.loads(_decode(meta_raw))
        except (json.JSONDecodeError, TypeError) as error:
            raise ValueError('认知卡校验文件无法读取；未修改任何内容') from error
        _check(isinstance(meta, dict) and meta.get('schema') == 'muse.note/1'
               and meta.get('id') == doc['id'] and meta.get('mdHash') == _sha(raw)
               and _REVISION.fullmatch(str(meta.get('sourceHash', ''))),
               '蒸馏文档与认知卡指纹不一致；为避免损坏，未开放编辑')
    return raw, meta_raw, meta


def _split(doc, raw):
    text = _normal_newlines(_decode(raw))
    suffix = ''
    if doc['kind'] == 'note':
        match = re.search(r'\n{1,2}[ \t]*' + re.escape(doc['marker']) + r'\s*\Z', text)
        _check(match and text[:match.start()].strip(), '蒸馏完成标记或正文缺失，未开放编辑')
        text, suffix = text[:match.start()], text[match.start():]
    _check(len(text) <= _MAX_TEXT, '文档超过 2097152 字符，未开放编辑')
    return text, suffix


def _state_root(cat):
    candidate = getattr(cat, 'state_root', None) or getattr(cat, 'personal', None)
    if candidate is None:
        module = sys.modules.get('catalog')
        candidate = getattr(module, 'PERSONAL', None) if module else None
    if candidate is None:
        module = sys.modules.get('library')
        candidate = getattr(module, 'PERSONAL', None) if module else None
    _check(candidate is not None, '无法定位本机备份目录')
    return Path(candidate).absolute()


def _identity(doc):
    return _sha((os.path.normcase(str(doc['path'])) + '\0' + doc['kind']).encode())


def _backup_dir(cat, doc, create=False):
    root = _state_root(cat)
    folder = root / _PRIVATE_DIR / _identity(doc)[:32]
    if not create and not folder.exists():
        return None
    for path in (root, folder.parent, folder):
        if create:
            path.mkdir(exist_ok=True, parents=path == root)
        _plain(path, directory=True)
    return folder


def _stage(path: Path, data: bytes):
    _plain(path.parent, directory=True)
    fd, name = tempfile.mkstemp(prefix='.md-editor-', suffix='.tmp', dir=path.parent)
    temp = Path(name)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        info = _plain(path, missing=True)
        if info is not None:
            _check(info.st_mode & stat.S_IWUSR, '文件为只读，未保存')
            os.chmod(temp, stat.S_IMODE(info.st_mode))
        return temp
    except Exception:
        temp.unlink(missing_ok=True)
        raise


def _write_atomic(path, data):
    temp = _stage(path, data)
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


@contextmanager
def _generation_guard(doc):
    if not doc['meta_path']:
        yield
        return
    lock = doc['path'].parent / '.生成中'
    try:
        handle = lock.open('xb')
    except FileExistsError as error:
        raise ValueError('蒸馏正在更新，请稍后重试') from error
    try:
        with handle:
            handle.write(b'md-editor')
        yield
    finally:
        lock.unlink(missing_ok=True)


class _Conflict(Exception):
    pass


def _write_many(values, before):
    """Stage and verify the whole pair. Do not undo someone else's writes."""
    staged, changed = {}, []
    try:
        for path, data in values.items():
            staged[path] = _stage(path, data)
        for path, temp in staged.items():
            for file, old in before.items():
                expected = values[file] if file in changed else old
                if _read_file(file, optional=True) != expected:
                    raise _Conflict
            os.replace(temp, path)
            changed.append(path)
        for path, old in before.items():
            if _read_file(path, optional=True) != values.get(path, old):
                raise _Conflict
    except Exception:
        for path in reversed(changed):
            try:
                if _read_file(path, optional=True) == values[path]:
                    _write_atomic(path, before[path])
            except (ValueError, OSError) as error:
                raise ValueError('回写原文件失败，已保留保存前的备份，请检查文件权限') from error
        raise
    finally:
        for temp in staged.values():
            temp.unlink(missing_ok=True)


# Keep listing cheap even for large articles. Read and verify the contents only
# for the snapshot selected by the user, never for a path supplied by the UI.
_BACKUP = re.compile(r'(\d{8}T\d{12}Z)-([0-9a-f]{12})-([0-9a-f]{16})\.json\Z')


def _backup_rows(cat, doc):
    folder, rows = _backup_dir(cat, doc), []
    if folder:
        for path in sorted(folder.glob('*.json'), reverse=True):
            match = _BACKUP.fullmatch(path.name)
            if not match:
                continue
            try:
                stamp = datetime.strptime(match[1], '%Y%m%dT%H%M%S%fZ').replace(tzinfo=timezone.utc)
                if _plain(path).st_size <= _BACKUP_LIMIT:
                    rows.append(dict(id=path.name, time=stamp.isoformat(), revision=match[3]))
            except (ValueError, OSError):
                continue
    return rows


def _snapshot(cat, doc, raw, meta_raw, revision):
    folder = _backup_dir(cat, doc, create=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    name = f'{stamp}-{secrets.token_hex(6)}-{revision[:16]}.json'
    value = dict(version=1, key=folder.name, revision=revision,
                 document=base64.b64encode(raw).decode('ascii'),
                 metadata=None if meta_raw is None else base64.b64encode(meta_raw).decode('ascii'))
    _write_atomic(folder / name, json.dumps(value, separators=(',', ':')).encode())


def _load_snapshot(cat, doc, backup_id):
    rows = _backup_rows(cat, doc)[:_MAX_BACKUPS]
    row = next((item for item in rows if item['id'] == backup_id), None)
    _check(row, '选择的备份不存在或已过期')
    folder = _backup_dir(cat, doc)
    try:
        value = json.loads(_read_file(folder / backup_id, limit=_BACKUP_LIMIT))
        _check(isinstance(value, dict) and value.get('version') == 1 and value.get('key') == folder.name,
               '备份与当前文档不匹配')
        raw = base64.b64decode(value['document'], validate=True)
        meta = None if value['metadata'] is None else base64.b64decode(value['metadata'], validate=True)
        _check(len(raw) <= _MAX_BYTES and (meta is None or len(meta) <= _MAX_BYTES), '备份文件过大')
        _check(_revision(doc['path'], raw, doc['meta_path'], meta) == value['revision']
               and value['revision'].startswith(row['revision']),
               '备份校验失败')
    except (ValueError, KeyError, TypeError) as error:
        raise ValueError('备份损坏或格式不受支持') from error
    return raw, meta


def _validate_text(doc, text, *, restoring=False):
    _check(isinstance(text, str) and len(text) <= _MAX_TEXT and not _CONTROL.search(text),
           'Markdown 内容格式有误或超过 2097152 字符')
    # Restoring a verified, user-selected backup can return to a new file.
    # Ordinary autosave must never erase a document, even during selection/IME.
    _check(text.strip() or (restoring and doc['kind'] != 'note'), '文档不能为空，原内容未修改')
    if doc['kind'] == 'note':
        _check('<!-- distilled:' not in text, '请不要在正文中修改蒸馏完成标记')
    elif doc['kind'] == 'entry' and 'library' in sys.modules:
        match = re.search(r'^<!-- (\d{4}-\d{2}-\d{2}) \| [^\n]*? -->$', text, re.M)
        if match:
            try:
                date.fromisoformat(match[1])
            except ValueError as error:
                raise ValueError('条目日期无效，未保存') from error


def _result(cat, doc, raw, meta_raw, changed=False):
    rows = _backup_rows(cat, doc)
    if changed and len(rows) > _MAX_BACKUPS:
        folder = _backup_dir(cat, doc)
        for row in rows[_MAX_BACKUPS:]:
            try:
                (folder / row['id']).unlink(missing_ok=True)
            except OSError:
                pass  # A locked old backup must not report a failed save.
    result = dict(ok=True, changed=changed, id=doc['id'], kind=doc['kind'], title=doc['title'],
                  document=_identity(doc), text=_split(doc, raw)[0],
                  revision=_revision(doc['path'], raw, doc['meta_path'], meta_raw),
                  backups=rows[:_MAX_BACKUPS])
    if doc['scope'] is not None:
        shelf = sys.modules['shelf_files']
        try:
            entry = shelf.entry(doc['id'], doc['path'], doc['scope'], shelf.data(), files=shelf.assets)
            result['attachments'] = {k: entry[k] for k in ('assets', 'assetFiles', 'tags', 'summary', 'date')}
            from reading_store import identity
            result['attachments']['readingKey'] = identity(doc['path']) if raw else ''
        except (OSError, ValueError, AttributeError, KeyError, TypeError):
            pass  # Media may be offline; the Markdown is still editable.
    return result


def handle(data, cat):
    """POST /md-editor under the host lock. Refresh the catalogue on changed."""
    _check(isinstance(data, dict), '编辑请求格式有误')
    op = data.get('op')
    _check(op in ('open', 'save', 'rollback'), '不支持的 Markdown 编辑操作')
    with _LOCK:
        doc = _resolve(data, cat)
        path, card = doc['path'], doc['meta_path']
        raw, meta_raw, meta = _bundle(doc)
        if op == 'open':
            return _result(cat, doc, raw, meta_raw)
        _, suffix = _split(doc, raw)

        revision = _revision(path, raw, card, meta_raw)
        _check(isinstance(data.get('revision'), str) and _REVISION.fullmatch(data['revision']),
               '文档版本号格式有误，请重新打开')
        conflict = dict(ok=False, changed=False, conflict=True, error='文件已在其他窗口或程序中更新，请先比较版本。')
        if data['revision'] != revision:
            return dict(conflict, currentRevision=revision)

        restored_meta = None
        if op == 'save':
            text = data.get('text')
            _validate_text(doc, text)
            new_raw = _encode(_normal_newlines(text) + suffix, raw)
        else:
            new_raw, restored_meta = _load_snapshot(cat, doc, data.get('backupId'))
            _validate_text(doc, _split(doc, new_raw)[0], restoring=True)
        if new_raw == raw:
            return _result(cat, doc, raw, meta_raw)

        updates, before = {path: new_raw}, {path: raw}
        if card:
            before[card] = meta_raw
            if meta is not None:
                # Preserve newer annotations and the *original* sourceHash.
                # Re-use exact snapshot bytes only if all fields still match.
                updated = dict(meta, mdHash=_sha(new_raw))
                if restored_meta and json.loads(_decode(restored_meta)) == updated:
                    updates[card] = restored_meta
                else:
                    updates[card] = _encode(json.dumps(updated, ensure_ascii=False, indent=2) + '\n', meta_raw)
        with _generation_guard(doc):
            _snapshot(cat, doc, raw, meta_raw, revision)
            try:
                _write_many(updates, before)
            except _Conflict:
                return conflict
        return _result(cat, doc, new_raw, updates.get(card), changed=True)
