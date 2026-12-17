"""Optional isolated component smoke test. Requires Playwright and Edge.
All requests are intercepted. No real app, catalogue, or user profile is opened.
"""
import base64
import json
from types import SimpleNamespace
from io import BytesIO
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
from visual_library import VisualLibrary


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
    library = VisualLibrary(temp/'personal',temp,store)
    cat = SimpleNamespace(entries={e['id']:e for e in entries}, files={}, folders={})
    board = library.directory('ref','版画')
    for name,data in assets.items():
        (board/name).write_bytes(data)
    (board/'one.md').write_text('剪影 · 海报', encoding='utf8')
    (board/'二 #.md').write_text('红色 · 海报', encoding='utf8')
    for e in entries:
        e['images']=[f for f in e['assetFiles'] if f.endswith('.png')]
    fixture = """<!doctype html><html lang="zh-CN" data-tone="dark"><meta charset="utf-8">
    <link rel="stylesheet" href="/main.css"><link rel="stylesheet" href="/gallery.css">
    <link rel="stylesheet" href="/atelier.css"><link rel="stylesheet" href="/video-cards.css"><link rel="stylesheet" href="/video-viewer.css">
    <button data-menu style="display:flex;margin-left:auto;padding:12px 32px">···</button>
    <dialog id="panel"></dialog><dialog id="photo"><div id="stage"></div></dialog>
    <main id="app" class="wrap"><section class="intro"><h1>素材 <span class="count"></span></h1></section></main>
    <script>
    const $=s=>document.querySelector(s),paths={},icon=()=>'',rows=[],readId=null;
    const setting=(k,v)=>v,Quotes={homeOption:()=>''};
    </script>
    <script src="/tools.js"></script>
    <script>
    document.addEventListener('click',e=>{
      const b=e.target.closest('[data-menu],#quick-menu button');
      if(b)handleTool(b,e);
    });
    window.OTT_DATA={entries:%s};
    window.toast=s=>window.notice=s;
    window.Projects={add:x=>window.sent=x};
    window.openRead=id=>window.article=id;
    window.drops=0;
    document.addEventListener('drop',()=>window.drops++);
    </script>
    <script src="/video-cards.js"></script><script src="/video-viewer.js"></script>
    <script src="/atelier.js"></script><script>Atelier.render()</script></html>""" % json.dumps(entries)
    def respond(route):
        u = urlsplit(route.request.url)
        if u.path == '/':
            return route.fulfill(body=fixture, content_type='text/html; charset=utf-8')
        if u.path == '/visual-media':
            return route.fulfill(json=library.handle(route.request.post_data_json,cat))
        if u.path.startswith('/visual-file/'):
            return route.fulfill(path=library.file(u.path[13:]))
        if u.path == '/visual-upload':
            body=route.request.post_data_buffer
            q=parse_qs(u.query)
            return route.fulfill(json=library.upload(BytesIO(body),len(body),q['space'][0],q['board'][0],q['name'][0]))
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
        if u.path in ('/video-cards.js','/video-cards.css','/video-viewer.js','/video-viewer.css',
                      '/atelier.js', '/tools.js', '/main.css', '/gallery.css', '/atelier.css',
                      '/fonts/SourceHanSansSC-VF.otf.woff2','/fonts/SourceHanSerifSC-VF.otf.woff2'):
            return route.fulfill(path=APP / u.path[1:])
        return route.fulfill(status=404)

    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 1240, 'height': 820})
        page.set_default_timeout(4500)
        assets['film.webm'] = video_fixture(page)
        (board/'短片.webm').write_bytes(assets['film.webm'])
        (library.directory('ai','作品')/'film.webm').write_bytes(assets['film.webm'])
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
            problems=page.evaluate("""Array.from(document.querySelectorAll('.at-card,.at-tools,.at-actions,.at-pane,.at-editor'))
                 .filter(x=>x.scrollWidth>x.clientWidth+2 || (getComputedStyle(x).visibility!=='hidden' && x.getBoundingClientRect().right>innerWidth+1))
                 .map(x=>[x.className,x.getBoundingClientRect().right,x.scrollWidth,x.clientWidth])""")
            assert not problems, problems
        count(5)
        page.locator('[data-at-field=kind]').select_option('video')
        count(1)
        assert page.locator('.at-spaces .count').inner_text()=='1 段'
        (board/'短片.webm').unlink()
        page.reload()
        count(4)
        def drawer():
            page.locator('.at-ear').hover()
            page.locator('.at-editor').wait_for()
        def manage():
            page.locator('.at-manage summary').click()
        page.wait_for_function('document.querySelectorAll(".at-loaded img").length===4')
        assert len(page.evaluate('Atelier.pictures()')) == 4
        gallery_checks(page, library, click, count)
        fits()
        shot()
        page.locator('.at-card').nth(0).hover()
        page.locator('.at-card [data-at=pick]').nth(0).click()
        page.locator('.at-card').nth(1).hover()
        page.locator('.at-card [data-at=pick]').nth(1).click()
        page.locator('.at-pair [data-at=project-selected]').click()
        assert page.evaluate('sent.length===2 && sent.every(x=>x.kind==="image" && x.url.startsWith("/visual-file/"))')
        page.evaluate('Atelier.render()')
        count(4)
        click('rows')
        assert page.locator('[data-at=rows]').get_attribute('aria-pressed') == 'true'
        page.locator('[data-at=space][data-value=ai]').click()
        count(1)
        page.locator('[data-at-field=kind]').select_option('video')
        count(1)
        click('open')
        page.wait_for_function('document.querySelector("dialog video")?.videoWidth===200')
        page.evaluate('document.querySelector("dialog video").play()')
        page.wait_for_function('document.querySelector("dialog video").currentTime>0')
        page.locator('dialog [data-at=project]').click()
        assert page.evaluate('sent.kind==="video" && sent.path==="作品/film.webm"')
        page.locator('[data-at=space][data-value=ref]').click()
        count(4)
        page.locator('[data-at-field=shape]').select_option('tall')
        count(1)
        click('reset')
        page.locator('.at-tints summary').click()
        page.locator('button[aria-label=红色]').click()
        count(2)
        click('reset')
        manage()
        page.locator('[data-value=duplicates]').click()
        count(2)
        click('reset')
        page.locator('[data-at-field=q]').fill('海报')
        count(2)
        click('open')
        drawer()
        page.locator('.at-reason textarea').fill('色彩层次')
        click('save')
        page.wait_for_selector('.at-feedback:visible')
        meta, = store.handle(dict(op='list'))['items']
        assert not meta['liked'] and meta['reason']=='色彩层次'
        page.locator('.at-dialog [data-at=like]').click()
        page.wait_for_selector('.at-dialog [data-at=like][aria-pressed=true]')
        assert store.handle(dict(op='list'))['items'][0]['liked']
        click('in')
        assert page.locator('.at-stage').get_attribute('data-zoom') == '1.5'
        click('fit')
        shot()
        if not page.locator('.at-editor').is_visible():drawer()
        click('near')
        count(3)
        page.locator('.at-card').first.hover()
        page.locator('.at-card [data-at=pick]').first.click()
        click('compare')
        assert page.locator('.at-stage').count() == 2
        page.locator('.at-stage img').first.hover()
        page.mouse.wheel(0,120)
        assert page.locator('.at-stage').count() == 2
        page.keyboard.down('Control')
        page.mouse.wheel(0,-120)
        page.keyboard.up('Control')
        page.wait_for_selector('.at-dual [data-which="0"] [data-zoom="1.5"]')
        assert page.locator('.at-dual [data-which="1"] .at-stage').get_attribute('data-zoom')=='1'
        page.keyboard.press('Escape')
        click('unpick')
        click('reset')
        page.locator('[data-value=liked]').click()
        count(1)
        click('reset')
        # Explicit article references are opt-in and do not imply likes.
        page.evaluate("()=>{Atelier.collect(location.origin+'/asset?f=sea.png','B_2')}")
        page.locator('.at-picker .primary').click()
        page.wait_for_function('window.notice?.includes("已收入")')
        click('sync')
        count(5)
        assert not store.handle(dict(op='list'))['items'][-1]['liked']
        page.locator('[data-value=inbox]').click()
        count(1)
        click('open')
        drawer()
        page.locator('dialog [data-at=article]').click()
        assert page.evaluate('article==="B_2"')
        click('reset')
        page.evaluate("""async data=>{
          let d=new DataTransfer(), bytes=Uint8Array.from(atob(data),v=>v.charCodeAt(0));
          for(let i=0;i<2;i++)d.items.add(new File([bytes],'导入'+i+'.png',{type:'image/png'}));
          document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}));
        }""", base64.b64encode(blue).decode())
        page.locator('.at-picker select').select_option('')
        page.locator('.at-picker input[name=title]').fill('春日')
        page.locator('.at-picker .primary').click()
        page.wait_for_function('document.querySelector(".at-notice")?.textContent.includes("已有 1 件")')
        count(1)
        page.wait_for_selector('.at-loaded img[src^="/visual-file/"]')
        assert page.evaluate('drops===0 && document.querySelector(".at-media img").src.includes("/visual-file/")')
        assert len(page.evaluate('Atelier.pictures()')) == 6
        click('open')
        drawer()
        click('hidden')
        count(0)
        assert len(page.evaluate('Atelier.pictures()')) == 5
        manage()
        page.locator('[data-value=hidden]').click()
        count(1)
        click('open')
        drawer()
        click('hidden')
        count(0)
        click('reset')
        count(6)
        item=store.handle(dict(op='list'))['items'][0]
        store.handle(dict(op='update',url=item['url'],version=item['version'],albums=['原有专辑']))
        click('sync')
        manage()
        page.locator('[data-at-field=album]').select_option('原有专辑')
        count(1)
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
        click('drawer')
        page.wait_for_function('document.querySelector(".at-editor").getBoundingClientRect().right<=innerWidth+1')
        fits()
        shot()
        page.keyboard.press('Escape')
        files = [f'large-{i}.png' for i in range(125)]
        for name in files:
            (board/name).write_bytes(red)
        page.evaluate('Atelier.render()')
        count(64)
        click('more')
        count(128)
        click('more')
        count(131)
        page.wait_for_timeout(160)
        assert page.locator('.at-card img').count() < 48
        page.evaluate("document.querySelector('#app').replaceChildren()")
        page.wait_for_timeout(50)
        assert not errors, errors
        browser.close()


