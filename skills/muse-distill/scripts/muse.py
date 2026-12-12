"""Shared local adapter. Uses the same Markdown sources as the reader."""
from pathlib import Path
import os, json, hashlib, re, tempfile, uuid, time, sys
ROOT=Path(os.getenv('MUSE_SHELF_ROOT', Path(__file__).resolve().parent / '../../..')).resolve()
if not (ROOT / 'library.py').is_file():
    raise SystemExit('Set MUSE_SHELF_ROOT to the Muse Shelf checkout or run the bundled skill in place.')
sys.path.insert(0,str(ROOT))
from library import sources, DATA as KB, EXPORT

def check(ok,msg):
    if not ok: raise ValueError(msg)

def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return Path(p).read_text(encoding='utf-8-sig')
def load(p):return json.loads(read(p))
def dump(d):return json.dumps(d,ensure_ascii=False,indent=2)+'\n'
def safe(p,root):
    p=Path(p).resolve()
    check(p.is_relative_to(root) and p!=root, f'路径不在指定目录 {p}')
    return p

def text(v,n=80):
    check(isinstance(v,str) and v.strip() and len(v)<=n and not re.search(r'[\x00-\x1f]|<!--|--> ',v),f'需 1–{n} 字单行文本 {str(v)[:38]}')
    return v.strip()

def catalog():
    return sources()

# Only known legacy headings with a recognized next section can be separated.
LEGACY=re.compile(r'^## (?:一、)?蒸馏(?:（一句话）)?[ \t]*\r?$',re.M)
NEXT=re.compile(r'^## (?:二、)?(?:原文|章节结构|关键原话摘录|配图实读|海报图核心|提示词正文|图片清单|提示词全文|三段视频实读)')
def split_old(b):
    s=b.decode('utf-8');found=list(LEGACY.finditer(s))
    if not found:return b,b''
    start=found[0].start();check(len(found)==1 and start<3000 and len(re.findall(r'^## ',s[:start],re.M))<=1,'蒸馏标题位置待核对')
    end=re.compile(r'^#{1,2} ',re.M).search(s,found[0].end())
    check(end and NEXT.match(s[end.start():]),'蒸馏结束边界待核对')
    old=s[start:end.start()];check(old.count('```')%2==0 and '~~~' not in old and s[:start].count('```')%2==0,'代码围栏待核对')
    return (s[:start]+s[end.start():]).encode(),old.encode()

def source(row):
    p=row['source'];b=p.read_bytes()
    if row['mode']=='entry':b=split_old(b)[0]
    s=b.decode('utf-8-sig').replace('\r\n','\n').strip();check(s,'原文为空')
    return s,sha(s.encode())

def media_files(row,d,record=False):
    files=d.get('media',[]);check(isinstance(files,list) and len(files)<=12,'素材定位最多12项');hashes={}
    for item in files:
        f=text(item['file'],240);text(item['where'],60);text(item['observation'],100)
        check(not Path(f).is_absolute() and '..' not in Path(f).parts,'请用素材目录内相对路径')
        p=safe(row['folder']/f,row['folder']);check(p.suffix.lower() in {'.png','.jpg','.jpeg','.webp','.mp4','.mov','.webm','.gif','.mp3','.wav','.m4a','.pdf'} and p.is_file(),'素材不存在或格式不符 '+f)
        if f not in hashes:
            h=hashlib.sha256()
            with p.open('rb') as stream:
                for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
            hashes[f]=h.hexdigest()
        if record:item['hash']=hashes[f]
        elif item.get('hash')!=hashes[f]:return False
    return True

def verify(row,d,limit=5):
    s,h=source(row);check(d['id']==row['id'] and d['sourceHash']==h,'编号或原文指纹变更，请重读原文')
    media_files(row,d,True);quotes=d['evidence'];check(isinstance(quotes,list) and len(quotes)<=limit and (quotes or d.get('media')),'证据数量不符')
    loc=[]
    for q in quotes:
        q=text(q,100);i=s.find(q);check(i>=0 and len(q)>=6,'需连续原文 6–100 字 '+q[:25]);loc.append(s.count('\n',0,i)+1)
    return loc

