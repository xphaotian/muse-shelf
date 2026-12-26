// Offline event-level tests. No picker, real files, network or desktop session.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');

function fixture(desktopHost=true){
  const events={},native=[],frames=[],requests=[],alerts=[];
  const on=scope=>(name,fn)=>(events[scope+name]??=[]).push(fn);
  const panel={open:false,html:'',error:{},
    close(){this.open=false},
    querySelector(q){if(q==='.ms-error')return this.error;if(q==='.ms-open')return this.html.includes('class="ms-open"')}};
  const input={clicks:0,click(){this.clicks++},files:[]};
  const sheet={setAttribute(){},showModal(){this.open=true},close(){this.open=false},
    replaceChildren(frame){if(frame)frames.push(frame);this.firstChild=frame}};
  const controls={'#photo':{},'#ms-path':{},'#ms-retain':{},'#book-sheet':sheet};
  const document={body:{append(){}},addEventListener:on('d'),querySelector:q=>controls[q]||null,
    createElement(tag){return tag==='input'?input:tag==='dialog'?sheet:{}}};
  const ctx={document,addEventListener:on('w'),desktopHost,panel,privateMode:()=>false,page:'home',readId:'',
    chrome:{webview:{postMessage:key=>native.push([key]),
      postMessageWithAdditionalObjects:(key,files)=>native.push([key,...files])}},
    $:document.querySelector,esc:String,icon:()=>'',closeMore(){},setting:(_,fallback)=>fallback,
    modal:(_,html)=>{panel.open=true;panel.html=html},toast:s=>alerts.push(s),
    api:async(_,body)=>{requests.push(body);return {undo:[]}}};
  ctx.window=ctx;
  vm.createContext(ctx);
  for(const src of ['shelf.js','books/room.js','books/launch.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',src),'utf8'),ctx,{filename:src});
  async function send(type,init={}){
    const e={preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){this.stop=true},
      target:{closest:()=>null,matches:()=>false},...init};
    for(const fn of [...events['w'+type]||[],...events['d'+type]||[]]){fn(e);if(e.stop)break}
    await new Promise(setImmediate);
    return e;
  }
  const click=ms=>send('click',{target:{closest:q=>q==='[data-ms]'?{dataset:{ms}}:null,matches:()=>false}});
  const key=opts=>send('keydown',{ctrlKey:true,key:'o',code:'KeyO',...opts});
  const select=file=>{input.files=file?[file]:[];input.onchange()};
  return {ctx,input,sheet,panel,frames,requests,native,alerts,send,click,key,select};
}

test('temporary panel has one file button and one folder button; cancel keeps context',async()=>{
  const h=fixture();
  await h.click('files');
  const line=h.panel.html.split('</div>')[0];
  assert.equal(line.match(/<button/g).length,2);
  assert.match(line,/data-ms="pick".*Ctrl\+O/);
  assert.doesNotMatch(line,/data-books/);
  await h.click('pick');
  assert.equal(h.input.clicks,1);
  h.select(null);
  assert.equal(h.panel.open,true);
  assert.equal(h.frames.length,0);
  assert.deepEqual(h.native,[]);
  await h.click('directory');
  await h.key({shiftKey:true});
  assert.deepEqual(h.native,[['pick:folder'],['pick:folder']]);
});

test('Ctrl+O works inside and outside the panel; alias never launches twice',async()=>{
  const h=fixture();
  assert.ok((await h.key()).defaultPrevented);
  await h.click('files');
  await h.key();await h.key({altKey:true});
  assert.equal(h.input.clicks,3);
  await h.key({repeat:true});await h.key({isComposing:true});
  await h.key({target:{closest:()=>true}});
  h.panel.html='another modal';
  await h.key();await h.key({altKey:true});
  assert.equal(h.input.clicks,3);
  assert.deepEqual(h.native,[]);
});

test('all supported book extensions go straight to the reader, never to the path service',async()=>{
  const h=fixture();
  const types='pdf doc docx docm epub txt azw azw3 mobi cbz fb2 fbz fb2.zip'.split(' ');
  assert.deepEqual(h.input.accept.split(',').sort(),[...types,'md','markdown'].map(x=>'.'+x).sort());
  await h.click('files');
  for(const ext of types){
    const file={name:'中文 空格.'+ext.toUpperCase()};
    h.select(file);
    assert.equal(h.panel.open,false);
    assert.equal(h.sheet.open,true);
    assert.equal(h.frames.at(-1).src,'books/index.html');
    assert.equal(h.input.value,'');
  }
  assert.equal(h.frames.length,types.length);
  assert.deepEqual(h.native,[]);
  assert.deepEqual(h.requests.map(r=>r.op),['options']);
});

test('desktop Markdown preserves the exact File for native editing; picking twice works',async()=>{
  const h=fixture();
  await h.click('files');
  const article={name:'原文.MARKDOWN'};
  h.select(article);h.select(article);h.select({name:'文章.Md'});
  assert.deepEqual(h.native,[['drop',article],['drop',article],['drop',{name:'文章.Md'}]]);
  assert.equal(h.native[0][1],article);
  assert.equal(h.frames.length,0);
  assert.equal(h.panel.open,true); // navigation closes this only after a successful open
});

test('browser Markdown is read locally without granting access to a folder or changing bulk scans',()=>{
  const h=fixture(false),file={name:'笔记.md',size:123};
  assert.equal(h.ctx.BookRoom.supports(file),false);
  assert.doesNotThrow(()=>h.ctx.BookRoom.validate(file));
  h.select(file);
  assert.equal(h.sheet.open,true);
  assert.deepEqual(h.native,[]);assert.deepEqual(h.requests,[]);
});

test('unsupported files leave the panel open, and drops respect other work surfaces',async()=>{
  const h=fixture();
  await h.click('files');h.select({name:'not.pdf.exe'});
  assert.ok(h.panel.open);assert.match(h.panel.error.textContent,/PDF/);
  const drop=name=>h.send('drop',{dataTransfer:{files:[{name}],items:[]}});
  await drop('演示.docx');
  assert.equal(h.panel.open,false);assert.equal(h.frames.length,1);
  h.ctx.page='media';await drop('素材.pdf');
  assert.equal(h.frames.length,1);assert.deepEqual(h.native,[]);
});
