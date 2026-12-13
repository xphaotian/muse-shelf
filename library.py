"""Shared, local-only Markdown library used by the web app and both agent skills."""
from datetime import date, datetime
from pathlib import Path
import json
import os
import re
import shutil
import tempfile
import time

HERE = Path(__file__).resolve().parent
DATA = Path(os.getenv('MUSE_SHELF_DATA', HERE / 'data')).expanduser().resolve()
BASE = DATA / 'library'
EXPORT = DATA / 'voice'
PERSONAL = DATA / '个人数据'
CONFIG = DATA / 'config'
VOICE = '声音'
MEDIA = {'.jpg','.jpeg','.png','.webp','.avif','.gif','.mp4','.mov','.webm','.m4v'}
KEY = re.compile(r'[A-Z]+_[0-9]+')


def init():
    """Seed once, never merge samples back into a user's edited library."""
    if DATA == HERE or DATA.is_relative_to(HERE/'examples'):
        raise ValueError('Use a separate, private data directory.')
    if not DATA.exists():
        DATA.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=DATA.parent) as tmp:
            seed = Path(tmp) / 'seed'
            shutil.copytree(HERE / 'examples', seed)
            # A newly copied file may briefly be held by a Windows indexer.
            for delay in (.05, .1, .2, .4, .8, None):
                if DATA.exists():
                    break
                try:
                    seed.rename(DATA)
                    break
                except PermissionError:
                    if delay is None:
                        raise
                    time.sleep(delay)
    for path in (BASE, EXPORT, CONFIG):
        path.mkdir(exist_ok=True, parents=True)


def local(path, root=DATA):
    if path.resolve() != path or not path.is_relative_to(root):
        raise ValueError(f'Linked paths are not supported: {path.name}')
    return path


def content(path):
    return local(path).read_text(encoding='utf-8-sig')


def folders():
    return sorted(d for d in BASE.iterdir() if d.is_dir() and not d.name.startswith('.') and local(d))


def articles():
    for shelf in folders():
        for path in sorted(shelf.glob('*.md')):
            key = path.stem
            if not KEY.fullmatch(key):
                continue
            if key.startswith('VOICE_'):
                raise ValueError('VOICE_ is reserved for voice imports')
            yield key, shelf.name, local(path), local(shelf / 'assets' / key), False
    for path in sorted(EXPORT.glob('VOICE_*/transcript.txt')):
        key = path.parent.name
        if KEY.fullmatch(key):
            yield key, VOICE, local(path), local(path.parent), True


def sources():
    init()
    rows = {}
    for key, lib, path, folder, voice in articles():
        if key in rows:
            raise ValueError(f'Duplicate ID: {key}')
        raw = content(path)
        title = next((s[2:].strip() for s in raw.splitlines() if s.startswith('# ')), key)
        if voice:
            title_file = folder / 'title.txt'
            title = content(title_file).strip() if title_file.exists() else key
        rows[key] = dict(id=key, title=title, lib=lib, folder=folder, entry=path,
                         source=path, mode='trans' if voice else 'entry')
    return rows


def entries():
    items, frames = [], {}
    for key, row in sources().items():
        path, folder = row['entry'], row['folder']
        raw = content(path)
        voice = row['mode'] == 'trans'
        match = None if voice else re.search(r'^<!-- (\d{4}-\d{2}-\d{2}) \| ([^\n]*?) -->$',raw,re.M)
        day = datetime.fromtimestamp(path.stat().st_mtime).date()
        tags = []
        if match:
            day = date.fromisoformat(match[1]); tags = match[2].split()
        if voice:
            imported = folder / 'date.txt'
            if imported.exists():
                day = date.fromisoformat(content(imported).strip())
        if voice and (folder/'recap.html').is_file():
            frames[key] = content(folder/'recap.html')
        summary = next((s.strip() for s in raw.splitlines() if s.strip() and not s.startswith(('#','<!--','!['))), '')
        files = [local(p).relative_to(BASE).as_posix() for p in sorted(folder.rglob('*'))
                 if not voice and p.suffix.lower() in MEDIA and p.is_file() and '蒸馏' not in p.parts]
        items.append(dict(id=key, lib=row['lib'], title=row['title'], topic=row['title'],
                          date=day.isoformat(), summary=summary[:160], tags=tags, assetFiles=files,
                          file=path.as_posix(), assetDir=folder.as_posix(), fullFile='', digest='',
                          expDir=key if voice else '', recapKey=key if voice else '',
                          transcript=raw if voice else '', raw='' if voice else raw))
    return items, frames


def directory_signature():
    paths = [BASE, EXPORT, *folders()]
    for _, _, _, folder, voice in articles():
        if voice:
            paths.extend([folder/'title.txt', folder/'recap.html', folder/'date.txt'])
        else:
            paths.extend([folder,folder/'image'])
    return tuple((str(p),p.stat().st_mtime_ns if p.exists() else 0) for p in paths)
