"""Opt-in document collection. Plain local copies; no indexing just for reading."""
from pathlib import Path, PureWindowsPath
import hashlib
import json
import os
import re
import shutil
import threading
import time
import uuid

ROOT = Path(__file__).resolve().parent
DEFAULT = ROOT / '收藏夹'
INDEX = '自由阅读.json'
MAX_BYTES = 512 * 1024 * 1024
TYPES = re.compile(r'\.(?:epub|mobi|azw3?|fb2(?:\.zip)?|fbz|cbz|pdf|docx?|docm|txt|md|markdown)$',re.I)
LOCK = threading.RLock()


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def fingerprint(reader, size, dest=None):
    """Same bounded-memory identity as BookRoom.identify, including the length."""
    require(0 < size <= MAX_BYTES, '收藏支持 512 MB 以内的非空文档')
    digest = hashlib.sha256(f'{size}:'.encode('ascii'))
    while size:
        part = reader.read(min(8*1024**2, size))
        require(len(part) == min(8*1024**2, size), '未读完整，请重试')
        digest.update(hashlib.sha256(part).hexdigest().encode('ascii'))
        if dest:
            dest.write(part)
        size -= len(part)
    return digest.hexdigest()


def identity(p):
    with p.open('rb') as reader:
        return fingerprint(reader, p.stat().st_size)


def directory(raw, create=False):
    require(isinstance(raw,str) and not raw.startswith(('\\\\','//')) and ':' not in raw[2:],
            '请选择本机收藏夹')
    p = Path(raw)
    require(p.is_absolute() and p.parent!=p and '..' not in p.parts and p.resolve()==p
            and not any(x.is_symlink() or getattr(x, 'is_junction', lambda: False)() for x in (p,*p.parents))
            and (not p.is_relative_to(ROOT) or p.is_relative_to(DEFAULT)), '请选择独立本机文件夹')
    if create and p==DEFAULT:
        p.mkdir(exist_ok=True)
    require(p.is_dir(), '收藏夹不可用，请先在设置中更换位置')
    return p


def usable(row, key):
    p = Path(row.get('copy',''))
    if p.is_absolute() and p.is_file() and TYPES.search(p.name) and p.resolve()==p and p.stat().st_nlink==1:
        if identity(p)==key:
            return p


def save_copy(reader, size, key, folder, name, previous, attachments=None):
    require(isinstance(name,str) and len(name)<=255 and TYPES.search(name) and
            not re.search(r'[\\/:*?"<>|\x00-\x1f]',name) and not name.startswith('.')
            and not getattr(os.path,'isreserved',lambda n: PureWindowsPath(n).is_reserved())(name), '文件名或格式不支持')
    require(0 < size <= MAX_BYTES, '收藏仅支持 512 MB 以内的非空文档')
    current = usable(previous, key)
    if current:
        return current
    root = directory(folder,True)
    suffix = TYPES.search(name)[0]
    stem = name[:-len(suffix)][:92].rstrip('. ') or '文档'
    temp = root / ('.reading-'+uuid.uuid4().hex+'.part')
    try:
        with temp.open('xb') as out:
            require(fingerprint(reader,size,out)==key,'原文件已变动，请重新打开再收藏')
        if attachments:
            # Keep only local, referenced media in their relative subdirectories.
            pack = root / (stem+'-'+key[:10])
            if pack.exists():
                pack = root / (stem+'-'+uuid.uuid4().hex[:12])
            pack.mkdir()
            for rel,source in attachments:
                dest = pack / rel
                dest.parent.mkdir(exist_ok=True,parents=True)
                with source.open('rb') as src, dest.open('xb') as out:
                    shutil.copyfileobj(src,out)
            root = pack
        for i in range(10000):
            candidate = root / (stem+('' if not i else f' ({i+1})')+suffix)
            if candidate.exists() or candidate.is_symlink():
                if usable({'copy':str(candidate)},key):
                    return candidate
                continue
            try:
                # Windows rename never overwrites; link is exclusive on POSIX.
                if os.name=='nt':
                    temp.rename(candidate)
                else:
                    os.link(temp,candidate)
                return candidate
            except FileExistsError:
                continue
        raise ValueError('重名过多，请更换收藏夹')
    finally:
        temp.unlink(missing_ok=True)


def load_index(state):
    path = state / INDEX
    require(state.resolve()==state and not state.is_symlink() and not path.is_symlink(),
            '请检查自由阅读索引目录')
    if not path.exists():
        return dict(items={},folder='')
    require(path.resolve()==path and path.stat().st_nlink==1,'请检查自由阅读索引')
    return json.loads(path.read_text('utf-8'))


