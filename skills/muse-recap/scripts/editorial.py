"""Illustrated chapters and shared print modules."""
from html import escape
from pathlib import Path
from urllib.parse import quote
import re
from muse import check,text,read,sha,verify,source,status,targets,safe
from illustrate import picture,SCENES
import diagrams

ASSETS=Path(__file__).resolve().parents[1]/'assets'
THEMES={'ledger':'商业账本','tide':'月下手札','dispatch':'项目档案','studio':'练习纸','alpine':'山野地图','lens':'研究手册','letter':'书页批注','leaf':'草木笺','pop':'漫画访谈'}
DEFAULTS=dict(zip(SCENES,['ledger','dispatch','letter','tide','alpine','lens','pop','leaf']))
MODULES={'ticket':(2,5),'contrast':(2,2),'route':(2,5),'exchange':(2,5),'practice':(2,4),'reveal':(2,5),'margin':(1,4),'stage':(2,2),'network3':(3,3)}
def e(v,n=80):return escape(text(v,n))
def marked(s,focus=None,limit=88):
    s=e(s,limit)
    if not focus:return s
    f=e(focus,24)
    check(f in s,'focus 必须逐字出现在标题里')
    return s.replace(f,'<mark>'+f+'</mark>',1)
def validate(row,d,limit=18):
    loc=verify(row,d,limit)
    meta=targets(row)[1]
    mh=sha(meta.read_bytes()) if status(row)['note'] else ''
    check(d.get('noteHash','')==mh,'认知卡已更新，请重新读取 noteHash')
    return loc,mh
def cites(b,d):
    ids=b.get('refs')
    check(isinstance(ids,list) and ids and all(type(i)==int and 1<=i<=len(d['evidence'])+len(d.get('media',[])) for i in ids),'每一段 refs 引用依据序号，从 1 开始')
    return sorted(set(ids))
def theme(d):
    art=d['art'];check(art in SCENES,'未知插图 '+str(art))
    name=d.get('style','auto')
    if name=='auto':name=DEFAULTS[art]
    check(name in THEMES,'style 需为 auto 或 '+', '.join(THEMES))
    return name
def component(b,src,printmode=False):
    k=b['type']
    if k in diagrams.TYPES:
        check(not printmode or k!='canvas','社媒版请用标准图形')
        return diagrams.draw(b,src)
    check(k in MODULES,'未识别的版块 '+str(k))
    a=b['items'];lo,hi=MODULES[k]
    if printmode:hi=min(hi,4)
    check(isinstance(a,list) and lo<=len(a)<=hi,f'{k} 要 {lo}–{hi} 项')
    pre=post=''
    if k=='ticket':pre=f'<div class="stub">{e(b["stamp"],14)}<i></i></div>'
    if k=='network3':
        forks='<svg aria-hidden="true" viewBox="0 0 600 40" preserveAspectRatio="none"><path d="M300 0V39M96 39V24Q96 16 104 16H496Q504 16 504 24V39" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>'
        pre=f'<strong>{e(b["center"],14)}</strong>'+forks
    out=[]
    for j,item in enumerate(a,1):
        check(isinstance(item,list) and len(item)==2,'每项写 [短标签,具体内容]')
        label=e(item[0],14 if printmode else 20)
        body=e(item[1],44 if printmode else 96)
        if k=='ticket':body=e(item[1],22 if printmode else 36)
        if k=='reveal' and not printmode:
            line=f'<details><summary>{label}</summary><p>{body}</p></details>'
        elif k=='practice' and not printmode:
            line=f'<label><b>{label}</b><input maxlength="80" autocomplete="off" placeholder="{body}"></label>'
        else:
            num=f'<i>{j:02}</i>' if k in ('route','practice','margin') else ''
            line=f'<div class="pair">{num}<b>{label}</b><span>{body}</span></div>'
        out.append(line)
    if k=='practice' and not printmode:
        post='<output aria-live="polite">试填看看，只在本页显示，不会保存。</output>'
    return f'<div class="mod {k}">{pre}{"".join(out)}{post}</div>'
def chapter(b,i,d,src,row):
    ids=cites(b,d)
    k=b['type']
    if k=='photo':
        check(any(x['file']==b['path'] for x in d.get('media',[])),'原图需对应 media')
        p=safe(row['folder']/b['path'],row['folder'])
        check(p.is_file() and p.suffix.lower() in {'.png','.webp','.jpg','.jpeg'},'素材必须是原图')
        url=quote(p.relative_to(row['folder']).as_posix())
        content=f'<figure><img src="{url}" alt="{e(b["caption"])}"><figcaption>{e(b["caption"])}</figcaption></figure>'
    else:content=component(b,src)
    point=f'<p class="take">{e(b["point"],105)}</p>' if b.get('point') else ''
    trail=' · '.join(str(j) for j in ids)
    return f'<section><div class="sectionhead"><span>{i:02}　{e(b["tag"],12)}</span><small>原文 {trail}</small></div><h2>{marked(b["title"],b.get("focus"),36)}</h2><p class="prose">{e(b["intro"],170)}</p>{content}{point}</section>'
def build(row,d,rows):
    loc,mh=validate(row,d);src=source(row)[0];key=row['id']
    chapters=d['chapters'];check(isinstance(chapters,list) and 1<=len(chapters)<=8,'需要 1–8 节')
    check(len(set(b['title'] for b in chapters))==len(chapters),'小标题重复')
    for a,b in zip(chapters,chapters[1:]):
        check(a['type']!=b['type'] or a['type']=='photo','相邻两节不要重复套同一种图')
    name=theme(d);title=marked(d['title'],d.get('focus'),40);lead=e(d['lead'],110);tag=e(d['tag'],16)
    by=e(d['by'],44);end=e(d['end'],96);kind=e(d['kind'],12)
    body=''.join(chapter(b,i,d,src,row) for i,b in enumerate(chapters,1))
    check(len(re.sub('<[^>]*>','',body))<=2900,'主线太长，删去重复分支')
    refs=''.join(f'<li>第 {line} 行　{e(q,100)}</li>' for line,q in zip(loc,d['evidence']))
    refs+=''.join(f'<li>{e(x["file"],240)} · {e(x["where"],60)}　{e(x["observation"],100)}</li>' for x in d.get('media',[]))
    css='\n'.join(read(ASSETS/f) for f in ['figures.css','edition.css'])
    js='\n'.join(read(ASSETS/f) for f in ['figures.js','practice.js'])
    html=f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="muse-id" content="{key}"><title>{e(d['title'],40)}</title><style>{css}</style></head>
<body class="edition {name}"><main><header><div class="mast"><b>{tag}</b><span>{kind}　/　{key}</span></div><div class="opening"><div><h1>{title}</h1><p>{lead}</p></div>{picture(d['art'])}</div></header>{body}
<aside>{end}</aside><footer>{by}<details><summary>回到原文 · {len(loc)+len(d.get("media",[]))} 处依据</summary><ol>{refs}</ol></details></footer></main><script>{js}</script></body></html>'''
    d.update(style=name,renderer='3.0',schema='muse.recap/1',noteHash=mh,htmlHash=sha(html.encode()),lines=loc)
    return html,d
