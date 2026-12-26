"""Build a portable x64 desktop distribution from a clean source tree on Windows."""
import argparse
from hashlib import sha256
from pathlib import Path
import os
import re
import sys
import subprocess
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SDK = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg'
PY = 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embed-amd64.zip'
EXE = '灵感收藏馆.exe'
VISUAL = '灵感素材馆.exe'


def release_version():
    version = (ROOT/'VERSION').read_text('utf8').strip()
    source = (ROOT/'desktop/Shelf.cs').read_text('utf8')
    if (not re.fullmatch(r'[1-9][0-9]*\.[0-9]',version)
            or re.findall(r'const string Release = "(.*?)";',source)!=[version]):
        raise ValueError('Check VERSION and both desktop launchers before packaging')
    return version


def fetch(cache, name, url, expected):
    path = cache / name
    if not path.exists():
        cache.mkdir(exist_ok=True, parents=True)
        urllib.request.urlretrieve(url, path)
    if sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError('Download checksum mismatch: ' + str(path))
    return zipfile.ZipFile(path)


def build(cache, dest):
    print('Muse Shelf + Muse Visual', release_version())
    runtime = dest / 'runtime'
    runtime.mkdir(parents=True, exist_ok=True)
    with fetch(cache, 'runtime.zip', PY, '9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38') as py:
        py.extractall(runtime)
    (runtime/'python313._pth').write_bytes(b'python313.zip\n.\n..\n')
    libs = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll']
    with fetch(cache, 'sdk.zip', SDK, '1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4') as sdk:
        for lib in libs:
            (runtime/lib).write_bytes(sdk.read('lib/net462/'+lib))
        (runtime/'WebView2Loader.dll').write_bytes(sdk.read('runtimes/win-x64/native/WebView2Loader.dll'))
        for notice in ('LICENSE.txt','NOTICE.txt'):
            (runtime/('WebView2-'+notice)).write_bytes(sdk.read(notice))
    (dest/(EXE+'.config')).write_text('''<configuration>
 <startup><supportedRuntime version="v4.0" sku=".NETFramework,Version=v4.7.2"/></startup>
 <runtime><assemblyBinding xmlns="urn:schemas-microsoft-com:asm.v1"><probing privatePath="runtime"/></assemblyBinding></runtime>
</configuration>''',encoding='utf8')
    compiler = Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    (dest/(VISUAL+'.config')).write_bytes((dest/(EXE+'.config')).read_bytes())
    for launcher, flags in ((EXE, []), (VISUAL, ['/define:MUSE_VISUAL', 'Visual.cs'])):
        subprocess.run([compiler, '/nologo', '/codepage:65001', '/target:winexe','/optimize+', '/platform:x64',
                        '/out:'+str(dest/launcher), '/win32icon:flame.ico','/r:System.Web.Extensions.dll',
                        *['/r:'+str(runtime/lib) for lib in libs], 'Shelf.cs','Window.cs','DesktopSession.cs',
                        'LocalService.cs', 'Startup.cs', 'ReaderPass.cs', 'Reader.cs', 'Recovery.cs', *flags],
                       cwd=ROOT/'desktop',check=True)


# Only the two unmodified OFL families are distributed with the desktop app.
FONT_FILES = {
    'SourceHanSansSC-VF.otf.woff2': '085cc88c530b9c434165ab926f81608a55b24e60e05719f3d41340ac45d9c62f',
    'SourceHanSerifSC-VF.otf.woff2': '3b9451444b4a3554ab061a43cb79dc11c72c0dbc381f148c56c542dca9c0a7e3',
    'Sans-LICENSE.txt': 'fcac737e761ec63dbfbdce11030a1780161920d80315edba9c8beff1c2bac5a2',
    'Serif-LICENSE.txt': '9ff5bb567e1b92c801fc1069e5fbf992ff8efccacb9db94e5959a5b3ba9bb903',
}


def verify_fonts(root):
    for name, expected in FONT_FILES.items():
        if sha256((root/'fonts'/name).read_bytes()).hexdigest() != expected:
            raise ValueError('Font or license checksum mismatch: ' + name)
    for path in root.rglob('*'):
        if path.suffix.lower() in {'.woff2', '.woff', '.ttf', '.otf', '.ttc', '.otc', '.eot'}:
            if path.parent != root/'fonts' or path.name not in FONT_FILES:
                raise ValueError('Unreviewed font in release: ' + str(path))


def write_zip(directory, output, excluded=()):
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for f in sorted(directory.rglob('*')):
            if f.is_file() and f.relative_to(directory).as_posix() not in excluded:
                z.write(f,f.relative_to(directory.parent))
    print(output,sha256(output.read_bytes()).hexdigest())


def package(cache, output, visual_output=None):
    # Export the tracked commit, not a user's working tree or its live data.
    with tempfile.TemporaryDirectory() as work:
        clean = Path(work)/'MuseShelf'
        src = Path(work)/'source.zip'
        subprocess.run(['git','archive','--format=zip','--output='+str(src),'HEAD'],cwd=ROOT,check=True)
        with zipfile.ZipFile(src) as z:
            private = {'data','inbox','runtime','desktop.port','.muse-library.json','.muse-reading','收藏夹','个人数据','我的素材','素材目录.txt','项目档案'}
            if any(n.split('/')[0].lower() in private or n.endswith(('.sqlite3','.exe','.log')) for n in z.namelist()):
                raise ValueError('Private or generated directory in Git export')
            z.extractall(clean)
        verify_fonts(clean)
        subprocess.run([sys.executable,'-B',clean/'desktop/build.py','--cache',cache],check=True)
        if visual_output:
            standalone = Path(work)/'MuseVisual'
            subprocess.run([sys.executable,'-B','-X','utf8',clean/'desktop/独立版文件.py',
                            '--prepare',standalone],check=True)
            verify_fonts(standalone)
            write_zip(standalone,visual_output)
        # The full app opens the same board in its own data root through 素材.
        write_zip(clean,output,{'start.bat',VISUAL,VISUAL+'.config'})


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path,default=Path(tempfile.gettempdir())/'MuseShelf-build-v1')
    parser.add_argument('--package',type=Path,help='Build a release ZIP from Git HEAD')
    parser.add_argument('--visual-package',type=Path,help='Also build the standalone ZIP from the same commit')
    args=parser.parse_args()
    if args.visual_package and (not args.package or args.visual_package.resolve()==args.package.resolve()):
        parser.error('--visual-package requires a distinct --package path')
    if args.package:package(args.cache.resolve(),args.package.resolve(),args.visual_package and args.visual_package.resolve())
    else:build(args.cache.resolve(),ROOT)
