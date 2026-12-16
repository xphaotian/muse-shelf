# Embedded Python's ._pth omits the script directory.
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from muse import *
import argparse

KINDS='观点 方法 案例 工具 素材 历程 清单'.split()
REL='新增 补充 案例 修正 重复 待比对'.split()

def build(row,d,rows):
    loc=verify(row,d);k=row['id'];check(d['kind'] in KINDS,'kind 不在可选范围')
    for key,n in dict(name=16,line=55,angle=56,mechanism=69,when=42,boundary=60).items():d[key]=text(d[key],n)
    words=d['keywords'];check(isinstance(words,list) and 3<=len(words)<=5,'关键词需3至5个')
    words=[text(w,14) for w in words];check(len(set(words))==len(words),'关键词重复')
    for key in ['what','surprise']:
        if d.get(key):d[key]=text(d[key],55)
    rel=d.get('relation','待比对');against=d.get('against',[]);check(rel in REL and isinstance(against,list) and len(against)<=5,'关系信息错误')
    check(len(set(against))==len(against) and all(a in rows and a!=k for a in against),'参照条目不存在或重复')
    if rel=='待比对':check(not against,'待比对不填对照对象')
    else:
        check(against,'已判断的关系必须有对照编号');text(d['difference'],85)
    infer=d.get('inferred',[]);check(isinstance(infer,list) and set(infer)<=set(['what','surprise','line','angle','mechanism','when','boundary']) and all(d.get(a) for a in infer),'推断字段错误')
    def val(a):return ('〔推断〕' if a in infer else '')+d[a]
    parts=['## '+d['name'],'**'+val('line')+'**','**关键词**：'+' · '.join(words)]
    fields=[('angle','这篇的角度'),('surprise','反常识'),('what','是什么'),('mechanism','如何运作'),('when','何时用'),('boundary','边界')]
    seen={d['line']}
    for a,label in fields:
        if d.get(a):
            check(d[a] not in seen,'重复表达 '+a);seen.add(d[a]);parts.append('**'+label+'**：'+val(a))
    md='\n\n'.join(parts);check(len(re.sub(r'[\s#*]','',md))<=280,'蒸馏超过280字，请删重复和背景')
    md+='\n\n<!-- distilled:'+k+' -->\n'
    meta={key:d[key] for key in 'id sourceHash kind name line angle keywords what surprise mechanism when boundary evidence media difference'.split() if key in d}
    meta.update(schema='muse.note/1',relation=rel,against=against,inferred=infer,sourceMode=row['mode'],lines=loc,mdHash=sha(md.encode()))
    return md,meta

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('id');ap.add_argument('draft');ap.add_argument('--publish',action='store_true');args=ap.parse_args()
    rows=catalog();row=rows[args.id];d=load(args.draft);md,meta=build(row,d,rows);print(md)
    if args.publish:
        a,b,*_=targets(row);publish(row,[(b,dump(meta)),(a,md)])
