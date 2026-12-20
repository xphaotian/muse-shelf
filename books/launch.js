// File objects only: no file paths, document uploads or server-side imports.
(() => {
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
  function open(file) {
    if (!supports(file)) { toast('请选择电子书、PDF、Word 或 TXT 文件'); return; }
    if (document.querySelector('dialog[open]:not(#book-sheet)')) return;
    closeMore();
    if (!sheet.open) sheet.showModal();
    const frame = document.createElement('iframe');
    frame.title = '本地阅读';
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
        privateMode:privateMode(), tone:document.documentElement.dataset.tone,
        prefs:{...prefs}, purifier:window.MuseLib.purifier
      });
      frame.focus();
    };
    sheet.replaceChildren(frame);
  }
  picker.onchange=()=>{if(picker.files.length) open(picker.files[0]); picker.value='';};
  sheet.onclose=()=>{ if (!sheet.open) sheet.replaceChildren(); };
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
    e.preventDefault(); e.stopImmediatePropagation(); open(files[0]);
  },true);
})();
