"""Reader packaging, containment and Windows profile regression checks."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import runpy
import stat
import subprocess
import sys
import unittest

from book_assets import LIBRARIES, READER, RESOURCES, is_book_asset
from desktop.build import ROOT


class LocalBooks(unittest.TestCase):
    def test_reader_is_complete_and_separate(self):
        standalone = runpy.run_path(str(ROOT/'desktop/独立版文件.py'))['FILES']
        paths = [ROOT/'books'/f for f in READER] + [ROOT/'vendor/books'/f for f in LIBRARIES]
        for folder, extension in RESOURCES.items():
            sub = ROOT/'vendor/books'/folder
            files = list(sub.glob('*'+extension))
            self.assertTrue(files, folder)
            self.assertTrue(list(sub.glob('LICENSE*')), folder)
            paths.extend(files)
        self.assertTrue((ROOT/'vendor/books/NOTICES.txt').is_file())
        for path in paths:
            self.assertTrue(path.is_file(), path)
            self.assertTrue(is_book_asset(ROOT, path.resolve()), path)
            self.assertNotIn(path.relative_to(ROOT).as_posix(), standalone)

    def test_only_reader_assets_are_served(self):
        for name in ['books/notes.pdf', 'books/other.js', 'vendor/books/notes.js',
                     'vendor/books/wasm/extra.js','vendor/books/cmaps/other/file.bcmap',
                     'vendor/books/../../data/private.doc', 'data/library/file.epub']:
            self.assertFalse(is_book_asset(ROOT, (ROOT/name).resolve()), name)

    def test_embedded_pages_cannot_run_book_scripts(self):
        page = (ROOT/'books/index.html').read_text('utf8')
        for rule in ["default-src 'none'", "script-src 'self';", "frame-src blob:;",
                     "form-action 'none'", "object-src 'none'"]:
            self.assertIn(rule, page)
        engine = (ROOT/'vendor/books/foliate.js').read_text('utf8')
        self.assertNotIn('allow-scripts', engine)
        self.assertGreaterEqual(engine.count('allow-same-origin'), 2)

    def test_launchers_do_not_use_pid_file(self):
        for f in ('Shelf.cs','DesktopSession.cs','Visual.cs'):
            self.assertNotIn('window.pid', (ROOT/'desktop'/f).read_text('utf8'))
        self.assertIn('desktop/DesktopSession.cs',runpy.run_path(
            str(ROOT/'desktop/独立版文件.py'))['FILES'])

    @unittest.skipUnless(sys.platform == 'win32', 'Windows launchers')
    def test_read_only_pid_and_unusable_webview_directory(self):
        compiler = Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
        if not compiler.exists():
            self.skipTest('C# compiler not available')
        with TemporaryDirectory() as d:
            work = Path(d)
            code = work/'Profile.cs'
            code.write_text('''
using System;
using System.IO;
class Check {
    static int Main(){
        bool recovery;
        var home = Environment.GetEnvironmentVariable("MUSE_DESKTOP_HOME");
        var primary = Path.Combine(home,"MuseShelf","9981");
        var fallback = Path.Combine(home,"Recovery","MuseShelf","9982");
        var p = DesktopSession.Profile("", "MuseShelf", 9981, out recovery);
        if(recovery || p != primary) return 1;
        var q = DesktopSession.Profile("", "MuseShelf", 9982, out recovery);
        if(!recovery || q != fallback) return 2;
        try { DesktopSession.Profile("", "MuseShelf", 9983, out recovery); }
        catch(IOException ex){ return ex.Message.Contains("MUSE_DESKTOP_HOME") ? 0 : 3; }
        return 4;
    }
}
''', encoding='utf8')
            for p in ['MuseShelf/9981/window.pid','MuseShelf/9982/WebView',
                      'MuseShelf/9983/WebView','Recovery/MuseShelf/9983/WebView']:
                target=work/p
                target.parent.mkdir(parents=True)
                target.write_bytes(b'preserve')
            pid = work/'MuseShelf/9981/window.pid'
            pid.chmod(stat.S_IREAD)
            try:
                exe = work/'Check.exe'
                subprocess.run([compiler,'/nologo','/codepage:65001','/out:'+str(exe),
                                code, ROOT/'desktop/DesktopSession.cs'],check=True,cwd=d)
                subprocess.run([exe],check=True,cwd=d,env=dict(os.environ,MUSE_DESKTOP_HOME=d))
                self.assertEqual(pid.read_bytes(), b'preserve')
                self.assertEqual((work/'MuseShelf/9982/WebView').read_bytes(), b'preserve')
                self.assertEqual(list((pid.parent/'WebView').iterdir()), [])
            finally:
                pid.chmod(stat.S_IWRITE)
