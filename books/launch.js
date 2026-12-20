// File objects only: no file paths, document uploads or server-side imports.
window.BookLaunch=(() => {
  const types = ['epub','mobi','azw','azw3','fb2','fbz','fb2.zip','cbz','pdf','docx','docm','doc','txt'];
  const supports = file => file && types.some(ext => file.name.toLowerCase().endsWith('.'+ext));
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.id = 'book-file';
  picker.hidden = true;
  document.body.append(picker);
  picker.accept = types.map(ext=>'.'+ext).join(',');
  const sheet = document.createElement('dialog');
  sheet.id = 'book-sheet';
  sheet.setAttribute('aria-label','本地阅读');
  document.body.append(sheet);
  const button = document.querySelector('#mast [data-books]');
  if (button) button.innerHTML = icon('book',19);
  function choose(){
    closeMore();
    if (panel.open && panel.querySelector('[data-books]')) panel.close();
    picker.value = '';
    picker.click();
  }
  function open(file,options={}) {
    if (!supports(file)) { toast('请选择电子书、PDF、Word 或 TXT 文件'); return; }
    if (document.querySelector('dialog[open]:not(#book-sheet)')) return;
    closeMore();
    if (!sheet.open) sheet.showModal();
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
        choose, close:()=>sheet.close(), change:open, supports,
        steward:window.Zabu?.book(), taskText:(q,material)=>ZabuCore.task(null,q,material),validTask:ZabuCore.valid,receipt:ZabuCore.receipt,
        sendTask:desktopHost && navigator.userAgent.includes('MuseChamber/3')?sendTask:null,
        room:BookRoom, options, getQuotes:()=>Quotes.items, saveBook:Quotes.saveBook, poll:()=>Quotes.poll(true),
        toProject:item=>Projects.add(item), showQuote:item=>{sheet.close();Quotes.view(item)},
        async collect(blob,title,page){
          const label=title.slice(0,260)+' · PDF 第 '+page+' 页';
          const name=title.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/^[.\s]+/,'').slice(0,49)||'文档';
          const params=new URLSearchParams({space:'ref',board:'阅读摘图',derived:'1',name:name+' - 第'+page+'页.png'});
          const r=await fetch('/visual-upload?'+params,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:blob});
          const data=await r.json();
          if(!r.ok)throw Error(data.error||'未能保存图片');
          try{await api('atelier',{op:'update',kind:'image',url:data.url,title:label,version:0})}catch{}
          return {kind:'image',url:data.url,title:label,source:label};
        },
        privateMode:privateMode(), tone:document.documentElement.dataset.tone,
        prefs:{...prefs}, purifier:window.MuseLib.purifier
      });
      frame.focus();
    };
    sheet.replaceChildren(frame);
  }
  picker.onchange=()=>{if(picker.files.length) open(picker.files[0]); picker.value='';};
  sheet.onclose=()=>{if(!sheet.open){sheet.replaceChildren();if(!readId&&page==='study')BookRoom.render(false)}};
  sheet.oncancel=e=>{e.preventDefault();const win=sheet.firstChild?.contentWindow;if(win?.exitReader)win.exitReader();else sheet.close()};
  window.addEventListener('pagehide',()=>sheet.close());
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-books]')) { e.stopImmediatePropagation(); choose(); }
  },true);
  window.addEventListener('keydown',e=>{
    if ((e.ctrlKey||e.metaKey) && e.altKey && e.code==='KeyO' && !e.isComposing &&
        !document.querySelector('dialog[open]:not(#book-sheet)')) {
      e.preventDefault(); e.stopImmediatePropagation(); choose();
    }
  },true);
  // Leave media drops, Markdown imports and open editors to the existing tools.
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
