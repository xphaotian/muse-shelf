# Embedded Python's ._pth omits the script directory.
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse import *
import diagrams,editorial
from html import escape as esc
from urllib.parse import quote
import argparse

ASSETS=Path(__file__).resolve().parents[1]/'assets'
STYLES={'essay':'页边随笔','press':'财经报刊','grid':'蓝图工坊','paper':'纸胶手账','film':'镜头故事','track':'时序长卷','lab':'研究札记','sketch':'粉笔草图','chat':'对话现场'}
ROUTES={'观点':'essay lab sketch film','方法':'grid paper sketch lab','历程':'track press film','工具':'grid lab paper','案例':'press film essay track','清单':'paper grid essay','素材':'film grid sketch','沟通':'chat paper film'}

def choose(d,rows):
    choices=ROUTES[d['kind']].split();choice=d.get('style','auto');k=d['id']
    if choice!='auto':check(choice in STYLES,'风格代码不正确');return choice
    past=[];idx=list(rows).index(k)
    for r in list(rows.values())[max(0,idx-8):idx]:
        p=targets(r)[3]
        if p.is_file():
            try:past.append(load(p)['style'])
            except (ValueError,KeyError,TypeError):pass
    options=[s for s in choices if s not in past[-2:]] or choices
    return options[int(sha(k.encode())[:8],16)%len(options)]

def t(s,n=80):return esc(text(s,n))
def pair(a):
    check(isinstance(a,list) and len(a)==2,'每项写 [短标签,说明]');return f'<b>{t(a[0],22)}</b><p>{t(a[1],100)}</p>'

def block(b,i,row,src):
    typ=b['type'];head=t(b['title'],36);items=b.get('items',[]);body='';check(isinstance(items,list),'items 需数组')
    if typ in diagrams.TYPES:body=diagrams.draw(b,src)
    elif typ in ('compare','steps','cycle','timeline','dialogue','cause'):
        check(2<=len(items)<=6 and (typ!='compare' or len(items)==2),'对照必须两项，其他图 2–6 项')
        li=''.join('<li>'+pair(x)+'</li>' for x in items)
        body=f'<ol class="{typ}">{li}</ol>'
        if typ=='cycle':body+=f'<div class="return">↶　{t(b["feedback"],44)}</div>'
    elif typ=='fork':
        check(len(items)==2,'分支需两个结果');body=f'<div class="fork"><strong>{t(b["start"],38)}</strong><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 50 C60 50 35 25 97 25 M88 21L97 25 88 29 M0 50 C60 50 35 75 97 75 M88 71L97 75 88 79"/></svg><div>'+''.join('<div>'+pair(x)+'</div>' for x in items)+'</div></div>'
    elif typ=='check':
        check(2<=len(items)<=6,'清单 2–6 项');body='<fieldset><legend>逐项自查</legend>'+''.join(f'<label><input type="checkbox">{t(x,54)}</label>' for x in items)+f'<output aria-live="polite">0 / {len(items)}</output></fieldset>'
    elif typ=='bars':
        unit=t(b['unit'],10);check(2<=len(items)<=5,'条形图需2–5项');check(all(isinstance(x,list) and len(x)==2 for x in items),'条形图每项写 [名称,数值]');vals=[x[1] for x in items];check(all(diagrams.sourced(x,b['unit'],src) for x in vals) and max(vals)>0,'数据必须是原文出现的非负数且不全为零')
        scale=100 if unit=='%' and max(vals)<=100 else max(vals)
        for label,v in items:body+=f'<div class="bar"><b>{t(label,20)}</b><span>{v}{unit}</span><div><i style="width:{v/scale*100:.4f}%"></i></div></div>'
        body+='<small>'+t(b['basis'],70)+'</small>'
    elif typ=='quote':
        check(b['text'] in src,'引用须逐字可查');body='<blockquote>'+t(b['text'],120)+'</blockquote>'
    elif typ=='photo':
        p=safe(row['folder']/b['path'],row['folder']);check(p.suffix.lower() in {'.jpg','.png','.webp','.jpeg'} and p.is_file(),'原图不存在或格式不符')
        body=f'<img src="{quote(p.relative_to(row["folder"]).as_posix())}" alt="{t(b["caption"])}"><small>{t(b["caption"])}</small>'
    elif typ=='snippet':
        raw=b['text'];check(0<len(raw)<=360 and raw in src,'模板必须来自原文且不超过360字');body='<pre>'+esc(raw)+'</pre><button type="button">选中原句</button>'
    elif typ=='scene':body='<p class="scene">'+t(b['text'],160)+'</p>'
    else:raise ValueError('未知组件 '+str(typ))
    if b.get('point'):body+='<p class="point">'+t(b['point'],70)+'</p>'
    return f'<section><h2><em>{i:02}</em>{head}</h2><div class="body">{body}</div></section>'

