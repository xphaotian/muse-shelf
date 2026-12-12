"""Local extraction inbox. Only tasks in our private ledger can change archive reasons."""
from catalog import DATA, PERSONAL, HERE, check, read, sha, stamp
from copy import deepcopy
import json, os, re, tempfile, time, uuid

LEDGER=PERSONAL/'归档.json'
ROOT=PERSONAL/'萃取'
TEMPLATE=read(HERE/'维护/萃取模板.txt')

def atomic(path,data):
    path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data); f.flush(); os.fsync(f.fileno())
    try: os.replace(f.name,path)
    finally:
        if os.path.exists(f.name): os.unlink(f.name)

def encode(obj): return json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False).encode()

def file_for(bid,name):
    check(re.fullmatch(r'[a-f0-9]{32}',bid),'批次编号错误')
    p=ROOT/bid/name
    check(p.resolve()==p and not p.is_symlink(),'任务目录或文件存在重定向')
    return p

def filled(v): return isinstance(v,str) and bool(v.strip())

def validate(cat,task):
    bid=task['batchId']
    request,report,receipt=[file_for(bid,n) for n in ('任务.json','成果.md','结果.json')]
    before=[stamp(p) for p in (request,report,receipt)]
    check(json.loads(read(request))==task,'任务与本机快照不一致')
    check(receipt.is_file(),'等待发布结果.json' if report.exists() else '等待 WorkBuddy 提交')
    r=json.loads(read(receipt))
    check(isinstance(r,dict) and r.get('schema')=='muse.extract.result/1' and r.get('batchId')==bid,'结果协议或批次不一致')
    check(r.get('status')=='completed','尚未正式完成')
    data=report.read_bytes();body=data.decode('utf-8-sig').strip()
    check(body and sha(data)==r.get('resultHash'),'成果为空或指纹不一致')
    ids,skips,notes=r.get('includedIds'),r.get('skipped'),r.get('contributions')
    check(isinstance(ids,list) and len(ids)>=2 and all(map(filled,ids)),'至少纳入两篇来源')
    check(isinstance(skips,list) and all(isinstance(x,dict) and filled(x.get('id')) and filled(x.get('reason')) for x in skips),'请补充跳过编号及原因')
    all_ids=ids+[x['id'] for x in skips]
    check(len(all_ids)==len(set(all_ids)) and set(all_ids)==set(task['selectedIds']),'存在重复、遗漏或越界来源')
    check(isinstance(notes,list) and len(notes)==len(ids) and all(isinstance(x,dict) and all(filled(x.get(n)) for n in ('id','contribution','locator')) for x in notes) and {x['id'] for x in notes}==set(ids),'来源贡献或定位不完整')
    check(set(re.findall(r'\[([A-Z]+_\d+)\]',body))==set(ids) and re.search(r'[\w\u4e00-\u9fff]',re.sub(r'\[[A-Z]+_\d+\]','',body)),'正文内容或来源引用与纳入清单不符')
    for k in task['selectedIds']:
        source=task['sources'][k]
        if k not in ids and (not source['sourceHash'] or k not in cat.entries):continue
        check(k in cat.entries and source['sourceHash'],'缺少原文 '+k)
        actual=cat.source_info(k)
        if k not in ids and not actual['sourceHash']:continue
        check(all(source[n]==actual[n] for n in ('source','mode','sourceHash','folder')),'原文缺失或已变更 '+k)
    check(before==[stamp(p) for p in (request,report,receipt)],'交付文件写入中')
    return dict(body=body,includedIds=ids,skipped=skips,contributions=notes,resultHash=r['resultHash'])

