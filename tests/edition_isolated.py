"""Module-only smoke tests. python -B tests/edition_isolated.py (Playwright + Edge).
Every request is intercepted. No application server, profile or user data is opened.
"""
from pathlib import Path
from urllib.parse import urlsplit
import base64

import os
import struct

from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:17857/'
PIXEL = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
MOCK = """<!doctype html><html lang="zh-CN" data-tone="dark">
<meta charset="utf-8"><link rel="stylesheet" href="main.css">
<link rel="stylesheet" href="gallery.css"><link rel="stylesheet" href="edition.css">
<main class="wrap" id="app"><section class="intro"><h1>私人出版</h1></section></main>
<script>
const rows=[{id:'R1',lib:'虚构馆藏',title:'远行日记',fullFile:'memo',raw:'条目'},
 {id:'R2',title:'应当排除',archived:true}];
function loadFull(){window.OTT_FULL={R1:'第一段。\\n\\n第二段。\\n\\n第三段。'}}
window.Atelier={async pictures(){return [{title:'纯色',url:'/pixel.png'},
 {title:'远程图片',url:'https://outside.invalid/pixel.png'}]}};
</script><script src="/edition.js"></script><script>Edition.render()</script></html>"""
FILES = {'edition.js','edition.css','main.css','gallery.css',
         'fonts/SourceHanSerifSC-VF.otf.woff2','fonts/SourceHanSansSC-VF.otf.woff2'}


