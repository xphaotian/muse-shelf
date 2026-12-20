"""Read-only catalogue adapter. All personal data lives outside the source library."""
from pathlib import Path
from collections import Counter
from html.parser import HTMLParser
import hashlib, json, re, os, shutil, time, sys

from library import HERE, BASE, DATA, EXPORT, CONFIG, PERSONAL, entries, init, directory_signature, local

def read(path):
    return path.read_text(encoding='utf-8-sig')

def check(ok, msg):
    if not ok:
        raise ValueError(msg)

def settings(rows):
    tags = list(dict.fromkeys(tag for row in rows.values() for tag in row['tags']))
    for row in rows.values():
        row['labels'] = row['tags']
    file = CONFIG / 'topics.json'
    topics = json.loads(read(local(file))) if file.is_file() else []
    for topic in topics:
        for section in topic['章节']:
            section['条目'] = [k for k in section['条目'] if k in rows]
        topic['章节'] = [s for s in topic['章节'] if s['条目']]
    return tags, [t for t in topics if t['章节']]

class Plain(HTMLParser):
    def __init__(self):
        super().__init__()
        self.chunks, self.skip = [], False
    def handle_starttag(self, tag, attrs):
        if tag in ('script','style','head'): self.skip = True
    def handle_endtag(self, tag):
        if tag in ('script','style','head'): self.skip = False
    def handle_data(self, data):
        if not self.skip: self.chunks.append(data.strip())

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

PRODUCTS = ('蒸馏/蒸馏.md','蒸馏/认知.json','纪要.html','蒸馏/图解.json','蒸馏/.生成中')
INDEX = [CONFIG/'topics.json',PERSONAL/'阅读与标签.json']

def index_stamp():
    return (directory_signature(),tuple(map(stamp,INDEX)))

def stamp(p):
    try:
        s=p.stat()
        return s.st_mtime_ns,s.st_size
    except OSError: return None

def sha(data): return hashlib.sha256(data).hexdigest()

def fingerprint(path,mode):
    data=path.read_bytes()
    if mode=='entry': data=split_old(data)[0]
    text=data.decode('utf-8-sig').replace('\r\n','\n').strip()
    check(text,'原文为空')
    return sha(text.encode())

def metadata(path,key,schema,field,data):
    if not path.exists(): return None
    raw=path.read_bytes()
    meta=json.loads(raw.decode('utf-8-sig'))
    check(isinstance(meta,dict) and meta.get('schema')==schema and meta.get('id')==key,'协议或编号不匹配')
    check(meta.get(field)==sha(data),'文件指纹不匹配')
    check(re.fullmatch('[0-9a-f]{64}',meta.get('sourceHash','')),'原文指纹错误')
    meta['_hash']=sha(raw)
    return meta

def card(meta,key,entries):
    def field(name):
        value=meta.get(name)
        return value.strip() if isinstance(value,str) else ''
    refs=meta.get('against'); rel=field('relation'); diff=field('difference')
    if not (rel in ('新增','补充','案例','修正','重复') and diff and isinstance(refs,list) and refs
            and all(isinstance(i,str) and i in entries and i!=key for i in refs) and len(set(refs))==len(refs)):
        rel,refs,diff='待比对',[],''
    words=meta.get('keywords')
    return dict(name=field('name'),line=field('line'),angle=field('angle'),difference=diff,against=refs,
                relation=rel,keywords=[x for x in words if isinstance(x,str)] if isinstance(words,list) else [])

