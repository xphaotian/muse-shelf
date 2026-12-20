"""Private Zabu notebook. Host and optional WorkBuddy job share files, not a chat log."""
from __future__ import annotations
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
import hashlib
import json
import os
import re
import secrets
import sys
import time
import unicodedata
import zabu_character as characters

HERE = Path(__file__).resolve().parent
VERSION = 'muse.zabu/1'
# Traits describe the imaginary setting. They are never facts about the reader.
QUIRKS = (
    ('旧地图', '拿茶杯压住地图的海角，偶尔一本正经地迷路', '记得昨天那座岛还在。抬起茶杯，找到了。'),
    ('烟囱', '爱修修补补，手艺和自信不大相称', '烟囱搁哪儿了？\n\n想起来了。昨天拿它当花瓶，插了两根葱。'),
    ('纸船', '喜欢雨声，折船，遇事偶尔有点孩子气', '窗外没下雨。刚折的三条船，都搁浅在窗台上。'),
    ('书签', '在旧书里找遗失的小物，偶尔自嘲', '翻了半天书，想找一张书签。手里这张拿来干什么的，倒忘了。'),
    ('铜壶', '偏爱泡茶，遇到怪事喜欢跟茶壶商量', '壶盖今天老是跳。我问它急什么，它喷了我一眼镜的雾。'),
    ('旧钟', '喜欢摆弄老钟和发条，有一点冷幽默', '把慢了五分钟的钟修好了。\n\n现在它一步也不肯走。'),
)
VOICES = ('松弛，偶有俏皮', '话不多，笑点藏在细节里', '温和坦率，偶尔自嘲', '好奇，喜欢打个出人意料的比方')
STYLES = {'brief': '直截了当，有料就展开', 'warm': '温和，少用术语', 'deep': '深入讨论，注意证据和边界'}


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def clean(value, limit=240, *, optional=False):
    require(isinstance(value, str), '需要文字')
    value = value.replace('\r\n','\n').strip()
    require((optional or value) and len(value) <= limit and
            not re.search(r'[\x00-\x08\x0b-\x1f]', value), '请检查文字长度或特殊字符')
    return value


def token():
    return secrets.token_hex(8)


def key(text):
    return re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', text).casefold())


def initial(today):
    return dict(schema=VERSION, start=today, seed=secrets.randbelow(len(QUIRKS)*len(VOICES)),
                soul=characters.draw(),
                label='扎布', reader='', style='brief', schedule=dict(status='off', days=2, at='22:00', revision=''),
                memories=[], notes=[], activity={}, tidied=today, seen=[], ignored=[], requests={})


