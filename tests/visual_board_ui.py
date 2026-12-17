"""Offline component test. Run python -B tests/visual_board_ui.py [--mirror].
Requires Playwright, Edge and Pillow. Only UI code, styles and fonts are served.
No host scripts, real data, system clipboard, external requests or stored profile.
"""
import base64
from io import BytesIO
from pathlib import Path
import sys
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageChops
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
if '--mirror' in sys.argv:
    ROOT = ROOT.parent / 'muse-shelf'
ORIGIN = 'http://127.0.0.1:18297/'
STYLES = [name for name in ('main', 'gallery', 'atelier', 'edition', 'responsive', 'visual-board')
          if (ROOT / (name + '.css')).exists()]
STATIC = {name + '.css' for name in STYLES} | {'visual-board.js',
          'fonts/SourceHanSerifSC-VF.otf.woff2', 'fonts/SourceHanSansSC-VF.otf.woff2'}
PAGE = """<!doctype html><html lang="zh-CN" data-tone="dark"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
""" + ''.join(f'<link rel="stylesheet" href="{s}.css">' for s in STYLES) + """
<button id="open">查看</button><dialog id="host"><button id="launch">框选</button></dialog>
<script src="visual-board.js"></script>
<script>
const long={url:'/visual-file/ab01.jpg',title:'长图 · 海边的风'};
const pics=[
 {url:'/asset?f=red.png',title:'焦糖与落日',kind:'image'},
 {url:'/visual-file/ba03.jpg',title:'湖面的风',role:'layout'},
 {url:'/atelier/forest.png',title:'树林剪影'},
 {url:'/blue.png',title:'蓝色时刻'},
 {url:'/gold.png',title:'金色山丘'}
];
let calls=0, images=0, texts=[], rejectCopy=false, saves=[], writes=[], cropDone, boardDone;
window.Atelier={async pictures(){calls++; return [
 ...pics, {url:'/other.png',title:'未选择的图片'}, {url:'https://outside.invalid/photo',title:'远程图'},
 {url:'/hidden',hidden:true}, {url:'/film',kind:'video'}, {url:location.origin+'/blue.png',title:'同一张'}
]}};
Object.defineProperty(navigator,'clipboard',{value:{
 async writeText(s){if(rejectCopy)throw Error();texts.push(s)},
 async write(entries){if(rejectCopy)throw Error(); const b=await entries[0].getType('image/png');
   if(!b?.size)throw Error('missing image');images++;writes.push(b)}
}});
document.getElementById('open').onclick=()=>document.getElementById('host').showModal();
document.getElementById('launch').onclick=()=>{
  VisualBoard.crop(long,async(blob,rect)=>{
    saves.push({blob,rect});
    if(saves.length===1)throw Error('模拟保存失败');
    const dest=document.createElement('dialog');dest.id='dest';
    dest.innerHTML='<button>确认目标</button>';document.body.append(dest);dest.showModal();
    await new Promise(done=>{dest.onclick=()=>{dest.close();dest.remove();done()}});
  }).then(result=>cropDone=result);
};
function start(initial,project){
 VisualBoard.mood(initial,async(blob,prompt)=>{
    saves.push({blob,prompt});
    if(saves.length===1)throw Error('模拟资产库写入失败');
 },project).then(result=>boardDone=result);
}
async function readBlob(blob){
  const url=await new Promise(done=>{const r=new FileReader(); r.onload=()=>done(r.result);
    r.readAsDataURL(blob)});
  return url.split(',')[1];
}
</script></html>"""


def image_bytes(pic, fmt='PNG'):
    data = BytesIO()
    pic.save(data, fmt)
    return data.getvalue()


def fixtures():
    big = Image.new('RGB', (1600, 6250), '#214a50')
    draw = ImageDraw.Draw(big)
    for y in range(0, big.height, 75):
        for x in range(0, big.width, 100):
            draw.rectangle((x, y, x+99, y+74), fill=((x+y) % 192+30, y % 150+80, x % 155+64))
    data = {'visual-file/ab01.jpg': image_bytes(big)}
    for name, dim, bg, ink in (
            ('asset', (710, 470), '#b65a3b', '#ffd483'),
            ('visual-file/ba03.jpg', (360, 560), '#3b686c', '#d9eddb'),
            ('atelier/forest.png', (460, 490), '#465d41', '#e5c381'),
            ('blue.png', (680, 540), '#344e71', '#f9dbc1'),
            ('gold.png', (690, 450), '#d59c58', '#fff2be'),
            ('other.png', (250, 250), '#81443d', '#8bbaaa')):
        pic = Image.new('RGB', dim, bg)
        draw = ImageDraw.Draw(pic)
        w, h = dim
        draw.ellipse((w*.35, h*.16, w*.35+h*.32, h*.48), fill=ink)
        draw.polygon([(0, h*.65), (w*.2, h*.56), (w*.65, h*.75), (w, h*.43), (w, h), (0, h)], fill='#223941')
        draw.polygon([(0, h*.69), (w*.58, h*.91), (w, h*.72), (w, h), (0, h)], fill='#151f27')
        data[name] = image_bytes(pic, 'JPEG' if name.endswith('jpg') else 'PNG')
    return big, data


