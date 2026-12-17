"""Folder-backed visual library. File registrations are reconstructed on demand.
Explicit imports and Windows Recycle Bin actions are user initiated. Captions,
boards and favourites stay in the existing Atelier overlay.
"""
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
from tempfile import NamedTemporaryFile
from threading import RLock
from urllib.parse import quote, urlsplit

from atelier import _linked, _text

IMAGES = {'.jpg','.jpeg','.png','.webp','.gif','.avif','.bmp'}
VIDEOS = {'.mp4','.mov','.webm','.m4v'}
INBOX = '采集箱'
CREATIONS = '我的创作'
PLATFORMS = {'xiaohongshu':'小红书','douyin':'抖音','x':'X','huaban':'花瓣','web':'网页'}
NUMBERED = re.compile(r'^(.+?)\s*[(（](\d+)[)）]$')


def folder_name(name):
    name = _text(name, 80, '画板名')
    if (not name or name.startswith('.') or name.endswith('.') or
            re.search(r'[<>:"/\\|?*\x00-\x1f]',name) or
            re.fullmatch(r'(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?',name,re.I)):
        raise ValueError('请使用有效的本地文件夹名称')
    return name


def label(value, limit=300):
    return value.strip()[:limit] if isinstance(value,str) else ''


def read_text(path, size=65536):
    if not path or _linked(path) or not path.is_file():
        return ''
    try:
        with path.open('r',encoding='utf-8-sig') as stream:
            return stream.read(size).strip()
    except (UnicodeError,OSError):
        return ''


def read_object(path):
    try:
        value = json.loads(read_text(path,524288))
        return value if isinstance(value,dict) else {}
    except (TypeError,ValueError):
        return {}


def stamp(value, default):
    try:
        return int(datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()*1000)
    except (ValueError,AttributeError,OSError,OverflowError):
        return default


def safe_web(value):
    try:
        url = urlsplit(label(value,2500))
        if url.scheme in ('http','https') and url.hostname and not url.username and not url.password:
            return url.geturl()
    except ValueError:
        pass
    return ''


def identifier(path, stat, namespace):
    # On NTFS keep the same ID when a folder or picture is renamed.
    raw = (stat.st_dev,stat.st_ino,getattr(stat,'st_birthtime_ns',0)) if stat.st_ino else str(path)
    return hashlib.sha256(repr((namespace,raw)).encode()).hexdigest()


def cover_identity(url, path):
    # Include the name so renaming a former poster makes it a normal image again.
    return hashlib.sha256((url+'|'+Path(path).name.casefold()).encode()).hexdigest()


def natural(s):
    return [int(k) if i%2 else k.casefold() for i,k in enumerate(re.split(r'(\d+)',s))]


def safe_path(path, root):
    return path.is_relative_to(root) and not _linked(root) and path.resolve() == path and not _linked(path)


def verify_header(data,ext):
    if ext in ('.jpg','.jpeg'): return data.startswith(b'\xff\xd8\xff')
    if ext == '.png': return data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16]==b'IHDR'
    if ext == '.gif': return data[:6] in (b'GIF87a',b'GIF89a')
    if ext == '.bmp': return data.startswith(b'BM')
    if ext == '.webp': return data.startswith(b'RIFF') and data[8:12]==b'WEBP'
    if ext == '.avif': return data[4:8]==b'ftyp' and data[8:12] in (b'avif',b'avis')
    if ext == '.webm': return data.startswith(b'\x1aE\xdf\xa3')
    return ext in VIDEOS and data[4:8]==b'ftyp'


