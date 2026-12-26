"""Temporary Markdown reading, scoped media and confirmed filing within library/."""
import os, time, json, re, shutil, hashlib, uuid, html
from pathlib import Path
from urllib.parse import unquote
from catalog import BASE, DATA, HERE, PERSONAL, check, read
from library import filed_articles

KB=BASE
INDEX=PERSONAL/'阅读与标签.json'
LOG=PERSONAL/'移动记录'
MEDIA={'.jpg','.jpeg','.png','.gif','.avif','.webp','.bmp','.mp3','.wav','.m4a','.ogg','.mp4','.mov','.webm','.m4v'}
MD={'.md','.markdown'}
REF=re.compile(r'!\[\[([^\]|\r\n]+)(?:\|[^\]]*)?\]\]|!\[[^\]\r\n]*\]\(\s*<?(.+?)>?(?:\s+"[^"]*")?\s*\)(?=\s|$|[。！？，、.<\]])|<(?:img|video|audio|source)\b[^>]*?\bsrc\s*=\s*["\x27]([^"\x27]+)|^\s*\[[^\]\n]+\]:\s*<?([^>\n]+?)>?\s*$',re.I|re.M)
FRONT=re.compile(r'\A---[ \t]*\r?\n(.*?)^---[ \t]*(?:\r?\n|\Z)',re.M|re.S)
FIELD=re.compile(r'^tags:[^\r\n]*(?:\r?\n[ \t]*-[ \t]+[^\r\n]*)*',re.M)
def load(p,default=None):
    return json.loads(read(p)) if p.is_file() else default
def store(p,obj):
    p.parent.mkdir(parents=True,exist_ok=True)
    t=p.with_name('.'+uuid.uuid4().hex+'.tmp')
    t.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf8')
    if p.exists():shutil.copy2(p,p.with_suffix('.bak.json'))
    t.replace(p)
def data():
    return load(INDEX,dict(items={},labels={},names=[],aliases={},hidden=[],pinned=[],removed=[],last=[],undo=[]))
