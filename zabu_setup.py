"""Choose an empty library before catalogue imports. Never rebind a populated installation."""
import json
import re
import os
from pathlib import Path
import sys
import threading

from book_assets import is_book_asset
import reading_store

HERE = Path(__file__).resolve().parent

MARKER = '.muse-library.json'


def linked(p):
    return p.is_symlink() or getattr(p, 'is_junction', lambda: False)()


def location():
    """Same location for the launcher, reading service and in-place skills."""
    explicit = os.environ.get('MUSE_SHELF_DATA')
    if explicit:
        return Path(explicit).expanduser().resolve()
    marker = HERE/MARKER
    default = HERE/'data'
    if linked(marker) or linked(default):
        raise ValueError('请使用独立数据目录，不要链接配置文件或 data 文件夹。')
    if not marker.exists():
        return default
    path = Path(json.loads(marker.read_text('utf-8-sig'))['library'])
    if (default.exists() or not path.is_absolute() or path.resolve()!=path
            or path.is_relative_to(HERE) or HERE.is_relative_to(path)
            or not (path/'library').is_dir() or (path/'library').resolve()!=path/'library'):
        raise ValueError('外置馆路径失效或与 data 同时存在，请核对原位置，不会自动建馆。')
    return path


def target(raw):
    if not isinstance(raw,str) or not raw or raw.startswith(('\\','//')) or ':' in raw[2:]:
        raise ValueError('请选择本机的空文件夹')
    p = Path(raw)
    if any(name.endswith(('.', ' ')) or re.search(r'[*?<>|"\x00-\x1f]',name) or getattr(os.path,'isreserved',lambda _:False)(name) for name in p.parts[1:]):
        raise ValueError('文件夹名称不可用')
    if not p.is_absolute() or p.parent==p or not p.parent.is_dir() or p.resolve()!=p or '..' in p.parts:
        raise ValueError('请选已有目录或在已有目录下新建一层')
    if any(linked(q) for q in (p,*p.parents)):
        raise ValueError('不能使用链接文件夹')
    if p!=HERE/'data' and (p.is_relative_to(HERE) or HERE.is_relative_to(p)):
        raise ValueError('请用默认位置，或在程序之外选一个空文件夹')
    if p.exists() and (not p.is_dir() or any(p.iterdir())):
        raise ValueError('已有文件可稍后关联，请选择空文件夹')
    return p


def reading_state():
    # A star on the welcome page is not consent to seed a default library.
    # Creating data/ here would also lock out external libraries on restart.
    return HERE/'.muse-reading'


def create(raw, examples=False):
    import shutil
    p = target(raw)
    if location()!=HERE/'data' or (HERE/'data').exists() or (HERE/MARKER).exists():
        raise ValueError('检测到已有资料，已停止，请重启检查原馆位置')
    pending = reading_state()
    reading_store.load_index(pending)  # Validate before creating any directories.
    p.mkdir(exist_ok=True)
    if p.resolve()!=p or any(p.iterdir()):
        raise ValueError('目录已发生变化，请重新选择空目录')
    if examples:
        for name in ('library','config'):
            shutil.copytree(HERE/'examples'/name,p/name)
    else:
        (p/'library').mkdir()
    # Only this new library inherits the pre-library index; the documents stay put.
    source = pending/reading_store.INDEX
    if source.exists():
        personal = p/'个人数据'
        personal.mkdir()
        shutil.move(source, personal/source.name)
    if p!=HERE/'data':
        with (HERE/MARKER).open('x',encoding='utf8') as f:
            json.dump({'library':str(p)},f,ensure_ascii=False)
    return p


def prepare():
    # The source CLI keeps its non-interactive seeding behaviour.
    if location().exists() or os.environ.get('MUSE_SHELF_DATA') or '--desktop' not in sys.argv:
        return None,False
    from http.server import ThreadingHTTPServer
    from visual_http import MediaHandler
    port = int(os.getenv('MUSE_SHELF_PORT','8779'))
    origin = 'http://127.0.0.1:'+str(port)
    suggestion = HERE/'data'
    gate,done = threading.Lock(),threading.Event()
    selected=[]
    class Welcome(MediaHandler):
        def handle_request(self,post,path,args):
            if post and path=='/reading':
                with gate:
                    if selected:return self.send_error(409)
                    return reading_store.handle(self,args,reading_state())
            if post:
                if path!='/zabu-library' or self.headers.get('Origin')!=origin or self.headers.get('Content-Type')!='application/json':
                    return self.send_error(403)
                n=int(self.headers.get('Content-Length',0))
                if not 0<n<4096:return self.send_error(400)
                data=json.loads(self.rfile.read(n))
                with gate:
                    if selected or data.get('create') is not True:raise ValueError('请刷新后重试')
                    p=create(data['path'],data.get('examples') is True)
                    selected.append(p)
                    done.set()
                self.reply({'ready':True})
            elif path=='/desktop-info':
                self.reply({'root':str(HERE),'library':'','pid':os.getpid(),'suggestion':str(suggestion)})
            elif path in ('/','/index.html'):
                self.stream(HERE/'welcome.html')
            elif is_book_asset(HERE,(HERE/path[1:]).resolve()):
                self.stream((HERE/path[1:]).resolve())
            elif path in ('/free-read.js','/free-read.css','/zabu-core.js','/campfire.css',
                          '/vendor/marked.umd.js','/vendor/reading.min.js','/art/flame.png','/main.css','/zabu.css','/welcome.js','/fonts/SourceHanSerifSC-VF.otf.woff2','/fonts/SourceHanSansSC-VF.otf.woff2'):
                self.stream(HERE/path[1:])
            else:self.send_error(404)
    Welcome.origin=origin
    server=ThreadingHTTPServer(('127.0.0.1',port),Welcome)
    def watch():
        sys.stdin.readline()
        done.set()
        if selected:
            server.shutdown()
    threading.Thread(target=watch,daemon=True).start()
    server.timeout=.15
    while not done.is_set():server.handle_request()
    if not selected:
        server.server_close()
        raise SystemExit
    return server,True