class VisualLibrary:
    def __init__(self,personal,kb,store,featured=None):
        self.store = store
        self.root = Path(kb).resolve()
        self.personal = Path(personal).resolve()
        self.roots = {'ref':self.root/'图片素材','ai':self.root/'AI资产库'}
        self.featured = featured or {}
        self.lock = RLock()
        self.paths = {}
        self.meta_cache = {}
        # Tokens refer only to Shell results in this process. Never accept a
        # filesystem location, Shell ID list or a target directory on undo.
        self.undo = {space: [] for space in self.roots}

    def directory(self,space,name):
        board = folder_name(name)
        root = self.roots[space]
        path = root/board
        if not safe_path(path,root):
            raise ValueError('画板路径不可用')
        path.mkdir(exist_ok=True,parents=True)
        if not safe_path(path,root):
            raise ValueError('请选择普通文件夹')
        return path

    def file(self,key):
        if not re.fullmatch(r'[0-9a-f]{64}\.[a-z0-9]{3,5}',key):
            return None
        with self.lock:
            if key not in self.paths:
                self.discover()
            match = self.paths.get(key)
            if not match:
                return None
            path,space = match
            if not safe_path(path,self.roots[space]) or not path.is_file():
                return None
            if identifier(path,path.stat(),space) != key.split('.')[0]:
                return None
            return path

    def scan_folder(self,space,root,folder,board,files,paths):
        pics = sorted([p for p in files if p.suffix.lower() in IMAGES | VIDEOS],
                      key=lambda p:natural(p.name))
        if not pics:
            return []
        docs = {p.stem.casefold():p for p in files if p.suffix.lower()=='.md'}
        # New collectors publish one manifest per group; files outside its
        # explicit list never inherit that note, even with a similar name.
        manifest = self.cached(folder/'muse.json',True)
        capture = manifest.get('schema')=='muse.capture/1'
        names = manifest.get('images') if capture else []
        if not isinstance(names,list): names=[]
        order = {name:i for i,name in enumerate(names) if isinstance(name,str)}
        series = {}
        for p in pics:
            num = NUMBERED.match(p.stem)
            if num and p.name not in order and p.suffix.lower() in IMAGES:
                series.setdefault(num[1].casefold(),[]).append(int(num[2]))
        namespace = identifier(folder,folder.stat(),space)
        rows=[]
        for p in pics:
            if not safe_path(p,root): continue
            try: st = p.stat()
            except OSError: continue
            ext = p.suffix.lower()
            key = identifier(p,st,space)+ext
            if key in paths: continue
            paths[key]=(p,space)
            meta = manifest if p.name in order else {}
            title = label(meta.get('title')) or p.stem
            doc = docs.get(p.stem.casefold())
            group = ''
            rank = 0
            num = NUMBERED.match(p.stem) if ext in IMAGES else None
            if meta:
                rank = order[p.name]
                if ext in IMAGES and meta.get('grouped',True):
                    group = namespace+':capture'
                doc = docs.get('原文') or doc
            elif num:
                nums=series[num[1].casefold()]
                if len(nums)>1 and sorted(nums)==list(range(1,len(nums)+1)):
                    title=num[1]
                    group=namespace+':'+title.casefold()
                    rank=int(num[2])
                    first=next((q for q in docs if (m:=NUMBERED.match(q)) and
                                m[1]==title.casefold() and int(m[2])==1),None)
                    doc=doc or docs.get(title.casefold()) or docs.get(first)
            text = label(meta.get('text'),65536) or self.cached(doc)
            platform=label(meta.get('platform'),80) or '本地'
            modified = st.st_mtime_ns//1000000
            created = getattr(st,'st_birthtime_ns',st.st_mtime_ns)//1000000
            rows.append(dict(url='/visual-file/'+key,title=title[:300],space=space,board=board,
                path=p.relative_to(root).as_posix(),kind='video' if ext in VIDEOS else 'image',
                series=group,rank=rank,author=label(meta.get('author')),sourceUrl=safe_web(meta.get('sourceUrl')),
                platform=PLATFORMS.get(platform,platform),caption=text,
                taken=stamp(meta.get('capturedAt'),created),modified=modified,size=st.st_size))
        # Treat explicit *.cover / *.poster as companion files. A plain same-name
        # image can also be a design reference, so keep it accessible as a card.
        videos = [r for r in rows if r['kind']=='video']
        if not videos:
            return rows
        images = {Path(r['path']).name.casefold():r for r in rows if r['kind']=='image'}
        companions = set()
        for video in videos:
            stem = Path(video['path']).stem.casefold()
            bases = [stem+'.cover', stem+'.poster', stem]
            if len(videos)==1:
                bases.extend(['cover','poster'])
            poster = next((images[b+e] for b in bases for e in ('.jpg','.jpeg','.png','.webp')
                           if b+e in images), None)
            if poster:
                video.update(sidecar=poster['url'], sidecarModified=poster['modified'])
                if Path(poster['path']).stem.casefold() in bases[:2]:
                    companions.add(poster['url'])
        return [r for r in rows if r['url'] not in companions]

    def cached(self,path,obj=False):
        empty = {} if obj else ''
        if not path or not path.is_file() or _linked(path): return empty
        s = path.stat()
        key = (s.st_mtime_ns,s.st_size)
        if path not in self.meta_cache or self.meta_cache[path][0]!=key:
            self.meta_cache[path]=(key,read_object(path) if obj else read_text(path))
        return self.meta_cache[path][1]

    def discover(self):
        rows,paths,boards = [],{},{}
        for space,root in self.roots.items():
            boards[space] = {}
            if not root.is_dir() or not safe_path(root,root): continue
            for folder,dirs,names in os.walk(root,followlinks=False):
                folder=Path(folder)
                dirs[:]=[d for d in dirs if not d.startswith('.') and not _linked(folder/d)]
                if folder==root:
                    for d in dirs:
                        try: boards[space][d] = identifier(root/d,(root/d).stat(),space)
                        except OSError:continue
                    if space=='ref': continue
                board = folder.relative_to(root).parts[0] if folder!=root else ''
                try:
                    rows.extend(self.scan_folder(space,root,folder,board,[folder/n for n in names if not n.startswith('.')],paths))
                except OSError: continue
        self.paths = paths
        if len(self.meta_cache)>2*len(rows)+128:
            self.meta_cache.clear()
        return rows,boards

    def snapshot(self,cat,revision=None):
        rows,boards=self.discover()
        pending = [x for x in rows if x['kind']=='image' and
                   Path(x['path']).stem.casefold().endswith(('.cover','.poster'))]
        if pending:
            known = self.store.video_covers()
            reserved = {x['url'] for x in pending if cover_identity(x['url'],x['path']) in known}
            rows = [x for x in rows if x['url'] not in reserved]
        saved={x['url']:x for x in self.store.handle({'op':'list'})['items']}
        by_url={x['url']:x for x in rows}
        for article_id,(prefix,board) in (self.featured.items() if cat is not None else ()):
            e=cat.entries.get(article_id)
            folder=cat.folders.get(article_id)
            if not e or not folder or not folder.name.startswith(prefix):
                continue
            info=self.cached(folder/'metadata.json',True)
            for rank,name in enumerate(e.get('assetFiles',[])):
                path=cat.files.get(name)
                if not path or path.suffix.lower() not in IMAGES or not path.is_file():continue
                url='/asset?f='+quote(name,safe="!'()*-._~")
                modified=path.stat().st_mtime_ns//1000000
                by_url[url]=dict(space='ref',kind='image',board=board,url=url,title=e['title'],path=name,
                    articleId=article_id,platform='X',series=article_id,rank=rank,modified=modified,
                    taken=stamp(info.get('capturedAt'),modified),author=label(info.get('author')),
                    caption=label(info.get('excerpt')),sourceUrl=safe_web(info.get('sourceUrl')))
        # Restore intentional imports & selections from v3.0. No catalogue walk.
        for url,x in saved.items():
            if cat is None and not url.startswith('/atelier/'):
                continue
            if url.startswith('/atelier/') and not self.store.file(url[9:]).is_file():
                continue
            if url not in by_url and not url.startswith('/visual-file/') and x['kind']=='image':
                if url.startswith('/atelier/') or x.get('collected') or x.get('liked') or x.get('reason') or x.get('albums'):
                    by_url[url]=dict(space='ref',board='',taken=x.get('updated',0),platform='本地' if url.startswith('/atelier/') else '馆藏')
        result=[]
        for url,source in by_url.items():
            x=dict(liked=False,hidden=False,version=0,reason='',albums=[],articleId='')
            x.update(source)
            x.update(saved.get(url,{}))
            physical=x.get('board')
            names=[name for name,uid in boards[x['space']].items() if uid in x.get('boardIds',[]) and name!=physical]
            if physical: names.insert(0,physical)
            if x['space']=='ref':
                if x.get('filed'): names=[name for name in names if name!=INBOX]
                if not names: names=[INBOX]
            x['effectiveBoards']=names
            if x.get('split'): x['series']=''
            result.append(x)
        names={k:list(v) for k,v in boards.items()}
        if INBOX not in names['ref']:names['ref'].append(INBOX)
        data=dict(items=result,boards=names,ids=boards,roots={k:str(v) for k,v in self.roots.items()},
                  undo={k:v[-1][0] for k,v in self.undo.items() if v})
        rev=hashlib.sha256(json.dumps(data,ensure_ascii=False).encode()).hexdigest()
        return dict(rev=rev) if rev==revision else dict(rev=rev,**data)

    def handle(self,data,cat):
        with self.lock:
            op=data.get('op')
            if op=='list':
                return self.snapshot(cat,data.get('rev'))
            space=data.get('space','ref')
            if space not in self.roots: raise ValueError('未知素材范围')
            if op in ('recycle','restore'):
                if sys.platform != 'win32':
                    raise ValueError('当前环境无法使用 Windows 回收站')
                if op=='restore':
                    return self.restore(space,data.get('token'))
                return self.recycle(space,data.get('items'))
            if op=='reveal':
                url=data.get('url','')
                if url.startswith('/visual-file/'):p=self.file(url[13:])
                elif url.startswith('/atelier/'):p=self.store.file(url[9:])
                else:
                    from urllib.parse import parse_qs
                    p=cat.files.get(parse_qs(urlsplit(url).query).get('f',[''])[0]) if cat is not None else None
                if not p or not p.is_file():raise ValueError('找不到文件')
                if sys.platform=='win32':subprocess.Popen(['explorer','/select,'+str(p)])
                else:subprocess.Popen(['open' if sys.platform=='darwin' else 'xdg-open',str(p.parent)])
                return dict(ok=True)
            if op=='board':
                d=self.directory(space,data['name'])
                return dict(name=d.name,uid=identifier(d,d.stat(),space))
            if op=='attach':
                d=self.directory(space,data['name'])
                uid=identifier(d,d.stat(),space)
                items=[]
                for entry in data['items'][:100]:
                    current=entry.get('boardIds',[])
                    if not isinstance(current,list):raise ValueError('请刷新画板')
                    uids=list(dict.fromkeys(current+[uid]))
                    request=dict(op='update',url=entry['url'],kind=entry['kind'],title=entry['title'],
                        articleId=entry.get('articleId',''),version=entry.get('version',0),boardIds=uids,
                        collected=True,filed=d.name!=INBOX,seriesId=entry.get('seriesId',''))
                    items.append(self.store.handle(request)['item'])
                return dict(items=items)
            raise ValueError('未知画板操作')

    def _removal(self, row):
        url, space = row['url'], row['space']
        if url.startswith('/visual-file/'):
            root = self.roots[space]
            path = self.file(url[13:])
            if not path or path.relative_to(root).as_posix() != row['path']:
                raise ValueError('素材位置已变化，请刷新后再试')
        elif url.startswith('/atelier/') and space == 'ref':
            root, path = self.store.files, self.store.file(url[9:])
        else:
            raise ValueError('为保护文章，引用的配图只能隐藏')
        if not safe_path(path,root) or not path.is_file() or path.suffix.lower() not in IMAGES | VIDEOS:
            raise ValueError('请选择素材目录中的本地文件')
        st = path.stat(follow_symlinks=False)
        if st.st_nlink != 1 or getattr(st,'st_file_attributes',0) & 0x400:
            raise ValueError('文件有其他链接或重定向，已取消删除')
        if url.startswith('/visual-file/'):
            if (st.st_mtime_ns//1000000 != row['modified'] or st.st_size != row['size']
                    or identifier(path,st,space) != url[13:].split('.')[0]):
                raise ValueError('文件已变化，请刷新后再试')
        elif st.st_size > 17*1024**2 or hashlib.sha256(path.read_bytes()).hexdigest() != path.stem:
            raise ValueError('导入图片与保存记录不一致，已取消删除')
        return path, root, st

    def recycle(self,space,items):
        import win_recycle
        if not isinstance(items,list) or not 1 <= len(items) <= 12:
            raise ValueError('一次可选择 1 至 12 件素材')
        # Rebuild from the two physical libraries, excluding article references
        # and sidecar covers. Preflight the entire selection before any changes.
        available = {r['url']:r for r in self.snapshot(None)['items'] if r['space']==space}
        plans, covers = [], []
        visible = set(available)
        for entry in items:
            url = entry.get('url') if isinstance(entry,dict) else None
            current = available.pop(url, None) if isinstance(url,str) else None
            if not current or any(current.get(k) != entry.get(k) for k in ('path','modified','size','version')):
                raise ValueError('所选素材已变化或无法删除，请刷新后重新选择')
            plans.append(self._removal(current))
            side = current.get('sidecar')
            if side and side not in visible:
                image = self.file(side[13:])
                if image and image.stem.casefold().endswith(('.cover','.poster')):
                    covers.append(cover_identity(side,image))
        if covers:
            self.store.video_covers(covers)
        moved, problem = [], ''
        for path,root,st in plans:
            try:
                if not safe_path(path,root) or path.stat().st_nlink != 1:
                    raise ValueError('文件位置或链接已变化，请刷新后重试')
                pidl = win_recycle.recycle(path,st)
                moved.append((path,root,st,pidl))
            except (ValueError,OSError) as e:
                problem = str(e) if isinstance(e,ValueError) else '文件被占用或回收站不可用，请稍后再试'
                break
        if not moved:
            raise ValueError(problem)
        token = secrets.token_hex(16)
        stack = self.undo[space]
        stack.append((token,moved))
        del stack[:-50]
        return dict(count=len(moved),token=token,problem=problem)

    def restore(self,space,token):
        import win_recycle
        stack = self.undo[space]
        if not stack or stack[-1][0] != token:
            raise ValueError('撤销记录已变化，请刷新或从 Windows 回收站还原')
        pending = stack[-1][1]
        restored, missing, problem = 0,0,''
        for record in list(pending):
            path,root,st,pidl = record
            try:
                if not path.parent.is_dir() or not safe_path(path,root):
                    raise ValueError('原目录已变化，请先恢复原目录，或从 Windows 回收站还原')
                if not win_recycle.same_file(path,st):
                    win_recycle.restore(path,st,pidl)
                restored += 1
            except FileNotFoundError:
                missing += 1
            except (ValueError,OSError) as e:
                problem = str(e) if isinstance(e,ValueError) else '还原失败，请检查文件位置或 Windows 回收站'
                continue
            pending.remove(record)
        if not pending:
            stack.pop()
        if missing:
            problem = f'{missing} 件已不在回收站中。' + problem
        return dict(count=restored,problem=problem,token=stack[-1][0] if stack else None)

    def duplicate(self,folder,size,temp,space,ext):
        # Only explicit imports are checked. A derived image has independent
        # source and recipe metadata, even if its pixels happen to be identical.
        for candidate in folder.iterdir():
            if candidate.name.startswith('.') or candidate.suffix.lower()!=ext:continue
            try:
                if not safe_path(candidate,self.roots[space]) or not candidate.is_file():continue
                st=candidate.stat()
                if st.st_size!=size:continue
                with candidate.open('rb') as a, open(temp,'rb') as b:
                    while True:
                        data=a.read(1024**2)
                        if data!=b.read(1024**2):break
                        if not data:
                            key=identifier(candidate,st,space)+ext
                            self.paths[key]=(candidate,space)
                            return dict(url='/visual-file/'+key,duplicate=True)
            except OSError:
                continue

    def upload(self,stream,n,space,board,name,derived=False):
        """Stream local videos directly to disk. Never replace existing media."""
        if space not in self.roots or not 0<n<=4*1024**3: raise ValueError('单个文件需在 4 GiB 内')
        name=folder_name(name)
        ext=Path(name).suffix.lower()
        if ext not in IMAGES | VIDEOS: raise ValueError('不支持的素材格式')
        head=stream.read(min(n,64))
        if len(head)<16 or not verify_header(head,ext):raise ValueError('媒体格式与文件名不一致')
        d=self.directory(space,board)
        tmp=NamedTemporaryFile(prefix='.import-',dir=d,delete=False)
        try:
            with tmp:
                tmp.write(head)
                left=n-len(head)
                while left:
                    chunk=stream.read(min(left,1024**2))
                    if not chunk: raise ValueError('导入中断')
                    tmp.write(chunk)
                    left-=len(chunk)
            with self.lock:
                if not derived:
                    duplicate=self.duplicate(d,n,tmp.name,space,ext)
                    if duplicate:return duplicate
                p=d/name
                for i in range(2,10002):
                    if not p.exists() and not _linked(p) and not p.with_suffix('.md').exists():break
                    p=d/(Path(name).stem+' - '+str(i)+ext)
                else:raise ValueError('同名素材过多')
                if not safe_path(p,self.roots[space]):raise ValueError('路径不可用')
                if sys.platform=='win32':Path(tmp.name).rename(p)
                else:os.link(tmp.name,p)
                key=identifier(p,p.stat(),space)+ext
                self.paths[key]=(p,space)
                return dict(url='/visual-file/'+key,title=p.stem,kind='image' if ext in IMAGES else 'video',version=0)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
