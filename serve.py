bootstrap, managed = None, False
if __name__=='__main__':
    from zabu_setup import prepare
    bootstrap,managed = prepare()
from catalog import *
import zabu_filing
from zabu_journal import Journal
from book_assets import is_book_asset
from extraction import Archive
from home import Home
from project_store import ProjectStore
from atelier import AtelierStore
from visual_library import VisualLibrary
import md_editor
from muse_index import MuseIndex
from quotes_store import QuoteStore
import reading_store
from transfer import Transfer
transfer = Transfer()
import wetype_sync
import shelf_files
import threading, subprocess, webbrowser, urllib.request
from http.server import ThreadingHTTPServer
from visual_http import MediaHandler, VideoTools

PORT = int(os.environ.get('MUSE_SHELF_PORT','8779'))
ORIGIN = f'http://127.0.0.1:{PORT}'
STATE = PERSONAL/'精品.json'
notebook = Journal.for_library(PERSONAL, DATA)
home = Home(STATE.parent)
projects = ProjectStore(STATE.parent)
atelier = AtelierStore(STATE.parent)
visual = VisualLibrary(STATE.parent, DATA, atelier)
index = MuseIndex(STATE.parent)
quotes = QuoteStore(DATA / '金句', STATE.parent)
lock = threading.RLock()
job = {'running':False,'step':''}
media = {'.jpg','.jpeg','.png','.webp','.avif','.gif','.mp4','.mov','.webm','.svg','.mp3','.m4a'}

def personal():
    return json.loads(read(STATE)) if STATE.exists() else dict(likes={},albums=[],revision=0)

def sync():
    global job
    try:
        message=wetype_sync.sync()
        job={'running':False,'step':message,'ok':True}
    except Exception as ex:
        job={'running':False,'step':str(ex),'ok':False}

def refresh():
    global cat, delta
    if job['running']:return
    if cat.signature()!=cat.rev:
        old=cat
        cat=Catalogue(old)
        delta=None
        if cat.index==old.index and cat.entries.keys()==old.entries.keys():
            delta=(old.rev,[e for k,e in cat.entries.items() if e!=old.entries.get(k)])
    archive.poll(cat)

def snapshot(previous=None):
    data=dict(rev=cat.rev,archiveRev=archive.rev,**archive.view())
    if previous!=cat.rev:
        if delta and previous==delta[0]:data['patch']=delta[1]
        else:data.update(cat.payload())
    for e in data.get('entries',data.get('patch',[])):
        e['archived']=bool(data['reasons'].get(e['id']))
    return data