def filehash(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def link(p):
    return p.is_symlink() or getattr(p,'is_junction',lambda:False)()
def path(s):
    check(isinstance(s,str) and s.strip() and not s.startswith(('\\\\','//')) and ':' not in s[2:],'请选择本机文件')
    p=Path(s)
    check(p.is_absolute() and not link(p),'请使用本地绝对路径，暂不处理快捷链接')
    return p.resolve()
def markdown(p):
    check(p.is_file() and p.suffix.lower() in MD and p.stat().st_size<=32_000_000,'请选择 32 MB 以内的 Markdown 文件')
    return p.read_bytes().decode('utf-8-sig')
def fm_tags(s):
    front=FRONT.match(s)
    m=FIELD.search(front[1]) if front else None
    if not m:return []
    val=m[0][5:].strip()
    try:
        a=json.loads(val)
        if isinstance(a,list):return [x for x in a if isinstance(x,str)]
    except ValueError:pass
    return [x.strip(' \t"\'#') for x in re.split(r',|\r?\n\s*-\s+',re.sub(r'^-\s+','',val.strip('[]'))) if x.strip()]
def library(rel=''):
    check(isinstance(rel,str) and not Path(rel).anchor and not re.search(r'[:*?<>|"\\]',rel),'知识库名称不可用')
    p=KB
    for name in Path(rel).parts:
        check(name and not name.startswith(('.','_')) and not name.endswith((' ','.')) and name not in ('assets','蒸馏','历史'),'目标目录不可用')
        p=p/name
        check(not link(p),'请选择实际目录')
    check(p.resolve().is_relative_to(KB),'请在知识库内选择')
    return p
def allowed_media(p,raw,scope):
    value=unquote(html.unescape(raw)).strip().split('#')[0].split('?')[0]
    if not value or re.match(r'^(?:[a-z]{2,}:|[/\\]{2})',value,re.I) or ':' in value[2:]:return
    q=p.parent/value
    if q.suffix.lower() not in MEDIA or link(q):return
    q=q.resolve()
    if not q.is_relative_to(scope):return
    if q.is_file():return q
    if Path(value).name==value:
        hits=[x for x in p.parent.glob('*/'+value) if x.is_file() and x.resolve().is_relative_to(scope) and not link(x)] if not re.search(r'[*?\[\]]',value) else []
        if len(hits)==1:return hits[0].resolve()
def media_for(p,s,scope):
    refs={}
    for m in REF.finditer(s):
        key=m[m.lastindex]
        if key in refs:continue
        try:q=allowed_media(p,key,scope)
        except (OSError,ValueError):continue
        if q:refs[key]=q
    return refs
def asset(q):
    return 'read/'+hashlib.sha256(str(q).encode()).hexdigest()[:32]+q.suffix.lower()
def source(p):
    s=markdown(p)
    meta=p.parent/'metadata.json'
    try:
        d=load(meta,{}) if not link(meta) and meta.is_file() and meta.stat().st_size<16_000_000 else {}
        if not isinstance(d,dict) or p.name not in d.get('files',[]):d={}
    except (OSError,ValueError,TypeError):d={}
    return s,d
def normalized(d,tags):
    out=[]
    for x in tags:
        name=x.strip().lstrip('#').strip()
        name=d['aliases'].get(name.casefold(),name)
        if name and name not in d['removed'] and name not in out:out.append(name)
    return out
def entry(k,p,scope,d,lib='',files=None):
    s,meta=source(p)
    refs=media_for(p,s,scope)
    paths={asset(q):q for q in refs.values()}
    book=p.parent/'reading.html'
    layout=''
    if book.is_file() and not link(book) and book.stat().st_size<10_000_000 and ('reading.html' in meta.get('files',[]) or lib):
        layout=read(book)
    if meta or lib:
        for folder in ('image','images','media','附件'):
            f=p.parent/folder
            if f.is_dir() and not link(f):
                for q in f.rglob('*'):
                    if q.suffix.lower() in MEDIA and q.is_file() and q.resolve().is_relative_to(f):
                        paths[asset(q)]=q
                        refs[q.relative_to(p.parent).as_posix()]=q
    if files is not None:files.update(paths)
    labels=normalized(d,d['labels'].get(k,fm_tags(s)))
    title=str(meta.get('title') or p.stem)[:240]
    return dict(id=k,title=title,lib=lib or '临时阅读',date=time.strftime('%Y-%m-%d',time.localtime(p.stat().st_mtime)),file=p.as_posix(),
      assetDir=p.parent.as_posix(),raw=s,layout=layout,assets={x:asset(q) for x,q in refs.items()},assetFiles=list(paths),
      labels=labels,tags=fm_tags(s),external=True,temp=not lib,summary=re.sub(r'[#>*_\n]',' ',FRONT.sub('',s))[:130],
      local={'entry':str(p),'folder':str(p.parent)},hasFolder=True,hasFrame=False,note='',digest='',archived=False,origin=str(meta.get('sourceUrl','')))
def apply_index(cat):
    d=data()
    for k,lib,p,_,_ in filed_articles():
        check(k not in cat.entries,'编号重复 '+k)
        cat.watch(p)
        try:
            r=entry(k,p,p.parent,d,lib,cat.files)
        except (OSError,ValueError):continue
        r['local'].update(note=str(p.parent/'蒸馏/蒸馏.md'),recap=str(p.parent/'纪要.html'))
        cat.entries[k]=r;cat.sources[k]=(p,'entry');cat.folders[k]=p.parent
        cat.products(k,r,p.parent)
    # Read historical labels without copying calculated tags into the personal index.
    for k,r in cat.entries.items():
        raw=r['tags']
        legacy=d['labels'].get(k,[])
        r['tags']=list(dict.fromkeys(raw+legacy+normalized(d,legacy)))
def folder_files(root):
    out=[]
    for base,dirs,names in os.walk(root):
        b=Path(base)
        dirs[:]=[n for n in dirs if n not in ('node_modules','蒸馏','历史','.git') and not n.startswith('.') and not link(b/n) and len(b.relative_to(root).parts)<4]
        for name in names:
            p=b/name
            if p.suffix.lower() in MD and not link(p):out.append(p)
            if len(out)>=1500:return out
    return sorted(out,key=lambda p:p.stat().st_mtime,reverse=True)
def tree(p):
    if p.is_file():return {'':filehash(p)}
    out={}
    for f in p.rglob('*'):
        check(not link(f) and f.resolve().is_relative_to(p),'目录里存在外部链接，未移动')
        if f.is_file():out[f.relative_to(p).as_posix()]=filehash(f)
    return out
def transfer(src,dest,sig):
    check(not dest.exists() and not link(dest),'同名文件已存在，保留原件')
    check(tree(src)==sig,'源文件已经变化，请重新打开')
    dest.parent.mkdir(parents=True,exist_ok=True)
    try:src.rename(dest)
    except OSError as e:
        if getattr(e,'winerror',None)!=17 and e.errno!=18:raise
        tmp=dest.with_name('.muse-'+uuid.uuid4().hex)
        if src.is_file():shutil.copy2(src,tmp)
        else:shutil.copytree(src,tmp)
        check(tree(tmp)==sig==tree(src),'跨盘校验失败，原件已保留')
        tmp.rename(dest)
        if src.is_file():src.unlink()
        else:
            for n,h in sig.items():
                check(filehash(src/n)==h,'原文件已发生变化')
                (src/n).unlink()
            for f in sorted(src.rglob('*'),reverse=True):
                if f.is_dir():f.rmdir()
            src.rmdir()


def is_pack(p,d):
    if not d or p.parent.parent==p.parent or p.parent in (Path.home(),Path.home()/'Downloads',Path.home()/'Desktop',Path.home()/'Documents'):return False
    allowed={p.name,'metadata.json','reading.html',p.stem+'.pdf',p.stem+'.docx',p.stem+'.txt'}
    for q in p.parent.iterdir():
        if q.is_dir() and q.name in ('image','images','media','video'):
            if any(f.suffix.lower() not in MEDIA for f in q.rglob('*') if f.is_file()):return False
        elif q.name not in allowed:return False
    return True
def plan(k,d,cat,rel):
    check(k in opened or k in d['items'],'仅处理已打开的临时资料和本版入库的文章')
    old=d['items'].get(k)
    if old:
        raw=KB/old['file']
        check(raw.resolve()==raw and raw.is_relative_to(KB) and raw.parent.name.startswith(k+'_'),'原位置与记录不一致')
        p=path(str(raw));scope=p.parent
    else:p,scope=opened[k]
    check(not link(p) and p.resolve()==p and (old or not (p.is_relative_to(DATA) or p.is_relative_to(HERE))),'原库文件由原索引管理，不可直接移动')
    s,meta=source(p)
    refs=media_for(p,s,scope)
    whole=bool(old or is_pack(p,meta))
    if not whole and not meta and not old:
        companions=[q for q in p.parent.iterdir() if q!=p]
        whole=bool(companions and p.parent.name==p.stem and all(q.is_dir() and not link(q) and q.name in ['image','images','assets',p.stem+'.assets'] and all(f in refs.values() for f in q.rglob('*') if f.is_file()) for q in companions))
    src=p.parent if whole else p
    check(not whole or not any(not q.is_relative_to(p.parent) for q in refs.values()),'有目录外的附件，请先把附件放到资料包内再移动')
    parent=library(rel)
    check(not (parent/src.name).is_relative_to(src),'请选择其他位置')
    check(parent!=KB and not parent.is_relative_to(src) and not any(parent.is_relative_to((KB/x['file']).parent) for x in d['items'].values()),'请选择知识库或其子文件夹')
    dest=parent/(k+'_'+p.stem[:78])
    check(not dest.exists() and not link(dest),'目标资料包已存在，请选择其他位置')
    digest=filehash(p)
    duplicate=[cat.entries[i]['title'] for i,a in d['items'].items() if i!=k and i in cat.entries and (a.get('sha')==digest or Path(a['file']).name==p.name)]
    sig=tree(src)
    check(not whole or len(sig)<5000,'资料包过大，需检查目录')
    key=hashlib.sha256(repr((sig,src,dest,sorted((str(f),filehash(f)) for f in set(refs.values())))).encode()).hexdigest()
    if whole:check(all(not part.startswith('.') for n in sig for part in Path(n).parts),'存在隐藏文件，请检查资料包')
    unresolved=[]
    for ref in REF.finditer(s):
        f=ref[ref.lastindex]
        if f not in refs and not re.match('^(?:https?:|data:)',f,re.I) and Path(f).suffix.lower() in MEDIA:unresolved.append(f)
    return dict(unresolved=len(unresolved),key=key,src=str(src),dest=str(dest),file=p.name,whole=whole,duplicate=duplicate,count=len(sig) if whole else 1+len(set(refs.values())),sig=sig,refs=refs,old=old,rel=rel,id=k)
def relocate(k,b,d,cat):
    m=plan(k,d,cat,b['rel'])
    check(b['key']==m['key'],'内容或位置已改变，请重新确认')
    src,dest=Path(m['src']),Path(m['dest'])
    target=dest/m['file']
    refs=m.pop('refs')
    log=LOG/(uuid.uuid4().hex+'.json')
    store(log,m)
    if m['whole']:transfer(src,dest,m['sig'])
    else:
        dest.mkdir(parents=True,exist_ok=False)
        raw=src.read_bytes()
        s=raw.decode('utf-8-sig');repl={}
        for i,(value,q) in enumerate(refs.items()):
            try:rel=q.relative_to(src.parent)
            except ValueError:rel=Path('附件')/(str(i)+'_'+q.name)
            out=dest/rel;out.parent.mkdir(parents=True,exist_ok=True)
            if not out.exists():shutil.copy2(q,out)
            check(filehash(out)==filehash(q),'附件校验失败，源文件已保留')
            if not (dest/unquote(html.unescape(value))).resolve()==out or Path(value).is_absolute():
                repl[value]=rel.as_posix().replace(' ','%20')
        def sub(match):
            n=match.lastindex;v=match[n]
            return match[0][:match.start(n)-match.start()]+repl.get(v,v)+match[0][match.end(n)-match.start():]
        result=REF.sub(sub,s)
        if result!=s:log.with_suffix('.original').write_bytes(raw)
        content=raw if result==s else ((b'\xef\xbb\xbf' if raw.startswith(b'\xef\xbb\xbf') else b'')+result.encode())
        target.write_bytes(content)
        check(target.read_bytes()==content and src.read_bytes()==raw and filehash(src)==m['sig'][''],'正文有修改，源文件已保留')
        src.unlink()
    m['after']=tree(dest)
    store(log,m)
    d['undo']=([log.name]+d['undo'])[:40]
    d['items'][k]=dict(file=target.relative_to(KB).as_posix(),lib=b['rel'].split('/')[0],sha=filehash(target))
    d['last']=list(dict.fromkeys([b['rel']]+d['last']))[:5]
    return dict(file=str(target),log=log.name)
def undo(d,name):
    check(isinstance(name,str) and re.fullmatch(r'[a-f0-9]{32}\.json',name) and name in d['undo'],'找不到可撤销的记录')
    log=LOG/name;m=load(log);k=m['id']
    dest,src=Path(m['dest']),Path(m['src'])
    check(not src.exists() and not link(src) and src.resolve()==src,'原位置已被占用')
    check(dest.resolve()==dest and dest.is_relative_to(KB) and KB/d['items'][k]['file']==dest/m['file'] and tree(dest)==m['after'],'入库后资料有变动，已保留现状')
    if m['whole']:transfer(dest,src,m['after'])
    else:
        f=log.with_suffix('.original')
        raw=(f if f.exists() else dest/m['file']).read_bytes()
        check(hashlib.sha256(raw).hexdigest()==m['sig'][''],'原件校验失败')
        src.parent.mkdir(parents=True,exist_ok=True)
        with src.open('xb') as stream:stream.write(raw)
        check(filehash(src)==m['sig'][''],'还原失败，保留资料包')
        for rel,h in m['after'].items():
            if filehash(dest/rel)==h:(dest/rel).unlink()
        for f in sorted(dest.rglob('*'),reverse=True):
            if f.is_dir():f.rmdir()
        dest.rmdir()
    if m['old']:d['items'][k]=m['old']
    else:d['items'].pop(k,None)
    d['undo'].remove(name)
    return dict(id=k,temp=not m['old'],file=str(src/m['file'] if m['whole'] else src))
opened={};assets={}
def handle(b,cat):
    d=data();op=b['op'];k=b.get('id')
    if op=='options':
        return dict(last=d['last'],undo=d['undo'][:1])
    if op=='folders':
        parent=library(b.get('rel',''))
        check(parent.is_dir(),'找不到这个目录')
        return [p.relative_to(KB).as_posix() for p in sorted(parent.iterdir()) if p.is_dir() and not link(p) and not p.name.startswith(('.','_','MS_')) and p.name not in ('assets','蒸馏','历史')]
    if op=='scan':
        root=path(b['path']);check(root.is_dir(),'找不到文件夹')
        return [str(p) for p in folder_files(root)]
    if op=='open':
        p=path(b['path'])
        if p.is_dir():return dict(folder=str(p))
        for i,r in cat.entries.items():
            if str(p).casefold() in [str(Path(r['local'][a])).casefold() for a in ('entry','full') if a in r['local']]:return dict(existing=i)
        scope=path(b.get('scope') or str(p.parent))
        check(p.is_relative_to(scope) and scope!=Path(scope.anchor),'请打开文章所在的文件夹')
        k='MS_'+str(int(hashlib.sha256(str(p).casefold().encode()).hexdigest()[:15],16))
        r=entry(k,p,scope,d,files=assets)
        if k in cat.entries or k in d['items'] and KB/d['items'][k]['file']!=p:
            k='MS_'+str(int(hashlib.sha256((str(p)+filehash(p)).encode()).hexdigest()[:15],16))
            while k in d['items'] or k in cat.entries:k='MS_'+str(int(hashlib.sha256((k+str(p)).encode()).hexdigest()[:15],16))
            r=entry(k,p,scope,d,files=assets)
        opened[k]=(p,scope)
        from reading_store import identity
        if p.stat().st_size:r['readingKey']=identity(p)
        return dict(record=r)
    if op=='find':
        q=b['query'].casefold()
        return [str(p) for p in folder_files(path(b['path'])) if q in p.name.casefold() or p.stat().st_size<4000000 and q in p.read_text('utf-8-sig',errors='ignore').casefold()]
    if op=='plan':
        m=plan(k,d,cat,b['rel'])
        return {key:m[key] for key in ('key','src','dest','count','duplicate','whole','unresolved')}
    result={}
    if op=='move':result=relocate(k,b,d,cat)
    elif op=='undo':result=undo(d,b['log'])
    else:raise ValueError('不支持的临时阅读操作')
    try:
        store(INDEX,d)
    except OSError:
        if op=='move':
            try: undo(d,result['log'])
            except (OSError,ValueError) as err:
                raise ValueError('索引写入失败，资料保留在移动路径，请检查移动记录：'+result['log']) from err
        raise
    return result
