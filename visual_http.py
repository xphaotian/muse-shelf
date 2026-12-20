"""The desktop collection and the visual-only edition share this local media API."""
import json
import mimetypes
import re
import sys
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit, unquote, parse_qs

from video_tools import VideoTools


def media_reader(path):
    # Ordinary Python reads on Windows prevent renames while a range response
    # is in flight. Share delete access so an active movie can be recycled.
    if sys.platform == 'win32':
        from win_recycle import read_shared
        return read_shared(path)
    return path.open('rb')


class MediaHandler(BaseHTTPRequestHandler):
    origin = None
    library = None
    video = None

    def log_message(self,*args): pass
    def headers_for(self,size,typ,code=200,extra=None):
        self.send_response(code)
        self.send_header('Content-Type',typ)
        self.send_header('Content-Length',str(size))
        self.send_header('Cache-Control','no-store' if self.path.startswith('/visual-file/') or not typ.startswith(('image/','video/','font/')) else 'private,max-age=300')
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
        if not p or not p.is_file(): return self.send_error(404)
        size=p.stat().st_size
        typ=mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
        typ={'.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mov':'video/quicktime'}.get(p.suffix.lower(),typ)
        if p.suffix=='.woff2':typ='font/woff2'
        if p.suffix=='.js': typ='text/javascript'
        if p.suffix=='.wasm':typ='application/wasm'
        if p.suffix=='.html':typ='text/html'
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
        visual = self.path.startswith(('/visual-file/','/atelier/'))
        with (media_reader(p) if visual else p.open('rb')) as f:
            f.seek(start)
            while remain:
                block=f.read(min(131072,remain))
                if not block:break
                self.wfile.write(block);remain-=len(block)

    def media_route(self, path, args, post, catalog=None):
        if post:
            if path not in ('/visual-upload', '/visual-media', '/video-tools', '/atelier'):
                return False
            upload = path == '/visual-upload'
            if (self.headers.get('Origin') != self.origin or
                    self.headers.get('Content-Type') != ('application/octet-stream' if upload else 'application/json')):
                self.send_error(403)
                return True
            size = int(self.headers.get('Content-Length', 0))
            if upload:
                result = self.library.upload(self.rfile, size, args['space'][0], args['board'][0],
                                             args['name'][0], derived=args.get('derived') == ['1'])
            else:
                if not 0 < size <= (24000000 if path == '/atelier' else 2000000):
                    raise ValueError('请检查提交内容的大小')
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError('应当提供操作内容')
                if path == '/video-tools':
                    result = self.video.handle(data)
                elif path == '/atelier':
                    result = self.library.store.handle(data)
                else:
                    result = self.library.handle(data, catalog)
            self.reply(result)
        elif path.startswith('/visual-file/'):
            self.stream(self.library.file(path[len('/visual-file/'):]))
        elif path.startswith('/video-cover/'):
            self.stream(self.video.file(path[len('/video-cover/'):]))
        elif path.startswith('/video-play/'):
            self.stream(self.video.playback_file(path[len('/video-play/'):]))
        elif path.startswith('/atelier/'):
            self.stream(self.library.store.file(path[len('/atelier/'):]))
        elif path == '/health':
            self.reply('muse')
        else:
            return False
        return True

    def dispatch(self, post):
        try:
            if self.headers.get('Host') != self.origin[7:]:
                return self.send_error(403)
            req = urlsplit(self.path)
            self.handle_request(post, unquote(req.path), parse_qs(req.query))
        except (ConnectionError, BrokenPipeError):
            pass
        except Exception as exc:
            self.reply({'error':str(exc)}, code=400)

    def do_GET(self):
        self.dispatch(False)

    def do_POST(self):
        self.dispatch(True)