def targets(row):
    f=row['folder'];paths=[f/p for p in ('蒸馏/蒸馏.md','蒸馏/认知.json','纪要.html','蒸馏/图解.json')]
    for p in paths:check(safe(p,f)==p and not p.is_symlink(),'成品目录存在重定向')
    return paths

def atomic(p,b):
    p.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as tmp:tmp.write(b)
    t=Path(tmp.name)
    try:os.replace(t,p)
    finally:t.unlink(missing_ok=True)

def publish(row,files):
    root=row['folder']; lock=safe(root/'蒸馏/.生成中',root);lock.parent.mkdir(parents=True,exist_ok=True)
    lock.touch(exist_ok=False);before={};changed=[]
    try:
        backup=safe(root/('蒸馏/历史/'+time.strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:6]),root)
        for p,v in files:
            check(not p.is_symlink() and p in targets(row),'目标不合法');before[p]=p.read_bytes() if p.exists() else None
            if before[p] is not None:atomic(backup/p.name,before[p])
        for p,v in files:
            atomic(p,v.encode());changed.append(p);check(p.read_bytes()==v.encode(),'写后校验失败')
        print('已发布',p,'备份',backup if backup.exists() else '无')
    except Exception:
        for p in reversed(changed):
            if before[p] is None:p.unlink()
            else:atomic(p,before[p])
        raise
    finally:lock.unlink()

def status(r):
    note,meta,html,plan=targets(r);out={'id':r['id'],'title':r['title'],'note':False,'recap':False}
    try:
        h=source(r)[1]
        if meta.exists() and note.exists():
            d=load(meta);out['note']=d['id']==r['id'] and d['sourceHash']==h and d['mdHash']==sha(note.read_bytes()) and d.get('schema')=='muse.note/1' and media_files(r,d)
        if plan.exists() and html.exists():
            g=load(plan);out['recap']=g['schema']=='muse.recap/1' and media_files(r,g) and g['id']==r['id'] and g['sourceHash']==h and g['htmlHash']==sha(html.read_bytes()) and g['noteHash']==(sha(meta.read_bytes()) if out['note'] else '')
            out['style']=g['style']
    except (OSError,ValueError,KeyError,TypeError) as e:out['issue']=str(e)
    return out

def info(row):
    s,h=source(row);return dict(row,sourceHash=h,noteHash=sha(targets(row)[1].read_bytes()) if status(row)["note"] else "",chars=len(s),**{k:v for k,v in status(row).items() if k not in row})

if __name__=='__main__':
    import sys
    rows=catalog();arg=sys.argv[1];
    if arg=='queue':
        for r in rows.values():print(json.dumps(status(r),ensure_ascii=False))
    elif arg=='related':
        query=sys.argv[3:];check(query,'请给出概念及同义词');res=[]
        for r in rows.values():
            if r['id']==sys.argv[2]:continue
            try:s=source(r)[0]
            except (OSError,ValueError):continue
            score=sum((5 if x in r['title'] else 0)+min(s.count(x),3) for x in query)
            if score:res.append((score,r['id'],r['title']))
        for item in sorted(res,reverse=True)[:8]:print(*item)
    elif arg=='index':
        for r in rows.values():
            if status(r)['note']:
                d=load(targets(r)[1]);print(json.dumps({k:d[k] for k in ['id','name','line','angle','keywords']},ensure_ascii=False))
    elif arg=='read':
        r=rows[sys.argv[2]];s,h=source(r);print(json.dumps(info(r),ensure_ascii=False,default=str));print(s[int(sys.argv[3]) if len(sys.argv)>3 else 0:int(sys.argv[4]) if len(sys.argv)>4 else None])
    else:print(json.dumps(info(rows[arg]),ensure_ascii=False,default=str))