def gallery_checks(page, library, click, count):
    find=page.locator
    key=page.keyboard.press
    def preview(name):
        if '--gallery-preview' in sys.argv:
            out=APP.parent/'output'/'v32'/'gallery'
            out.mkdir(exist_ok=True, parents=True)
            page.wait_for_timeout(250)
            page.screenshot(path=out/(name+'.png'))

    # A real portrait image with generous letterboxing and a second long image.
    folder=library.directory('ref','旅行灵感')
    (folder/'portrait.png').write_bytes(png(1200,1600,[69,132,155]))
    (folder/'portrait.md').write_text('旅行手记\n'*80,encoding='utf8')
    (folder/'strip.png').write_bytes(png(420,2400,[26,107,83]))
    for n in ('中国风','海报封面','个人作品集','大厂设计规范与参考资料 · 特别长的画板名'):
        library.directory('ref',n)
    page.reload()
    count(6)
    menu=find('[data-at=board-menu]')
    options=find('#at-board-options [role=option]')
    menu.press('Enter')
    assert options.first.get_attribute('aria-selected')=='true'
    key('End')
    assert options.last.evaluate('b=>b===document.activeElement')
    key('Home')
    key('ArrowDown')
    key('ArrowUp')
    key('Escape')
    assert menu.evaluate('b=>b===document.activeElement')
    menu.click()
    find('[role=option][data-value=旅行灵感]').click()
    count(2)
    assert menu.inner_text()=='旅行灵感'
    menu.click()
    assert options.nth(1).get_attribute('data-value')=='旅行灵感'
    preview('filter-dark')
    page.evaluate("document.documentElement.dataset.tone='light'")
    preview('filter-light')
    key('Home')
    key('Enter')
    count(6)
    menu.click()
    find('.at-search input').click()
    assert menu.get_attribute('aria-expanded')=='false'

    def show(name):
        find(f'.at-preview[aria-label="查看 {Path(name).stem}"]').click()
        page.wait_for_selector('.at-stage img[style]')
    stage=find('.at-stage')
    img=stage.locator('img')
    def zoom(z):
        page.wait_for_selector(f'.at-stage[data-zoom="{z}"]')
    def index():
        return int(find('.at-top span').inner_text().split('/')[0])
    def cursor(x,y):
        return page.evaluate('([x,y])=>getComputedStyle(document.elementFromPoint(x,y)).cursor',[x,y])
    show('portrait.png')
    b=img.bounding_box()
    x,y=b['x']+.35*b['width'],b['y']+.65*b['height']
    assert cursor(x,y)=='zoom-in' and cursor(b['x']-8,y)=='default'
    page.mouse.click(b['x']-8,y)
    page.locator('.at-dialog').wait_for(state='hidden')
    show('portrait.png')
    page.mouse.dblclick(b['x']+b['width']+8,y)
    page.locator('.at-dialog').wait_for(state='hidden')
    show('portrait.png')
    zoom(1)
    page.mouse.click(x,y)
    zoom(1.5)
    scaled=img.bounding_box()
    assert abs(scaled['x']+.35*scaled['width']-x)<2 and abs(scaled['y']+.65*scaled['height']-y)<2
    before=stage.evaluate('s=>s.scrollTop')
    page.mouse.down()
    page.mouse.move(x,y-40,steps=3)
    page.mouse.up()
    assert stage.evaluate('s=>s.scrollTop')>before+30
    zoom(1.5)
    page.keyboard.down('Control')
    assert cursor(x,y)=='zoom-out'
    page.mouse.click(x,y)
    zoom(1)
    page.mouse.click(x,y)
    zoom(0.5)
    page.keyboard.up('Control')
    assert cursor(x,y)=='zoom-in'
    page.mouse.click(x,y)
    zoom(1)
    click('original')
    assert img.bounding_box()['width']==1200
    click('fit')
    zoom(1)
    page.mouse.move(x,y)
    page.keyboard.down('Control')
    page.mouse.wheel(0,-120)
    zoom(1.5)
    # Let Edge finish its wheel sequence before reversing and releasing Ctrl.
    page.wait_for_timeout(250)
    page.mouse.wheel(0,120)
    zoom(1)
    page.wait_for_timeout(250)
    page.keyboard.up('Control')
    find('.at-ear').hover()
    find('.at-writing').wait_for()
    find('.at-editor').hover()
    preview('drawer')
    first=index()
    page.mouse.wheel(0,180)
    page.wait_for_function("document.querySelector('.at-editor').scrollTop>0")
    assert index()==first
    find('.at-reason textarea').fill('未保存的内容')
    prompts=[]
    def keep_draft(dialog):
        prompts.append(dialog.message)
        dialog.dismiss()
    page.once('dialog',keep_draft)
    page.mouse.move(x,y)
    page.mouse.wheel(0,120)
    page.wait_for_timeout(180)
    assert len(prompts)==1 and index()==first
    assert find('.at-reason textarea').input_value()=='未保存的内容'
    find('.at-reason textarea').fill('')
    key('Escape')

    show('strip.png')
    stage.hover()
    page.mouse.wheel(0,155)
    page.wait_for_function("document.querySelector('.at-long').scrollTop>0")
    first=index()
    stage.evaluate('s=>s.scrollTop=s.scrollHeight')
    page.wait_for_timeout(240)
    page.mouse.wheel(0,120)
    page.wait_for_function("i=>parseInt(document.querySelector('.at-top span').textContent)!==i",arg=first)
    assert index()==first%6+1
    key('Escape')
    show('one.png')
    first=index()
    stage.hover()
    for _ in range(9):
        page.mouse.wheel(0,12)
    page.wait_for_timeout(70)
    assert index()==first%6+1
    page.mouse.wheel(0,-120)
    page.wait_for_timeout(100)
    assert index()==first
    key('Escape')

    boards=find('[data-at=scope][data-value=boards]')
    boards.click()
    assert find('.at-board').count()==2
    assert find('.at-spaces .count').inner_text()=='2 个画板'
    find('[data-menu]').click()
    empty=find('#quick-menu [data-at-pref=showEmpty]')
    wheel=find('#quick-menu [data-at-pref=wheel]')
    assert empty.get_attribute('aria-checked')=='false'
    empty.click()
    assert find('.at-board').count()==7
    wheel.click()
    preview('preferences')
    page.reload()
    count(6)
    menu.click()
    assert options.nth(1).get_attribute('data-value')=='旅行灵感'
    key('Escape')
    show('portrait.png')
    img.hover()
    page.mouse.wheel(0,-120)
    zoom(1.5)
    key('Escape')
    boards.click()
    assert find('.at-board').count()==7
    find('[data-menu]').click()
    wheel.click()
    empty.click()
    find('[data-close-more]').click()
    assert find('.at-board').count()==2
    preview('boards')
    click('new-board')
    find('.at-picker input[name=title]').fill('新画板')
    find('.at-picker .primary').click()
    count(0)
    assert menu.inner_text()=='新画板'
    click('reset')
    count(6)
    find('.atelier input[type=file]').set_input_files(str(folder/'portrait.png'))
    assert '新画板' in find('.at-picker option').all_text_contents()
    key('Escape')
    for f in ('portrait.md','portrait.png','strip.png'):
        (folder/f).unlink()
    page.reload()
    count(4)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='atelier-ui-', ignore_cleanup_errors=True) as directory:
        for name in ('TMP', 'TEMP', 'TMPDIR'):
            os.environ[name] = directory
        tempfile.tempdir = directory
        test(Path(directory))
    print('Atelier component OK')
