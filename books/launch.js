// Only desktop Markdown uses the existing local path bridge. Books stay File objects.
window.BookLaunch=(() => {
  const {readable:supports,markdown,accept}=BookRoom;
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.id = 'book-file';
  picker.hidden = true;
  document.body.append(picker);
  picker.accept = accept;
  const sheet = document.createElement('dialog');
  sheet.id = 'book-sheet';
  sheet.setAttribute('aria-label','本地阅读');
  document.body.append(sheet);
  const blocked=()=>document.querySelector('dialog[open]:not(#book-sheet):not(#panel)') ||
    (panel.open && !panel.querySelector('.ms-open'));
  function choose(){
    if(blocked())return;
    closeMore();
    if(window.showOpenFilePicker){
      BookRoom.select(false,([entry])=>{if(entry)open(entry.file,{handle:entry.handle})}).catch(e=>toast(e.message));
      return;
    }
    picker.value = '';
    picker.click();
  }
  let returnHome=false;
  function open(file,options={}) {
    if(blocked())return;
    if(sheet.open&&sheet.firstChild?.contentWindow?.canSwitch?.()===false){
      sheet.firstChild.contentWindow.fileNotice?.('请先处理正在编辑的问题');return;
    }
    if (!supports(file)) {
      const message='请选择 Markdown、PDF、Word、电子书或 TXT 文件';
      const note=panel.open && panel.querySelector('.ms-error');
      if(note)note.textContent=message;else toast(message);
      return;
    }
    // A book reopened by content key must retain its anchor. New local articles
    // follow the same path as a desktop drop, including editing and filing.
    if(markdown(file) && !options.key && !options.direct && !window.FreeRead?.fresh && desktopHost && window.chrome.webview.postMessageWithAdditionalObjects){
      window.chrome.webview.postMessageWithAdditionalObjects('drop',[file]);
      return;
    }
    if(panel.open)panel.close();
    closeMore();
    returnHome=false;
    if (!sheet.open) sheet.showModal();
    window.FreeRead?.opened();
    const frame = document.createElement('iframe');
    frame.title = '本地阅读';
    frame.allow = 'fullscreen; clipboard-write';
    frame.src = 'books/index.html';
    frame.onload = () => {
      if (sheet.firstChild !== frame) return;
      const reader = frame.contentWindow;
      if (typeof reader.openBook !== 'function') {
        sheet.close();
        toast('阅读组件未加载，请从托盘退出并重启新版收藏馆');
        return;
      }
      reader.openBook(file,{
        choose, close:()=>sheet.close(), home:()=>{returnHome=true;sheet.close()}, change:open, supports,
        steward:window.Zabu?.book(), taskText:(q,material)=>ZabuCore.task(null,q,material),validTask:ZabuCore.valid,receipt:ZabuCore.receipt,
        sendTask:desktopHost && navigator.userAgent.includes('MuseChamber/3')?sendTask:null,
        room:BookRoom, options, refreshShelf:()=>window.Stacks?.refresh(), free:window.FreeRead, getQuotes:()=>Quotes.items, saveBook:Quotes.saveBook, poll:()=>Quotes.poll(true),
        toProject:item=>Projects.add(item), showQuote:item=>{sheet.close();Quotes.view(item)},
        async collect(blob,title,page){
          if(window.FreeRead?.fresh)throw Error("请先建馆再保存摘图");
          const label=title.slice(0,260)+' · PDF 第 '+page+' 页';
          const name=title.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/^[.\s]+/,'').slice(0,49)||'文档';
          const params=new URLSearchParams({space:'ref',board:'阅读摘图',derived:'1',name:name+' - 第'+page+'页.png'});
          const r=await fetch('/visual-upload?'+params,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob});
          const data=await r.json();
          if(!r.ok)throw Error(data.error||'未能保存图片');
          try{await api('atelier',{op:'update',kind:'image',url:data.url,title:label,version:0})}catch{}
          return {kind:'image',url:data.url,title:label,source:label};
        },
        parseMarkdown:text=>marked.parse(text,{gfm:true}),
        privateMode:privateMode(), tone:document.documentElement.dataset.tone,
        prefs:{...prefs}, purifier:window.MuseLib.purifier
      });
      frame.focus();
    };
    sheet.replaceChildren(frame);
  }
  picker.onchange=()=>{const file=picker.files[0];picker.value='';if(file)open(file)};
  sheet.onclose=()=>{
    if(sheet.open)return;
    sheet.replaceChildren();
    // Cold starts (#direct) and pre-library readers already land on their own home.
    const home=returnHome&&!window.FreeRead?.fresh&&location.hash!=='#direct';
    returnHome=false;
    if(home){
      if(readId||page!=='home')gotoPage('home');else scrollTo(0,0);
    }
    window.FreeRead?.closed();
    if(!readId&&page==='study')BookRoom.render(false);
    if(!readId&&page==='library'&&window.Stacks&&document.querySelector('#shelf'))gallery();
  };
  sheet.oncancel=e=>{e.preventDefault();const win=sheet.firstChild?.contentWindow;if(win?.exitReader)win.exitReader();else sheet.close()};
  window.addEventListener('pagehide',()=>sheet.close());
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-books]')) { e.stopImmediatePropagation(); choose(); }
  },true);
  window.addEventListener('keydown',e=>{
    if ((e.ctrlKey||e.metaKey) && e.altKey && e.code==='KeyO' && !e.isComposing && !blocked()) {
      e.preventDefault(); e.stopImmediatePropagation(); if(!e.repeat)choose();
    }
  },true);
  // Leave media drops, directories and open editors to the existing tools.
  window.addEventListener('dragover',e=>{
    if (e.dataTransfer.types.includes('Files') && (readId || !['media','edition'].includes(page)))
      e.preventDefault();
  },true);
  window.addEventListener('drop',e=>{
    const files=e.dataTransfer.files;
    if(files.length!==1 || !supports(files[0]) || (!readId && ['media','edition'].includes(page))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const file=files[0], h=e.dataTransfer.items[0]?.getAsFileSystemHandle?.();
    Promise.resolve(h).catch(()=>null).then(handle=>open(file,{handle}));
  },true);
  let pending=false;
  function sendTask(to,text,expectedThread,steward){return dispatch(sheet,to,text,{expectedThread},steward?'zabu':'ordinary')}
  const zabuPanel=()=>document.querySelector('#zabu');
  function sendZabu(to,text,options){return dispatch(zabuPanel(),to,text,options,'zabu')}
  function verify(title){return dispatch(zabuPanel(),'workbuddy','',{expectedThread:title},'verify')}
  async function dispatch(surface,to,text,options,mode){
    const checking=mode==='verify',agent=mode==='zabu'&&to==='workbuddy';
    const intent=checking?'verify':agent?'zabu':'ordinary';
    const thread=checking?options.expectedThread:mode==='ordinary'?'':(window.Zabu?.thread(to)||'');
    if(((agent||checking||thread)&&!ZabuCore.validTitle(thread))||thread!==options.expectedThread)return 'unbound';
    if(pending||!surface?.open||!navigator.userActivation.isActive||!desktopHost||!navigator.userAgent.includes('MuseChamber/3')||
        !['workbuddy','doubao'].includes(to)||(!checking&&!ZabuCore.valid(text)))return 'busy';
    if(mode==='ordinary'&&window.Zabu?.enabled())return 'unbound';
    pending=true;
    if(agent){
      let valid=false;
      try{valid=await window.Zabu.checkLink(thread)}catch{}
      if(!valid||!surface.open||!navigator.userActivation.isActive||window.Zabu.thread(to)!==thread){
        pending=false;return 'unbound';
      }
    }
    const id=crypto.randomUUID().replaceAll('-',''),prefix='reading-result:'+id+':';
    const count=agent&&!options.setup&&!privateMode()&&window.Zabu?.enabled();
    return new Promise(resolve=>{
      const host=window.chrome.webview;
      const done=state=>{pending=false;clearTimeout(timer);host.removeEventListener('message',receive);
        if(state==='submitted'&&count&&!privateMode()&&window.Zabu?.enabled())window.Zabu?.recordTurn(id);
        resolve(state)};
      const receive=e=>{if(typeof e.data==='string'&&e.data.startsWith(prefix))done(e.data.slice(prefix.length))};
      const timer=setTimeout(()=>done('unknown'),100000);
      host.addEventListener('message',receive);
      try{host.postMessage('reading-task:'+id+':'+JSON.stringify({to,text,thread,intent}))}catch{done('idle')}
    });
  }
  return {open,choose,sendZabu,verify};
})();
