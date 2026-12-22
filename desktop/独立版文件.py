"""Explicit inventory for a clean visual-only build. Never copy the working folder."""
from pathlib import Path
import argparse
import shutil
import sys

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(HERE))
from serve_visual import STATIC


RUNTIME = '''_asyncio.pyd _bz2.pyd _ctypes.pyd _decimal.pyd _elementtree.pyd _hashlib.pyd
_lzma.pyd _multiprocessing.pyd _overlapped.pyd _queue.pyd _socket.pyd _sqlite3.pyd
_ssl.pyd _uuid.pyd _wmi.pyd _zoneinfo.pyd libcrypto-3.dll libffi-8.dll libssl-3.dll
LICENSE.txt Microsoft.Web.WebView2.Core.dll Microsoft.Web.WebView2.WinForms.dll
pyexpat.pyd python.cat python.exe python3.dll python313._pth python313.dll python313.zip
pythonw.exe select.pyd sqlite3.dll unicodedata.pyd vcruntime140_1.dll vcruntime140.dll
WebView2-LICENSE.txt WebView2-NOTICE.txt WebView2Loader.dll winsound.pyd'''.split()

FILES = sorted([
    *STATIC, *('runtime/'+f for f in RUNTIME),
    'LICENSE', 'VERSION', 'fonts/README.md', 'fonts/Sans-LICENSE.txt', 'fonts/Serif-LICENSE.txt',
    '灵感素材馆.exe', '灵感素材馆.exe.config', '灵感素材馆使用说明.md',
    'serve_visual.py', 'visual_http.py', 'visual_library.py', 'video_tools.py', 'atelier.py', 'win_recycle.py',
    'desktop/编译.ps1', 'desktop/独立版文件.py', 'desktop/flame.ico', 'desktop/Visual.cs',
    'desktop/Shelf.cs', 'desktop/Window.cs', 'desktop/DesktopSession.cs',
    'desktop/LocalService.cs', 'desktop/Startup.cs', 'desktop/ReaderPass.cs', 'desktop/Reader.cs', 'desktop/Recovery.cs'
])


def prepare(target=None):
    for key in FILES:
        p = HERE/key
        if not p.is_file() or p.resolve() != p:
            raise ValueError('请检查文件 '+key)
    if target is None:
        return
    target = Path(target).resolve()
    target.mkdir(parents=True, exist_ok=False)
    for key in FILES:
        file = target/key
        file.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(HERE/key, file)
    (target/'.gitignore').write_text('个人数据/\n我的素材/\n素材目录.txt\n__pycache__/\n*.pyc\n',encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='默认只核对独立版文件。如需生成干净副本，请指定一个新目录。')
    parser.add_argument('--prepare', metavar='DIR', type=Path)
    args = parser.parse_args()
    prepare(args.prepare)
    print('已核对',len(FILES),'个文件',args.prepare or '（没有生成副本）')