def run(browser):
    context = browser.new_context(viewport={'width':1250,'height':950},
                                  accept_downloads=True)
    bad, errors = [], []

    def handle(route):
        u = route.request.url
        name = urlsplit(u).path[1:]
        if not u.startswith(BASE) or route.request.method != 'GET':
            bad.append(u)
            return route.abort()
        if name in FILES:
            return route.fulfill(path=ROOT/name)
        if name == '':
            return route.fulfill(body=MOCK,content_type='text/html')
        if name == 'quotes':
            return route.fulfill(json={'items':[{'text':'金句一。','source':'测试来源'},
                {'text':'金句二。','source':'作者乙'}]})
        if name in ('pixel.png','asset'):
            typ = 'image/png' if name=='pixel.png' else 'application/octet-stream'
            return route.fulfill(body=PIXEL,content_type=typ)
        bad.append(u)
        route.abort()

    context.route('**/*',handle)
    p=context.new_page()
    p.set_default_timeout(6500)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('dialog',lambda d:d.accept())
    p.goto(BASE)
    loc=p.locator

    def click(key):
        loc('[data-ed="'+key+'"]').first.click()

    def check_width():
        assert p.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")

    def get(key):
        with p.expect_download() as got:
            click(key)
        return got.value.path().read_bytes()

    def shot(tag):
        if os.getenv('EDITION_PROOF')=='1':
            raw=p.screenshot(type='jpeg',quality=72)
            print('SHOT',tag,base64.b64encode(raw).decode(),flush=True)

    expect(loc('#ed-studio')).to_have_count(1)
    p.evaluate("Edition.poster({text:'沿着一行小字，\\n走进一座远山。',source:'听松 · 山中手记'})")
    expect(loc('.intro h1')).to_have_text('私人出版')
    expect(loc('[data-ed=png]')).to_be_enabled()
    assert p.url.endswith('#edition')
    assert loc('.ed-poster textarea').bounding_box()['height']<190
    shot('poster')
    for layout,ratio,w,h in [('river','3:4',1440,1920),('moon','1:1',1800,1800),
                             ('leaf','16:9',2560,1440),('scroll','9:16',1440,2560)]:
        loc('[data-ed-value="'+layout+'"]').click()
        loc('[data-ed-value="'+ratio+'"]').click()
        expect(loc('[data-ed=png]')).to_be_enabled()
        data=get('png')
        assert data.startswith(b'\x89PNG') and struct.unpack('>II',data[16:24])==(w,h)
        if layout!='river':
            shot(layout)
    loc('[data-ed-field=text]').fill('\n'.join('测试' for _ in range(100)))
    expect(loc('.ed-warn').first).to_contain_text('超出')
    expect(loc('[data-ed=png]')).to_be_disabled()
    click('quotes')
    click('result')
    expect(loc('[data-ed-field=text]')).to_have_value('金句一。')
    click('pick')
    expect(loc('[data-ed=result]')).to_have_count(1)
    click('result')
    expect(loc('[data-ed=remove-bg]')).to_be_visible()
    expect(loc('[data-ed=png]')).to_be_enabled()
    p.set_viewport_size({'width':353,'height':742})
    p.evaluate("document.documentElement.dataset.tone='light'")
    check_width()
    p.evaluate('window.scrollTo(0,0)')
    p.wait_for_timeout(240)
    shot('narrow')
    print('poster OK',flush=True)

    project={'title':'测试选集','items':[
        {'kind':'article','articleId':'R1'},
        {'kind':'talk','title':'发言','text':'<script>bad()</script>\n\n测试 [文档](https://outside.invalid/secret)\nC:\\Users\\Hidden\\x.png'},
        {'kind':'image','path':'private-path','title':'本地图片'},
        {'kind':'docs','title':'记录','text':'示例资料'},
        {'kind':'video','title':'录影','text':'画面说明','url':'https://outside.invalid/play'}]}
    p.evaluate("arg=>Edition.book(arg)",project)
    expect(loc('.ed-entry')).to_have_count(5)
    expect(loc('.ed-sheet textarea')).to_have_value('第一段。\n\n第二段。\n\n第三段。')
    check_width()
    loc('[data-ed-field=author]').fill('编者甲')
    loc('[data-ed-field=intro]').fill('序言正文')
    click('cut')
    loc('.ed-results input').nth(1).check()
    click('excerpt')
    expect(loc('.ed-sheet textarea')).to_have_value('第二段。')
    click('catalog')
    expect(loc('[data-ed=result]')).to_have_count(1)
    click('result')
    click('full')
    expect(loc('.ed-entry')).to_have_count(6)
    click('delete')
    click('quotes')
    loc('.ed-results input').first.check()
    loc('.ed-results input').last.check()
    click('add-quotes')
    expect(loc('.ed-entry')).to_have_count(7)
    loc('[data-ed=up]').last.click()
    expect(loc('.ed-sheet textarea')).to_have_value('金句二。')
    click('write')
    loc('.ed-sheet [data-ed-field=title]').fill('新章')
    loc('.ed-sheet textarea').fill('![图](https://outside.invalid/tracker)')
    loc('input[type=file]').set_input_files({'name':'local-private.png','mimeType':'image/png','buffer':PIXEL})
    expect(loc('.ed-entry')).to_have_count(9)
    expect(loc('.ed-save')).to_have_text('草稿已存本机')
    p.reload()
    expect(loc('.ed-entry')).to_have_count(9)
    expect(loc('[data-ed-field=author]')).to_have_value('编者甲')
    p.evaluate("Edition.render()")
    expect(loc('#ed-studio')).to_have_count(1)
    p.set_viewport_size({'width':1250,'height':920})
    shot('book')
    click('preview')
    expect(loc('iframe')).to_be_visible()
    proof=p.frame_locator('iframe')
    expect(proof.locator('article')).to_have_count(10)
    proof.locator('header a').click()
    expect(proof.locator('#contents')).to_be_in_viewport()
    proof.locator('nav a').nth(4).click()
    expect(proof.locator('#chapter-4')).to_be_in_viewport()
    assert p.url.endswith('#edition')
    click('close')
    html=get('html').decode()
    markdown=get('md').decode()
    for data in [html,markdown]:
        assert '第一段' not in data and '第二段' in data and '编者甲' in data
        assert '序言正文' in data and '测试来源' in data and '画面说明' in data
        assert 'private-path' not in data and 'local-private' not in data and 'Hidden' not in data
        assert 'outside.invalid' not in data and '<script>' not in data
        assert data.count('data:image/')==2
    loc('[data-ed-field=sources]').uncheck()
    assert '测试来源' not in get('md').decode()
    q=context.new_page()
    q.set_content(html)
    assert q.locator('script').count()==0 and q.locator('article').count()==10
    assert q.locator('img').evaluate_all('imgs=>imgs.every(i=>i.naturalWidth===1)')
    assert q.locator('nav a').count()==10
    assert q.pdf(prefer_css_page_size=True).startswith(b'%PDF')
    print('book + offline export OK',flush=True)
    p.evaluate("Edition.book({title:'另一本',items:[{kind:'image',url:'https://outside.invalid/a.jpg'}]})")
    click('append')
    expect(loc('.ed-entry')).to_have_count(10)
    click('html')
    expect(loc('.ed-message')).to_contain_text('缺少图片')
    click('poster')
    expect(loc('[data-ed=remove-bg]')).to_be_visible()
    assert not errors,errors
    assert not bad,bad
    context.close()
    print('drafts + privacy OK',flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge')
        try:
            run(browser)
        finally:
            browser.close()
