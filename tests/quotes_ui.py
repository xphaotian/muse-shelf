"""Edge test with disposable data only. Run from the reader checkout."""
from pathlib import Path
import tempfile, sys, os, socket, subprocess, json, time, urllib.request
from playwright.sync_api import sync_playwright
app=Path(__file__).resolve().parents[1]
local=(app/'desktop.port').exists()
sys.path.insert(0,str(app))
from quotes_store import QuoteStore

def inspect(t, url, store, md, stage):
    ev,click,wait=t.evaluate,t.click,t.wait_for_function
    t.set_default_timeout(5700)
    errors=[]
    t.on('pageerror',lambda e:(errors.append(str(e)),print('JS:',str(e))))
    t.on('dialog',lambda d:d.accept())
    t.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    def photo(name):
        p=os.getenv('MUSE_QUOTE_SHOTS')
        if p:
            root=Path(p);root.mkdir(parents=True,exist_ok=True)
            t.mouse.move(1,1);t.wait_for_timeout(500);t.evaluate('document.fonts.ready')
            t.screenshot(path=root/(name+'.png'))
    def select_p(selector):
        el=t.locator(selector).first
        el.scroll_into_view_if_needed()
        el.evaluate('''p=>{let s=getSelection(),r=new Range();r.selectNodeContents(p);s.removeAllRanges();s.addRange(r)}''')
        t.wait_for_selector('[data-qr=quick]')
        return el.inner_text().strip()
    def save(text,tag):
        store.update(dict(op='save',revision=store.snapshot()['revision'],text=text,tags=[tag],source='读书札记'))
    t.goto(url+'#quotes')
    t.wait_for_selector('#q-page .q-empty')
    assert not store.folder.exists()
    click('[data-q=new]');t.fill('#q-edit [name=text]','想法需要时间，试验可以从今天开始。')
    click('#q-edit summary');t.fill('#q-edit [name=context]','把一个念头变成一次可以观察的尝试。')
    click('[data-option="#成长行动"]');click('#q-edit .primary')
    t.wait_for_selector('.q-solo');photo('single')
    assert len(store.snapshot()['items'])==1
    click('.q-lead [data-q=context]');assert '观察' in t.inner_text('.q-context')
    click('.q-lead [data-q=copy]');wait('document.querySelector("#toast").textContent.includes("复制")')
    assert '试验' in ev('navigator.clipboard.readText()')
    save('先画出彼此的分歧，再谈怎样走向共识。','#人性关系')
    save('山在远处，路在脚下。','#人生心境')
    save('看见一件事的边界，才知道它在哪里成立。','#认知判断')
    ev('watchNow()');wait('Quotes.items.length===4')
    if not local:
        click('nav [href="#home"]');t.wait_for_selector('.q-home')
        click('[data-menu]');click('[data-q=home-toggle]')
        assert not t.locator('.q-home').count()
        t.reload();t.wait_for_selector('.hero')
        click('[data-menu]');click('[data-q=home-toggle]');t.wait_for_selector('.q-home')
        click('.q-home [data-q=view]');t.wait_for_selector('.q-found')
        print('PASS home insertion, toggle across sessions, quote navigation')
    t.reload();wait('Quotes.items.length===4')
    assert len(set(t.locator('[data-quote]').evaluate_all('els=>els.map(el=>el.dataset.quote)')))==4
    ev('document.fonts.ready');photo('quotes')
    click('[data-q=immerse]');q=t.inner_text('.q-lead .q-line')
    t.keyboard.press('ArrowRight');assert t.inner_text('.q-lead .q-line')!=q
    photo('immersive');t.keyboard.press('Escape')
    click('#q-filters [data-filter="#成长行动"]')
    assert t.locator('.q-row').count()==1
    click('#q-filters [data-filter=""]')
    t.fill('#query','一次可以观察');assert t.locator('.q-row').count()==1
    t.fill('#query','');click('#mast [data-tone]');photo('light')
    for w in [1120,1002,900,720,390,350]:
        t.set_viewport_size({'width':w,'height':844})
        assert ev('document.documentElement.scrollWidth<=innerWidth'),w
        if w==390:photo('mobile')
    print('PASS empty, manual save, context, copy, external update, tag filters, full-text query, immersive navigation, 6 widths')
    t.set_viewport_size({'width':1370,'height':940});click('#mast [data-tone]')
    if local:
        click('#mast [data-ms=files]');t.fill('#ms-path input',str(md));click('#ms-path button')
        t.wait_for_selector('.ms-article')
        sel='.article-text p:has-text("纸飞机")'
    else:
        t.goto(url+'#read/IDEA_001');t.wait_for_selector('.note-card')
        sel='.note-card p:has-text("两边")'
        if not t.locator(sel).count():sel='.note-card > p'
    t.wait_for_timeout(420)
    rid=ev('readId')
    original=select_p(sel);photo('selection')
    click('[data-qr=quick]');wait('Quotes.items.length===5')
    item=next(q for q in store.snapshot()['items'] if q['pending'])
    assert item['text']==original and item['anchor']['article']==rid
    assert item['source'] and (local or 'AI' in item['source'])
    wait('CSS.highlights.has("muse-quotations")')
    click('#toast button:has-text("撤销")');wait('Quotes.items.length===4')
    assert not ev('CSS.highlights.has("muse-quotations")')
    select_p(sel);click('[data-qr=quick]');wait('Quotes.items.length===5')
    select_p(sel);click('[data-qr=quick]');wait('document.querySelector("#toast").textContent.includes("收录过")')
    assert len(store.snapshot()['items'])==5
    click('[data-info]');click('[data-qr=list]');click('[data-qr=locate]')
    wait('CSS.highlights.has("muse-quotation-target")')
    click('.read-side .type');click('[data-qr=marks]');assert not ev('CSS.highlights.has("muse-quotations")')
    click('[data-qr=marks]');t.keyboard.press('Escape')
    select_p(sel);click('[data-qr=edit]');t.fill('#q-edit [name=text]','先放飞，再调整方向。')
    click('[data-option="#表达传播"]');photo('edit');click('#q-edit .primary');wait('Quotes.items.length===6')
    edited=next(q for q in store.snapshot()['items'] if '放飞' in q['text'])
    assert edited['context']==original and edited['anchor']==item['anchor']
    print('PASS reader quick save, undo, duplicate, marks, article list, jump, edited text with intact original')
    if local:
        click('[data-version=literal]');t.wait_for_selector('.ms-source')
        ev('''()=>{const n=document.querySelector(".ms-source").firstChild,r=new Range(),s=getSelection();r.setStart(n,0);r.setEnd(n,6);s.removeAllRanges();s.addRange(r)}''')
        t.wait_for_selector('[data-qr=quick]');t.keyboard.press('Escape')
        click('[data-version=raw]')
    else:
        click('[data-version=compare]')
        select_p('.article-text p');t.keyboard.press('Escape')
        click('[data-version=note]')
    t.wait_for_timeout(230);ev('scrollTo(0,0)');t.wait_for_timeout(140)
    t.locator('[data-return]').first.click();t.wait_for_selector('#mast:visible')
    click('nav [href="#quotes"]')
    t.wait_for_selector('[data-filter=pending]');click('[data-filter=pending]')
    click('.q-row [data-q=edit]');click('[data-option="#商业交易"]');click('#q-edit .primary')
    wait('Quotes.items.every(q=>!q.pending)')
    promoted=next(q for q in store.snapshot()['items'] if q['text']==original)
    assert promoted['id'].startswith('JJ_') and promoted['anchor']==item['anchor']
    t.reload();t.wait_for_selector('.q-row')
    old=ev('localStorage.getItem("muse-positions")')
    click('#q-page [data-quote="'+promoted['id']+'"] [data-q=locate]')
    wait('CSS.highlights.has("muse-quotation-target")')
    assert ev('readId')==rid
    photo('located')
    t.locator('[data-return]').first.click();t.wait_for_selector('#q-page')
    assert old==ev('localStorage.getItem("muse-positions")')
    click('#q-page [data-quote="'+promoted['id']+'"] [data-q=edit]');click('#q-edit [data-q=remove]')
    wait('Quotes.items.length===5')
    assert not errors,errors
    print('PASS source modes, promotion, refresh, revisit after reload, unchanged reading positions, removal')
