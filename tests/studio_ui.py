"""End-to-end local-only project, source, media and publication smoke test."""
import os, tempfile, subprocess, sys, socket, zipfile, shutil, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw

app=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(app))
from quotes_store import QuoteStore

def exercise(t,url,base):
    errors=[]
    t.set_default_timeout(10500)
    t.on('pageerror',lambda e:(errors.append(str(e)),print('JS:',e)))
    t.on('dialog',lambda d:d.accept())
    remote=[]
    def guard(r):
        if r.request.url.startswith(url):r.continue_()
        else:remote.append(r.request.url);r.abort()
    t.route('**/*',guard)
    click,wait,ev=t.click,t.wait_for_selector,t.evaluate
    def photo(name):
        if os.getenv('STUDIO_SHOTS'):
            d=Path(os.environ['STUDIO_SHOTS']);d.mkdir(exist_ok=True,parents=True)
            t.mouse.move(1,1);t.wait_for_timeout(300)
            t.screenshot(path=d/(name+'.png'))
    def dl(sel,ext):
        with t.expect_download() as f:click(sel)
        path=base/('download.'+ext)
        f.value.save_as(path)
        assert path.stat().st_size>100
        return path
    def go(dest):
        ev('s=>gotoPage(s)',dest)
    def source(path,kind):
        click('#add-source');t.fill('#new-source [name=path]',str(path))
        t.select_option('#new-source select',kind)
        click('#new-source button.primary')
        wait('#new-source',state='hidden')
    def compact(name):
        for width in (390,320,768):
            t.set_viewport_size(dict(width=width,height=856))
            ev("setTone('light')" if width==768 else "setTone('dark')")
            t.wait_for_timeout(160)
            assert ev('document.documentElement.scrollWidth<=innerWidth'),(name,width,ev('document.documentElement.scrollWidth'))
            photo(name+{390:'-small',320:'-compact',768:'-light'}[width])
        ev("setTone('dark')")
        t.set_viewport_size(dict(width=1380,height=890))
    t.goto(url+'#library',wait_until='domcontentloaded')
    wait('#shelf');assert not ev('Quotes.items.length')
    click('#query');t.fill('#term','让风穿过窗');click('[data-hit="0"]')
    assert '留一页给明天' in wait('#q-page .q-found').inner_text()
    print('PASS first quote from library search without visiting home')
    go('home')
    wait('.hero');photo('home')
    assert ev("typeof Atelier+typeof Edition")=='objectobject'
    with t.context.expect_page() as opened:
        click('[data-menu]');click('a[href="验收清单.html"]')
    check=opened.value
    check.wait_for_selector('.case')
    check.locator('.case input[type=checkbox]').first.check()
    check.reload()
    assert check.locator('.case input[type=checkbox]').first.is_checked()
    if (app/'desktop.port').exists():
        assert 'F09' in check.inner_text('#cases')
        check.fill('[aria-label="F01 备注"]','试验备注')
        with check.expect_download() as feedback:
            check.click('#save')
        feedback.value.save_as(base/'feedback.md')
        assert '试验备注' in (base/'feedback.md').read_text('utf8')
    else:
        refs=check.locator('.links a').evaluate_all('links=>links.map(x=>x.href)')
        assert len(refs)==4
        for link in refs:
            assert link.startswith(url)
            response=check.request.get(link)
            assert response.ok and response.text().startswith('# ') and 'text/plain' in response.headers['content-type']
    check.close()
    print('PASS menu, checklist progress and help links or Markdown feedback')
    t.goto(url+'#read/'+('WX_001' if (app/'desktop.port').exists() else 'IDEA_001'))
    wait('[data-info]')
    for kind in ['note','recap']:
        click('[data-info]');click('[data-prompt="'+kind+'"]')
        prompt=wait('#panel textarea').input_value()
        assert ('muse-distill' if kind=='note' else 'muse-recap') in prompt
        assert '--publish' in prompt and '归档' in prompt
        if kind=='recap':
            assert '画画吧 3.0' in prompt and 'chapters' in prompt and 'noteHash' in prompt
        if (app/'desktop.port').exists():
            assert '已安装' in prompt and 'MUSE_SHELF_DATA' not in prompt
        else:
            assert (base/'data').as_posix() in prompt and app.as_posix() in prompt
        t.keyboard.press('Escape')
    if not (app/'desktop.port').exists():
        click('[data-version=recap]')
        frame=t.frame_locator('#recap')
        field=frame.locator('.practice input').first
        field.fill('动作');field.press('/');field.press('a')
        assert field.input_value()=='动作/a' and not ev('panel.open')
        assert '动作/a' in frame.locator('.practice output').inner_text()
        photo('recap3')
        assert ev("!records.get(readId).archived")
    go('home');wait('.hero')
    click('[data-menu]');click('[data-page=sources]:visible')
    chat=base/'对谈';chat.mkdir();f=chat/'2026-03-02.md'
    body='# 春日对谈\n\n### 用户原文\n\n空白会让配图的轮廓更清楚吗？\n\n### AI 回复\n\n先对照两张示例图。\n\n### 用户纠偏\n\n先观察轮廓再下判断。\n\n<script>neverRun()</script>'
    f.write_text(body,encoding='utf8')
    docs=base/'阅读材料';docs.mkdir();(docs/'小径.md').write_text('# 小径\n\n林间的暮色落在窗台。','utf8')
    source(chat,'talk');source(docs,'docs')
    wait('[data-src-open="1"]');photo('sources');compact('sources')
    click('#query');t.fill('#term','留白 插图');wait('#matches [data-hit]')
    photo('search');compact('search');click('[data-hit="0"]');wait('.desk-current')
    assert '空白' in t.inner_text('.desk-current')
    assert t.locator('.doc-text script').count()==0
    photo('talk');compact('talk')
    click('#doc-add');click('#doc-keep');wait('#pj-edit')
    t.fill('#pj-edit [name=title]','讲好一个故事')
    t.fill('#pj-edit [name=goal]','用熟悉的经验解释陌生的问题。')
    t.wait_for_function("document.querySelector('#pj-edit select').options.length===3")
    t.select_option('#pj-edit select',index=1)
    click('#pj-edit button.primary');click('[data-visit-project]')
    wait('.pj-item');click('[data-pj=folder]');wait('.desk-entry')
    go('talk');click('.desk-entry');wait('.doc-text')
    print('PASS explicit read-only roots, fuzzy cross-source lookup, conversation anchor, project linking')
    go('library')
    if (app/'desktop.port').exists():
        click('#query');t.fill('#term','旧文章');click('[data-hit="0"]');wait('.prose')
        ev("""()=>{const p=document.querySelector('.prose p'),s=getSelection(),r=new Range();r.selectNodeContents(p);s.removeAllRanges();s.addRange(r)}""")
        click('[data-qr=project]');click('[data-dest="0"]');wait('[data-visit-project]')
        click('[data-return]')
    go('quotes');wait('#q-page [data-q=poster]');click('#q-page [data-q=project]')
    click('[data-dest="0"]');wait('[data-visit-project]')
    click('#q-page [data-q=poster]');wait('[data-ed=png]:enabled')
    photo('poster')
    assert Image.open(dl('[data-ed=png]','png')).width>=800
    compact('poster')
    print('PASS quote to poster, PNG download')
    go('media')
    pictures=[]
    for i,c in enumerate(['#355653','#bc744a','#70839c','#4b545e']):
        s=(550+i*40,410+i*112)
        path=base/('画面'+str(i)+'.png');im=Image.new('RGB',s,c)
        pen=ImageDraw.Draw(im);pen.ellipse((165,85,250,170),fill='#efd29b')
        for j in range(9):pen.ellipse((-90-j*10,s[1]//2+j*15,840+j*10,s[1]*2),outline='#ddd2a4',width=2)
        im.save(path);pictures.append(path)
    wait('.atelier');t.set_input_files('.atelier input[type=file]',pictures)
    t.wait_for_function("document.querySelectorAll('.at-card').length>=4")
    click('[data-at=scope][data-value=local]')
    t.wait_for_function("document.querySelectorAll('.at-card').length===4")
    t.select_option('[data-at-field=format]','png')
    assert t.locator('.at-card').count()==4
    photo('media');compact('media')
    click('.at-preview');t.fill('.at-reason textarea','安静的金色线条')
    t.fill('.at-new input','留白');click('[data-at=add-album]');click('[data-at=save]')
    t.wait_for_timeout(330)
    if not t.locator('dialog[open] [data-at=project]').count(): click('.at-preview')
    click('dialog[open] [data-at=project]');click('[data-dest="0"]');wait('[data-visit-project]')
    click('[data-visit-project]');wait('.pj-item img')
    t.reload(wait_until='domcontentloaded');wait('.pj-item img');photo('project')
    compact('project')
    click('.pj-item:has-text("四季手记") [data-pj=ref]');wait('#q-page .q-found')
    t.go_back();wait('.pj-item img')
    click('[data-pj=note]');t.fill('#pj-note textarea','用听众熟悉的场景来开头。');click('#pj-note button.primary')
    wait('text=用听众熟悉的场景来开头。')
    t.locator('.pj-item:has-text("用听众熟悉的场景") [data-pick]').uncheck()
    click('[data-pj=pack]');wait('#pj-copy:enabled')
    assert '用听众熟悉的场景' not in t.input_value('#pj-out') and 'tokens' in t.inner_text('#pj-counter')
    assert '空白' in t.input_value('#pj-out') and str(base) not in t.input_value('#pj-out')
    t.select_option('#pj-range','full');wait('#pj-copy:enabled')
    assert '先观察轮廓' in t.input_value('#pj-out')
    t.select_option('#pj-range','paths');wait('#pj-copy:enabled')
    assert '先观察轮廓' not in t.input_value('#pj-out') and str(base) not in t.input_value('#pj-out')
    t.check('#pj-paths')
    assert '2026-03-02.md' in t.input_value('#pj-out')
    t.uncheck('#pj-paths')
    t.select_option('#pj-range','custom');t.fill('#pj-out','手动整理的任务')
    assert t.input_value('#pj-out')=='手动整理的任务' and t.is_disabled('#pj-paths')
    t.select_option('#pj-range','brief');wait('#pj-copy:enabled')
    photo('pack');compact('pack')
    with zipfile.ZipFile(dl('#pj-zip','zip')) as z:
        assert len(z.namelist())==2 and z.namelist()[1].startswith('media/')
        text=z.read('任务资料.md').decode('utf8')
        assert '空白' in text and '用听众熟悉的场景' not in text and str(base) not in text
    print('PASS image import, gallery, album, project persistence, full vs excerpt, ZIP with local image')
    click('#panel [data-close]');click('[data-pj=book]')
    wait('.ed-entry');wait('dialog.ed-dialog',state='hidden');photo('book')
    assert '空白' in dl('[data-ed=md]','md').read_text('utf-8-sig')
    html=dl('[data-ed=html]','html').read_text('utf-8-sig')
    assert '空白' in html and 'data:image' in html and str(base) not in html
    compact('book')
    go('sources');click('[data-src-remove="0"]');t.wait_for_function("document.querySelectorAll('[data-src-open]').length===1")
    assert f.read_text(encoding='utf8')==body
    assert not errors and not remote,(errors,remote)
    print('PASS book, Markdown, standalone HTML with image, narrow widths, unchanged source, no network')

def run():
    with tempfile.TemporaryDirectory(prefix='muse-ui-') as tmp:
        root=Path(tmp)
        if (app/'desktop.port').exists():
            from reading import fixture
            env,_=fixture(root);port=env['MUSE_PORT']
            state=Path(env['MUSE_STATE']);folder=Path(env['MUSE_KB'])/'金句'
        else:
            with socket.socket() as s:s.bind(('127.0.0.1',0));port=str(s.getsockname()[1])
            env=dict(os.environ,MUSE_SHELF_PORT=port,MUSE_SHELF_DATA=str(root/'data'),MUSE_SHELF_WETYPE=str(root/'voice'))
            shutil.copytree(app/'examples',root/'data')
            state=root/'data/个人数据';folder=root/'data/金句'
        assert state.is_relative_to(root) and folder.is_relative_to(root)
        qs=QuoteStore(folder,state)
        qs.update(dict(op='save',revision=qs.snapshot()['revision'],text='让风穿过窗，留一页给明天。',tags=['#认知判断'],source='四季手记'))
        exe=app/'runtime/python.exe'
        if not (app/'desktop.port').exists():
            skill=app/'skills/muse-recap'
            env['MUSE_SHELF_ROOT']=str(app)
            python=exe if exe.is_file() else sys.executable
            subprocess.run([python,'-B','-X','utf8',app/'skills/muse-distill/scripts/note.py','IDEA_001',
                            root/'data/library/认知/assets/IDEA_001/蒸馏/认知.json'],env=env,cwd=app,check=True,stdout=subprocess.PIPE)
            subprocess.run([python,'-B','-X','utf8',skill/'scripts/render.py','IDEA_001',
                            skill/'references/example.json','--publish'],env=env,cwd=app,check=True)
        proc=subprocess.Popen([exe if exe.is_file() else sys.executable,'-B','-X','utf8','serve.py','--quiet'],cwd=app,env=env)
        url='http://127.0.0.1:'+port+'/'
        try:
            for attempt in range(80):
                if proc.poll() is not None:raise RuntimeError('local test server exited')
                try:
                    with urllib.request.urlopen(url+'health', timeout=1) as response:
                        if response.read()==b'muse':break
                except OSError:time.sleep(.1)
            else:raise TimeoutError('local test server did not start')
            with sync_playwright() as pw:
                b=pw.chromium.launch(channel='msedge')
                t=b.new_page(viewport={'width':1380,'height':890})
                try:exercise(t,url,root)
                except:
                    print(t.locator('body').inner_text()[-570:])
                    raise
                finally:b.close()
        finally:proc.terminate();proc.wait()
if __name__=='__main__':run()