def run(browser):
    source, samples = fixtures()
    errors, unexpected = [], []
    context = browser.new_context(viewport={'width': 1280, 'height': 820},
                                  accept_downloads=True, service_workers='block')

    def respond(route):
        req = route.request
        path = urlsplit(req.url).path[1:]
        if req.url.startswith(ORIGIN) and req.method == 'GET':
            if not path:
                return route.fulfill(body=PAGE, content_type='text/html; charset=utf-8')
            if path in STATIC:
                return route.fulfill(path=ROOT / path)
            if path in samples:
                mime = 'image/jpeg' if samples[path][:2] == b'\xff\xd8' else 'image/png'
                return route.fulfill(body=samples[path], content_type=mime)
            if path == 'broken.png':
                return route.fulfill(status=404)
        unexpected.append(req.url)
        return route.abort()

    context.route('**/*', respond)
    p = context.new_page()
    p.set_default_timeout(6000)
    p.on('pageerror', lambda error: errors.append(str(error)))
    p.goto(ORIGIN)
    loc = p.locator

    def action(key):
        return loc(f'dialog[open] [data-vb="{key}"]').last

    def shot(label):
        if '--preview' in sys.argv:
            print('SHOT', label, base64.b64encode(p.screenshot(type='jpeg', quality=68)).decode(), flush=True)

    def check_fit():
        issues = p.evaluate("""()=>Array.from(document.querySelectorAll(
          '.vb-dialog,.vb-shell,.vb-main,.vb-head,.vb-strip,.vb-coords,.vb-bar,.vb-foot,.vb-side,.vb-card,.vb-row,.vb-options,.vb-config,.vb-editor'))
          .filter(x=>x.offsetWidth && (x.scrollWidth>x.clientWidth+2 || x.getBoundingClientRect().right>innerWidth+1))
          .map(x=>[x.className,x.scrollWidth,x.clientWidth])""")
        assert not issues, issues

    def read_blob(expression):
        return base64.b64decode(p.evaluate('readBlob(' + expression + ')'))

    def drag(x, y, dx, dy):
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x+dx, y+dy, steps=5)
        p.mouse.up()

    def coords():
        return loc('[data-px]').evaluate_all('els=>els.map(el=>el.valueAsNumber)')

    p.click('#open')
    p.click('#launch')
    expect(loc('.vb-stage')).to_be_visible()
    expect(action('crop-save')).to_be_disabled()
    check_fit()
    view, stage = loc('.vb-viewport'), loc('.vb-stage')
    view.evaluate('el=>el.scrollTop=1380')
    vp = view.bounding_box()
    box = stage.bounding_box()
    x, y = box['x'] + 147, vp['y'] + 68
    drag(x+256, y+144, -256, -144)
    scale = source.width / box['width']
    assert all(abs(a-b) <= 2 for a, b in zip(coords(), [147*scale, (y-box['y'])*scale, 256*scale, 144*scale])), coords()
    shot('crop')
    before = coords()
    action('in').click()
    assert coords() == before
    action('original').click()
    assert abs(stage.bounding_box()['width']-source.width) < 1
    action('reset').click()
    expect(action('crop-save')).to_be_disabled()
    view.evaluate('el=>el.scrollTo(67,2600)')
    vp = view.bounding_box()
    box = stage.bounding_box()
    x, y = vp['x']+70, vp['y']+65
    drag(x, y, 265, 143)
    a, b, w, h = coords()
    assert abs(a - (x-box['x'])) < 1.1 and abs(b - (y-box['y'])) < 1.1 and (w,h) == (265,143)
    p.keyboard.press('ArrowRight')
    p.keyboard.press('Shift+ArrowDown')
    assert coords() == [a+1, b, 265, 144], coords()
    handle = loc('[data-edge=se]').bounding_box()
    drag(handle['x']+11, handle['y']+11, 11, 17)
    assert coords() == [a+1, b, 276, 161], coords()
    drag(x+80, y+35, 7, -4)
    assert coords() == [a+8, b-4, 276, 161], coords()
    action('reset').click()
    view.focus()
    p.keyboard.press('Enter')
    expect(action('crop-save')).to_be_enabled()
    action('reset').click()
    view.evaluate('el=>el.scrollTop=1250')
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x+220, vp['y']+vp['height']-3)
    p.wait_for_function('document.querySelector(".vb-viewport").scrollTop>1350')
    p.mouse.up()
    for key, value in [('width', 321), ('height', 178), ('x', 252), ('y', 3456)]:
        inp = loc(f'[data-px={key}]')
        inp.fill(str(value))
        inp.press('Tab')
    assert coords() == [252, 3456, 321, 178], coords()
    action('crop-save').click()
    expect(loc('.vb-notice')).to_contain_text('模拟保存失败')
    assert coords() == [252, 3456, 321, 178]
    action('crop-save').click()
    expect(loc('#dest')).to_be_visible()
    assert p.evaluate('!cropDone && saves.length===2 && saves[1].blob.type==="image/png"')
    p.click('#dest button')
    p.wait_for_function('cropDone?.saved')
    assert p.evaluate('saves[1].rect') == dict(x=252, y=3456, width=321, height=178)
    crop = Image.open(BytesIO(read_blob('saves[1].blob'))).convert('RGB')
    assert crop.size == (321, 178)
    assert ImageChops.difference(crop, source.crop((252,3456,573,3634))).getbbox() is None
    expect(loc('#launch')).to_be_focused()
    p.keyboard.press('Escape')
    p.evaluate("""()=>{cropDone=null;VisualBoard.crop(long,()=>{}).then(r=>cropDone=r)}""")
    expect(loc('.vb-stage')).to_be_visible()
    p.set_viewport_size(dict(width=360, height=720))
    check_fit()
    action('center').click()
    shot('crop-mobile')
    p.keyboard.press('Escape')
    p.wait_for_function('cropDone?.saved===false')
    print('crop: scaled/reverse/scroll/handles/keyboard/exact PNG, callback retry and focus OK', flush=True)

    p.set_viewport_size(dict(width=1280, height=820))
    p.evaluate('()=>{saves=[];start(pics.slice(0,2),pics.slice(0,4))}')
    cards = loc('.vb-card')
    targets = loc('.vb-targets button')
    note = loc('.vb-brief textarea')
    expect(cards).to_have_count(2)
    expect(action('download')).to_be_enabled()
    assert p.evaluate('calls===0')
    action('project').click()
    expect(loc('.vb-option')).to_have_count(4)
    expect(loc('.vb-option:disabled')).to_have_count(2)
    expect(action('apply')).to_be_disabled()
    loc('.vb-option').nth(2).click()
    expect(cards).to_have_count(2)
    action('apply').click()
    expect(cards).to_have_count(3)
    assert p.evaluate('calls===0')
    action('library').click()
    expect(loc('.vb-option')).to_have_count(6)
    expect(loc('.vb-option:disabled')).to_have_count(3)
    action('cancel').click()
    expect(cards).to_have_count(3)
    action('library').click()
    loc('.vb-option').nth(3).click()
    loc('.vb-search input').fill('金色')
    loc('.vb-option').click()
    loc('.vb-search input').fill('')
    expect(loc('.vb-option[aria-pressed=true]')).to_have_count(2)
    check_fit()
    shot('picker')
    action('apply').click()
    expect(cards).to_have_count(5)
    expect(action('download')).to_be_enabled()
    assert p.evaluate('calls===2')
    check_fit()
    assert '未选择' not in loc('.vb-list').inner_text()
    cards.first.locator('[data-field=role]').select_option('color')
    assert '图 01 只参考配色' in note.input_value()
    assert '图 02 只参考排版' in note.input_value()
    assert 'visual-file' not in note.input_value()
    shot('mood')
    cards.first.locator('[data-vb=down]').press('Enter')
    expect(cards.first.locator('strong')).to_have_text('湖面的风')
    assert '图 01 只参考排版' in note.input_value() and '图 02 只参考配色' in note.input_value()
    targets.first.drag_to(targets.nth(1))
    expect(cards.first.locator('strong')).to_have_text('焦糖与落日')
    first = targets.first.bounding_box()
    cards.first.locator('[data-field=size]').select_option('large')
    p.wait_for_function("""area=>{const el=document.querySelector('.vb-targets button');
      return el.offsetHeight*el.offsetWidth>area*1.2}""", arg=first['width']*first['height'])
    action('grid').click()
    cards.first.locator('[data-vb=full]').click()
    expect(cards.first.locator('[data-vb=full]')).to_have_attribute('aria-pressed','true')
    p.evaluate('document.documentElement.dataset.tone="light"')
    loc('[data-field=ratio]').select_option('0.75')
    loc('[data-field=paper]').select_option('ink')
    loc('[data-field=quality]').select_option('4096')
    expect(loc('.vb-quality span')).to_have_text('3072 × 4096 px')
    check_fit()
    shot('mood-light')
    with p.expect_download(timeout=25000) as downloaded:
        action('download').click()
        p.wait_for_function('!document.querySelector(".vb-mood").hasAttribute("aria-busy")', timeout=16000)
        print('Export', loc('.vb-notice').inner_text(), errors, unexpected, flush=True)
    data = downloaded.value.path().read_bytes()
    out = Image.open(BytesIO(data))
    assert out.format == 'PNG' and out.size == (3072, 4096)
    assert out.getpixel((0,0))[:3] == (28,37,38)
    assert len(set(out.convert('RGB').resize((40,40)).getdata())) > 40
    loc('[data-field=quality]').select_option('2048')
    loc('[data-field=ratio]').select_option('1')
    loc('[data-field=paper]').select_option('ivory')
    loc('[data-field=numbers]').uncheck()
    action('auto').click()
    assert '按图片顺序' in note.input_value()
    action('copy-image').click()
    p.wait_for_function('images===1')
    copy = read_blob('writes[0]')
    assert Image.open(BytesIO(copy)).size == (2048,2048)
    note.fill('手动说明。只取第一张图的配色。')
    action('copy-prompt').click()
    p.wait_for_function('texts.length===1')
    assert p.evaluate('texts[0]') == note.input_value()
    cards.first.locator('[data-field=size]').select_option('medium')
    assert note.input_value().startswith('手动说明')
    cards.first.locator('[data-field=size]').select_option('large')
    action('save-asset').click()
    expect(loc('.vb-notice')).to_contain_text('模拟资产库写入失败')
    action('save-asset').click()
    expect(loc('.vb-notice')).to_contain_text('已另存')
    assert p.evaluate('saves[1].prompt') == note.input_value()
    assert read_blob('saves[1].blob') == copy
    p.evaluate('rejectCopy=true')
    action('copy-prompt').click()
    expect(note).to_be_focused()
    assert note.evaluate('el=>el.selectionStart===0 && el.selectionEnd===el.value.length')
    action('copy-image').click()
    expect(loc('.vb-notice')).to_contain_text('导出 PNG')
    action('refresh').click()
    assert '手动说明' not in note.input_value()
    for w, h in [(1024,640), (810,620), (768,820), (390,810), (320,700), (800,390)]:
        p.set_viewport_size(dict(width=w, height=h))
        p.wait_for_function('document.querySelector(".vb-page").clientHeight>0')
        check_fit()
        if w == 390:
            shot('mobile')
    p.keyboard.press('Escape')
    p.wait_for_function('boardDone?.saved')
    print('mood: selective imports, drag, roles, sizing, 4K PNG, simulated clipboard and asset save OK', flush=True)

    p.set_viewport_size(dict(width=1180, height=760))
    p.evaluate('()=>{boardDone=null;start([])}')
    expect(loc('.vb-empty')).to_be_visible()
    expect(action('download')).to_be_disabled()
    p.set_input_files('input[type=file]', {'name':'<试验>.png', 'mimeType':'image/png', 'buffer':samples['blue.png']})
    expect(action('download')).to_be_enabled()
    expect(cards.first.locator('strong')).to_have_text('<试验>.png')
    action('remove').click()
    expect(loc('.vb-empty')).to_be_visible()
    action('close').click()
    p.wait_for_function('boardDone?.saved===false')
    p.evaluate("""()=>{start([{title:'坏图',url:'/broken.png'}, {title:'隐私',url:'https://outside.invalid/a.jpg'},pics[0]])}""")
    expect(loc('.vb-broken')).to_have_count(2)
    expect(action('download')).to_be_disabled()
    for _ in range(2):
        cards.first.locator('[data-vb=remove]').click()
    expect(action('download')).to_be_enabled()
    p.keyboard.press('Escape')
    expect(loc('dialog.vb-dialog')).to_have_count(0)
    print('empty, missing/foreign image and local file handling OK', flush=True)

    assert not errors, errors
    assert not unexpected, unexpected
    context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        run(browser)
        browser.close()
    print('VisualBoard OK', ROOT.name)
