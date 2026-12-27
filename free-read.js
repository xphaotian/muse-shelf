'use strict';
// Reading a file grants no permission to file it. Only a deliberate star makes a copy.
window.FreeRead=(()=>{
 const fresh=!!document.querySelector('.z-welcome');
 const $=s=>document.querySelector(s);
 const labels={saved:'收藏夹',loved:'点赞',likes:'精品',trail:'阅读足迹'};
 const ids=(m,kind)=>m[kind]||Object.keys(m.likes);
 const member=(m,id,kind)=>ids(m,kind).includes(id);
 const tabs=['saved','loved','likes','trail'];
 const star='<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9Z"/></svg>';
 const libraryPage=()=>!fresh&&!readId&&tabs.includes(page);
 const host=desktopHost&&window.chrome.webview;
 let vault={items:{}},serial=0,activeBook='',lastOpen=0;
 const direct=location.hash==='#direct';
 if(direct)document.documentElement.classList.add('direct');
 const ready=()=>{
  document.documentElement.classList.remove('direct');
  if(location.hash==='#direct'){
   history.replaceState(null,'',location.pathname+location.search+'#home');
   if(!fresh&&!readId){route();loadFull()}
  }
 };
 function error(message){
  const inside=$('#book-sheet iframe')?.contentWindow?.fileNotice;
  if(inside)return inside(message);
  ready();toast(message||'文件没有打开，请重新选择')
 }
 async function request(data={op:'list'},file){
  const token=++serial;
  const res=await fetch('/reading'+(file?'?'+new URLSearchParams({name:file.name,key:data.key,title:data.title||file.name}):''),{
   method:'POST',headers:{'Content-Type':file?'application/octet-stream':'application/json'},body:file||JSON.stringify(data)});
  if(data.op==='read'&&res.ok)return res.blob();
  const out=await res.json();
  if(!res.ok)throw Error(out.error||'未完成，请稍后重试');
  if(token===serial)vault=out;
  return out;
 }
 const hide=()=>{if($('#book-sheet')?.open)$('#book-sheet').close()};
 const issue=e=>error(e.message);
 const guard=fn=>async(...a)=>{try{return await fn(...a)}catch(e){issue(e)}};
 function stamp(id){
  const r=records.get(id);
  if(r?.temp)return vault.items[r.readingKey]||{};
  return {liked:member(MINE,id,'hearts'),star:member(MINE,id,'stars')};
 }
 function symbol(on,liked=false){
  const name=liked?'heart':'star';
  const action=on?'取消'+(liked?'点赞':'收藏'):liked?'点赞 · 表示爱看，不入库':'收藏 · 留在收藏夹';
  return 'aria-pressed="'+!!on+'" title="'+action+'" aria-label="'+action+'"';
 }
 function buttons(id,both=true){
  const s=stamp(id);
  return '<button data-heart="'+id+'" '+symbol(s.liked,true)+'>'+icon('heart',19)+'</button>'+
   (both?'<button data-save-doc="'+id+'" '+symbol(s.star)+'>'+star+'</button>':'');
 }
 function sync(){
  if(fresh)return;
  document.querySelectorAll('[data-heart]').forEach(el=>{
   const id=el.dataset.heart;
   if(el.nextElementSibling?.dataset.saveDoc===id)el.nextElementSibling.remove();
   el.outerHTML=buttons(id,!!el.closest('.utilities,.fr-row,.item'));
  });
 }
 function refresh(){
  if(fresh){if($('#quick-reading')?.open)welcomeList($('#quick-reading [data-list][aria-pressed=true]')?.dataset.list);return}
  sync();
  if(libraryPage()&&$('.fr-list')){
   // A reader opens above this list. Keep its filter in memory, never in history.
   const term=page==='trail'&&privateMode()?'':$('.fr-filter input')?.value;
   mount(page,$('.fr-list'),term,scrollY);
  }else if(libraryPage()||(!readId&&page==='library'))gallery();
 }
 function editCatalog(d,id,like,on){
  // Never discard album memberships when either half of 精品 is toggled off.
  d.hearts??=Object.keys(d.likes);d.stars??=Object.keys(d.likes);d.parked??={};
  const key=like?'hearts':'stars';
  d[key]=d[key].filter(k=>k!==id);if(on)d[key].push(id);
  if(d.hearts.includes(id)&&d.stars.includes(id)){
   d.likes[id]=d.likes[id]||d.parked[id]||[];delete d.parked[id];
  }else{
   if(d.likes[id]?.length)d.parked[id]=d.likes[id];
   delete d.likes[id];
  }
 }
 const pending=new Set();
 async function toggle(id,like){
  if(pending.has(id))return;
  const r=records.get(id);
  if(!r)return;
  const on=!stamp(id)[like?'liked':'star'];
  const done=()=>{
   const best=stamp(id).star&&stamp(id).liked;
   const msg=(like?on?'已点赞':'已取消点赞':on?'已收藏':r.temp?'已取消收藏 · 文件仍保留':'已取消收藏')+(best?' · 已列入精品':'');
   undo=()=>toggle(id,like);
   toast(msg,'undo','撤销');
  };
  if(!r.temp)return editLikes(d=>editCatalog(d,id,like,on),done);
  if(!r.readingKey)return toast('先写下正文并保存，再点赞或收藏');
  pending.add(id);
  try{
   await request({op:like?'like':on?'article':'remove',id,key:r.readingKey,title:r.title,name:r.local.entry.split(/[\\/]/).pop(),value:on});
   refresh();done();
  }catch(e){issue(e)}finally{pending.delete(id)}
 }
 // A distinct, bounded handle store: no file bodies in history, no hidden pins.
 let dbPromise;
 async function handles(mode,key,value){
  const db=await(dbPromise??=new Promise((resolve,reject)=>{
   const q=indexedDB.open('muse-reading-trail',1);
   q.onupgradeneeded=()=>q.result.createObjectStore('links');
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  }));
  const tx=db.transaction('links',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('links');
  let result;
  if(mode==='set'){
   // Reopening a saved copy must not evict the original file handle: if
   // the user unstars the copy the original may still be in their trail.
   if(value)store.put(value,key);
   const visible=new Set(setting('books',[]).map(x=>x.key));
   const scan=store.openKeyCursor();scan.onsuccess=()=>{const c=scan.result;if(!c)return;if(!visible.has(c.key))store.delete(c.key);c.continue()};
  }else if(mode==='clear')store.clear();
  else result=store.get(key);
  return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve(result?.result);tx.onabort=()=>reject(tx.error)});
 }
 function clear(){
  for(const key of ['files','recent','positions','visits','books','resume','lastHero','articleTimes'])localStorage.removeItem('muse-'+key);
  return handles('clear');
 }
 function logArticle(r){
  if(!privateMode()&&!r.temp){
   const times=setting('articleTimes',{});times[r.id]=Date.now();
   save('articleTimes',Object.fromEntries(setting('recent',[]).map(id=>[id,times[id]||0])));
  }
  if(r.temp)request().then(sync).catch(issue);
 }
 function beforeSwitch(){
  if($('#zabu[open][data-view=welcome]'))window.Zabu?.hide();
  if($('#book-sheet')?.open)return $('#book-sheet iframe')?.contentWindow?.canSwitch?.()!==false;
  return !document.querySelector('dialog[open]:not(#panel),[contenteditable=true]:focus')&&(!panel.open||!!panel.querySelector('.ms-open'));
 }
 async function markdown(path){
  if(!beforeSwitch())return error('请先完成当前编辑或关闭弹窗，再打开文档');
  try{await Muse.open(path)}finally{ready()}
 }
 if(host)host.addEventListener('message',async event=>{
  if(event.data?.kind!=='muse-file')return;
  const token=++lastOpen;
  try{
   const handle=event.additionalObjects?.[0];
   if(!handle?.getFile)throw Error('请更新 WebView2 或使用 Ctrl+O 选择文件');
   const file=await handle.getFile();
   if(token!==lastOpen)return;
   if(!beforeSwitch())return error('请先完成当前编辑或关闭弹窗，再打开文档');
   BookLaunch.open(file,{handle,direct:true});
  }catch(e){issue(e)}
 });
 async function readCopy(key,anchor){
  const b=vault.items[key];
  if(!b?.star)return false;
  if(/\.(md|markdown)$/i.test(b.name)&&!fresh&&!anchor&&b.copy){
   // Revalidate content before passing the scoped Markdown copy to the article reader.
   await request({op:'read',key});
   await Muse.open(b.copy);return true;
  }
  const blob=await request({op:'read',key});
  BookLaunch.open(new File([blob],b.name),{key,anchor,copy:true});return true;
 }
 async function open(key,anchor){
  if(!vault.items[key])await request();
  if(await readCopy(key,anchor))return true;
  if(!privateMode())try{
   const h=await handles('get',key);
   if(h&&await BookRoom.canRead(h)){
    const f=await h.getFile();
    if(await BookRoom.identify(f)===key){BookLaunch.open(f,{key,handle:h,anchor});return true}
   }
  }catch{}
  return false;
 }
 async function resume(key){
  if(window.Volumes?.owns(key))return Volumes.openKey(key);
  if(await open(key))return;
  if(!fresh)return BookRoom.read(key,null,true);
  toast('请重新选择原文件，会按内容恢复进度');BookLaunch.choose();
 }
 function folder(){
  if(host)host.postMessage('reading:folder');
  else{
   const path=prompt('新收藏的本机文件夹完整路径（已存在）。既有副本留在原位。',vault.folder);
   if(path?.trim())setFolder(path.trim());
  }
 }
 const setFolder=guard(async folder=>{await request({op:'folder',folder});refresh();toast('已设置 · 已有副本保留原位')});
 if(host)host.addEventListener('message',e=>{
  if(typeof e.data==='string'&&e.data.startsWith('reading:folder:')&&e.data.length>15)setFolder(e.data.slice(15));
 });
 const entries=kind=>Object.entries(vault.items).filter(([,r])=>kind==='loved'?r.liked:kind==='likes'?r.star&&r.liked:r.star).sort((a,b)=>b[1].time-a[1].time);
 function trail(){
  if(privateMode())return [];
  const times=setting('articleTimes',{}),days=setting('keep',30),cut=Date.now()-days*86400000;
  const books=setting('books',[]).filter(x=>x.key&&x.title).map(x=>({...x,detail:(x.label||x.name||'')+' · '+Math.round(x.fraction*100)+'%'}));
  const files=fresh?[]:setting('files',[]).filter(x=>x.time>=cut).map(x=>({...x,title:x.path.split(/[\\/]/).pop(),detail:'Markdown · 临时阅读'}));
  const articles=fresh?[]:setting('recent',[]).filter(id=>records.has(id)&&!records.get(id).temp)
   .map(id=>({id,title:records.get(id).title,time:times[id]||0,detail:readingStatus(id)}));
  return [...books,...files,...articles].sort((a,b)=>b.time-a.time);
 }
 function renderRows(root,kind,term=''){
  const log=kind==='trail',best=kind==='likes',list=log?trail():entries(kind).map(([key,v])=>({...v,key,detail:[v.name.match(/[^.]+$/)?.[0]?.toUpperCase(),v.group].filter(Boolean).join('  ·  ')}));
  if(!log&&!fresh){
   const selected=best?Object.keys(MINE.likes):ids(MINE,kind==='loved'?'hearts':'stars');
   for(const id of [...selected].reverse()){
    const r=records.get(id);if(r&&!r.temp)list.push({id,title:r.title,detail:r.lib});
   }
  }
  if(!fresh&&$('.intro .count'))$('.intro .count').textContent=list.length+' 条';
  root.innerHTML='<div class="fr-filter"><input placeholder="'+(log?'搜索阅读足迹':'搜索标题、文件名或分组')+'" aria-label="筛选当前列表" type="search">'+
   (log?'<button data-incognito aria-pressed="'+privateMode()+'">无痕 · '+(privateMode()?'开':'关')+'</button><button data-erase>清除足迹</button>':kind==='saved'?'<button data-folder>收藏位置</button>':best&&!fresh?'<button data-classic>文章专辑 →</button>':'')+'</div><div class="fr-details" hidden></div><div class="fr-items"></div>';
  const filter=root.querySelector('input'),body=root.querySelector('.fr-items');
  const paint=()=>{
   const q=filter.value.toLowerCase().trim();
   body.innerHTML=list.map((r,i)=>{
    if(q&&![r.title,r.name,r.detail].some(s=>s?.toLowerCase().includes(q)))return '';
    const date=r.time&&log?new Date(r.time).toLocaleDateString('zh-CN',{month:'short',day:'numeric'})+' · ':'';
    const act=log?'':r.id?buttons(r.id)+(best?'<button data-albums="'+r.id+'">专辑</button>':''):'<button data-doc-like="'+i+'" '+symbol(r.liked,true)+'>'+(r.liked?'♥':'♡')+'</button>'+
     (r.star?'<button data-doc-group="'+i+'" title="整理至分组">整理</button><button data-doc-remove="'+i+'" title="取消收藏" aria-pressed="true">★</button>':'');
    return '<div class="fr-row"><button data-reopen="'+i+'"><b>'+esc(r.title)+'</b><small>'+esc(date+(r.detail||'本机文件'))+'</small></button>'+act+'</div>';
   }).join('')||'<div class="fr-empty">'+esc(q?'没有匹配的内容':log?privateMode()?'无痕阅读已开启':'阅读后，这里会留下续读位置。':kind==='saved'?'读到想留下的文档，点 ☆ 收藏。':kind==='loved'?'点 ♡ 表示爱看，原文件不会被复制。':'同时点亮 ♡ 和 ☆ 的内容，会自动列为精品。')+'</div>';
  };
  filter.value=term;filter.oninput=paint;paint();
  root.onclick=guard(async e=>{
   const d=e.target.closest('button')?.dataset;if(!d)return;
   if(d.classic!=null)return gotoPage('likes',{classic:true});
   if(d.folder!=null){
    const box=root.querySelector('.fr-details');
    box.hidden=!box.hidden;
    box.innerHTML='<span>'+esc(vault.folder)+'<small>只改变以后新收藏的存放位置，不移动旧文件。</small></span><button data-change>更换</button>'+(vault.custom?'<button data-reset>恢复默认</button>':'');
   }
   if(d.change!=null)folder();
   if(d.reset!=null)await setFolder('');
   if(d.incognito!=null){
    localStorage.setItem('muse-private',JSON.stringify(!privateMode()));checkpoint();refresh()
   }
   if(d.erase!=null&&confirm('清除本机阅读足迹和续读进度？收藏、点赞、书签和金句不变。')){await clear();filter.value='';refresh()}
   if(d.reopen!=null){
    const row=list[d.reopen];
    if(fresh)$('#quick-reading').close();
    if(row.path)return Muse.open(row.path,row.scope);
    if(row.id)return openRead(row.id,rows);
    return resume(row.key);
   }
   if(d.docGroup!=null){
    const row=list[d.docGroup],group=prompt('整理至分组（留空移出分组）',row.group||'');
    if(group!==null){await request({op:'group',key:row.key,group});refresh()}
   }
   if(d.docLike!=null){
    const r=list[d.docLike];await request({op:'like',value:!r.liked,key:r.key});refresh();
    if(!fresh){undo=guard(async()=>{await request({op:'like',value:!!r.liked,key:r.key,name:r.name,title:r.title});refresh()});toast(r.liked?'已取消点赞':'已点赞','undo','撤销')}
   }
   if(d.docRemove!=null){
    const r=list[d.docRemove];
    await request({op:'remove',key:r.key});refresh();
    if(!fresh){undo=guard(async()=>{await request({op:'restore',key:r.key});refresh();toast('已恢复收藏')});toast('已取消收藏 · 原件和副本均保留','undo','撤销')}
   }
  });
 }
 async function search(q){
  await request();
  const terms=q.toLowerCase().split(/\s+/).filter(Boolean);
  const found=entries('saved').filter(([,r])=>{
   const fields=[r.name,r.title,r.group].join(' ').toLowerCase();
   return terms.every(t=>fields.includes(t));
  });
  return found.slice(0,30).map(([id,r])=>({id,kind:'starred',title:r.title,source:'本机副本',fragment:[r.name,r.group].filter(Boolean).join(' · ')}));
 }
 async function library(target,n){
  try{await request()}catch{return}
  if(!target.isConnected||target!==$('#shelf')||page!=='library'||state.lib||state.product||state.tags.length)return;
  const known=new Set(window.Stacks?.available().map(b=>b.key)||[]);
  const ext=entries('saved').filter(([id])=>!known.has(id));
  if(!ext.length)return;
  const line=document.createElement('div');line.className='fr-strip';
  line.innerHTML='<button data-page="saved">收藏文档  ·  '+ext.length+'　→</button>'+ext.slice(0,4).map(([id,row])=>
   '<button data-resume-doc="'+id+'" title="'+esc(row.title)+'"><small>'+esc(BookRoom.ext(row.name).toUpperCase())+'</small> '+esc(row.title)+'</button>').join('');
  line.onclick=e=>{const key=e.target.closest('button')?.dataset.resumeDoc;if(key)guard(resume)(key)};
  if(!n)target.querySelector('.empty')?.remove();
  target.querySelector('.fr-strip')?.remove();target.prepend(line);
  if($('.intro .count'))$('.intro .count').textContent=(n+ext.length)+' 条';
  const all=$('.rail [data-lib=""] small');if(all)all.textContent=n+ext.length;
 }
 async function mount(kind,root,term='',y=0){
  const groups=fresh?tabs:tabs.filter(k=>k!=='trail');
  const showTabs=fresh||kind!=='trail';
  root.innerHTML=(showTabs?'<div class="fr-tabs">'+groups.map(k=>'<button data-list="'+k+'" aria-pressed="'+(kind===k)+'">'+labels[k]+'</button>').join('')+'</div>':'')+
   '<div class="fr-caption">'+({saved:'馆内文章保留原位，外部文档保存本机副本。',loved:'爱看的内容。点赞不会自动收藏。',likes:'同时点赞和收藏的内容，自动出现在这里。',trail:'只记录在本机，点开继续读。'}[kind])+'</div><div class="fr-body"></div>';
  for(const b of root.querySelectorAll('[data-list]'))b.onclick=()=>fresh?welcomeList(b.dataset.list):gotoPage(b.dataset.list);
  // Lists may be replaced while a read is pending, especially in the welcome dialog.
  const body=root.querySelector('.fr-body'),caption=root.querySelector('.fr-caption');
  if(kind!=='trail')try{await request()}catch(e){caption.textContent=e.message}
  if(!body.isConnected)return;
  renderRows(body,kind,term);
  if(y)scrollTo(0,y);
 }
 function welcomeList(kind='saved'){
  const dlg=$('#quick-reading');
  if(!dlg.open)dlg.showModal();
  mount(kind,dlg.querySelector('section'));
 }
 async function book(ui,notify){
  const {key,file,title,host:{options}}=ui;
  activeBook=key;
  const btn=ui.stage.ownerDocument.querySelector('#save-doc'),heart=ui.stage.ownerDocument.querySelector('#like-doc');
  if(options.volume){btn.hidden=heart.hidden=true;return}
  const meta={key,title,name:file.name};
  const paint=()=>{
   const row=vault.items[key]||{};
   for(const [button,value,label] of [[btn,row.star,'收藏'],[heart,row.liked,'点赞']]){
    button.setAttribute('aria-pressed',!!value);
    button.title=(value?'取消':'')+label+(value?'':label==='收藏'?' · 在收藏夹保存副本':' · 表示爱看，不收藏');
    button.setAttribute('aria-label',button.title);button.disabled=false;
   }
  };
  if(!ui.privateMode&&!options.fromFolder)handles('set',key,options.handle).catch(()=>{});
  async function change(like,desired,undoing=false){
   if(activeBook!==key||btn.disabled)return;
   const row=vault.items[key]||{},on=desired??!(like?row.liked:row.star);
   btn.disabled=heart.disabled=true;
   try{
    if(like)await request({...meta,op:'like',value:on});
    else if(on)await request(meta,file);
    else await request({op:'remove',key});
    const v=vault.items[key]||{};
    const info=(like?on?'已点赞':'已取消点赞':on?'已收藏':'已取消收藏 · 副本保留')+(v.liked&&v.star?' · 已列入精品':'');
    notify(info,'撤销',undoing?null:()=>change(like,!on,true));
    if(!like&&on){
     const doc=ui.stage.ownerDocument,edit=doc.createElement('button');
     edit.textContent='整理至…';edit.onclick=()=>ui.dialog('收藏分组',body=>{
      const group=doc.createElement('input'),ok=doc.createElement('button');
      group.placeholder='如：想反复读的书';group.value=v.group||'';group.maxLength=40;
      ok.textContent='保存';ok.onclick=async()=>{
       try{
        await request({op:'group',key,group:group.value});
        doc.querySelector('#drawer').close();notify(group.value.trim()?'已整理至 '+group.value.trim():'已移出分组')
       }catch(e){notify(e.message)}
      };
      group.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)ok.click()};
      body.append(group,ok);requestAnimationFrame(()=>group.focus());
     });
     doc.querySelector('#notice').append(edit)
    }
   }catch(e){notify(e.message)}finally{paint()}
  }
  btn.onclick=()=>change(false);heart.onclick=()=>change(true);
  try{await request();paint()}catch(e){notify('暂时无法读取收藏夹 · '+e.message)}
 }
 function lamp(ui){
  if(!ui.host.steward||!window.Zabu?.enabled())return;
  const doc=ui.stage.ownerDocument,wrap=doc.createElement('div'),chat=doc.createElement('form');
  doc.documentElement.dataset.zSeason=document.documentElement.dataset.zSeason;
  if(document.documentElement.hasAttribute('data-z-quiet'))doc.documentElement.setAttribute('data-z-quiet','');
  if(document.documentElement.hasAttribute('data-z-animate'))doc.documentElement.setAttribute('data-z-animate','');
  wrap.id='z-camp';wrap.innerHTML=Campfire.html(Zabu.profile().name);doc.querySelector('#reader-rail').prepend(wrap);
  const wick=wrap.querySelector('button');wick.title='停留提问 · 点击回首页 · Alt+J';
  wick.setAttribute('aria-controls','book-chat');wick.setAttribute('aria-expanded','false');
  chat.hidden=true;chat.id='book-chat';chat.innerHTML='<div><b>'+esc(ui.host.steward.label)+'</b><button type="button" aria-label="收起">×</button></div><textarea maxlength="500" rows="2" placeholder="想聊聊书里的哪一句？"></textarea><button type="submit">预览问题与材料 →</button>';
  doc.body.append(chat);
  const input=chat.querySelector('textarea');let timer,composing=false;
  ui.hasQuestion=()=>composing||!!input.value;
  input.oncompositionstart=()=>{composing=true};
  input.oncompositionend=()=>{composing=false};
  function shrink(){
   if(chat.hidden)return;
   clearTimeout(timer);chat.hidden=true;wick.setAttribute('aria-expanded','false');ui.settle();
  }
  ui.hideChat=shrink;
  function leave(){clearTimeout(timer);timer=setTimeout(()=>{if(!chat.matches(':hover')&&!wick.matches(':hover')&&!ui.hasQuestion())shrink()},300)}
  chat.querySelector('button').onclick=shrink;
  chat.onpointerleave=wick.onpointerleave=leave;
  chat.onpointerenter=()=>clearTimeout(timer);
  chat.onsubmit=e=>{e.preventDefault();ui.question=input.value.trim();shrink();ui.assist();input.value=''};
  wick.onclick=e=>{
   if(e.detail===0||e.pointerType==='touch')ui.toggleChat();
   else doc.querySelector('#book-home').click();
  };
  function show(){
   clearTimeout(timer);ui.reveal();
   chat.hidden=false;wick.setAttribute('aria-expanded','true');
  }
  ui.toggleChat=()=>{ui.preferences(false);ui.fold();show();input.focus()};
  ui.light=Campfire.watch(doc,()=>{
   if(doc.querySelector('#bubble').hidden&&doc.querySelector('#preferences').hidden&&
      !ui.actions.clipping?.()&&!doc.querySelector('#number:focus,#find input:focus'))show();
  },()=>{if(!ui.hasQuestion())shrink()});
 }
 // Suspended documents are File references, not running WebViews. Drop all
 // references on close; only the normal opt-in history is used across launches.
 let stack=[];
 function track(ui){
  const {file,key,title,host:{options}}=ui;
  stack=[{file,key,title,handle:options.handle,fromFolder:options.fromFolder},...stack.filter(x=>x.key!==key)].slice(0,8);
  const doc=ui.stage.ownerDocument,button=doc.querySelector('#switch-book');
  if(stack.length<2)return;
  function switchTo(i){
   const entry=stack[i];
   if(!entry||i===0)return;
   if(!doc.defaultView.canSwitch())return doc.defaultView.fileNotice('请先处理正在编辑的问题');
   BookLaunch.open(entry.file,{key:entry.key,handle:entry.handle,fromFolder:entry.fromFolder});
  }
  ui.switchBook=switchTo;
  button.hidden=false;
  button.onclick=()=>ui.dialog('在读文档',body=>{
   for(const [i,entry] of stack.entries()){
    const b=doc.createElement('button');b.className='in-hand';
    b.textContent=(i?'':'正在读  ·  ')+entry.title+'　'+BookRoom.ext(entry.file.name).toUpperCase();
    b.disabled=!i;b.onclick=()=>{doc.querySelector('#drawer').close();switchTo(i)};
    body.append(b)
   }
  });
 }
 function closed(){
  activeBook='';stack=[];ready();refresh();
 }
 function opened(){
  if(!fresh)window.Zabu?.hide();
  document.documentElement.classList.remove('direct');
 }
 if(direct)setTimeout(()=>{if(document.documentElement.classList.contains('direct'))error('文件没有交接成功，请按 Ctrl+O 重新打开')},12000);
 return {request,search,library,resume:guard(resume),book,track,lamp,buttons,toggle,sync,refresh,clear,open,logArticle,mount,welcomeList,closed,opened,error,markdown,editCatalog,fresh};
})();
