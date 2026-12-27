"""Visual-only local entry point. No article imports, catalogue, watcher or index."""
import os
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys
import threading
import webbrowser

from atelier import AtelierStore
from visual_http import MediaHandler, VideoTools
from visual_library import VisualLibrary


HERE = Path(__file__).resolve().parent
STATIC = frozenset((
    'controls.css','controls.js','visual.html', 'visual.js', 'visual.css', 'main.css', 'responsive.css',
    'atelier.js', 'atelier.css', 'visual-board.js', 'visual-board.css',
    'video-cards.js', 'video-cards.css', 'video-viewer.js', 'video-viewer.css',
    'art/flame.png', 'fonts/SourceHanSerifSC-VF.otf.woff2', 'fonts/SourceHanSansSC-VF.otf.woff2',
))


def media_root():
    # A clean standalone installation only needs a writable folder.
    value = os.getenv('MUSE_KB')
    config = HERE / '素材目录.txt'
    if not value and config.is_file():
        value = config.read_text(encoding='utf-8-sig').strip()
    return (HERE / (value or '我的素材')).resolve()


class VisualHandler(MediaHandler):
    def handle_request(self, post, path, args):
        if self.media_route(path, args, post):
            return
        if not post:
            if path == '/desktop-info':
                return self.reply(dict(root=str(HERE), library=str(self.library.root),
                                       pid=os.getpid(), edition='visual'))
            key = 'visual.html' if path == '/' else path[1:]
            if key in STATIC:
                return self.stream(HERE / key)
        self.send_error(404)


def main():
    port = int(os.getenv('MUSE_VISUAL_PORT', '8789'))
    origin = 'http://127.0.0.1:' + str(port)
    personal = Path(os.getenv('MUSE_STATE', HERE / '个人数据')).resolve()
    lib = VisualLibrary(personal, media_root(), AtelierStore(personal))
    VisualHandler.origin, VisualHandler.library, VisualHandler.video = origin, lib, VideoTools(lib)
    ThreadingHTTPServer.request_queue_size = 64
    with ThreadingHTTPServer(('127.0.0.1', port), VisualHandler) as server:
        print('灵感素材馆  ', origin, flush=True)
        if '--desktop' in sys.argv:
            def watch():
                sys.stdin.readline()
                server.shutdown()
            threading.Thread(target=watch, daemon=True).start()
        elif '--quiet' not in sys.argv:
            webbrowser.open(origin)
        server.serve_forever()
    VisualHandler.video.finish_exports()


if __name__ == '__main__':
    main()