def persist(state,data):
    state.mkdir(parents=True,exist_ok=True)
    tmp = state / ('.reading-'+uuid.uuid4().hex+'.tmp')
    try:
        with tmp.open('x',encoding='utf-8') as f:
            json.dump(data,f,ensure_ascii=False,indent=2)
        tmp.replace(state / INDEX)
    finally:
        tmp.unlink(missing_ok=True)


def article_copy(d, row, key, folder):
    import shelf_files as shelf
    p,scope = shelf.opened[d['id']]
    require(p.resolve()==p and not shelf.link(p),'原文件路径已变动')
    text = shelf.markdown(p)
    refs = set(shelf.media_for(p,text,scope).values())
    assets = [(a.relative_to(p.parent),a) for a in refs if a.is_relative_to(p.parent)
              and a.stat().st_nlink==1 and a.resolve()==a]
    require(len(assets)<=500 and sum(a.stat().st_size for _,a in assets)<=MAX_BYTES,
            '附件较多，请用移动至…整理整个目录')
    with p.open('rb') as reader:
        return save_copy(reader,p.stat().st_size,key,folder,p.name,row,assets)


def update(data, d, reader=None, size=0, allow_article=False):
    folder = data['folder'] or str(DEFAULT)
    items = data['items']
    op = d.get('op')
    if op=='folder':
        data['folder'] = str(directory(d['folder'])) if d['folder'] else ''
        return
    key = d['key']
    require(isinstance(key,str) and re.fullmatch('[0-9a-f]{64}',key),'请重新打开文件')
    row = items.get(key,{}).copy()
    if op=='read':
        path = usable(row,key) if row.get('star') else None
        require(path,'收藏副本被移动或改动，请重新选择原文件')
        return path
    if op in ('copy','article'):
        if op=='copy':
            path = save_copy(reader,size,key,folder,d['name'],row)
        else:
            require(allow_article,'请先打开文章')
            path = article_copy(d,row,key,folder)
        row.update(star=True,copy=str(path),name=path.name)
    elif op=='restore':
        require(usable(row,key),'副本不在原处，请重新打开原件')
        row['star']=True
    elif op=='remove':
        row['star'] = False
    elif op=='like':
        row['liked'] = d['value'] is True
    elif op=='group':
        require(row.get('star') and isinstance(d['group'],str) and len(d['group'])<=40,'请选择已收藏文档')
        row['group'] = d['group'].strip()
    else:
        raise ValueError('不支持的操作')
    if not row.get('copy') and not row.get('liked'):
        items.pop(key,None)
        return
    row.update(time=int(time.time()*1000),title=str(d.get('title') or row.get('title') or '文档')[:300])
    row.setdefault('name',str(d.get('name',''))[:255])
    items[key] = row


def edited_copy(state,path,new_key):
    """Retarget the bookmark after the built-in editor saved a collected copy.
    Edits to the outside original never change a stored snapshot."""
    if not new_key or not (state/INDEX).is_file():
        return
    with LOCK:
        data=load_index(state)
        items=data['items']
        previous=next((key for key,r in items.items() if r.get('copy') and Path(r['copy'])==path),None)
        if not previous or previous==new_key:
            return
        row=items.pop(previous)
        if new_key in items:
            other=items[new_key]
            row={**row,**other,'star':bool(row.get('star') or other.get('star')),
                 'liked':bool(row.get('liked') or other.get('liked'))}
        items[new_key]=row
        persist(state,data)


def handle(h, args, state, allow_article=False):
    if h.headers.get('Origin')!=h.origin:
        return h.send_error(403)
    size = int(h.headers.get('Content-Length',0))
    if h.headers.get('Content-Type')=='application/octet-stream':
        d = dict(op='copy', **{k:args[k][0] for k in ('key','name','title')})
    elif h.headers.get('Content-Type')=='application/json' and 0<size<=16384:
        d = json.loads(h.rfile.read(size))
        require(d['op']!='copy','请重新选择原文件')
    else:
        return h.send_error(400)
    with LOCK:
        data = load_index(state)
        if d['op']!='list':
            path = update(data,d,h.rfile,size,allow_article)
            if path:
                return h.stream(path)
            persist(state,data)
        visible = {k:v for k,v in data['items'].items() if v.get('liked') or v.get('star')}
        return h.reply(dict(items=visible,folder=data['folder'] or str(DEFAULT),custom=bool(data['folder'])))