class Handler(MediaHandler):
    origin, library, video = ORIGIN, visual, VideoTools(visual)

    def handle_request(self,post,path,args):
        global cat,job
        if post and path=='/reading':
            return reading_store.handle(self,args,STATE.parent,True)
        if self.media_route(path,args,post,cat):return
        if post and path=='/cover':
            if self.headers.get('Origin')!=ORIGIN or self.headers.get('Content-Type')!='image/webp':return self.send_error(403)
            n=int(self.headers.get('Content-Length',0))
            if not 0<n<=4000000:return self.send_error(400)
            raw=self.rfile.read(n)
            with lock:
                return self.reply(home.update(dict(op='cover',id=args['id'][0],revision=args['revision'][0]),cat.entries,raw))
        if post:
            if self.headers.get('Origin')!=ORIGIN or self.headers.get('Content-Type')!='application/json':return self.send_error(403)
            n=int(self.headers.get('Content-Length',0))
            limit={'/md-editor':13000000,'/transfer':8000000,'/bundle':16000000}.get(path,2000000)
            if not 0<n<=limit:return self.send_error(400)
            data=json.loads(self.rfile.read(n))
            if path=='/zabu-book':return self.reply(notebook.handle(data))
            if path=='/projects':return self.reply(projects.handle(data))
            if path=='/bundle':
                body=projects.bundle(data,cat.files,atelier,visual)
                self.headers_for(len(body),'application/zip',extra={'Content-Disposition':'attachment; filename="muse.zip"'})
                self.wfile.write(body)
                return
            if path=='/find':return self.reply(index.handle(data,cat,quotes,archive))
            with lock:
                if path=='/zabu':
                    check(not job['running'],'请等同步结束')
                    result=zabu_filing.handle(data,cat)
                    if result.get('moved'):
                        refresh()
                        result['snapshot']=snapshot()
                    return self.reply(result)
                if path=='/shelf':
                    action=data['op']
                    check(action in ('open','options','scan','folders','find','plan','move','undo'),'不支持的临时阅读操作')
                    if action in ('move','undo'):check(not job['running'],'请等同步结束')
                    result=shelf_files.handle(data,cat)
                    if action in ('move','undo'):
                        refresh()
                        result['snapshot']=snapshot()
                    return self.reply(result)
                if path=='/md-editor':
                    if data.get('op') not in ('load','open','read'):check(not job['running'],'请等同步结束')
                    result=md_editor.handle(data,cat)
                    if result.get('changed'):
                        if data.get('id') in shelf_files.opened and result.get('attachments'):
                            try:
                                reading_store.edited_copy(STATE.parent,shelf_files.opened[data['id']][0],
                                                          result['attachments'].get('readingKey'))
                            except (ValueError,OSError):
                                result['collectionWarning']=True
                        refresh()
                    return self.reply(result)
                if path=='/quotes':return self.reply(quotes.update(data))
                if path=='/home':return self.reply(home.update(data,cat.entries))
                if path=='/transfer':return self.reply(transfer.exchange(data))
                if path=='/workflow':
                    if data['op']=='prompt':return self.reply({'prompt':archive.prompt(data['batchId'])})
                    if data['op']=='create': refresh()
                    result=archive.act(cat,data)
                    return self.reply(dict(result,archiveRev=archive.rev,**archive.view()))
                if path=='/personal':
                    cur=personal()
                    if data['revision']!=cur['revision']:return self.reply(cur,code=409)
                    albums=data['albums'];likes=data['likes']
                    check(isinstance(albums,list) and all(isinstance(a,str) and 0<len(a)<=60 for a in albums),'专辑名错误')
                    check(isinstance(likes,dict) and all(isinstance(v,list) and set(v)<=set(albums) for v in likes.values()),'精品数据错误')
                    # 4.x likes meant 精品. In 5.x the active album map is an intersection.
                    hearts=data.get('hearts',list(likes)); stars=data.get('stars',list(likes))
                    parked=data.get('parked',{})
                    check(all(isinstance(x,list) and all(isinstance(i,str) and len(i)<=256 for i in x)
                              for x in (hearts,stars)),'收藏信息不完整')
                    check(set(likes)==set(hearts).intersection(stars),'请刷新后重新操作')
                    check(isinstance(parked,dict) and not set(parked).intersection(likes) and
                          all(isinstance(v,list) and set(v)<=set(albums) for v in parked.values()),'专辑信息不完整')
                    result=dict(likes=likes,albums=albums,hearts=hearts,stars=stars,parked=parked,revision=cur['revision']+1)
                    STATE.parent.mkdir(exist_ok=True,parents=True)
                    tmp=STATE.with_suffix('.tmp');tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
                    if STATE.exists():shutil.copyfile(STATE,STATE.with_suffix('.bak.json'))
                    tmp.replace(STATE)
                    return self.reply(result)
                if path=='/open':
                    target=Path(cat.entries[data['id']]['local'][data['kind']])
                    check(target.exists() and (target.is_dir() or target.suffix.lower() in ('.md','.txt','.html','.docx')),'原文件不存在')
                    if sys.platform=='win32':
                        if data.get('reveal'):subprocess.Popen(['explorer','/select,'+str(target)])
                        else:os.startfile(target)
                    else:
                        if data.get('reveal'):target=target.parent
                        subprocess.Popen(['open' if sys.platform=='darwin' else 'xdg-open',str(target)])
                    return self.reply(True)
                if path=='/sync':
                    if not job['running']:
                        job={'running':True,'step':'准备同步'}
                        threading.Thread(target=sync,daemon=True).start()
                    return self.reply(job)
            return self.send_error(404)
        if path=='/desktop-info':
            return self.reply(dict(root=str(HERE),library=str(BASE),pid=os.getpid()))
        if path=='/quotes':
            with lock:return self.reply(quotes.snapshot(args.get('from',[None])[0]))
        if path=='/status':return self.reply(job)
        if path=='/personal':return self.reply(personal())
        if path=='/zabu-expert':
            # One public template, never a dynamic path or a personal notebook.
            card=HERE/'维护'/'扎布专家.txt'
            if not card.is_file() or card.resolve()!=card or card.stat().st_nlink!=1:
                return self.reply({'text':''})
            return self.reply({'text':card.read_text('utf-8-sig')})
        if path in ('/revision','/data.js','/changes'):
            with lock:
                refresh()
                if path=='/revision':return self.reply({'rev':cat.rev,'archiveRev':archive.rev,'personal':personal()['revision']})
                if path=='/changes':return self.reply(snapshot(args.get('from',[None])[0]))
                return self.reply('window.OTT_DATA='+json.dumps(dict(snapshot(),home=home.read(),library=str(BASE),managed=managed,roomKey=notebook.root.name),ensure_ascii=False)+';window.MINE='+json.dumps(personal(),ensure_ascii=False),'text/javascript')
        if path=='/full.js':return self.reply('window.OTT_FULL={};','text/javascript')
        if path.startswith('/cover/'):return self.stream(home.image(path[7:]))
        if path=='/asset':
            key=args['f'][0]
            p=cat.files.get(key) or shelf_files.assets.get(key)
            if not p or (key.startswith('read/') and (p.resolve()!=p or p.suffix.lower() not in shelf_files.MEDIA)):return self.send_error(404)
            return self.stream(p)
        if path.startswith('/frame/'):
            _,_,k,name=path.split('/',3);e=cat.entries[k];folder=cat.folders[k]
            if name=='index.html':
                with lock:src=cat.html[k] if k in cat.html else cat.frames[cat.entries[k]['recapKey']]
                bridge='<script>'+read(HERE/'bridge.js')+'</script>'
                src=re.sub(r'</body\s*>',lambda _:bridge+'</body>',src,count=1,flags=re.I) if '</body>' in src.lower() else src+bridge
                return self.reply(src,'text/html',extra={'Content-Security-Policy':"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src "+ORIGIN+" data: blob:; font-src data:; media-src "+ORIGIN+" data:; base-uri 'none'; form-action 'none'"})
            p=(folder/name).resolve()
            if p.is_relative_to(folder) and p.suffix.lower() in media:return self.stream(p)
        if path=='/':path='/index.html'
        p=(HERE/path[1:]).resolve()
        if is_book_asset(HERE,p):return self.stream(p)
        if p.parent==HERE/'fonts' and p.name in ('SourceHanSerifSC-VF.otf.woff2','SourceHanSansSC-VF.otf.woff2'):
            return self.stream(p)
        if p in (HERE/'README.md',HERE/'README.en.md',HERE/'docs/upgrade-3.0.md',HERE/'docs/upgrade-3.0.en.md',
                 HERE/'docs/upgrade-5.5.md',HERE/'docs/upgrade-5.5.en.md',
                 HERE/'docs/upgrade-5.1.md',HERE/'docs/upgrade-5.1.en.md',
                 HERE/'docs/upgrade-4.5.md',HERE/'docs/upgrade-4.5.en.md',
                 HERE/'docs/upgrade-4.4.md',HERE/'docs/upgrade-4.4.en.md',
                 HERE/'docs/upgrade-4.3.md',HERE/'docs/upgrade-4.3.en.md',
                 HERE/'docs/upgrade-3.5.md',HERE/'docs/upgrade-3.5.en.md',
                 HERE/'docs/upgrade-3.4.md',HERE/'docs/upgrade-3.4.en.md',HERE/'灵感素材馆使用说明.md') and p.is_file():
            return self.reply(read(p),'text/plain')
        static = {'index.html','验收清单.html','app.js','tools.js','reader.js','workflow.js','bridge.js',
                  'controls.css','controls.js','hearth.js','bookcase.js','stacks.js','stacks.css',
                  'notebook.css','notebook.js','volumes.js','tour.js',
                  'free-read.css','free-read.js','blocks.js','shelf.js','shelf.css','zabu.js','zabu-core.js','zabu-pages.js','campfire.js',
                  'zabu.css','zabu-pages.css','campfire.css','design.js','main.css','gallery.css','workflow.css','mark.svg','desktop.js','home.js','prints.js','home.css','quotes.js','quotes.css','quote-reader.js','quote-reader.css',
                  'projects.js','desk.js','desk.css','edition.js','edition.css','atelier.css','atelier.js','responsive.css','visual-board.js','visual-board.css','md-editor.js','md-editor.css','md-rich.js',
                  'video-cards.js','video-cards.css','video-viewer.js','video-viewer.css'}
        if ((p.parent==HERE and p.name in static) or (p.parent==HERE/'vendor' and
                p.name in ('marked.umd.js','reading.min.js','prosemirror.min.js','prosemirror.css'))
                or (p.parent==HERE/'art' and p.suffix in ('.webp','.png'))):
            return self.stream(p)
        return self.send_error(404)

if __name__=='__main__':
    ThreadingHTTPServer.request_queue_size=64
    try:server=bootstrap or ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        if '--desktop' in sys.argv:raise
        if urllib.request.urlopen(ORIGIN+'/health',timeout=2).read()==b'muse':
            webbrowser.open(ORIGIN);sys.exit()
        raise
    cat=Catalogue();archive=Archive();delta=None
    print('灵感收藏馆  ',ORIGIN,'  关闭此窗口即可停止服务。',flush=True)
    if bootstrap:server.RequestHandlerClass=Handler
    elif '--desktop' in sys.argv:
        def watch_launcher():
            sys.stdin.readline()  # Exit on request or when the owning window process exits.
            server.shutdown()
        threading.Thread(target=watch_launcher,daemon=True).start()
    elif '--quiet' not in sys.argv:webbrowser.open(ORIGIN)
    server.serve_forever()
    server.server_close()
    Handler.video.finish_exports()
    if '--desktop' in sys.argv:
        with lock:pass
        while job['running']:time.sleep(.25)
