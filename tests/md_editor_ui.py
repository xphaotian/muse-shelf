"""Edge + both real HTTP adapters, only in a fresh temporary workspace."""
from pathlib import Path
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
PRIVATE = (APP / 'shelf_files.py').exists()
KEY = 'WX_016' if PRIVATE else 'IDEA_001'


def put(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((text if isinstance(text, str) else json.dumps(text, ensure_ascii=False)).encode())


def setup(root, port):
    # Copy only the program and public samples. No checkout data or profiles.
    app = root / 'app'
    app.mkdir()
    for f in APP.iterdir():
        if f.is_file() and f.suffix in ('.py', '.js', '.css', '.html', '.svg'):
            shutil.copyfile(f, app/f.name)
    for name in ('vendor', 'art', 'fonts') + (() if PRIVATE else ('examples',)):
        shutil.copytree(APP/name, app/name)
    put(app/'维护/萃取模板.txt', '测试模板')
    kb, config, state = root/'kb', root/'config', root/'state'
    env = dict(os.environ, MUSE_PORT=str(port), MUSE_KB=str(kb), MUSE_STATE=str(state),
               MUSE_CONFIG=str(config), MUSE_EXPORT=str(root/'export'), MUSE_SHELF_PORT=str(port),
               MUSE_SHELF_DATA=str(root/'data'), MUSE_SHELF_WETYPE=str(root/'voice'))
    if not PRIVATE:
        return env, root/'data/library/认知/IDEA_001.md'
    base = kb/'_工作台'
    entry, folder = kb/'练习/原文.md', kb/'练习/assets'/KEY
    full = folder/'全本.md'
    put(entry, '# 条目标题\r\n\r\n完整条目\r\n')
    put(full, '# 全本标题\n\n真实全本内容\n')
    note = folder/'蒸馏/蒸馏.md'
    put(note, '# 蒸馏标题\n\n练习内容\n\n<!-- distilled:'+KEY+' -->\n')
    put(folder/'蒸馏/认知.json', dict(id=KEY, schema='muse.note/1', name='示例',
        mdHash=hashlib.sha256(note.read_bytes()).hexdigest(),
        sourceHash=hashlib.sha256(full.read_bytes().strip()).hexdigest()))
    item = dict(id=KEY, title='条目标题', lib='微信', date='2026-12-01', topic='练习',
                file=entry.as_posix(), fullFile=full.as_posix(), assetDir=folder.as_posix(),
                tags=['#学习'], assetFiles=[], summary='摘要', raw='', digest='', transcript='', expDir='')
    put(base/'data.js', 'window.OTT_DATA='+json.dumps(dict(entries=[item])))
    put(base/'recap.js', 'window.FRAMES={}')
    put(base/'full.js', 'window.OTT_FULL='+json.dumps({KEY:'过期缓存'}))
    put(config/'标签.json', {'显示':['学习'],'别名':{},'补充':{},'移除':{},'最低篇数':1})
    put(config/'专题.json', [])
    return env, entry


def inspect(ctx, url, root, entry):
    errors = []
    def page():
        t = ctx.new_page()
        t.on('pageerror', lambda e: (errors.append(str(e)), print('JS error:', e)))
        t.on('dialog', lambda d: d.accept())
        t.set_default_timeout(7000)
        t.goto(url+'#read/'+KEY)
        t.wait_for_selector('.read-side > .type + .mde-brush:visible')
        return t
    brush = '.read-side .mde-brush'
    source = '#md-editor .mde-body'
    done = '#md-editor [data-action=close]'
    folder = entry.parent/'assets'/KEY
    note = folder/'蒸馏/蒸馏.md'
    original = note.read_bytes()
    t = page()
    click, ev, loc, wait = t.click, t.evaluate, t.locator, t.wait_for_function
    def action(name):
        click('#md-editor [data-action='+name+']')
    def select(text):
        """Drive an actual DOM selection across styled text and paragraph boundaries."""
        loc(source).evaluate("""(el,s)=>{
          el.focus();
          const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
          const nodes=[];let body='';
          while(walk.nextNode()){
            const n=walk.currentNode;
            nodes.push([n,body.length]);body+=n.data;
          }
          const needle=s.replaceAll('\\n',''),start=body.indexOf(needle),stop=start+needle.length;
          if(start<0) throw new Error(s+' missing in '+body);
          let [a,from]=nodes.find(([node,i])=>i+node.length>start);
          let [b,to]=nodes.find(([node,i])=>i+node.length>=stop);
          getSelection().setBaseAndExtent(a,start-from,b,stop-to);
        }""",text)
        t.wait_for_timeout(55)
    def replace_with(lines, tab=t):
        tab.locator(source).focus()
        tab.keyboard.press('Control+a')
        for i,line in enumerate(lines.split('\n')):
            if i: tab.keyboard.press('Enter')
            tab.keyboard.insert_text(line)
    def pick(kind, label):
        action(kind)
        loc('.mde-options').get_by_role('button',name=label,exact=True).click()
    def saved():
        wait('document.querySelector(".mde-state").textContent.includes("已自动保存")')
    def closed():
        loc('#md-editor').wait_for(state='detached')
    def shot(name):
        if os.getenv('MUSE_MD_SHOTS'):
            t.screenshot(path=Path(os.environ['MUSE_MD_SHOTS'])/(APP.name+name+'.png'))
    try:
        assert ev('current') == 'note'
        assert not ev('document.querySelector(".read-side .mde-brush").hidden')
        click(brush)
        area = loc(source)
        assert '<!-- distilled:' not in area.inner_text()
        assert loc('#md-editor textarea,#md-editor [data-view],.mde-preview').count()==0
        assert area.locator('h1').inner_text()=='蒸馏标题'
        click(done);closed()
        assert note.read_bytes()==original
        click(brush)
        area.focus()
        t.keyboard.press('Control+End');t.keyboard.press('Enter')
        t.keyboard.insert_text('铅笔自动保存')
        saved()
        assert '铅笔自动保存' in note.read_text(encoding='utf8')
        assert json.loads((note.parent/'认知.json').read_bytes())['mdHash'] == hashlib.sha256(note.read_bytes()).hexdigest()
        action('history')
        click('.mde-options button:text("回滚")')
        wait('!document.querySelector(".mde-body").textContent.includes("铅笔自动保存")')
        assert note.read_bytes()==original
        click(done); closed()
        print('PASS untouched file, note marker, autosave, metadata hash and rollback')
        click('[data-version=raw]')
        click(brush)
        assert area.locator('h1').inner_text()=='条目标题'
        select('整条')
        action('bold')
        action('color');loc('.mde-swatch').nth(2).click()
        action('highlight');loc('.mde-swatch').nth(4).click()
        click(done);closed()
        assert loc('.article-text').inner_text().strip()=='完整条目'
        click(brush)
        assert area.locator('span[data-ink] span[data-ink] strong').inner_text()=='整条'
        assert area.locator('p').inner_text()=='完整条目'
        replace_with('可编辑标题\n轻舟已过万重山\n春山秋水\n独特关键词\n示例文字\n步骤甲\n步骤乙')
        select('可编辑标题');pick('heading','一级标题')
        assert area.locator('h1').inner_text()=='可编辑标题'
        select('轻舟');action('bold')
        assert area.locator('strong').inner_text()=='轻舟'
        t.keyboard.press('Control+z'); assert not area.locator('strong').count()
        t.keyboard.press('Control+y'); assert area.locator('strong').inner_text()=='轻舟'
        select('万重山');pick('size','24 px')
        select('春山')
        rect=area.bounding_box()
        action('color')
        assert loc('.mde-options').bounding_box()['width']<245
        assert area.bounding_box()==rect
        t.wait_for_timeout(190)
        shot('-palette')
        loc('.mde-swatch').first.click()
        assert ev('getSelection().toString()')=='春山'
        for i in [4,1,2]:
            action('color');loc('.mde-swatch').nth(i).click()
        assert area.locator('span[data-ink^="color:"]').count()==1
        assert area.locator('span[data-ink^="color:"]').get_attribute('data-ink')=='color:#3da081'
        assert area.locator('span span').count()==0
        pick('color','清除颜色')
        assert area.locator('span[data-ink^="color:"]').count()==0
        action('color');loc('.mde-swatch').first.click()
        select('秋水');action('highlight');loc('.mde-swatch').first.click()
        action('highlight');loc('.mde-swatch').nth(1).click()
        pick('highlight','清除高亮')
        assert not area.locator('span[data-ink^="background-color:"]').count()
        action('highlight');loc('.mde-swatch').first.click()
        select('示例文字');action('link')
        t.fill('.mde-options input', 'https://example.org/')
        saved()
        assert loc('.mde-options input').is_visible()
        t.keyboard.press('Enter')
        assert area.locator('a').get_attribute('href')=='https://example.org/'
        select('步骤甲\n步骤乙');action('number')
        select('独特关键词');action('columns')
        wait('document.querySelector(".mde-body [data-archive-columns]")?.children.length===2')
        assert area.locator('span[data-ink]').count() == 3
        assert area.locator('ol li').count() == 2 and area.locator('a').count() == 1
        assert area.locator('a').inner_text() == '示例文字'
        shot('-edit')
        click(done);closed()
        written=entry.read_text(encoding='utf8')
        assert '**轻舟**' in written and '[示例文字](https://example.org/)' in written,written
        assert written.count('<span style=')==3 and 'color:#3da081' not in written
        assert written.count('data-archive-columns')==1
        print('PASS single-column rich text, compact palettes, selection, repeat/clear, delayed link')
        assert '独特关键词' in entry.read_text(encoding='utf8')
        assert loc('.article-text a').first.inner_text() == '示例文字'
        assert loc('.article-text span[style]').count() == 3
        assert loc('.article-text [data-archive-columns] > div').count() == 2
        if not PRIVATE: assert loc('.sheet > h1').inner_text() == '可编辑标题'
        assert ev('records.get(readId).index.includes("独特关键词")')
        assert ev('api("find",{op:"search",scope:"catalog",q:"独特关键词"}).then(x=>x.items.some(i=>i.id===readId))')
        t.reload(); t.wait_for_selector('.read-side .mde-brush')
        ev('changeMode("raw")'); t.wait_for_selector('.article-text [data-archive-columns]')
        shot('-read')
        print('PASS toolbar, keyboard undo/redo, preview, reader after reload, search')
        click(brush)
        area.wait_for(state='visible')
        assert area.locator('[data-archive-columns]>div').count()==2
        assert area.locator('span[data-ink]').count()==3
        select('春山');action('italic')
        select('秋水');action('strike')
        select('轻舟');action('quote')
        select('万重山');action('code')
        assert area.locator('blockquote code').inner_text()=='万重山'
        assert area.locator('em').count() and area.locator('s').count()
        select('步骤甲');action('task')
        assert area.locator('[data-task]').count()==2
        area.locator('input[type=checkbox]').first.click()
        assert area.locator('[data-task=true]').count()==1
        select('示例文字');action('table')
        assert area.locator('table tr').count()==2
        t.keyboard.insert_text('城市')
        assert area.locator('th').first.inner_text()=='城市'
        for _ in range(4):t.keyboard.press('Tab')
        assert area.locator('table tr').count()==3
        select('右栏内容');action('fence')
        select('可编辑标题');action('rule')
        assert area.locator('hr').count()==1
        click(done);closed()
        written=entry.read_text(encoding='utf8')
        assert '- [x] 步骤甲' in written and '```' in written and '| 城市 |' in written,written
        click(brush)
        area.wait_for(state='visible')
        assert area.locator('table tr').count()==3,area.inner_html()
        assert area.locator('blockquote code').inner_text()=='万重山'
        assert area.locator('pre').inner_text()=='右栏内容'
        assert area.locator('input[type=checkbox]').first.is_checked()
        click(done);closed()
        print('PASS reopen formatted content, quote, task, table, code, columns, dividers')
        other = page()
        other.evaluate('changeMode("raw")')
        click(brush); other.click(brush)
        replace_with('新版\n窗口一最新内容')
        click(done); closed()
        replace_with('草稿\n另一窗口写入',other)
        other.click('#md-editor [data-action=save]')
        other.wait_for_selector('.mde-alert button:text("对比磁盘版")')
        assert '窗口一最新内容' in entry.read_text(encoding='utf8')
        other.click('.mde-alert button:text("对比磁盘版")')
        other.wait_for_selector('.mde-plain:has-text("窗口一最新内容")')
        other.click('.mde-alert button:text("采用磁盘版")')
        other.click(done); other.close()
        click(brush)
        t.route('**/md-editor',lambda route:route.abort())
        replace_with('有草稿\n仅本机恢复')
        action('save')
        click('.mde-alert button:text("保留草稿并关闭")'); closed()
        t.unroute('**/md-editor')
        t.reload(); t.wait_for_selector(brush); ev('changeMode("raw")')
        click(brush); click('.mde-alert button:text("恢复草稿")')
        assert '仅本机恢复' in area.inner_text()
        assert '仅本机恢复' not in entry.read_text(encoding='utf8')
        click('.mde-alert button:text("确认保存")')
        saved(); click(done); closed()
        print('PASS two-window conflict, disk comparison, offline draft, restore')
        # Delay a real response and continue editing while it is in flight.
        click(brush)
        ev("""() => {
          const real=window.fetch;
          window.fetch=async (...args)=>{
            const response=await real(...args);
            if(args[0]==='/md-editor' && JSON.parse(args[1].body).op==='save' && !window.releaseSave) {
              await new Promise(resolve=>window.releaseSave=resolve);
            }
            return response;
          };
        }""")
        area.evaluate("""a => {
            a.dispatchEvent(new CompositionEvent('compositionstart'));
            a.querySelector('p').firstChild.appendData('拼音输入中');
            a.dispatchEvent(new InputEvent('input',{isComposing:true}));
        }""")
        t.wait_for_timeout(1100)
        assert not ev('!!window.releaseSave')
        area.evaluate("a=>a.dispatchEvent(new CompositionEvent('compositionend',{data:'拼音输入中'}))")
        replace_with('排队\n保存中第一版')
        action('save')
        wait('!!window.releaseSave')
        replace_with('排队\n仅本机恢复 · 保存中第二版')
        ev('releaseSave()')
        saved(); click(done); closed()
        assert '保存中第二版' in entry.read_text(encoding='utf8')
        print('PASS serial autosave with in-flight changes')
        if PRIVATE:
            ev('changeMode("full")'); wait('modes.full.includes("真实全本内容")')
            click(brush)
            replace_with('完整全本\n最新全本内容')
            click(done); closed()
            assert '最新全本内容' in (folder/'全本.md').read_text(encoding='utf8')
            assert '仅本机恢复' in entry.read_text(encoding='utf8')
            t.reload(); wait('modes.full?.includes("最新全本内容")')
            tmp = root/'临时/自选.markdown'
            put(tmp, '\ufeff---\r\ntags: [灵感]\r\n---\r\n\r\n临时想法\r\n')
            ev('p=>Muse.open(p)',str(tmp)); wait('records.get(readId)?.temp')
            ev('changeMode("literal")')
            click(brush); select('临时想法'); action('color'); loc('.mde-swatch').first.click()
            click(done); closed()
            ev('changeMode("raw")')
            t.wait_for_selector('.article-text span[style*="color"]')
            assert tmp.read_bytes().startswith(b'\xef\xbb\xbf---\r\n')
            assert 'color:#' in tmp.read_text(encoding='utf8')
            assert ev('!rows.some(r=>r.id===readId)')
            print('PASS full vs entry, stale cache after reload, temporary shelf, BOM + CRLF')
            # Use a long note with formatting from previous editor versions.
            longfile=root/'临时/版式核对.md'
            old='<span style="color:#c58c2d"><span style="color:#549adf">一次换色</span></span>'
            untouched=(
                '## 保留的样式\n\n'
                '原文的   间距    \n下一行有 _斜体_ 和 __加粗__。\n\n'
                '![灯影](<image/old pic.png> "图名")\n\n'
                '![远程图](https://example.org/p.png)\n\n'
                '[引用链接][example]\n\n[example]: https://example.org/test\n\n'
                '| 项目 | 结果 |\n| :--- | ---: |\n| 甲 | 乙 |\n\n'
                '<!-- keep-this-comment -->\n\n'
                '<aside>自定义区块，原样保留</aside>\n\n'
                '$$x_1+x_2$$\n\n'
                '```js\nlet x = "<tag>";\n```\n\n'
                '- [x] 已经完成\n- [ ] 继续阅读\n\n'
                + ('**光线**与色彩，保持留白。这是一次长文编辑测试。\n\n'*550))
            body='\ufeff---\ntags: [灵感]\n---\n\n<!-- local -->\n\n'+old+'\n\n'+untouched+'最后一段。\n'
            (longfile.parent/'image').mkdir()
            shutil.copyfile(APP/'art/flame.png',longfile.parent/'image/old pic.png')
            put(longfile,body.replace('\n','\r\n'))
            ev('p=>Muse.open(p)',str(longfile))
            wait('records.get(readId)?.title.includes("版式核对")')
            ev('changeMode("raw")')
            click(brush);area.wait_for()
            assert area.locator('img[src^="http"]').count()==0
            assert area.locator('img[src^="/asset"]').count()==1
            assert area.locator('[data-ink^="color:"]').count()==1
            select('一次换色');action('color');loc('.mde-swatch').nth(2).click()
            select('最后一段。'); t.keyboard.insert_text('只改末段。')
            saved();click(done);closed()
            expected=body.replace(old,'<span style="color:#3da081">一次换色</span>').replace('最后一段。','只改末段。')
            assert longfile.read_bytes()==expected.replace('\n','\r\n').encode('utf-8')
            print('PASS long mixed Markdown, YAML, old nested spans, images, comments, whitespace, fences, math and tables')
        else:
            # Stand in for the native chooser with a real, isolated Edge file
            # handle. Reads, writes, IDB snapshots and web locks are real.
            ev("""async () => {
              const root=await navigator.storage.getDirectory();
              const file=await root.getFileHandle('临时文件.md',{create:true});
              const stream=await file.createWritable();
              await stream.write('# 临时文件\\r\\n\\r\\n初始内容');await stream.close();
              window.testFile=file;
              window.showOpenFilePicker=async()=>[file];
            }""")
            ev('info()')
            click('.mde-open-file')
            assert '初始内容' in area.inner_text()
            replace_with('临时文件\n更新内容')
            click(done); closed()
            assert '更新内容' in ev('testFile.getFile().then(f=>f.text())')
            ev('info()')
            click('.mde-open-file')
            action('history')
            click('.mde-options button:text("回滚")')
            wait('document.querySelector(".mde-body").textContent.includes("初始内容")')
            click(done); closed()
            assert ev('testFile.getFile().then(f=>f.text())') == '# 临时文件\r\n\r\n初始内容'
            assert '保存中第二版' in entry.read_text(encoding='utf8')
            print('PASS isolated picker file, CRLF save, reopen, IndexedDB rollback')
        t.set_viewport_size(dict(width=390,height=840))
        ev('setTone("light")')
        click('.utilities .mde-brush')
        loc('#md-editor[open] .mde-body').wait_for(state='visible')
        shot('-mobile')
        assert ev('document.querySelector("#md-editor").scrollWidth<=innerWidth')
        action('highlight');t.wait_for_timeout(180)
        box=loc('.mde-options').bounding_box()
        assert 0<=box['x'] and box['x']+box['width']<=390
        t.keyboard.press('Escape')
        assert loc('#md-editor').is_visible() and not loc('.mde-options').is_visible()
        t.keyboard.press('Escape'); closed()
        assert not errors,errors
        print('PASS compact light theme, close, no uncaught browser errors')
    except Exception:
        print(loc('body').inner_text()[-650:])
        print(loc('#toast').text_content())
        if loc(source).count():
            print(loc(source).first.inner_html(timeout=900)[:1300])
        shot('-failed')
        raise


def run():
    with tempfile.TemporaryDirectory(prefix='muse-md-editor-') as tmp:
        root = Path(tmp).resolve()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        url = f'http://127.0.0.1:{port}/'
        env, entry = setup(root, port)
        assert entry.is_relative_to(root)
        server = subprocess.Popen([sys.executable,'-B','-X','utf8','serve.py','--quiet'], cwd=root/'app', env=env)
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise RuntimeError('isolated server exited')
                try:
                    with urllib.request.urlopen(url,timeout=.5):
                        break
                except OSError:
                    time.sleep(.1)
            else:
                raise TimeoutError('isolated server did not start')
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel='msedge')
                ctx = browser.new_context(viewport=dict(width=1440,height=930), service_workers='block')
                ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url) else route.abort())
                try:
                    inspect(ctx, url, root, entry)
                finally:
                    browser.close()
        finally:
            server.terminate()
            server.wait()


if __name__ == '__main__':
    run()
