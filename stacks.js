'use strict';
// Display names never become paths, catalogue source keys or quote ids.
window.Stacks=(()=>{
 const shelf='@shelf',storeKey='muse-stacks-'+(window.OTT_DATA?.roomKey||'local');
 let prefs=setting(storeKey.slice(5),{items:[],start:''}),dirs=[],files=[],epoch=0,loading,observer;
 const R=BookRoom,wrap=R.guard;
 const current=()=>page==='study'?shelf:state.lib;
 const get=id=>prefs.items.find(x=>x.id===id);
 const enabled=id=>!get(id)?.off;
 const known=()=>prefs.items.filter(d=>d.kind!=='source'||sources.includes(d.id));
 const name=id=>get(id)?.name||id;
 function persist(){
  try{localStorage.setItem(storeKey,JSON.stringify(prefs))}catch{throw Error('目录偏好未保存，请检查本机空间')}
 }
 function update(){
  if(!get(shelf))prefs.items.unshift({id:shelf,name:'书架',kind:'shelf'});
  for(const id of sources)if(!get(id))prefs.items.push({id,name:id,kind:'source'});
  for(const d of dirs)if(!get('@'+d.key))prefs.items.push({id:'@'+d.key,name:d.name,kind:'folder'});
 }
 const category=id=>get(id)?.kind==='group';
 const matches=(r,id)=>!id||r.lib===id||category(id)&&get(id).members.includes(r.id);
 const articles=id=>active().filter(r=>matches(r,id));
 const folder=id=>dirs.find(d=>'@'+d.key===id);
 function byFolder(id){return files.filter(b=>R.links(b).some(l=>'@'+l.id===id))}
 const visible=b=>R.manual(b)||R.links(b).some(l=>enabled('@'+l.id));
 const available=()=>files.filter(visible);
 const onShelf=b=>R.manual(b)||!['md','markdown'].includes(b.format);
 function books(){return [...Volumes.books(),...available().filter(onShelf)]}
 const count=d=>d.id===shelf?books().length:d.kind==='folder'?byFolder(d.id).length:articles(d.id).length;
 async function refresh(){
  const token=++epoch;
  const [folders,index]=await Promise.all([R.directories(),R.list()]);
  if(token!==epoch)return;
  dirs=folders;files=index;update();
 }
 const ready=()=>loading??=refresh().catch(e=>{loading=null;throw e});
 const status=new Map();let pass=null;
 function rescan(){
  if(pass||privateMode())return pass;
  pass=(async()=>{
   await ready();let changed=false;
   const before=JSON.stringify([...status]);
   for(const dir of dirs){
    if(!enabled('@'+dir.key)||dir.auto===false||R.busy.has(dir.key))continue;
    try{
     if(!await access(dir))throw Error('需要重新授权');
     const r=await R.rescan(dir,null,()=>{},true);
     if(r.cancelled)continue;
     changed||=!!r.changed;
     if(r.skipped)status.set(dir.key,r.skipped+' 份暂不可读');else status.delete(dir.key);
    }catch{status.set(dir.key,'目录离线或需要重新授权')}
   }
   if(changed)await refresh();
   if((changed||before!==JSON.stringify([...status]))&&!readId&&!panel.open&&!$('#book-sheet')?.open){
    if(page==='study'&&!$('.sr-row input:focus'))await Bookcase.render(false);
    else if(page==='library'&&!$('.st-sub input:focus'))gallery();
   }
  })().catch(()=>{}).finally(()=>pass=null);
  return pass;
 }
 function boot(){
  update();
  if(!location.hash&&known().some(d=>d.id===prefs.start&&!d.off&&!d.hidden))history.replaceState(prefs.start===shelf?{}:{lib:prefs.start},'',prefs.start===shelf?'#study':'#library');
  ready().then(()=>{
   if(!readId&&page==='library'&&$('#shelf'))gallery();
   if(dirs.length&&location.hash!=='#direct')setTimeout(rescan,1300);
  }).catch(()=>toast('无法读取书架，请检查本地存储'));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&['library','study'].includes(page)&&!readId)rescan()});
  setInterval(()=>{if(!document.hidden&&dirs.length&&['library','study'].includes(page)&&!readId&&!panel.open&&!$('#book-sheet')?.open)rescan()},120000);
 }
 function go(id){
  if(!enabled(id))return manage(id);
  panel.close();gotoPage(id===shelf?'study':'library',id&&id!==shelf?{lib:id}:{});
 }
 function redraw(){
  persist();resetFeatured();
  if(readId)return;
  const id=current();
  if(page==='projects')return Projects.render();
  if((page==='library'||page==='study')&&id&&(!get(id)||!enabled(id)||get(id).hidden))go('');else gallery();
 }
 function rail(){
  update();const id=current();
  const tabs=[{id:'',name:'全部'},...known().filter(d=>d.id!==shelf&&!d.off&&(!d.hidden||d.id===id))];
  const one=d=>`<button data-stack="${esc(d.id)}" data-lib="${esc(d.id)}" title="${esc(d.name)}${d.id?' · 右键管理':''}" aria-pressed="${id===d.id}" ${d.id?'draggable="true"':''}>${esc(d.name)}<small>${d.id?count(d):active().length}</small></button>`;
  return `<div class="stack-controls"><div class="rail">${tabs.map(one).join('')}<button data-spill hidden>更多 ﹀</button></div>
   <button data-st-add title="添加目录" aria-label="添加目录">${icon('plus',18)}</button><button data-st-manage title="馆藏管理" aria-label="馆藏管理"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7h6m4 0h8M3 17h10m4 0h4"/><circle cx="11" cy="7" r="2.6"/><circle cx="15" cy="17" r="2.6"/></svg><span>管理</span></button></div>`;
 }
 function drag(root,selector,fn){
  let start;
  root.ondragstart=e=>{const row=e.target.closest(selector);if(!row)return;start=row;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','排序');row.classList.add('dragging')};
  root.ondragover=e=>{if(start){e.preventDefault();e.dataTransfer.dropEffect='move'}};
  root.ondragend=()=>{start?.classList.remove('dragging');start=null};
  root.ondrop=e=>{if(!start)return;e.preventDefault();e.stopPropagation();const dest=e.target.closest(selector);if(dest&&start!==dest)fn(start,dest);root.ondragend()};
 }
 function reorder(a,b){
  const items=prefs.items,i=items.indexOf(get(a)),j=items.indexOf(get(b));if(i<0||j<0)return;
  items.splice(j,0,...items.splice(i,1));redraw();
 }
 function bind(){
  observer?.disconnect();const root=$('.stack-controls');if(!root)return;
  const rail=root.querySelector('.rail'),spill=root.querySelector('[data-spill]'),buttons=[...rail.querySelectorAll('[data-stack]')];
  function fit(){
   if(!rail.isConnected)return;
   spill.hidden=true;for(const b of buttons)b.hidden=false;
   const order=buttons.slice(1).filter(b=>b.ariaPressed!=='true').reverse();
   while(order.length&&rail.scrollWidth>rail.clientWidth+1){spill.hidden=false;order.shift().hidden=true}
  }
  observer=new ResizeObserver(fit);observer.observe(rail);fit();
  root.querySelector('[data-st-add]').onclick=addPanel;
  root.querySelector('[data-st-manage]').onclick=()=>manage();
  spill.onclick=()=>{
   modal('更多目录','<div class="st-list">'+buttons.filter(b=>b.hidden).map(b=>`<button data-over="${esc(b.dataset.stack)}">${esc(name(b.dataset.stack))}<small>${b.lastElementChild.textContent}</small></button>`).join('')+'</div>','st-dialog');
   for(const b of panel.querySelectorAll('[data-over]')){
    b.onclick=()=>go(b.dataset.over);b.oncontextmenu=e=>{e.preventDefault();edit(b.dataset.over)};
   }
  };
  for(const b of buttons){
   const key=b.dataset.stack;b.onclick=e=>{e.stopPropagation();go(key)};
   b.oncontextmenu=e=>{e.preventDefault();key?edit(key):manage()};
  }
  drag(rail,'[draggable=true]',(a,b)=>reorder(a.dataset.stack,b.dataset.stack));
 }
 function addPanel(){
  modal('添加到馆藏',`<div class="st-list"><button data-link>${icon('folder')}关联本地文件夹<small>自动发现新文件</small></button><button data-group>＋ 新建馆藏分类<small>整理已有文章</small></button><button data-one>${icon('books')}加入单本或多本书<small>保留原位</small></button></div>`,'st-dialog');
  $('[data-link]').onclick=wrap(pick);$('[data-group]').onclick=()=>edit('');
  $('[data-one]').onclick=wrap(()=>{panel.close();return R.select(true,async entries=>{await R.add(entries);await refresh();go(shelf)})});
 }
 let pending=false;
 const pendingGrants=new Map();
 function nativeGrant(op,grant){
  if(!desktopHost||!grant)return Promise.resolve(null);
  const id=op+':'+grant;
  if(pendingGrants.has(id))return pendingGrants.get(id).promise;
  let resolve;
  const promise=new Promise(r=>resolve=r);
  const done=value=>{clearTimeout(timer);pendingGrants.delete(id);resolve(value)};
  const timer=setTimeout(()=>done(null),2500);
  pendingGrants.set(id,{done,promise});
  window.chrome.webview.postMessage('shelf:'+id);
  return promise;
 }
 // A restored native handle is valid for this process. Confirm it is the
 // same directory before using it; never infer a path from a file name.
 async function access(d){
  if(!d||!enabled('@'+d.key))return false;
  if(!desktopHost||!d.grant||await d.handle.queryPermission()==='granted')return true;
  const h=await nativeGrant('restore',d.grant);
  if(!h||h.kind!=='directory'||!await d.handle.isSameEntry(h))return false;
  d.handle=h;return true;
 }
 async function fileHandle(link){
  const d=folder('@'+link.id);
  if(!d||!enabled('@'+link.id))return null;
  if(!d.grant||!desktopHost)return link.handle;
  if(!await access(d))return null;
  let h=d.handle;
  const path=link.path.split('/'),name=path.pop();
  for(const part of path)h=await h.getDirectoryHandle(part);
  return h.getFileHandle(name);
 }
 let projectPick=false;
 async function pick(project=false){
  projectPick=project===true;
  if(desktopHost){
   pending=true;window.chrome.webview.postMessage('shelf:directory');return;
  }
  if(!window.showDirectoryPicker)throw Error('当前窗口无法长期关联，请用桌面版添加');
  return preview(await showDirectoryPicker({mode:'read'}),null,null,project===true);
 }
 if(desktopHost)window.chrome.webview.addEventListener('message',wrap(async e=>{
  if(e.data?.kind==='shelf:grant'){
   const {grant,op,ok}=e.data;
   pendingGrants.get(op+':'+grant)?.done(ok?(e.additionalObjects?.[0]||true):null);return;
  }
  if(!pending)return;
  if(e.data==='shelf:cancel'){pending=false;return}
  if(e.data==='shelf:denied'){pending=false;throw Error('请选择普通的本地资料子目录，不能关联整盘、网络或链接')}
  if(e.data?.kind!=='shelf:directory')return;
  pending=false;const h=e.additionalObjects?.[0];if(h?.kind!=='directory')throw Error('无法读取目录，请重选');
  await preview(h,null,e.data.grant,projectPick);
 }));
 const formats={ebook:'电子书',md:'Markdown',pdf:'PDF',word:'Word',txt:'纯文本'};
 function unique(proposed,except){
  const v=proposed.trim();if(!v||v.length>44)throw Error('请输入 1–44 字名称');
  if(v==='全部'||known().some(d=>d.id!==except&&d.name.toLowerCase()===v.toLowerCase()))throw Error('已存在这个名称，请换一个');return v;
 }
 async function preview(handle,dir,grant,asProject=false){
  await ready();
  if(!dir)for(const d of dirs)if(await handle.isSameEntry(d.handle).catch(()=>false)){dir=d;break}
  const id=dir?'@'+dir.key:null;
  const kinds=asProject?[...new Set([...(dir?.kinds||[]),'md'])]:dir?.kinds||(dir?['ebook','word','txt','pdf']:null);
  modal(asProject?'关联项目文件夹':dir?'更新关联':'关联本地文件夹',`<div class="st-form"><p>${esc(handle.name)}　·　只读，不移动或复制原件${grant?'。确认后在本机记住此目录，解除关联时移除授权。':''}</p><label>馆内名称<input id="st-name" maxlength="44" value="${esc(id?name(id):handle.name)}"></label>
   <div id="st-formats"></div><label><input id="st-deep" type="checkbox" ${dir?.deep||asProject?'checked':''}>包含子文件夹</label>
   <label><input id="st-auto" type="checkbox" ${dir?.auto===false?'':'checked'}>自动发现新增文件</label>
   <p>${asProject?'只选一个具体项目，避免选择主库。项目页可查阅 Markdown，打开时在本机保留一版用于对比，可随时清除。关联也会出现在馆藏管理。':'电子书和文档也会显示在书架。Markdown 只放在本目录，可与 TXT 合订成书。'}</p>
   <p id="st-progress" role="status"></p><button class="primary" disabled id="st-link">${dir?'更新目录':'确认关联'}</button></div>`,'st-dialog');
  const root=$('#st-formats'),deep=$('#st-deep'),auto=$('#st-auto'),progress=$('#st-progress'),ok=$('#st-link'),label=$('#st-name');
  if(!id){
   const base=handle.name.trim().slice(0,38)||'本地目录';
   let n=1;
   label.value=base;
   while(label.value==='全部'||known().some(d=>d.name.toLowerCase()===label.value.toLowerCase()))label.value=base+' '+ ++n;
  }
  let entries=[],tick=0;const checked=()=>[...root.querySelectorAll(':checked')].map(b=>b.value);
  const validate=()=>{ok.disabled=!checked().length||(asProject&&!checked().includes('md'));progress.textContent='将关联 '+entries.filter(f=>checked().includes(f.kind)).length+' 份文件'};
  async function inspect(){
   const rev=++tick,prev=root.children.length?checked():kinds;ok.disabled=true;root.inert=true;progress.textContent='正在预览…';
   try{const list=await R.enumerate(handle,deep.checked);if(rev!==tick||!root.isConnected)return;entries=list}
   catch(e){if(rev===tick){root.replaceChildren();progress.textContent='未读取完整目录：'+e.message}return}
   const typical=entries.some(f=>f.kind==='ebook')?['ebook']:entries.some(f=>f.kind==='md')?['md']:Object.keys(formats);
   root.inert=false;root.innerHTML=Object.entries(formats).map(([k,v])=>`<label><input type="checkbox" value="${k}" ${(prev||typical).includes(k)?'checked':''}>${v}<small>${entries.filter(f=>f.kind===k).length}</small></label>`).join('');validate();
  }
  root.onchange=validate;deep.onchange=inspect;
  ok.onclick=async()=>{
   if(ok.disabled||!root.isConnected||!panel.open)return;
   let kept=false,committed=false;
   try{
    const n=unique(label.value,id),key=dir?.key||crypto.randomUUID(),row={...dir,key,name:n,handle,deep:deep.checked,auto:auto.checked,kinds:checked()};
    ok.disabled=true;for(const input of panel.querySelectorAll('input'))input.disabled=true;
    progress.textContent='正在关联…';
    if(grant){
     kept=!!await nativeGrant('keep',grant);
     if(!kept)throw Error('无法保存授权，请重新选择文件夹');
     row.grant=grant;
    }
    const r=await R.rescan(row,entries,(i,total)=>progress.textContent='正在读取书目 '+i+' / '+total);
    committed=true;
    if(dir?.grant&&grant&&dir.grant!==grant)await nativeGrant('forget',dir.grant);
    await refresh();const d=get('@'+key);Object.assign(d,{name:n,hidden:false,off:false});persist();status.delete(key);
    if(root.isConnected&&panel.open){if(asProject){panel.close();gotoPage('projects',{desk:d.id})}else go(d.id)}
    toast('已关联 '+r.count+' 份'+(r.skipped?' · '+r.skipped+' 份无法读取':''));
    }catch(e){
    if(kept&&!committed)await nativeGrant('forget',grant);
    if(!root.isConnected)return;
    progress.textContent=e.message+(kept?' · 请重新选择文件夹':'');ok.disabled=kept;
    for(const input of root.parentElement.querySelectorAll('input'))input.disabled=kept;
   }
  };
  await inspect();
 }

 function manage(focus){
  update();
  modal('馆藏管理',`<div class="st-manager">
   <p>拖动调整顺序。隐藏只收起入口，停用可在这里恢复。</p>
   <div class="st-list">${known().filter(d=>d.id!==shelf||d.off||d.hidden).map(d=>`<div draggable="true" data-row="${esc(d.id)}">
   <span class="st-grip" aria-hidden="true">⠿</span>
   <button data-edit><b>${esc(d.name)}</b><small>${count(d)}${d.id===prefs.start?' · 启动页':''}${d.off?' · 已停用':d.hidden?' · 已隐藏':''}</small></button>
   <button data-up title="上移" aria-label="上移">↑</button>
   <button data-visibility aria-pressed="${!d.hidden}" title="仅调整导航栏">${d.hidden?'显示':'隐藏'}</button>
   <button data-enabled aria-pressed="${!d.off}" aria-label="${d.off?'启用':'停用'}${esc(d.name)}" title="${d.off?'启用':'停用'}"><i></i></button></div>`).join('')}</div>
   <footer><button data-add>＋ 添加目录</button><button data-start>${prefs.start?'恢复漫游首页':'选择启动页'}</button></footer></div>`,'st-dialog');
  const list=panel.querySelector('.st-list');
  for(const row of list.children){
   const d=get(row.dataset.row);
   const toggle=key=>{d[key]=!d[key];if(d[key]&&prefs.start===d.id)prefs.start='';redraw();manage(d.id);if(key==='off'&&!d.off)rescan()};
   row.querySelector('[data-edit]').onclick=()=>edit(d.id);
   row.querySelector('[data-visibility]').onclick=()=>toggle('hidden');
   row.querySelector('[data-enabled]').onclick=()=>toggle('off');
   row.querySelector('[data-up]').onclick=()=>{const prev=row.previousElementSibling;if(prev){reorder(d.id,prev.dataset.row);manage(d.id)}};
   if(d.id===focus)row.scrollIntoView({block:'nearest'});
  }
  drag(list,'[data-row]',(a,b)=>{reorder(a.dataset.row,b.dataset.row);manage(a.dataset.row)});
  $('[data-add]').onclick=addPanel;
  $('[data-start]').onclick=()=>{
   if(prefs.start){prefs.start='';persist();manage();return}
   modal('启动时进入','<div class="st-list">'+known().filter(d=>!d.hidden&&!d.off).map(d=>`<button data-first="${esc(d.id)}">${esc(d.name)}</button>`).join('')+'</div>','st-dialog');
   for(const b of panel.querySelectorAll('[data-first]'))b.onclick=()=>{prefs.start=b.dataset.first;persist();manage(prefs.start)};
  };
 }
 function edit(id){
  const d=get(id)||{id:'@group-'+crypto.randomUUID(),kind:'group',name:'',members:[]},dir=folder(id);
  const group=d.kind==='group',book=canBind(id);
  modal(id?esc(d.name):'新建馆藏分类',`<div class="st-form">
   ${book?'<button class="st-read" data-make>'+icon('books')+' 作为一本书阅读</button>':''}
   <label>馆内名称<input id="st-name" maxlength="44" placeholder="例如：设计随想" value="${esc(d.name)}"></label>
   ${group?'<button data-members>选择文章 · '+d.members.length+'</button>':''}
   ${id?`<label><input id="st-first" type="checkbox" ${prefs.start===id?'checked':''}>设为启动页</label>`:''}
   ${dir?`<p>关联目录 · ${esc(dir.handle.name)}<br>${dir.auto===false?'手动刷新':'自动更新'} · ${dir.deep?'包含子文件夹':'仅第一层'}${status.get(dir.key)?' · '+esc(status.get(dir.key)):''}</p><button data-config>调整关联范围</button><button data-scan>重新扫描</button>`:''}
   <p role="status"></p><button class="primary" data-apply>${id?'保存':'创建分类'}</button>
   ${group&&id||dir?'<button data-unlink>'+(dir?'解除关联':'移除分类')+'</button>':''}
   <button data-all>馆藏管理 →</button></div>`,'st-dialog');
  const error=panel.querySelector('[role=status]'),field=$('#st-name'),first=$('#st-first');
  $('[data-all]').onclick=()=>manage(id);
  if(group){
   let members=[...d.members];const choose=$('[data-members]');
   choose.onclick=()=>{
    let div=$('#st-members');if(div){div.hidden=!div.hidden;return}
    div=document.createElement('div');div.id='st-members';
    const selected=new Set(members);
    div.innerHTML='<input type="search" placeholder="搜索文章标题或来源"><div class="st-checks"></div>';choose.after(div);
    const search=div.firstChild;
    const draw=()=>{div.lastChild.innerHTML=active().filter(r=>(r.title+' '+r.lib).toLowerCase().includes(search.value.trim().toLowerCase())).map(r=>`<label><input type="checkbox" value="${esc(r.id)}" ${selected.has(r.id)?'checked':''}>${esc(r.title)}<small>${esc(r.lib)}</small></label>`).join('')||'<p>暂无匹配文章</p>'};
    search.oninput=draw;draw();
    div.onchange=e=>{if(e.target.type!=='checkbox')return;const {checked,value}=e.target;if(checked)selected.add(value);else selected.delete(value);members=[...selected];choose.textContent='选择文章 · '+members.length};
   };
   $('[data-apply]').members=()=>members;
  }
  if(book)$('[data-make]').onclick=wrap(()=>Volumes.prepare(id));
  if(dir){
   $('[data-config]').onclick=wrap(async()=>{
    if(!await access(dir))throw Error('请从添加目录重新选择原文件夹');
    if(!await R.canRead(dir.handle))throw Error('请从添加目录重新选择原文件夹');
    return preview(dir.handle,dir);
   });
   $('[data-scan]').onclick=async()=>{
    try{
     if(!await access(dir))throw Error('目录不可用');
     const r=await R.rescan(dir,null,(i,n)=>error.textContent='正在扫描 '+i+' / '+n);
     status.delete(dir.key);await refresh();redraw();error.textContent='已核对 '+r.count+' 份 · '+r.skipped+' 份暂不可用';
    }catch{error.textContent='目录暂不可用，原记录保留。请检查磁盘或重新授权。'}
   };
  }
  $('[data-apply]').onclick=()=>{
   try{
    d.name=unique(field.value,id);
    if(group)d.members=$('[data-apply]').members();
    if(!id)prefs.items.push(d);
    if(first?.checked){prefs.start=id;d.hidden=d.off=false}else if(id===prefs.start)prefs.start='';
    persist();panel.close();if(!id)go(d.id);else redraw();
   }catch(e){error.textContent=e.message}
  };
  if($('[data-unlink]'))$('[data-unlink]').onclick=wrap(async()=>{
   if(!confirm('只移除这个入口和仅属于它的索引？原文件、手动加入的书、收藏副本、进度与金句都保留。此目录合订本将暂不可读。'))return;
   if(dir){
    await R.unlink(dir);await window.Notebook?.clear(id).catch(()=>toast('未能清除对比记录'));if(dir.grant&&!await nativeGrant('forget',dir.grant))toast('索引已移除，未能清除本机授权记录');
    status.delete(dir.key);await refresh();
   }
   prefs.items=prefs.items.filter(x=>x!==d);if(prefs.start===id)prefs.start='';
   panel.close();redraw();
  });
 }
 function canBind(id){
  return !!id&&id!==shelf&&enabled(id)&&(!folder(id)||byFolder(id).some(b=>['md','markdown','txt'].includes(b.format)));
 }
 function decorate(){
  bind();
  const id=state.lib,target=$('#shelf');
  if(!id||!target)return;
  const d=get(id);if(!d)return;
  const extra=document.createElement('div');extra.className='st-sub';
  extra.innerHTML=`<button data-edit-stack>${esc(d.name)}　···</button><button data-volume>${icon('books',16)} 作为一本书阅读</button>`;
  if(d.kind==='folder'&&status.get(id.slice(1)))extra.insertAdjacentHTML('beforeend','<small>'+esc(status.get(id.slice(1)))+'</small>');
  target.before(extra);extra.querySelector('[data-edit-stack]').onclick=()=>edit(id);
  const make=extra.querySelector('[data-volume]');
  if(canBind(id))make.onclick=wrap(()=>Volumes.prepare(id));else make.remove();
  if(d.kind==='folder'){
   extra.insertAdjacentHTML('beforeend',`<input type="search" aria-label="搜索目录" placeholder="搜索这个目录">
    <select aria-label="目录排序"><option value="path">文件顺序</option><option value="name">按标题</option><option value="new">最近加入</option></select>
    <div class="views">${['illustrated','classic','compact'].map((v,i)=>`<button data-folder-view="${v}">${['图文','封面','列表'][i]}</button>`).join('')}</div>`);
   const select=extra.querySelector('select');
   select.value=setting('folder-sort','path');
   select.onchange=()=>{save('folder-sort',select.value);showFiles()};
   const field=extra.querySelector('input');field.oninput=showFiles;
   for(const b of extra.querySelectorAll('[data-folder-view]'))b.onclick=()=>{save('book-view',b.dataset.folderView);showFiles()};
  }
 }
 function showFiles(){
  if(state.product||state.tags.length)return;
  const id=state.lib,target=$('#shelf');
  if(!id||!target||get(id)?.kind!=='folder'||!enabled(id))return;
  const rows=byFolder(id),order=setting('folder-sort','path');
  const path=b=>R.links(b).find(l=>'@'+l.id===id)?.path||b.name;
  rows.sort((a,b)=>order==='new'?b.added-a.added:(order==='name'?a.title:path(a)).localeCompare(order==='name'?b.title:path(b),'zh',{numeric:true}));
  for(const el of $$('[data-folder-view]'))el.ariaPressed=String(el.dataset.folderView===setting('book-view','illustrated'));
  $('.intro .count').textContent=rows.length+' 条';
  if(!rows.length){target.innerHTML='<p class="empty">目录为空。可在目录设置中调整文件类型或重新扫描。</p>';return}
  const strip=document.createElement('section');strip.className='st-files';target.replaceChildren(strip);
  const q=$('.st-sub input')?.value.trim().toLowerCase();
  Bookcase.grid(strip,!q?rows:rows.filter(b=>[b.name,b.title,b.author,b.description].join(' ').toLowerCase().includes(q)),setting('book-view','illustrated'),36);
 }
 function search(q){
  const terms=q.toLowerCase().split(/\s+/).filter(Boolean);
  return [...available(),...Volumes.books()].filter(b=>terms.every(t=>[b.name,b.author,b.title,b.description].join(' ').toLowerCase().includes(t))).slice(0,30)
   .map(b=>({id:b.key,kind:'shelf',title:b.title,source:b.author||b.format.toUpperCase(),fragment:b.description||b.name}));
 }
 return {boot,ready,refresh,snapshot:()=>files,rescan,access,fileHandle,rail,bind,decorate,showFiles,search,known,enabled,category,get,folder,byFolder,name,articles,matches,available,books,go,manage,drag,pick,preview,edit,status};
})();