def run():
    with tempfile.TemporaryDirectory(prefix='quote-ui-') as d:
        root=Path(d)
        if local:
            from reading import fixture
            env,md=fixture(root);port=env['MUSE_PORT']
            folder=Path(env['MUSE_KB'])/'金句';personal=Path(env['MUSE_STATE'])
            md.write_text('# 观察与尝试\n\n## 第一次试飞\n\n'+'把纸张平放在桌上，沿着中线折叠。\n\n'*22+'纸飞机的航线，取决于每一次细小的调整。\n\n'+'接下来，换一种折法。\n\n'*18,'utf8')
        else:
            md=None
            with socket.socket() as s:s.bind(('127.0.0.1',0));port=str(s.getsockname()[1])
            env=dict(os.environ,MUSE_SHELF_PORT=port,MUSE_SHELF_DATA=str(root/'data'),MUSE_SHELF_WETYPE=str(root/'voice'))
            folder=root/'data/金句';personal=root/'data/个人数据'
        assert folder.is_relative_to(root) and personal.is_relative_to(root)
        store=QuoteStore(folder,personal)
        exe=app/'runtime/python.exe'
        p=subprocess.Popen([exe if exe.is_file() else sys.executable,'-B','-X','utf8','serve.py','--quiet'],cwd=app,env=env)
        try:
            with sync_playwright() as pw:
                b=pw.chromium.launch(channel='msedge')
                t=b.new_page(viewport={'width':1370,'height':940},permissions=['clipboard-read','clipboard-write'])
                try:inspect(t,'http://127.0.0.1:'+port+'/',store,md,root)
                except:
                    print(t.locator('body').inner_text()[-420:])
                    raise
                finally:b.close()
        finally:p.terminate();p.wait()
if __name__=='__main__':run()
