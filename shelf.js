'use strict';
const Muse=(()=>{
 let list=[],dir='',at=-1,working=false;
 const call=(op,b={})=>api('shelf',{op,...b});
 const recent=()=>{
  const saved=setting('files',[]),cutoff=Date.now()-setting('keep',30)*86400000;
  const keep=saved.filter(x=>x.time>=cutoff);
  if(saved.length!==keep.length){
   const pos=setting('positions',{});
   for(const f of saved)if(f.time<cutoff&&!rows.some(r=>r.id===f.id))delete pos[f.id];
   save('files',keep);save('positions',pos)
  }
  return keep
 };
 const base=p=>p.split(/[\\/]/).pop(),now=()=>records.get(readId);
 const act=(a,t,v='',cls='')=>`<button data-ms="${a}" data-value="${esc(v)}" class="${cls}">${t}</button>`;
 const line=(a,t,v,sub='')=>act(a,`${icon('folder',17)}<span>${esc(t)}<small>${esc(sub)}</small></span>${icon('next',14)}`,v,'ms-line');
 const hint=s=>`<p class="ms-hint">${esc(s)}</p>`;
 const display=(title,body)=>modal(title,body+'<p class="ms-error" role="alert"></p>','ms-panel');
 function issue(e){const note=panel.open&&panel.querySelector('.ms-error');if(note)note.textContent=e.message;else toast(e.message)}
 function guard(f){return (...args)=>Promise.resolve().then(()=>f(...args)).catch(issue)}
 async function mutate(op,b){
  const res=await call(op,b);if(res.snapshot)applySnapshot(res.snapshot);
  return res;
 }
 async function open(path,scope='',keep=false,hit=null){
  const {record,folder,existing}=await call('open',{path,scope});
  if($('#book-sheet')?.open)$('#book-sheet').close();
  if(folder)return scan(folder);
  if(existing)return openRead(existing,rows,hit);
  if(!keep){list=[path];dir=scope;at=0}else at=list.indexOf(path);
  const r=rowFor(record);records.set(r.id,r);
  if(!privateMode())save('files',[{id:r.id,path,scope,time:Date.now()},...recent().filter(x=>x.id!==r.id)].slice(0,60));
  openRead(r.id,[r],hit);
 }
 function pager(){
  return list.length>1?`<div class="sequence"><button data-move="-1" ${at<=0?'disabled':''}>${icon('prev')}</button>${at+1} / ${list.length}<button data-move="1" ${at+1>=list.length?'disabled':''}>${icon('next')}</button></div>`:'';
 }
 const step=guard(async n=>{if(list[at+n])await open(list[at+n],dir,true)});
 async function scan(folder){
  dir=folder;list=await call('scan',{path:folder});at=-1;
  const pinned=setting('folders',[]).includes(dir);
  display('临时阅读',`<div class="ms-row">${act('files','‹ 返回')}${act('bookmark',pinned?'取消固定':'固定此目录',folder)}${act('scan','刷新',folder)}</div>${hint(dir)}<input id="ms-query" placeholder="搜索当前目录标题或正文" type="search"><div class="ms-list"></div>`);
  const host=$('.ms-list'),draw=arr=>host.innerHTML=arr.map(p=>line('entry',base(p),p,p.slice(folder.length+1).split(/[\\/]/).slice(0,-1).join(' / '))).join('')||hint('未发现 Markdown 文件');
  draw(list);let timer;
  $('#ms-query').oninput=e=>{const q=e.target.value;clearTimeout(timer);timer=setTimeout(guard(async()=>{const arr=q?await call('find',{path:folder,query:q}):list;if(e.target.value===q)draw(arr)}),220)}
  if(list.length===1&&!pinned)host.insertAdjacentHTML('beforebegin',hint('选择文章即可打开，文件仍留在原处。'));
 }
 async function files(){
  const o=await call('options');
  display('临时阅读',`<div class="ms-open">${act('pick',icon('file',20)+'打开文件 <kbd>Ctrl+O</kbd>','','primary')}<button data-ms="directory" title="浏览 Markdown 目录 · Ctrl+Shift+O">${icon('folder',20)}打开文件夹</button></div>
   ${hint('支持 Markdown、PDF、Word、电子书和 TXT，也可直接拖入。')}
   <form id="ms-path"><input aria-label="本机路径" placeholder="粘贴 Markdown 文件或文件夹路径"><button>打开</button></form>
   <div class="ms-row"><button data-page="trail">阅读足迹</button><button data-page="saved">收藏夹</button></div><h3>阅读目录</h3>
   ${setting('folders',[]).map(p=>line('scan',base(p),p,p)).join('')}
   <div class="ms-row"><h3>最近打开</h3><select id="ms-retain" aria-label="临时历史保留天数">${[7,30,90].map(n=>`<option value="${n}" ${n===setting('keep',30)?'selected':''}>${n} 天</option>`).join('')}</select>${act('clear','清空')}</div>
   <div class="ms-list">${(privateMode()?[]:recent()).map((x,i)=>line('recent',base(x.path),i,x.path)).join('')||hint('还没有临时阅读记录')}</div>
   <div class="ms-row">${act('shortcuts',setting('shortcuts',true)?'单键快捷操作 · 开':'单键快捷操作 · 关')}${o.undo.length?act('undo','撤销上次移动',o.undo[0]):''}</div>`);
  $('#ms-path').onsubmit=e=>{e.preventDefault();guard(open)(e.target.querySelector('input').value.trim().replace(/^"|"$/g,''))};
  $('#ms-retain').onchange=e=>{save('keep',+e.target.value);save('files',recent());files()};
 }
 function pick(folder){
  if(!folder)return BookLaunch.choose();
  if(desktopHost)window.chrome.webview.postMessage('pick:folder');
  else if($('#ms-path'))$('#ms-path input').focus();else files();
 }
 function refreshBar(){
  const r=now(),sheet=$('.sheet');if(!r||!sheet)return;
  let bar=sheet.querySelector('.ms-bar');
  if(!bar){bar=document.createElement('div');bar.className='ms-bar';sheet.querySelector('.byline').after(bar)}
  const extra=[...bar.querySelectorAll('[data-ms=online],[data-ms=images]')];
  bar.innerHTML=(r.labels.length?'<span class="ms-read-tags">'+r.labels.slice(0,6).map(t=>'#'+esc(t)).join('　')+'</span>':'')+(r.temp?act('file','移动至…','','ms-accent'):'');
  bar.append(...extra);
  if(r.temp)sheet.querySelector('.label').innerHTML='<i></i>临时阅读 <em>LOCAL</em>';
 }
 function info(r){
  openMore('临时阅读',`<div class="menu-list">${act('file','移动至知识库…')}${act('files','打开其他文件')}${act('path','复制文件路径')}<button data-copy-body>复制正文</button></div>${hint(r.local.entry)}`)
 }
 async function filing(like=false){
  const id=readId,r=now(),o=await call('options');
  display(like?'移入知识库并加入精品':'移动至知识库',`${hint(r.title)}<div class="ms-row">${act('roots','全部知识库')}<span id="ms-crumb"></span>${act('new','＋ 新建文件夹')}</div>
  <input type="search" id="ms-filter" placeholder="筛选当前目录"><div class="ms-list" id="ms-tree"></div>
  <div id="ms-plan"></div><div class="ms-row"><label>${list.length>1&&r.temp?'<input type="checkbox" id="ms-next" checked> 移动后阅读下一篇':''}</label><button id="ms-confirm" class="primary" disabled>${like?'确认移动并加入精品':'确认移动'}</button></div>`);
  let rel='',key='',request=0;
  const tree=$('#ms-tree'),plan=$('#ms-plan'),confirmBtn=$('#ms-confirm');
  async function browse(folder,newFolder=false){
   const ticket=++request;
   rel=folder;key='';confirmBtn.disabled=true;$('#ms-filter').value='';$('.ms-error').textContent='';
   $('#ms-crumb').textContent=rel||'选择存放位置';plan.textContent=rel?'正在核对文件…':'';
   const paths=newFolder?[]:await call('folders',{rel});if(ticket!==request)return;
   tree.innerHTML=(rel?act('branch','‹ 上一级',rel.split('/').slice(0,-1).join('/')):'')+[...new Set([...(rel?[]:o.last),...paths])].map(v=>line('branch',rel?base(v):v,v,!rel&&o.last.includes(v)?'最近使用':'')).join('');
   if(!rel)return;
   const m=await call('plan',{id,rel});if(ticket!==request)return;
   key=m.key;
   plan.innerHTML=`<b>${m.whole?'整包移动':'移动正文并复制引用附件'} · ${m.count} 个文件</b>${hint(m.src+' → '+m.dest)}${(m.duplicate.length?hint('已有同名或相同内容，继续将保留两份。'):'')+(m.unresolved?hint('有 '+m.unresolved+' 个本地附件无法定位。建议先从上一级目录打开，避免图片丢失。'):'')}`;
   confirmBtn.disabled=false
  }
  tree.onclick=e=>{const b=e.target.closest('[data-ms=branch]');if(b)guard(browse)(b.dataset.value)};
  $('#ms-filter').oninput=e=>tree.querySelectorAll('button').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
  panel.querySelector('[data-ms=roots]').onclick=()=>guard(browse)('');
  panel.querySelector('[data-ms=new]').onclick=()=>{const t=prompt('文件夹名称');if(t)guard(browse)([rel,t].filter(Boolean).join('/'),true)};
  confirmBtn.onclick=guard(async()=>{
   if(working)return;working=true;confirmBtn.disabled=true;
   try{
    remember();const next=$('#ms-next')?.checked&&(list[at+1]||list[at-1]);
    const result=await mutate('move',{id,rel,key});
    if(like)await editLikes(d=>{FreeRead.editCatalog(d,id,true,true);FreeRead.editCatalog(d,id,false,true)});
    if(r.temp)list=list.filter(x=>x!==list[at]);save('files',recent().filter(x=>x.id!==id));
    panel.close();
    if(next)await open(next,dir,true);else openRead(id,rows);
    undo=guard(()=>revert(result.log));
    toast('已移至 '+rel+(like&&MINE.likes[id]?' · 已加入精品':''),'undo','撤销');
   }finally{working=false;confirmBtn.disabled=false}
  });
  const preferred=window.Zabu?.profile().rel;
  if(preferred){
   try{
    const location=await api('zabu',{op:'destination',rel:preferred});
    await browse(location.rel,!location.exists);
   }catch{await browse('')}
  }else await browse('');
 }
 async function revert(log){
  const out=await mutate('undo',{log});
  if(out.temp&&MINE.likes[out.id])await editLikes(d=>{FreeRead.editCatalog(d,out.id,true,false);FreeRead.editCatalog(d,out.id,false,false)});
  await open(out.file);toast('已撤销移动')
 }
 function images(n){
  const all=$$('.ms-article img[src]');if(!all.length)return toast('暂无可显示的图片');
  viewer(all.map(img=>({r:{...now(),msImage:true},f:img.src})),Math.max(0,all.indexOf(n)))
 }
 async function run(a,v){
  if(a==='files')return files();
  if(a==='pick'||a==='directory')return pick(a==='directory');
  if(a==='scan')return scan(v);
  if(a==='entry')return open(v,dir,true);
  if(a==='recent'){const item=recent()[+v];return open(item.path,item.scope)}
  if(a==='bookmark'){const set=new Set(setting('folders',[]));if(set.has(v))set.delete(v);else set.add(v);save('folders',[...set]);return scan(v)}
  if(a==='clear'){const positions=setting('positions',{});for(const x of recent())delete positions[x.id];save('positions',positions);save('files',[]);return files()}
  if(a==='shortcuts'){save('shortcuts',!setting('shortcuts',true));return files()}
  if(a==='file')return filing();
  if(a==='undo'){$('#toast').hidden=true;return revert(v)}
  if(a==='path')return copyText(now().local.entry);
  if(a==='images')return images();
  if(a==='online'){
   const s=Blocks.online;if(s.has(readId))s.delete(readId);else s.add(readId);
   const y=scrollY;changeMode(current);scrollTo(0,y);return
  }
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-ms]');
  if(b){const a=b.dataset.ms;if(['new','roots','branch'].includes(a))return;
   e.preventDefault();e.stopImmediatePropagation();guard(run)(a,b.dataset.value)}
  if(e.target.matches('.ms-article img')){e.preventDefault();e.stopImmediatePropagation();images(e.target)}
 },true);
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented||$('#zabu')?.open||$('#book-sheet')?.open||$('#photo').open||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  const key=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&key==='o'&&(!panel.open||panel.querySelector('.ms-open'))){
   e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)pick(e.shiftKey);return
  }
  if(panel.open)return;
  if(readId&&e.ctrlKey&&key==='f'){e.preventDefault();searchPanel('here');return}
  if(!readId||e.ctrlKey||e.metaKey||e.altKey||!setting('shortcuts',true))return;
  if(key==='m'&&now().external)guard(filing)()
 },true);
 document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy'}});
 document.addEventListener('drop',e=>{
  if((page==='media'||page==='edition')&&!readId||!e.dataTransfer.files.length)return;e.preventDefault();
  if(desktopHost&&window.chrome.webview.postMessageWithAdditionalObjects)window.chrome.webview.postMessageWithAdditionalObjects('drop',[e.dataTransfer.files[0]]);
  else{guard(files)();toast('请在桌面版拖放，或粘贴文件路径')}
 });
 window.addEventListener('DOMContentLoaded',()=>{
  const id=location.hash.split('/')[1];
  if(!records.has(id)&&id?.startsWith('MS_')&&!privateMode()){
    const rec=recent().find(x=>x.id===id);if(rec)guard(open)(rec.path,rec.scope);
  }
 });
 return {open:guard(open),step,pager,refreshBar,filing:guard(filing),info};
})();