class Catalogue:
    def __init__(self,previous=None):
        init()
        self.index=index_stamp()
        items,self.frames=entries()
        self.entries = {e['id']:e for e in items}
        check(len(items)==len(self.entries),'存在重复编号')
        self.files,self.folders,self.sources,self.html={},{},{},{}
        self.watched,self.hashes={},{}
        self.previous=previous
        for k,e in self.entries.items():
            check(re.fullmatch(r'[A-Z]+_[0-9]+',k),'编号格式异常 '+k)
            entry=(BASE/e['file']).resolve()
            full=(BASE/e['fullFile']).resolve() if e.get('fullFile') else None
            folder=local(Path(e['assetDir']))
            trans=(EXPORT/e['expDir']/'transcript.txt').resolve() if e.get('expDir') else None
            for p in filter(None,(entry,folder,full,trans)):
                check(p.is_relative_to(DATA),'目录超出范围 '+k)
                check('旧蒸馏待删除' not in p.parts and '/蒸馏/历史/' not in p.as_posix(),'索引指向历史副本 '+k)
            check(folder not in self.folders.values(),'素材目录重复 '+k)
            self.folders[k]=folder
            mode='full' if full else 'trans' if trans else 'entry'
            self.sources[k]=(full or trans or entry,mode)
            targets=dict(entry=entry,folder=folder,full=full,trans=trans,recap=folder/'纪要.html',note=folder/'蒸馏/蒸馏.md')
            e['local']={n:p.as_posix() for n,p in targets.items() if p}
            e.update(hasFolder=folder.is_dir(),hasFrame=bool(self.frames.get(e.get('recapKey'))),archived=False)
            # Only keep an explicit excerpt, never the first arbitrary section.
            if entry.suffix.lower()=='.md':
                self.watch(entry)
                if entry.is_file(): e['raw']=read(entry)
                else: e['raw']=e.get('raw','')
                found=LEGACY.search(e['raw'])
                if not found: e['digest']=''
                else: e['digest']=re.split(r'^#{1,2} ',e['raw'][found.end():],maxsplit=1,flags=re.M)[0].strip()[:6000]
            e.pop('distill',None)
            self.watch(self.sources[k][0])
            self.products(k,e,folder)
            self.files.update({f:Path(os.path.abspath(BASE/f)) for f in e['assetFiles']})
        from shelf_files import apply_index
        apply_index(self)
        self.tags,self.topics = settings(self.entries)
        self.previous=None
        self.rev=self.signature(True)

    def watch(self,p):
        if p not in self.watched: self.watched[p]=stamp(p)
        return self.watched[p]

    def source_info(self,k):
        p,mode=self.sources[k]
        try: value=fingerprint(p,mode)
        except (OSError,ValueError): value=''
        return dict(title=self.entries[k]['title'],source=p.as_posix(),mode=mode,sourceHash=value,folder=self.folders[k].as_posix())

    def digest(self,p,mode):
        sig=self.watch(p)
        if not sig:return ''
        key=(p,mode,sig)
        if key not in self.hashes:
            value=self.previous.hashes.get(key) if self.previous else None
            if value is None:
                try:
                    if mode=='media':
                        with p.open('rb') as stream: value=hashlib.file_digest(stream,'sha256').hexdigest()
                    else: value=fingerprint(p,mode)
                except (ValueError,OSError): value=''
            self.hashes[key]=value
        return self.hashes[key]

    def stale(self,k,meta):
        value=self.digest(*self.sources[k])
        if not value or value!=meta['sourceHash']:return True
        for item in meta.get('media',[]):
            p=(self.folders[k]/item['file']).resolve()
            if not p.is_relative_to(self.folders[k]) or not item.get('hash') or self.digest(p,'media')!=item['hash']:return True
        return False

    def products(self,k,e,folder):
        paths=[local(folder/name) for name in PRODUCTS]
        note,meta,html,plan,lock=paths
        sig=list(map(self.watch,paths))
        old=self.previous if self.previous and self.previous.folders.get(k)==folder else None
        prior=old.entries[k] if old else {}
        def restore(fields):
            for name in fields.split():
                e[name]=prior.get(name,empty[name])
            if 'custom' in fields:
                if old and k in old.html:self.html[k]=old.html[k]
                else:self.html.pop(k,None)
        note_fields='note card noteHash noteStale'
        recap_fields='custom htmlText recapStyle recapStale frameHash'
        empty=dict(note='',card=None,noteHash='',custom=False,htmlText='',recapStyle='',frameHash='',noteStale=False,recapStale=False)
        e.update(empty)
        issues=[]
        if not sig[-1]:
            try:
                if sig[0] or sig[1]:
                    data=note.read_bytes()
                    body,_,end=data.decode('utf-8-sig').strip().rpartition('\n')
                    check(end.strip()==f'<!-- distilled:{k} -->' and body.strip(),'正文或完成标记缺失')
                    d=metadata(meta,k,'muse.note/1','mdHash',data)
                    if d:
                        stale=self.stale(k,d)
                        e.update(card=card(d,k,self.entries),noteHash=d['_hash'],noteStale=stale)
                    e['note']=body.strip()
            except (OSError,ValueError,KeyError,TypeError,AttributeError):
                issues.append('蒸馏待核验');restore(note_fields)
            try:
                if sig[2] or sig[3]:
                    data=html.read_bytes();src=data.decode('utf-8-sig')
                    check(re.search(r'<(?:html|body)\b',src,re.I) and re.search(r'</(?:html|body)\s*>',src,re.I),'纪要未写完')
                    identity=re.search(r'<meta name="muse-id" content="([^"]+)"',src)
                    check(not identity or identity[1]==k,'纪要编号不符')
                    g=metadata(plan,k,'muse.recap/1','htmlHash',data)
                    if g:
                        check(g.get('noteHash')=='' or re.fullmatch('[0-9a-f]{64}',g.get('noteHash','')) and 'noteHash' in g,'认知卡指纹错误')
                        stale=self.stale(k,g) or g['noteHash']!=('' if e['noteStale'] else e['noteHash'])
                        e.update(recapStale=stale,recapStyle=g.get('style') or 'auto')
                    parser=Plain();parser.feed(src)
                    e.update(custom=True,htmlText='\n'.join(filter(bool,parser.chunks)),frameHash=sha(data))
                    self.html[k]=src
            except (OSError,ValueError,KeyError,TypeError,AttributeError):
                issues.append('图解待核验');restore(recap_fields)
        if sig[-1] or list(map(stamp,paths))!=sig:
            issues=['生成中'];restore(note_fields+' '+recap_fields)
        e.update(issue=' · '.join(issues),hasNote=bool(e['note']),hasRecap=bool(e['custom'] or e['hasFrame'] or e.get('recapText')))

    def signature(self,initial=False):
        values=(self.index,tuple(self.watched.values())) if initial else (index_stamp(),tuple(map(stamp,self.watched)))
        return str(hash(values))

    def payload(self):
        return dict(entries=list(self.entries.values()),topics=self.topics,tags=self.tags,rev=self.rev,skills=(HERE/'skills').as_posix(),dataRoot=DATA.as_posix())

if __name__=='__main__':
    c=Catalogue()
    print(len(c.entries),'条目',len(c.tags),'标签',len(c.topics),'专题')
    print('HTML 纪要',sum(bool(e['custom'] or e['hasFrame']) for e in c.entries.values()),'蒸馏',sum(e['hasNote'] for e in c.entries.values()))
