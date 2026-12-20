"""Local housekeeper: inspect paths, prepare bounded Markdown moves and verify again on commit."""
from pathlib import Path
import os
import re
from catalog import HERE, DATA, PERSONAL, check
import shelf_files as shelf

LIMIT = 20
RESERVED = {'金句', '图片素材', 'ai资产', 'ai资产库', '蒸馏', '历史', 'assets'}

def local_folder(raw):
    p = shelf.path(raw)
    check(Path(raw) == p and p.is_dir() and p.parent != p, '请选择已有的本机文件夹，不要选择盘符或链接')
    check(not any(shelf.link(q) for q in (p, *p.parents)), '不能使用链接目录')
    check(p not in (Path.home(), Path.home()/'Documents', Path.home()/'Desktop', Path.home()/'Downloads'),
          '请选具体的资料子文件夹，不要选择整个个人目录')
    for base in (shelf.KB, DATA, PERSONAL, HERE):
        check(not (p.is_relative_to(base) or base.is_relative_to(p)), '请选择馆外的资料文件夹，不能包含馆藏或程序目录')
    return p

def destination(raw):
    check(isinstance(raw,str) and 0 < len(raw) < 200, '请指定馆内的收纳目录')
    path = Path(raw)
    if path.is_absolute():
        check(path.is_relative_to(shelf.KB), '已有馆藏不整体搬迁，请选馆内的子目录')
        path = path.relative_to(shelf.KB)
    check(path.parts and len(path.parts) <= 6 and not path.anchor, '请指定馆内的子目录')
    for name in path.parts:
        check(not name.lower().startswith(('ms_', '.', '_')) and name.lower() not in RESERVED
              and not re.fullmatch(r'(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?',name,re.I)
              and not getattr(os.path,'isreserved',lambda _:False)(name), '请避开专用目录或保留名称')
    rel = path.as_posix()
    p = shelf.library(rel)
    check(not p.is_file() and not any(q.is_file() for q in p.parents), '目标被文件占用')
    return {'rel':rel, 'path':str(p), 'exists':p.exists()}

def preview(root, raw, rel, cat):
    p = shelf.path(raw)
    check(p.is_relative_to(root) and p == Path(raw) and p.suffix.lower() in shelf.MD, '请重新选择文件')
    check(not any(shelf.link(q) for q in (p,*p.parents)), '不移动链接文件')
    check(len(p.relative_to(root).parts)<=5 and all(not name.startswith('.') and name.lower() not in ('node_modules','蒸馏','历史') for name in p.relative_to(root).parts[:-1]), '请从清单选择可移动的文章')
    opened = shelf.handle({'op':'open','path':str(p),'scope':str(root)},cat)
    check('record' in opened, '已在馆内，不重复移入')
    k = opened['record']['id']
    plan = shelf.plan(k, shelf.data(), cat, rel)
    check(not plan['old'] and not plan['unresolved'], '有未找到的本地附件，请检查后单独入库')
    check(not plan['whole'] or Path(plan['src']) != root, '该目录是资料包本身，请从其上一级选择或单篇打开')
    check(not plan['duplicate'], '馆内有同名或相同内容，请取消此项')
    if plan['whole']:
        check(all(q.suffix.lower() not in shelf.MD or q==p for q in Path(plan['src']).rglob('*') if q.is_file()), '资料包还有其他文章，请单独核对')
    check(not plan['whole'] or Path(plan['src']).is_relative_to(root), '不能移动目录外的文件')
    return {k:plan[k] for k in ('id','key','whole','count','dest','src','rel')} | {
        'path':str(p),'files':list(plan['sig']) if plan['whole'] else [p.name]+[str(f.relative_to(root)) for f in set(plan['refs'].values())]}

def handle(b,cat):
    if b['op']=='destination':
        return destination(b['rel'])
    root = local_folder(b['root'])
    if b['op']=='scan':
        files = shelf.folder_files(root)
        return {'root':str(root), 'files':[{'path':str(p),'name':str(p.relative_to(root))} for p in files], 'limit':len(files)>=1500}
    check(b['op'] in ('preview','commit'), '未知的收纳操作')
    rel = destination(b['rel'])['rel']
    items = b['items']
    check(isinstance(items,list) and 0 < len(items) <= LIMIT, '每次请选择 1 至 20 篇')
    check(len(set(Path(item['path']) for item in items))==len(items), '请勿重复选择')
    plans = []
    for item in items:
        try:
            m = preview(root,item['path'],rel,cat)
        except (OSError,ValueError) as e:
            raise ValueError(f"{Path(item['path']).name}：{e}") from e
        if b['op']=='commit':
            check(m['key']==item.get('key') and m['id']==item.get('id'), '内容或位置有变，未移动，请重新预览')
        plans.append(m)
    check(len({x['id'] for x in plans})==len(plans), '重复的资料包')
    for item in plans:
        for other in plans:
            if not item['whole'] and other['whole']:
                check(not any((root/f).is_relative_to(Path(other['src'])) for f in item['files'][1:]), '文章之间共用资料包附件，请分开处理')
    if b['op']=='preview':
        return {'plans':plans}
    # Use the normal shelf transaction and undo log per item. Never silently retry partial successes.
    moved = []
    for m in plans:
        try:
            result = shelf.handle(dict(op='move',id=m['id'],rel=rel,key=m['key']),cat)
            moved.append({'id':m['id'],'log':result['log'],'name':Path(m['path']).name})
        except (OSError,ValueError) as e:
            return {'moved':moved,'stopped':str(e)}
    return {'moved':moved}