def build(row,d,rows):
    if "chapters" in d:return editorial.build(row,d,rows)
    loc=verify(row,d,8);s=source(row)[0];key=row['id'];style=choose(d,rows);d['style']=style
    note,meta,_,_=targets(row);mh=sha(meta.read_bytes()) if status(row)['note'] else ''
    check(d.get('noteHash','')==mh,'蒸馏已变更或未引用，使用 muse.py 编号 读取 noteHash')
    blocks=d['blocks'];check(isinstance(blocks,list) and 1<=len(blocks)<=5,'请保留1–5个段落')
    check(blocks[0]['type'] in diagrams.TYPES | {'fork','compare','steps','cycle','timeline','dialogue','cause','bars','photo'},'首段应是主图')
    check(len({b['title'] for b in blocks})==len(blocks),'段落标题重复')
    title=t(d['title'],38);lead=t(d['lead'],88);end=t(d['end'],76);kind=t(d['kind']);author=t(d['by'],34)
    for b in blocks:
        if b['type']=='photo':check(any(x['file']==b['path'] for x in d.get('media',[])),'photo 需填写同路径 media 定位')
    body=''.join(block(b,i,row,s) for i,b in enumerate(blocks,1))
    check(len(re.sub('<[^>]*>','',body))+len(title+lead+end)<=1050,'图解过长，保留主线')
    refs=''.join(f'<li>第 {line} 行　{t(q,100)}</li>' for line,q in zip(loc,d['evidence']))
    refs+=''.join(f'<li>{t(x["file"],240)} · {t(x["where"],60)}　{t(x["observation"],100)}</li>' for x in d.get('media',[]))
    html=f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="muse-id" content="{key}"><title>{title}</title><style>{read(ASSETS/'reader.css')}{read(ASSETS/'figures.css')}</style></head>
<body class="{style}"><main><header><div class="folio"><span>{kind}　/　{key}</span><span>{author}</span></div><h1>{title}</h1><p class="lead">{lead}</p></header>
{body}<aside>{end}</aside><footer><details><summary>回到原文 · {len(loc)+len(d.get('media',[]))} 处依据</summary><ol>{refs}</ol></details></footer></main>
<script>document.querySelectorAll('fieldset').forEach(f=>f.onchange=()=>f.querySelector('output').textContent=f.querySelectorAll(':checked').length+' / '+f.querySelectorAll('input').length);document.querySelectorAll('pre + button').forEach(b=>b.onclick=()=>{{let r=document.createRange();r.selectNodeContents(b.previousElementSibling);let s=window.getSelection();s.removeAllRanges();s.addRange(r)}});</script><script>{read(ASSETS/'figures.js')}</script></body></html>'''
    d.update(renderer='2.0',schema='muse.recap/1',noteHash=mh,htmlHash=sha(html.encode()),lines=loc);return html,d

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('id');ap.add_argument('draft');g=ap.add_mutually_exclusive_group();g.add_argument('--publish',action='store_true');g.add_argument('--preview');args=ap.parse_args()
    rows=catalog();r=rows[args.id];html,d=build(r,load(args.draft),rows);print(args.id,(STYLES|editorial.THEMES)[d['style']],len(html))
    if args.publish:
        _,_,a,b=targets(r);publish(r,[(b,dump(d)),(a,html)])
    elif args.preview:
        p=Path(args.preview).resolve();check(p.suffix=='.html' and not p.exists() and not p.is_relative_to(KB) and not p.is_relative_to(EXPORT),'预览必须是库外新文件');p.write_bytes(html.encode())
