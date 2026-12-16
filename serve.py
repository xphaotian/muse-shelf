from catalog import *
from extraction import Archive
from home import Home
from project_store import ProjectStore
from atelier import AtelierStore
from muse_index import MuseIndex
from quotes_store import QuoteStore
from transfer import Transfer
transfer = Transfer()
import wetype_sync
import mimetypes, threading, subprocess, webbrowser, urllib.request
from urllib.parse import urlsplit, unquote, parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get('MUSE_SHELF_PORT','8779'))
ORIGIN = f'http://127.0.0.1:{PORT}'
STATE = PERSONAL/'精品.json'
home = Home(STATE.parent)
projects = ProjectStore(STATE.parent)
atelier = AtelierStore(STATE.parent)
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
        if cat.index==old.index:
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

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def headers_for(self,size,typ,code=200,extra=None):
        self.send_response(code)
        self.send_header('Content-Type',typ)
        self.send_header('Content-Length',str(size))
        self.send_header('Cache-Control','no-store' if not typ.startswith(('image/','video/','font/')) else 'private,max-age=300')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        if typ.startswith(('text/javascript','application/json')):
            self.send_header('Cross-Origin-Resource-Policy','same-origin')
        for k,v in (extra or {}).items(): self.send_header(k,v)
        self.end_headers()
    def reply(self,obj,typ='application/json',code=200,extra=None):
        payload = (obj if isinstance(obj,str) else json.dumps(obj,ensure_ascii=False)).encode()
        self.headers_for(len(payload),typ+'; charset=utf-8',code,extra)
        self.wfile.write(payload)
    def stream(self,p):
        if not p.is_file(): return self.send_error(404)
        size=p.stat().st_size
        typ=mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
        if p.suffix=='.woff2':typ='font/woff2'
        if p.suffix=='.js': typ='text/javascript'
        if p.suffix=='.css': typ='text/css'
        span=re.fullmatch('bytes=(\\d+)-(\\d*)',self.headers.get('Range',''))
        start,end,code=0,size-1,200
        extra={'Accept-Ranges':'bytes'}
        if span:
            start=int(span[1]);end=min(end,int(span[2] or end));code=206
            if start>end:return self.send_error(416)
            extra['Content-Range']=f'bytes {start}-{end}/{size}'
        remain=end-start+1
        self.headers_for(remain,typ,code,extra)
        with p.open('rb') as f:
            f.seek(start)
            while remain:
                block=f.read(min(131072,remain))
                if not block:break
                self.wfile.write(block);remain-=len(block)
    def handle_request(self,post=False):
        global cat,job
        if self.headers.get('Host')!=ORIGIN[7:]: return self.send_error(403)
        url=urlsplit(self.path);path=unquote(url.path);args=parse_qs(url.query)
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
            limit={'/transfer':8000000,'/atelier':24000000,'/bundle':16000000}.get(path,2000000)
            if not 0<n<=limit:return self.send_error(400)
            data=json.loads(self.rfile.read(n))
            if path=='/projects':return self.reply(projects.handle(data))
            if path=='/atelier':return self.reply(atelier.handle(data))
            if path=='/bundle':
                body=projects.bundle(data,cat.files,atelier)
                self.headers_for(len(body),'application/zip',extra={'Content-Disposition':'attachment; filename="muse.zip"'})
                self.wfile.write(body)
                return
            if path=='/find':return self.reply(index.handle(data,cat,quotes,archive))
            with lock:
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
                    result=dict(likes=likes,albums=albums,revision=cur['revision']+1)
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
        if path.startswith('/atelier/'):return self.stream(atelier.file(path[9:]))
        if path=='/health':return self.reply('muse')
        if path=='/quotes':
            with lock:return self.reply(quotes.snapshot(args.get('from',[None])[0]))
        if path=='/status':return self.reply(job)
        if path=='/personal':return self.reply(personal())
        if path in ('/revision','/data.js','/changes'):
            with lock:
                refresh()
                if path=='/revision':return self.reply({'rev':cat.rev,'archiveRev':archive.rev,'personal':personal()['revision']})
                if path=='/changes':return self.reply(snapshot(args.get('from',[None])[0]))
                return self.reply('window.OTT_DATA='+json.dumps(dict(snapshot(),home=home.read()),ensure_ascii=False)+';window.MINE='+json.dumps(personal(),ensure_ascii=False),'text/javascript')
        if path=='/full.js':return self.reply('window.OTT_FULL={};','text/javascript')
        if path.startswith('/cover/'):return self.stream(home.image(path[7:]))
        if path=='/asset':return self.stream(cat.files[args['f'][0]])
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
        if p.parent==HERE/'fonts' and p.name in ('SourceHanSerifSC-VF.otf.woff2','SourceHanSansSC-VF.otf.woff2'):
            return self.stream(p)
        if p in (HERE/'README.md',HERE/'README.en.md',HERE/'docs/upgrade-3.0.md',HERE/'docs/upgrade-3.0.en.md') and p.is_file():
            return self.reply(read(p),'text/plain')
        static = {'index.html','验收清单.html','app.js','tools.js','reader.js','workflow.js','bridge.js',
                  'design.js','main.css','gallery.css','workflow.css','mark.svg','desktop.js','home.js','prints.js','home.css','quotes.js','quotes.css','quote-reader.js','quote-reader.css',
                  'projects.js','desk.js','desk.css','edition.js','edition.css','atelier.css','atelier.js'}
        if ((p.parent==HERE and p.name in static) or p==HERE/'vendor/marked.umd.js'
                or (p.parent==HERE/'art' and p.suffix in ('.webp','.png'))):
            return self.stream(p)
        return self.send_error(404)
    def dispatch(self,post):
        try:self.handle_request(post)
        except (ConnectionError, BrokenPipeError):pass
        except Exception as e:
            print(e);self.reply({'error':str(e)},code=400)
    def do_GET(self):self.dispatch(False)
    def do_POST(self):self.dispatch(True)

if __name__=='__main__':
    ThreadingHTTPServer.request_queue_size=64
    try:server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    except OSError:
        if '--desktop' in sys.argv:raise
        if urllib.request.urlopen(ORIGIN+'/health',timeout=2).read()==b'muse':
            webbrowser.open(ORIGIN);sys.exit()
        raise
    cat=Catalogue();archive=Archive();delta=None
    print('灵感收藏馆  ',ORIGIN,'  关闭此窗口即可停止服务。',flush=True)
    if '--desktop' in sys.argv:
        def watch_launcher():
            sys.stdin.readline()  # Exit on request or when the owning window process exits.
            server.shutdown()
        threading.Thread(target=watch_launcher,daemon=True).start()
    elif '--quiet' not in sys.argv:webbrowser.open(ORIGIN)
    server.serve_forever()
    server.server_close()
    if '--desktop' in sys.argv:
        with lock:pass
        while job['running']:time.sleep(.25)
