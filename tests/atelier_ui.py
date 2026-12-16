"""Optional isolated component smoke test. Requires Playwright and Edge.
All requests are intercepted. No real app, catalogue, or user profile is opened.
"""
import base64
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit
import zlib

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
from atelier import AtelierStore


def png(w, h, rgb):
    def chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    return (b'\x89PNG\r\n\x1a\n' +
            chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress((b'\0' + bytes(rgb)*w)*h)) + chunk(b'IEND', b''))


def video_fixture(page):
    """Mux a solid WebP keyframe into WebM without any external encoder."""
    def element(tag, body):
        return bytes.fromhex(tag) + (0x10000000 + len(body)).to_bytes(4, 'big') + body
    def number(tag,n):
        return element(tag,n.to_bytes(max(1,(n.bit_length()+7)//8),'big'))
    data = page.evaluate("""()=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d');
      c.width=200;c.height=128;
      ctx.fillStyle='#145947';ctx.fillRect(0,0,200,128);
      ctx.fillStyle='#f1d9a2';ctx.fillRect(56,32,22,22);
      return c.toDataURL('image/webp',0.8).split(',')[1];
    }""")
    webp=base64.b64decode(data)
    pos=webp.index(b'VP8 ')+4
    key=webp[pos+4:pos+4+int.from_bytes(webp[pos:pos+4],'little')]
    header=element('1a45dfa3',number('4286',1)+number('42f7',1)+number('42f2',4)+number('42f3',8)
                   +element('4282',b'webm')+number('4287',2)+number('4285',2))
    info=element('1549a966',number('2ad7b1',1000000)+element('4489',struct.pack('>d',1000.0))
                 +element('4d80',b'atelier')+element('5741',b'atelier'))
    track=element('ae',number('d7',1)+number('73c5',1)+number('83',1)+element('86',b'V_VP8')
                  +element('e0',number('b0',200)+number('ba',128)))
    blocks=b''.join(element('a3',struct.pack('>BhB',0x81,t,0x80)+key) for t in range(0,1000,125))
    return header+element('18538067',info+element('1654ae6b',track)+element('1f43b675',number('e7',0)+blocks))


def test(temp):
    from playwright.sync_api import sync_playwright
    store = AtelierStore(temp / 'personal')
    red = png(260, 160, [206, 36, 30])
    blue = png(160, 260, [45, 74, 151])
    assets = {'one.png': red, '二 #.png': red, 'sea.png': blue, 'white.png': png(140, 140, [239, 234, 228])}
    entries = [dict(id='A_1', title='朱红 · 剪影', labels=['海报'], assetFiles=['one.png', '二 #.png', 'a.txt']),
               dict(id='B_2', title='远海与风', assetFiles=['sea.png', 'white.png', 'film.webm']),
               dict(id='A_3', title='旧素材', archived=True, assetFiles=['skip.png'])]
    fixture = """<!doctype html><html lang="zh-CN" data-tone="dark"><meta charset="utf-8">
    <link rel="stylesheet" href="/main.css"><link rel="stylesheet" href="/gallery.css">
    <link rel="stylesheet" href="/atelier.css">
    <main id="app" class="wrap"><section class="intro"><h1>素材 <span class="count"></span></h1></section></main>
    <script>
    window.OTT_DATA={entries:%s};
    window.Projects={add:x=>window.sent=x};
    window.openRead=id=>window.article=id;
    window.drops=0;
    document.addEventListener('drop',()=>window.drops++);
    </script>
    <script src="/atelier.js"></script><script>Atelier.render()</script></html>""" % json.dumps(entries)
    def respond(route):
        u = urlsplit(route.request.url)
        if u.path == '/':
            return route.fulfill(body=fixture, content_type='text/html; charset=utf-8')
        if u.path == '/atelier':
            try:
                return route.fulfill(json=store.handle(route.request.post_data_json))
            except ValueError as e:
                return route.fulfill(status=400, json={'error': str(e)})
        if u.path.startswith('/atelier/'):
            return route.fulfill(path=store.file(u.path[9:]))
        if u.path == '/asset':
            name = parse_qs(u.query)['f'][0]
            if name in assets:
                if name.endswith('.webm'):
                    raw = assets[name]
                    start = int(route.request.headers.get('range','bytes=0-')[6:].split('-')[0])
                    return route.fulfill(body=raw[start:], status=206, content_type='video/webm',
                                         headers={'Accept-Ranges': 'bytes', 'Content-Range': f'bytes {start}-{len(raw)-1}/{len(raw)}'})
                return route.fulfill(body=assets[name], content_type='image/png')
        if u.path in ('/atelier.js', '/main.css', '/gallery.css', '/atelier.css'):
            return route.fulfill(path=APP / u.path[1:])
        return route.fulfill(status=404)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1240, 'height': 820})
        page.set_default_timeout(4500)
        assets['film.webm'] = video_fixture(page)
        page.route('**/*', respond)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:18991/#media')
        def click(at):
            page.locator(f'[data-at="{at}"]:visible').first.click()
        def count(n):
            page.wait_for_function('n=>document.querySelectorAll(".at-card").length===n', arg=n)
        def shot():
            if '--preview' in sys.argv:
                page.wait_for_timeout(300)
                print('preview '+base64.b64encode(page.screenshot(type='jpeg', quality=65)).decode())
        def fits():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert page.evaluate("""Array.from(document.querySelectorAll('.at-card,.at-tools,.at-actions,.at-pane,.at-editor'))
                 .every(x=>x.getBoundingClientRect().right<=innerWidth+1 && x.scrollWidth<=x.clientWidth+2)""")
        count(5)
        page.wait_for_function('document.querySelectorAll(".at-loaded img").length===4')
        assert len(page.evaluate('Atelier.pictures()')) == 4
        fits()
        shot()
        page.locator('.at-card [data-at=pick]').nth(0).click()
        page.locator('.at-card [data-at=pick]').nth(1).click()
        page.locator('.at-pair [data-at=project-selected]').click()
        assert page.evaluate('sent.length===2 && sent.every(x=>x.kind==="image" && x.url.startsWith("/asset?f="))')
        page.evaluate('Atelier.render()')
        count(5)
        click('rows')
        assert page.locator('[data-at=rows]').get_attribute('aria-pressed') == 'true'
        page.locator('[data-at-field=kind]').select_option('video')
        count(1)
        click('open')
        page.wait_for_function('document.querySelector("dialog video")?.videoWidth===200')
        page.evaluate('document.querySelector("dialog video").play()')
        page.wait_for_function('document.querySelector("dialog video").currentTime>0')
        page.locator('dialog [data-at=project]').click()
        assert page.evaluate('sent.kind==="video" && sent.path==="film.webm"')
        click('reset')
        page.locator('[data-at-field=shape]').select_option('tall')
        count(1)
        click('reset')
        page.locator('button[aria-label=红色]').click()
        count(2)
        click('reset')
        page.locator('[data-value=duplicates]').click()
        count(2)
        click('reset')
        page.locator('[data-at-field=q]').fill('海报')
        count(2)
        click('open')
        page.locator('.at-reason textarea').fill('色彩层次')
        page.locator('.at-new input').fill('图册 <春>')
        click('save')
        page.wait_for_selector('.at-feedback:visible')
        assert store.handle(dict(op='list'))['items'][0]['liked']
        click('in')
        assert page.locator('.at-stage').get_attribute('data-zoom') == '1.5'
        click('fit')
        shot()
        click('near')
        count(4)
        page.locator('.at-card [data-at=pick]').first.click()
        click('compare')
        assert page.locator('.at-stage').count() == 2
        page.keyboard.press('Escape')
        click('unpick')
        click('reset')
        page.locator('[data-at-field=album]').select_option('图册 <春>')
        count(1)
        click('open')
        page.locator('dialog [data-at=article]').click()
        assert page.evaluate('article==="A_1"')
        click('reset')
        result = page.evaluate("Atelier.collect(location.origin+'/asset?f=sea.png','B_2')")
        assert result['liked'] and result['articleId'] == 'B_2'
        page.evaluate("""async data=>{
          let d=new DataTransfer(), bytes=Uint8Array.from(atob(data),v=>v.charCodeAt(0));
          for(let i=0;i<2;i++)d.items.add(new File([bytes],'导入'+i+'.png',{type:'image/png'}));
          document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}));
        }""", base64.b64encode(blue).decode())
        count(1)
        page.wait_for_selector('.at-loaded img[src^="/atelier/"]')
        assert page.evaluate('drops===0 && document.querySelector(".at-media img").src.includes("/atelier/")')
        assert len(page.evaluate('Atelier.pictures()')) == 5
        click('open')
        click('hidden')
        count(0)
        assert len(page.evaluate('Atelier.pictures()')) == 4
        page.locator('[data-value=hidden]').click()
        count(1)
        click('open')
        click('hidden')
        click('reset')
        page.evaluate("document.documentElement.dataset.tone='light'; Atelier.render()")
        count(6)
        for width in (320, 390, 600, 768, 1080):
            page.set_viewport_size(dict(width=width, height=810))
            page.wait_for_timeout(90)
            fits()
        page.set_viewport_size(dict(width=390, height=810))
        page.wait_for_timeout(100)
        shot()
        click('open')
        fits()
        shot()
        page.keyboard.press('Escape')
        files = [f'large-{i}.png' for i in range(125)]
        assets.update({name: red for name in files})
        page.evaluate("""files=>{
          OTT_DATA.entries=[{title:'分页样本',id:'M_5',assetFiles:files}];
          return Atelier.render();
        }""", files)
        count(48)
        click('more')
        count(96)
        click('more')
        count(128)
        page.wait_for_timeout(160)
        assert page.locator('.at-card img').count() < 48
        page.evaluate("document.querySelector('#app').replaceChildren()")
        page.wait_for_timeout(50)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='atelier-ui-', ignore_cleanup_errors=True) as directory:
        for name in ('TMP', 'TEMP', 'TMPDIR'):
            os.environ[name] = directory
        tempfile.tempdir = directory
        test(Path(directory))
    print('Atelier component OK')
