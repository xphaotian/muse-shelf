"""Build a portable x64 desktop distribution from a clean source tree on Windows."""
import argparse
from hashlib import sha256
from pathlib import Path
import os
import sys
import subprocess
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SDK = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg'
PY = 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-embed-amd64.zip'
EXE = '灵感收藏馆.exe'


def fetch(cache, name, url, expected):
    path = cache / name
    if not path.exists():
        cache.mkdir(exist_ok=True, parents=True)
        urllib.request.urlretrieve(url, path)
    if sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError('Download checksum mismatch: ' + str(path))
    return zipfile.ZipFile(path)


def build(cache, dest):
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
    subprocess.run([compiler, '/nologo', '/codepage:65001', '/target:winexe','/optimize+', '/platform:x64',
                    '/out:'+str(dest/EXE), '/win32icon:flame.ico','/r:System.Web.Extensions.dll',
                    *['/r:'+str(runtime/lib) for lib in libs], 'Shelf.cs'],cwd=ROOT/'desktop',check=True)


def package(cache, output):
    # Export the tracked commit, not a user's working tree or its live data.
    with tempfile.TemporaryDirectory() as work:
        clean = Path(work)/'MuseShelf'
        src = Path(work)/'source.zip'
        subprocess.run(['git','archive','--format=zip','--output='+str(src),'HEAD'],cwd=ROOT,check=True)
        with zipfile.ZipFile(src) as z:
            if any(n.split('/')[0].lower() in {'data','inbox','runtime','desktop.port'} for n in z.namelist()):
                raise ValueError('Private or generated directory in Git export')
            z.extractall(clean)
        subprocess.run([sys.executable,'-B',clean/'desktop/build.py','--cache',cache],check=True)
        output.parent.mkdir(parents=True,exist_ok=True)
        with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED) as z:
            for f in sorted(clean.rglob('*')):
                if f.is_file() and f != clean/'start.bat':
                    z.write(f,f.relative_to(work))
    print(output,sha256(output.read_bytes()).hexdigest())


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path,default=Path(tempfile.gettempdir())/'MuseShelf-build-v1')
    parser.add_argument('--package',type=Path,help='Build a release ZIP from Git HEAD')
    args=parser.parse_args()
    if args.package:package(args.cache.resolve(),args.package.resolve())
    else:build(args.cache.resolve(),ROOT)