@contextmanager
def exclusive(root):
    # One-byte OS lock releases on crash. No dependency on the app being open.
    with (root/'.lock').open('a+b') as fp:
        if os.name == 'nt':
            import msvcrt
            for i in range(60):
                try:
                    fp.seek(0)
                    msvcrt.locking(fp.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    if i == 59:
                        raise ValueError('日记本正在写入，请稍后再试。')
                    time.sleep(.04)
        else:
            import fcntl
            fcntl.flock(fp, fcntl.LOCK_EX)
        try:
            yield
        finally:
            if os.name == 'nt':
                fp.seek(0)
                msvcrt.locking(fp.fileno(), msvcrt.LK_UNLCK, 1)


def write_new(path, body, replace=False):
    tmp = path.with_name('.'+token()+'.tmp')
    with tmp.open('x', encoding='utf-8', newline='\n') as f:
        f.write(body)
        f.flush()
        os.fsync(f.fileno())
    try:
        if replace:
            tmp.replace(path)
        elif os.name=='nt':
            tmp.rename(path)
        else:
            os.link(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def valid_path(p):
    require(not p.is_symlink() and not getattr(p,'is_junction',lambda:False)() and p.resolve()==p, '日记目录不能使用链接')
    if p.exists() and not p.is_dir():
        require(p.stat().st_nlink==1, '请不要链接日记文件')
    return p


def tidy(s, today, event):
    # Aggregate counts only. A page view, copy, cancelled preview or idle time is not a turn.
    counts = s['activity']
    last_week = (date.fromisoformat(today)-timedelta(days=6)).isoformat()
    counts = {k:n for k,n in counts.items() if last_week<=k<=today}
    if event:
        counts[today] = counts.get(today, 0)+1
        s['activity'] = counts
    period = 7 if len(counts)>=4 or sum(counts.values())>=12 else 15
    if event and (date.fromisoformat(today)-date.fromisoformat(s['tidied'])).days>=period:
        seen = set()
        for m in reversed(s['memories']):
            if m.get('shelved') or m.get('pinned'):
                continue
            k = key(m['text'])
            if (k and k in seen) or (m.get('until') and m['until']<today):
                m['shelved']=True
            elif k:
                seen.add(k)
        s['tidied']=today
    return period


class Journal:
    def __init__(self, root, now=None):
        self.root = Path(root).absolute()
        self.state = self.root/'书房.json'
        self.now = now or datetime.now

    @classmethod
    def for_library(cls, personal, library):
        scope = hashlib.sha256(os.path.normcase(str(library.resolve())).encode()).hexdigest()[:12]
        return cls(personal.resolve()/'扎布'/scope)

    def _open(self, today, create):
        if not self.state.exists():
            require(create and not (self.root/'日记').exists(), '请先在收藏馆打开日记本，原书房配置不能丢失。')
            return initial(today)
        require(self.state.stat().st_size<=8_000_000,'书房记录过大，请先备份检查')
        try:
            s=json.loads(self.state.read_text('utf-8-sig'))
            require(s['schema']==VERSION and s['style'] in STYLES and
                    type(s['seed']) is int and 0<=s['seed']<len(QUIRKS)*len(VOICES) and
                    all(isinstance(s[k],list) for k in ('memories','notes','seen','ignored')) and
                    all(isinstance(s[k],dict) for k in ('activity','requests')),'书房格式有误')
            date.fromisoformat(s['tidied'])
            for name in ('schedule','proposal'):
                if name=='proposal' and name not in s:
                    continue
                item=s[name]
                require(item['status'] in (('pending',) if name=='proposal' else ('active','off','pausePending'))
                        and type(item['days']) is int and 1<=item['days']<=365
                        and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',item['at'])
                        and (item['status']=='off' or re.fullmatch('[0-9a-f]{16}',item['revision'])),
                        '安排格式有误')
        except (KeyError,TypeError,ValueError):
            raise ValueError('日记本配置有误，请检查原文件，不会重建覆盖')
        if 'soul' in s:
            characters.validate(s['soul'])
        else:
            require(not ('hearth' in s or 'lighting' in s), '人物卡缺失，请从备份恢复。')
        return s

    def _entries(self):
        d = valid_path(self.root/'日记')
        if not d.is_dir():
            return []
        pages=[]
        for p in d.iterdir():
            if not re.fullmatch(r'\d{4}-\d\d-\d\d\.md',p.name) or p.is_symlink() or not p.is_file():
                continue
            try:
                date.fromisoformat(p.stem)
            except ValueError:
                continue
            pages.append(p.stem)
        return sorted(pages, reverse=True)

    def _read(self, page):
        require(isinstance(page,str) and re.fullmatch(r'\d{4}-\d\d-\d\d',page), '页码无效')
        path = valid_path(self.root/'日记'/(page+'.md'))
        require(path.is_file() and path.stat().st_size<=60000,'日记未找到或文件过大')
        lines = path.read_text('utf-8-sig').strip().split('\n',1)
        return dict(id=page,title=lines[0].removeprefix('# ').strip()[:80],
                    text=lines[1].strip() if len(lines)==2 else '')

    def _activity(self, s, today, request):
        require(isinstance(request,str) and re.fullmatch(r'[a-f0-9]{32}',request), '缺少交接标识')
        if request not in s['requests']:
            s['requests'][request]=today
            s['requests']=dict(list(s['requests'].items())[-100:])
            tidy(s,today,True)

    def _profile(self,s):
        trait=QUIRKS[s['seed']%len(QUIRKS)]
        return {'称呼':s['label'],'读者称呼':s['reader'],'表达':STYLES[s['style']],
                '口吻':VOICES[s['seed']//len(QUIRKS)], '小习惯':trait[1],
                **s['soul']['card'], '已发生的炉边小事':characters.past(s['soul'])}

    def _context(self,s,today):
        active=[]
        for m in reversed(s['memories']):
            if not m['shelved'] and (not m.get('until') or m['until']>=today):
                active.append(m['text'])
                if len(active)==8:
                    break
        return dict(character=self._profile(s),confirmed=active[::-1],
                    margins=[dict(quote=n['quote'][:140],note=n['text']) for n in s['notes'] if n['share']][-4:])

    def _connection(self,s):
        # Bound to this room, never inherited by copying a notebook to another library.
        link=s.get('hearth')
        if (not isinstance(link,dict) or link.get('room')!=self.root.name
            or link.get('expert')!='zhabu' or link.get('version')!=43
            or not valid_title(link.get('title')) or not isinstance(link.get('id'),str)
            or not re.fullmatch('[a-f0-9]{16}',link['id'])):
            return None
        return link

    def _connect(self,s,op,d,now,today):
        if op=='unlink':
            link=self._connection(s)
            require(link and d.get('id')==link['id'], '绑定已变化，请重新打开。')
            s.pop('hearth',None)
            s.pop('lighting',None)
            return dict(link=None)
        if op=='light':
            # A fresh, short-lived conversation check. It is not an account credential.
            ticket=dict(code=f'{secrets.randbelow(1000000):06d}',id=token(),
                        room=self.root.name,expires=(now+timedelta(hours=2)).isoformat())
            s['lighting']=ticket
            profile=self._profile(s)
            profile.pop('读者称呼')
            result=dict(id=ticket['id'],code=ticket['code'],character=profile)
            if d.get('include') is True:
                result.update(self._context(s,today))
            return result
        ticket=s.get('lighting')
        require(isinstance(ticket,dict) and ticket.get('room')==self.root.name and
                isinstance(ticket.get('id'),str) and re.fullmatch('[0-9a-f]{16}',ticket['id']) and
                isinstance(ticket.get('code'),str) and re.fullmatch('[0-9]{6}',ticket['code']) and
                ticket['id']==d.get('id') and isinstance(ticket.get('expires'),str) and
                now<datetime.fromisoformat(ticket['expires']),
                '这份启动词已过期，请重新接入。')
        require(valid_title(d.get('title')), '请核对完整标题，只用中英文、空格、间隔号、数字或短横线。')
        require(d.get('answer')=='松烟-'+ticket['code'], '回执不符。请粘贴专家回复的最后一行，别填启动词里的数字。')
        s['hearth']=dict(room=self.root.name,expert='zhabu',version=43,title=d['title'],id=token())
        s.pop('lighting')
        return dict(link=s['hearth'])

    def _view(self,s,today,pages):
        # The path is exposed only when preparing a deliberate handoff, never in a reading task.
        return dict(schedule=s.get('proposal',s['schedule']), current=s['schedule'], today=today,link=self._connection(s),
                    period=tidy(s,today,False),tidied=s['tidied'],
                    preview=QUIRKS[s['seed']%len(QUIRKS)][2], unread=next((p for p in pages if p not in s['seen']),None),
                    count=len(pages),total=len(s['memories']),room=str(self.root),
                    runner=str(HERE/'runtime'/'python.exe'),script=str(HERE/'zabu_journal.py'))

    def handle(self, data, *, external=False):
        require(isinstance(data,dict),'请求有误')
        op=data.get('op')
        if external:
            require(op in ('context','dream','publish','confirm'), '本地助手不允许该操作')
        else:
            require(op in ('status','open','prefs','list','page','annotate','removeNote','plan','verify',
                    'discard','memory','keep','forget','restore','turn','import','ignore',
                    'light','connect','unlink','checkLink'), '未支持的日记操作')
        if not self.state.exists():
            if op=='status':
                return dict(unread=None,count=0,ignored=[],link=None)
            if op=='checkLink':
                return dict(valid=False)
        now=self.now()
        today=now.date().isoformat()
        for p in (self.root.parent,self.root):
            valid_path(p)
        if not external:
            self.root.mkdir(exist_ok=True,parents=True)
        require(self.root.is_dir() and self.root.parent.name=='扎布' and
                re.fullmatch('[a-f0-9]{12}', self.root.name),'找不到对应的书房')
        valid_path(self.root/'.lock')
        valid_path(self.state)
        with exclusive(self.root):
            fresh=not self.state.exists()
            s=self._open(today,not external)
            before=json.dumps(s,ensure_ascii=False)
            pages=self._entries()
            if op=='status':
                return dict(unread=next((p for p in pages if p not in s['seen']),None),link=self._connection(s),
                            count=len(pages),ignored=s['ignored'],schedule=s.get('proposal',s['schedule']))
            if op=='checkLink':
                link=self._connection(s)
                return dict(valid=bool(link and data.get('id')==link['id'] and data.get('title')==link['title']))
            if 'soul' not in s:
                s['soul']=characters.draw()
            result=self._apply(data,op,s,pages,now,today)
            after=json.dumps(s,ensure_ascii=False)
            if fresh or before!=after:
                if op in ('prefs','keep','forget','restore','annotate','removeNote','publish'):
                    s.pop('lighting',None)
                stored=json.dumps(s,ensure_ascii=False,indent=1)
                require(len(stored.encode('utf-8')) < 8_000_000,'日记索引过大，请先备份整理')
                write_new(self.state,stored,replace=not fresh)
            return result

    def _apply(self,d,op,s,pages,now,today):
        schedule=s['schedule']
        if op in ('light','connect','unlink'):
            return self._connect(s,op,d,now,today)
        if op=='context':
            return self._context(s,today)
        if op in ('prefs','open'):
            if op=='prefs' or not self.state.exists():
                for prop,n in [('label',10),('reader',12)]:
                    val=clean(d.get(prop,s[prop]),n,optional=prop=='reader')
                    require(re.fullmatch(r'[\w ·-]*',val),'称呼只能使用文字、数字、空格、间隔号或短横线')
                    s[prop]=val
                require(d.get('style',s['style']) in STYLES,'回答偏好无效')
                s['style']=d.get('style',s['style'])
                if op=='prefs' and d.get('shuffle') is True:
                    base,old=divmod(s['seed'],len(QUIRKS))
                    s['seed']=base*len(QUIRKS)+(old+1+secrets.randbelow(len(QUIRKS)-1))%len(QUIRKS)
        elif op=='turn':
            self._activity(s,today,d.get('request'))
        elif op=='ignore':
            s['ignored']=list(dict.fromkeys([*s['ignored'],clean(d.get('id'),100)]))[-40:]
        elif op=='list':
            start=d.get('start',0)
            require(type(start) is int and 0<=start<=len(pages),'请重新翻页')
            items=[]
            for p in pages[start:start+12]:
                try:
                    page=self._read(p)
                    items.append(dict(id=p,title=page['title'],peek=page['text'][:90],seen=p in s['seen']))
                except (OSError,ValueError):
                    items.append(dict(id=p,title='暂时无法打开这一页',peek='',seen=True))
            return dict(self._view(s,today,pages),items=items)
        elif op in ('page','annotate','removeNote'):
            require(d.get('id') in pages,'找不到这一页')
            page=self._read(d['id'])
            if op=='annotate':
                quote=clean(d.get('quote',''),700,optional=True)
                require(quote in page['text'],'原文已变，请重新选取')
                note=clean(d.get('text'),400)
                require(len(s['notes'])<2500,'请先整理页边批注')
                s['notes'].append(dict(id=token(),day=today,page=page['id'],quote=quote,
                                       text=note,share=d.get('share') is True))
            elif op=='removeNote':
                s['notes']=[n for n in s['notes'] if n['page']!=page['id'] or n['id']!=d.get('note')]
            if page['id'] not in s['seen']:
                s['seen'].append(page['id'])
            i=pages.index(page['id'])
            return dict(page,notes=[n for n in s['notes'] if n['page']==page['id']],
                        older=pages[i+1] if i+1<len(pages) else None,newer=pages[i-1] if i else None)
        elif op=='plan':
            mode=d.get('mode')
            require(mode in ('auto','pause','once'),'请确认日记安排')
            days=d.get('days',schedule['days'])
            at=d.get('at',schedule['at'])
            require(type(days) is int and 1<=days<=365 and isinstance(at,str)
                    and re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d',at),'请选择 1–365 天及有效时间')
            if mode=='once':
                require(today not in pages,'今天已经写过一页了。')
                s['once']=dict(day=today,revision=token())
                return dict(self._view(s,today,pages),once=s['once'])
            # An unconfirmed preview never replaces the active job or its revision.
            # An explicit pause, conversely, closes local access immediately.
            if mode=='auto':
                require(schedule['status']!='pausePending','请先在 WorkBuddy 确认暂停旧任务。')
                s['proposal']=dict(days=days,at=at,revision=token(),status='pending')
            else:
                require(schedule['status']=='active','没有启用的日记安排。')
                s.pop('proposal',None)
                schedule.update(revision=token(),status='pausePending')
        elif op=='discard':
            require(s.get('proposal') and d.get('revision')==s['proposal']['revision'],'安排已变化，请重新打开。')
            s.pop('proposal')
        elif op in ('confirm','verify'):
            change=s.get('proposal',schedule)
            require(change['status'] in ('pending','pausePending') and d.get('revision')==change['revision'],
                    '安排已变化，请先核对当前任务')
            if 'proposal' in s:
                schedule=s['schedule']=s.pop('proposal')
            schedule.update(status='off' if schedule['status']=='pausePending' else 'active',
                            receipt='client' if op=='confirm' else 'manual')
            if op=='confirm':
                return {'status':schedule['status']}
        elif op in ('memory','keep','forget','restore'):
            if op=='keep':
                value=clean(d.get('text'),400)
                until=''
                if d.get('temporary') is True:
                    until=(now.date()+timedelta(days=14)).isoformat()  # Inclusive through day fifteen.
                old=next((m for m in s['memories'] if m['id']==d.get('id')),None)
                share=d.get('diary') is True
                require(not d.get('id') or old,'记忆笺已更改，请重新打开。')
                if old:
                    if old['text']!=value:
                        s['used']=[i for i in s.get('used',[]) if i!=old['id']]
                    old.update(text=value,day=today,until=until,shelved=False,diary=share)
                    s['memories'].remove(old)
                    s['memories'].append(old)
                else:
                    require(len(s['memories'])<1800,'记忆笺太多，请先整理')
                    s['memories'].append(dict(id=token(),text=value,day=today,until=until,shelved=False,diary=share))
            elif op in ('forget','restore'):
                row=next((m for m in s['memories'] if m['id']==d.get('id')),None)
                require(row,'记忆笺已更改')
                if op=='forget':
                    s['memories'].remove(row)
                else:
                    row.update(until='',shelved=False,day=today)
                    s['memories'].remove(row)
                    s['memories'].append(row)
            return dict(self._view(s,today,pages),items=s['memories'][::-1])
        elif op in ('dream','publish','import'):
            manual = op=='import' or (s.get('once',{}).get('day')==today and
                     s['once']['revision']==d.get('revision'))
            if not manual:
                require(schedule['status']=='active' and d.get('revision')==schedule['revision'],
                        '日记安排未生效、已暂停或已更新。')
            wait=1 if manual else schedule['days']
            due=not pages or (now.date()-date.fromisoformat(pages[0])).days>=wait
            approved=[n for n in s['notes'] if n['share']]
            approved.extend(dict(id=m['id'],text=m['text'],quote='',day=m['day']) for m in s['memories']
                            if m.get('diary') and not m['shelved'] and (not m['until'] or m['until']>=today))
            approved.sort(key=lambda n:n['day'])
            if op=='dream':
                if not due:
                    return dict(due=False)
                prev=self._read(pages[0]) if pages else {}
                shared=[n for n in approved if n['id'] not in s.get('used',[])]
                character=self._profile(s)
                character.pop('读者称呼')
                return dict(due=True,date=today,character=character,
                    nextBeat=characters.next_beat(s['soul']),
                    approved=[dict(note=n['text'],quote=n['quote'][:160],id=n['id']) for n in shared[-6:]],
                    ownDay=not bool(shared),previous=prev.get('text','')[-260:],
                    recentTitles=[self._read(p)['title'] for p in pages[:6]])
            require(due,'这个周期已写过，不会重复保存')
            require(op=='import' or d.get('date')==today, '请按当天重新读取素材，不能补写旧任务')
            used=d.get('used',[])
            shared={n['id'] for n in approved}
            require(isinstance(used,list) and all(isinstance(i,str) and i in shared for i in used),
                    '参考内容的授权已变化，请重新读取素材。')
            title=clean(d.get('title'),60)
            body=clean(d.get('text'),5000)
            require('\n' not in title and not title.startswith('#'),'标题请用一行')
            require(not re.search(r'(?m)^\s*(?:#+\s*)?(?:\*\*)?(话题速览|关键信息与偏好|随想与观察|用户画像|用户情绪分析)[：:\s*]*$',body),
                    '别写用户分析报告，换成一则随手记。')
            beat=d.get('beat','')
            if beat:
                require(op=='publish' and beat==characters.next_beat(s['soul']) and beat in body,
                        '故事进度已改变，或本页还没有发生这件事。')
            paragraphs=[key(p) for p in body.split('\n') if len(key(p))>=24]
            require(len(paragraphs)==len(set(paragraphs)),'有重复段落，请整理后再保存。')
            for p in pages[:8]:
                old=self._read(p)
                require(key(old['text'])!=key(body),'这一页已经写过了')
            entrydir=valid_path(self.root/'日记')
            entrydir.mkdir(exist_ok=True)
            write_new(entrydir/(today+'.md'),'# '+title+'\n\n'+body+'\n')
            if op!='import':
                s['used']=sorted(shared.intersection([*s.get('used',[]),*used]))
                if beat:
                    s['soul']['cursor']+=1
            s.pop('once',None)
            return {'id':today,'saved':True}
        return self._view(s,today,pages)


def valid_title(value):
    return bool(isinstance(value,str) and value.strip()==value and re.search(r'[^ _·-]',value)
                and re.fullmatch(r'[A-Za-z0-9\u3400-\u9fff〇 ·_-]{2,48}',value))


def main():
    import argparse
    parser=argparse.ArgumentParser(description='扎布：仅在已建好的个人书房中交接，无网络与调度器。')
    parser.add_argument('--room',required=True,type=Path)
    parser.add_argument('op',choices=('context','confirm','dream','publish'))
    parser.add_argument('revision',nargs='?')
    args=parser.parse_args()
    payload={}
    if args.op=='publish':
        raw=sys.stdin.buffer.read(50001)
        require(len(raw)<=50000,'输入过长')
        payload=json.loads(raw.decode('utf-8-sig'))
        require(isinstance(payload,dict),'请从标准输入提交一页 JSON')
    payload.update(op=args.op,revision=args.revision)
    print(json.dumps(Journal(args.room).handle(payload,external=True),ensure_ascii=False))


if __name__=='__main__':
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as e:
        print(json.dumps({'error':str(e)},ensure_ascii=False),file=sys.stderr)
        sys.exit(1)