class Archive:
    def __init__(self):
        self.state=json.loads(read(LEDGER)) if LEDGER.exists() else dict(version=1,reasons={},batches={})
        check(self.state.get('version')==1 and all(isinstance(self.state.get(k),dict) for k in ('reasons','batches')),'请检查归档.json 和备份')
        self.issues={}
        self.rev=uuid.uuid4().hex

    def commit(self,state):
        if LEDGER.exists(): atomic(LEDGER.with_suffix('.bak.json'),LEDGER.read_bytes())
        atomic(LEDGER,encode(state))
        self.state=state
        self.rev=uuid.uuid4().hex

    def act(self,cat,d):
        state=deepcopy(self.state);batches=state['batches'];reasons=state['reasons']
        op=d['op'];bid=d.get('batchId');k=d.get('id')
        if op=='create':
            ids=d['selectedIds']
            check(isinstance(ids,list) and all(isinstance(i,str) and i in cat.entries for i in ids) and len(ids)==len(set(ids))>=2,'请选至少两篇不同来源')
            check(filled(d['topic']) and filled(d['question']),'请填写专题和问题')
            bid=uuid.uuid4().hex
            task=dict(schema='muse.extract.task/1',batchId=bid,topic=d['topic'].strip(),question=d['question'].strip(),selectedIds=ids,sources={i:cat.source_info(i) for i in ids})
            check(sum(bool(s['sourceHash']) for s in task['sources'].values())>=2,'可核验的原文不足两篇')
            file=file_for(bid,'任务.json');file.parent.mkdir(parents=True,exist_ok=False);atomic(file,encode(task))
            batches[bid]=dict(task=task,status='pending',created=time.strftime('%Y-%m-%d %H:%M'))
        elif op in ('cancel','undo'):
            b=batches[bid]
            if op=='cancel':
                check(b['status']=='pending','仅可取消待处理任务')
                b['status']='cancelled'
            else:
                check(b['status']=='completed','批次尚未验收')
                b['undone']=True
                for i in b['includedIds']:
                    if bid in reasons.get(i,[]):reasons[i].remove(bid)
        elif op in ('archive','restore'):
            check(k in cat.entries,'编号不存在')
            if op=='restore': reasons.pop(k,None)
            elif 'manual' not in reasons.setdefault(k,[]):reasons[k].append('manual')
        else:raise ValueError('未知操作')
        state['reasons']={k:v for k,v in reasons.items() if v}
        self.commit(state)
        if op=='cancel':
            # Ledger cancellation is authoritative even if the handoff is temporarily busy.
            try: atomic(file_for(bid,'任务.json'),encode(dict(b['task'],status='cancelled')))
            except (OSError,ValueError):pass
        return {'batchId':bid}

    def poll(self,cat):
        errors={}
        for bid,b in self.state['batches'].items():
            if b['status']!='pending':continue
            try: result=validate(cat,b['task'])
            except (OSError,ValueError,TypeError,KeyError) as ex:
                errors[bid]=str(ex) if type(ex)==ValueError else '文件缺失、写入中或格式错误'
                continue
            state=deepcopy(self.state)
            state['batches'][bid].update(status='completed',**result)
            for k in result['includedIds']:state['reasons'].setdefault(k,[]).append(bid)
            self.commit(state)
        if errors!=self.issues:
            self.issues=errors; self.rev=uuid.uuid4().hex

    def view(self):
        batches=[]
        for bid,b in reversed(self.state['batches'].items()):
            task=b['task']
            entry={k:v for k,v in b.items() if k!='task'}
            entry.update({key:task[key] for key in ('batchId','topic','question','selectedIds')})
            entry['titles']={k:s['title'] for k,s in task['sources'].items()}
            if b['status']=='pending':entry['issue']=self.issues.get(bid,'等待 WorkBuddy 提交')
            batches.append(entry)
        return dict(batches=batches,reasons=self.state['reasons'])

    def prompt(self,bid):
        check(self.state['batches'][bid]['status']=='pending','任务已结束')
        return (TEMPLATE.replace('{{任务文件绝对路径}}',file_for(bid,'任务.json').as_posix())
                .replace('{{技能目录}}',(HERE/'skills/muse-distill').as_posix())
                .replace('{{数据目录}}', DATA.as_posix()))
