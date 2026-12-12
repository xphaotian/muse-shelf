"""Incremental, one-way import of plain WeType exports. The input is read-only."""
from datetime import date
import argparse
import time
from pathlib import Path
import hashlib
import os
import re
import tempfile
from library import HERE, EXPORT, DATA, init, local


def update(path, data):
    local(path)
    if path.is_file() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
    tmp = Path(f.name)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
    return True


def sync():
    init()
    source = Path(os.getenv('MUSE_SHELF_WETYPE', HERE / 'inbox')).expanduser().resolve()
    if source.is_relative_to(DATA) or DATA.is_relative_to(source):
        raise ValueError('Choose an export directory separate from the library.')
    if not source.is_dir():
        raise ValueError('请先把录音导出放在 inbox/，或设置 MUSE_SHELF_WETYPE。')
    changed = skipped = unchanged = 0
    for folder in sorted(source.iterdir()):
        if not folder.is_dir() or folder.resolve()!=folder or folder.name.startswith('.'):
            continue
        transcript = folder / 'transcript.txt'
        recap = folder / 'recap.html'
        if not transcript.is_file() or transcript.resolve()!=transcript or recap.resolve()!=recap:
            skipped += 1
            continue
        text = transcript.read_bytes()
        if not text.decode('utf-8-sig').strip():
            skipped += 1
            continue
        html = recap.read_bytes() if recap.is_file() else None
        if html:
            html.decode('utf-8-sig')
        # Keep identifiers stable when the transcript or title changes in place.
        key = 'VOICE_' + str(int(hashlib.sha256(str(folder).encode()).hexdigest()[:16],16))
        target = local(EXPORT / key)
        title = re.sub(r'^\d+_\d{4}-\d\d-\d\d_', '', folder.name)
        recorded = re.search(r'\d{4}-\d{2}-\d{2}',folder.name)
        try:
            day = date.fromisoformat(recorded[0]) if recorded else date.fromtimestamp(transcript.stat().st_mtime)
        except ValueError:
            day = date.fromtimestamp(transcript.stat().st_mtime)
        dirty = update(target/'date.txt',day.isoformat().encode())
        dirty |= update(target/'title.txt', title.encode())
        dirty |= update(target/'transcript.txt', text)
        if html:
            dirty |= update(target/'recap.html', html)
        if dirty:
            changed += 1
        else:
            unchanged += 1
    return f'新增或更新 {changed} 条，未变 {unchanged} 条，跳过 {skipped} 条'


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--watch',action='store_true',help='Rescan every 30 seconds until interrupted')
    args = parser.parse_args()
    try:
        while True:
            print(sync(),flush=True)
            if not args.watch:
                break
            time.sleep(30)
    except KeyboardInterrupt:
        pass
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + '\n')
