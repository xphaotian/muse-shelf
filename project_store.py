"""Local project references and selected excerpts. Never write in source directories."""
import io
import json
from pathlib import Path
import shutil
import threading
from urllib.parse import urlsplit, parse_qs
from uuid import uuid4
import zipfile


def field(obj, key, maxlen, required=False):
    s = obj.get(key, '')
    if not isinstance(s, str) or len(s) > maxlen or (required and not s.strip()):
        raise ValueError(f'请检查 {key}，最多 {maxlen} 字')
    return s.strip()


def find(items, uid):
    for entry in items:
        if entry['id'] == uid:
            return entry
    raise ValueError('项目或引用已移除，请重新打开')


class ProjectStore:
    def __init__(self, folder):
        self.file = Path(folder) / '项目灵感.json'
        self.lock = threading.Lock()

    def read(self):
        if not self.file.exists():
            return {'revision': 0, 'projects': []}
        return json.loads(self.file.read_text('utf-8-sig'))

    def handle(self, d):
        with self.lock:
            data = self.read()
            op = d['op']
            if op == 'list':
                return data
            if d.get('revision') != data['revision']:
                raise ValueError('项目已在其他窗口更新，请重新打开再操作')
            projects = data['projects']
            if op == 'create':
                p = dict(id=uuid4().hex, items=[])
                projects.insert(0, p)
            else:
                p = find(projects, d.get('project'))
            items = p['items']
            if op in ('create', 'edit'):
                p.update(title=field(d, 'title', 80, True), goal=field(d, 'goal', 3000),
                         source=field(d, 'source', 128))
            elif op == 'delete':
                projects.remove(p)
            elif op == 'remove':
                items.remove(find(items, d['id']))
            elif op == 'move':
                x = find(items, d['id'])
                pos = items.index(x)
                items.pop(pos)
                items.insert(max(0, pos + (1 if d['step'] == 1 else -1)), x)
            elif op != 'add':
                raise ValueError('未知项目操作')
            incoming = d.get('items', [d['item']] if d.get('item') else [])
            if (not isinstance(incoming, list) or len(incoming) > 12 or
                    (op == 'add' and not incoming) or (op not in ('add', 'create') and incoming)):
                raise ValueError('请一次选择 1 到 12 份资料')
            # Validate the entire selection before writing the project once. A
            # repeated image keeps its existing note and position in the project.
            before = len(items)
            for raw in incoming:
                if not isinstance(raw, dict):
                    raise ValueError('请选择有效资料')
                x = {key:field(raw, key, cap) for key, cap in (
                    ('kind', 16), ('title', 1024), ('path', 4096), ('url', 4096),
                    ('articleId', 150), ('ref', 150), ('mode', 25), ('text', 150000),
                    ('source', 1024), ('date', 40))}
                x['line'] = max(1, int(raw.get('line') or 1))
                if not x['title'] or x['kind'] not in ('article','clip','quote','image','video',
                                                       'talk','docs','extract','note'):
                    raise ValueError('请选择有效资料')
                if x['kind'] in ('image','video') and not x['url']:
                    raise ValueError('缺少本地素材')
                if x['url'] and not x['url'].startswith(('/asset?f=', '/atelier/', '/visual-file/')):
                    raise ValueError('只能引用收藏馆里的本地素材')
                keys = ('kind', 'url') if x['url'] else ('kind','articleId','ref','text','mode','line')
                if any(all(row[k] == x[k] for k in keys) for row in items):
                    continue
                x['id'] = uuid4().hex
                items.append(x)
            if incoming and len(items) == before:
                raise ValueError('所选资料已在项目中')
            data['revision'] += 1
            payload = json.dumps(data, ensure_ascii=False, indent=2)
            if len(payload) > 24_000_000:
                raise ValueError('项目资料过大，请改用片段引用')
            self.file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.file.with_suffix('.tmp')
            tmp.write_text(payload, 'utf-8')
            if self.file.exists():
                shutil.copyfile(self.file, self.file.with_suffix('.bak.json'))
            tmp.replace(self.file)
            return dict(data, current=p['id'])

    def bundle(self, d, files, atelier, visual=None):
        """Pack a preview and explicitly selected, registered media. No arbitrary input paths."""
        with self.lock:
            data = self.read()
        if d.get('revision') != data['revision']:
            raise ValueError('项目已更新，请重新预览')
        p = find(data['projects'], d['project'])
        body = field(d, 'body', 4000000, True)
        out = io.BytesIO()
        size = 0
        with zipfile.ZipFile(out, 'w') as z:
            z.writestr('任务资料.md', body + '\n', compress_type=zipfile.ZIP_DEFLATED)
            selected = d['selected']
            if not isinstance(selected, list) or not selected or len(set(selected)) != len(selected) or len(selected)>len(p['items']):
                raise ValueError('请重新选择本次任务需要的资料')
            for num, uid in enumerate(selected, 1):
                x = find(p['items'], uid)
                if x['kind'] not in ('image', 'video') or not x['url']:
                    continue
                u = urlsplit(x['url'])
                if u.path == '/asset':
                    f = files.get(parse_qs(u.query).get('f', [''])[0])
                elif u.path.startswith('/visual-file/') and visual:
                    f = visual.file(u.path[13:])
                else:
                    f = atelier.file(u.path.split('/')[-1])
                if not f or not f.is_file() or f.resolve() != f:
                    raise ValueError('素材已失效，请取消勾选或重新收集')
                ext = f.suffix.lower()
                if ext not in ('.png','.jpg','.jpeg','.webp','.gif','.avif','.mp4','.webm','.mov','.m4v','.bmp'):
                    raise ValueError('此格式不可随包导出，请改为复制说明')
                size += f.stat().st_size
                if size > 96*1024**2:
                    raise ValueError('附件超过 96 MB，请分批导出')
                z.write(f, f'media/{num:02d}{ext}')
        return out.getvalue()
