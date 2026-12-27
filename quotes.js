'use strict';
// The quote library is independent of the catalogue. A broken/missing file must never block reading.
window.Quotes=(()=>{
 Object.assign(paths,{
  qcopy:'M8 8h12v13H8z M4 16H3V3h12v1',
  qedit:'M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z',
  qplus:'M12 4v16M4 12h16',qbook:'M4 20V4q4-2 8 1 4-3 8-1v16q-4-2-8 1-4-3-8-1ZM12 5v16',
  qtrash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  qdown:'M6 9l6 6 6-6'
 });
 let book={items:[],tags:[],revision:''},fetching=null,writingQuote=false,issue='',preview='',spot='',homeId='';
 let deck=[],cursor=0,immersive=false,prevY=0,opened=new Set(),lastFocus='';
 const find=id=>book.items.find(q=>q.id===id);
 const onPage=()=>!readId&&page==='quotes';
 const activePage=()=>onPage()&&$('#q-page');
 const normal=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s/g,'');
 const pending=()=>book.items.some(q=>q.pending);
 const matchRows=()=>{
  const search=normal(state.quoteQuery);
  return book.items.filter(q=>(!state.quoteTag||(state.quoteTag==='pending'?q.pending:q.tags.includes(state.quoteTag)))&&
   (!search||[q.text,q.context,q.source,q.id,q.anchor?.heading,...q.tags].some(x=>normal(x).includes(search))));
 };
 const btn=(action,title,symbol='',caption='',extra='')=>`<button type="button" data-q="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${symbol?icon(symbol,17):''}${esc(caption)}</button>`;
 function update(x){
  issue='';
  if(!x.unchanged){
   book={revision:x.revision,tags:x.tags,items:x.items};
   if(readId)QuoteReader.refresh();
   if(activePage())draw();
   if(!readId&&page==='home')home();
  }else if(activePage())showIssue();
 }
 async function poll(explicit=false){
  if(writingQuote||document.hidden||panel.open||(!explicit&&!readId&&!onPage()&&page!=='home'))return;
  if(fetching)return fetching;
  const old=book.revision;
  fetching=api('quotes?from='+encodeURIComponent(old)).then(x=>{
   if(!writingQuote&&book.revision===old)update(x);
  }).catch(e=>{
   issue=e.message||'金句库暂时无法读取';
   if(activePage())showIssue();
  }).finally(()=>{fetching=null});
  return fetching;
 }
 function showIssue(){
  const box=$('#q-problem');if(!box)return;
  box.hidden=!issue;
  box.innerHTML=issue?esc(issue)+' '+btn('retry','重试','','重试'):'';
  if(issue&&!book.revision)$('#q-body').replaceChildren();
 }
 function route(dest){
  preview=dest==='read'&&targetHit?.quote?targetHit.quote.anchor.article:'';
  if(immersive)exitScene(false);
  const here=dest==='quotes';
  input.readOnly=!here;input.value='';
  input.placeholder=here?'搜索金句':'搜索馆藏';
  input.title=here?'搜索金句、语境或来源':'搜索馆藏与更多来源';
  input.setAttribute('aria-label',here?'搜索金句、语境或来源':'搜索全部馆藏');
  document.documentElement.classList.toggle('quotes-open',here);
  if(here){deck=[];opened.clear()}
  queueMicrotask(poll);
 }
 function render(){
  document.title='金句 · 灵感收藏馆';
  input.value=state.quoteQuery||'';
  if(!$('#q-page'))app.innerHTML=`<section id="q-page">
   <div class="q-tools"><h1>金句 <small id="q-count"></small></h1>
    <div>${btn('immerse','沉浸阅读','focus','沉浸')}${btn('new','新增金句','qplus','摘一句','class="q-new"')}</div>
   </div>
   <p id="q-problem" role="alert" hidden></p>
   <div id="q-body"></div></section>`;
  draw();
 }
 function filters(){
  return `<div id="q-filters" aria-label="金句分类">${['',...book.tags,...(pending()?['pending']:[])].map(t=>{
   const label=t==='pending'?'待整理':t.slice(1)||'全部';
   return btn('filter',label,'',label,`data-filter="${esc(t)}" aria-pressed="${(state.quoteTag||'')===t}"`)
  }).join('')}</div>`;
 }
 function excerpt(q){
  const ctx=q.context||'';
  return ctx?`<div class="q-context" ${opened.has(q.id)?'':'hidden'}>${esc(ctx)}</div>`:'';
 }
 function source(q){
  const extra=q.anchor?.heading;
  const name=[q.source,extra&&extra!==q.source?extra:''].filter(Boolean).join(' · ');
  return q.anchor?`<button type="button" data-q="locate" class="q-source" title="回到原文 · ${esc(name)}"><span>${esc(name||'回到原文')}</span>${icon('up',14)}</button>`:
   (name?`<span class="q-source">${esc(name)}</span>`:'');
 }
 function tags(q){
  return q.pending?btn('edit','补标签后收入正式金句库','','待整理','class="q-pending"'):
   q.tags.map(t=>btn('filter','筛选 '+t,'',t,`class="q-tag" data-filter="${esc(t)}"`)).join('');
 }
 function tools(q){
  return `<div class="q-actions">
   ${q.context?btn('context','查看语境','qdown',opened.has(q.id)?'收起':'语境',`aria-expanded="${opened.has(q.id)}"`):''}
   ${btn('copy','复制金句','qcopy')}${q.source?btn('cite','带出处复制','qbook'):''}${btn('edit','编辑金句','qedit')}${btn('project','加入项目','folder')}${btn('poster','制作金句海报','grid')}
  </div>`;
 }
 function row(q){
  const date=q.date.split('-');
  return `<article class="q-row" data-quote="${esc(q.id)}">
   <time datetime="${esc(q.date)}">${esc(date.slice(1).join('.'))}<small>${esc(date[0])}</small></time>
   <div class="q-content"><p class="q-line">${esc(q.text)}</p>${excerpt(q)}
   <div class="q-meta">${tags(q)}${source(q)}${tools(q)}</div></div>
  </article>`;
 }
 // Fine contour lines, drawn once locally. No image request, no animation loop.
 function landscape(){
  const ridges=Array.from({length:32},(_,n)=>`<path d="M-8 ${275+n*2} C115 ${280+n*1.9} 180 ${134+n*4} 279 ${189+n*3.5} S438 ${74+n*6} 554 ${113+n*4.7} S692 ${74+n*6} 755 ${40+n*5.7}"/>`);
  return `<svg class="q-land" viewBox="0 0 740 340" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
  <circle cx="524" cy="96" r="42" fill="currentColor" opacity=".65"/><circle cx="524" cy="96" r="50" fill="none" stroke="currentColor" opacity=".3"/>
  <g fill="none" stroke="currentColor" stroke-width=".8">${ridges.join('')}</g></svg>`;
 }
 const art=landscape();
 function nav(n){
  return n>1?`<div class="q-nav">${btn('prev','上一则','prev')}${btn('shuffle','随机一则','mix','随机一则')}${btn('next','下一则','next')}</div>`:'';
 }
 function card(q,n,solo=false){
  return `<article class="q-lead ${solo?'q-solo':''} ${q.text.length>75?'q-long':''}" data-quote="${esc(q.id)}">
   ${art}<div class="q-sign" aria-hidden="true">“</div>
   <div class="q-lead-body"><p class="q-line">${esc(q.text)}</p>
    <div class="q-meta">${tags(q)}${source(q)}</div>${excerpt(q)}
   </div>
   <footer>${tools(q)}${nav(n)}${solo?`<time>${esc(q.date.replaceAll('-','.'))}</time>`:''}</footer>
  </article>`;
 }
 function currentQuote(list){
  if(!list.length)return null;
  const ids=new Set(list.map(q=>q.id));
  if(deck.length!==list.length||!deck.every(id=>ids.has(id))){
   deck=shuffled(list.map(q=>q.id));cursor=Math.max(0,deck.indexOf(state.quoteSpot));
  }
  state.quoteSpot=deck[cursor];return find(state.quoteSpot);
 }
 function turn(direction){
  if(deck.length<2)return;
  const jump=direction==='shuffle'?1+Math.floor(Math.random()*(deck.length-1)):direction==='prev'?-1:1;
  cursor=(cursor+jump+deck.length)%deck.length;state.quoteSpot=deck[cursor];
  draw();cache();
  $('#q-body [data-q='+direction+']')?.focus({preventScroll:true});
 }
 function draw(){
  showIssue();
  if(!book.revision){$('[data-q=immerse]').hidden=true;if(!issue)$('#q-body').innerHTML='<p class="q-empty">正在翻开金句库…</p>';return}
  if(state.quoteTag==='pending'&&!pending()||state.quoteTag&&state.quoteTag!=='pending'&&!book.tags.includes(state.quoteTag))state.quoteTag='';
  const list=matchRows(),q=currentQuote(list);
  if(immersive&&!q)exitScene(false);
  $('#q-count').textContent=`${list.length} 则`;
  $('[data-q=immerse]').hidden=!q;
  const host=$('#q-body');
  if(immersive){
   host.innerHTML=`<div class="q-exit">${btn('leave','退出沉浸 · Esc','x','退出沉浸')}</div>${card(q,list.length,list.length===1)}`;
   scrollTo(0,0);return;
  }
  const filtering=!!(state.quoteTag||state.quoteQuery);
  const solo=list.length===1&&!filtering;
  const lead=!filtering&&(solo||list.length>=3);
  const empty=book.items.length?`没有找到相关金句　${btn('reset','清除筛选','','清除筛选')}`:
   '阅读时选中喜欢的一句话，点「收为金句」。<br>也可以在这里直接摘一句。';
  const other=lead?list.filter(x=>x.id!==q.id):list;
  const scroll=$('#q-filters')?.scrollLeft||0;
  host.innerHTML=(!solo&&book.items.length?filters():'')+(lead?card(q,list.length,solo):'')+
   (!list.length?`<div class="q-empty">${empty}</div>`:solo?'':
   `<div class="q-list">${other.slice(0,state.n).map(row).join('')}</div>${other.length>state.n?btn('more','加载更多','','加载更多','class="more"'):''}`);
  if($('#q-filters'))$('#q-filters').scrollLeft=scroll;
  if(spot){
   const target=$$('.q-row,.q-lead').find(el=>el.dataset.quote===spot);
   if(target){target.classList.add('q-found');target.scrollIntoView({block:'center'});spot=''}
  }
 }
 function scene(){
  prevY=scrollY;lastFocus=document.activeElement?.dataset.q||'';
  immersive=true;document.body.classList.add('q-immersive');draw();
  $('[data-q=leave]')?.focus({preventScroll:true});
 }
 function exitScene(redraw=true){
  immersive=false;document.body.classList.remove('q-immersive');
  if(redraw&&activePage()){draw();scrollTo(0,prevY);if(lastFocus==='immerse')$('[data-q=immerse]')?.focus({preventScroll:true})}
 }
 function filter(tag=''){
  if(immersive)exitScene(false);
  state.quoteTag=tag;state.n=24;state.quoteQuery=input.value;
  draw();scrollTo(0,0);cache();
 }
 function view(item){
  const index=book.items.findIndex(q=>q.id===item.id);
  if(index<0)return toast('金句已更新，请重新选择');
  spot=item.id;
  gotoPage('quotes',{n:Math.max(24,index+1),quoteSpot:item.id});
  // route() restores the previous page's scroll after drawing, so reveal on the next frame.
  requestAnimationFrame(()=>{if(activePage())$('.q-found')?.scrollIntoView({block:'center'})});
 }
 function reveal(item){
  const id=readId;
  if(!available.includes(item.anchor.mode)){toast('原来的阅读版本已变化，金句仍保留');return}
  const go=()=>{if(readId===id&&current===item.anchor.mode)QuoteReader.jump(item)};
  document.fonts.ready.then(()=>requestAnimationFrame(go));
 }
 async function locate(item){
  closeMore();panel.close();const a=item.anchor;if(!a)return;
  if(immersive)exitScene();
  if(a.mode==='book')return BookRoom.locate(a);
  const same=readId===a.article;
  if(same){
   if(available.includes(a.mode)&&a.mode!==current)changeMode(a.mode);
   reveal(item);return;
  }
  const hit={mode:a.mode,quote:item};
  const r=records.get(a.article);
  if(a.path&&typeof Muse!=='undefined'&&(!r||r.temp))return Muse.open(a.path,'',false,hit);
  if(!r)return toast('来源暂时找不到，金句仍保留');
  openRead(r.id,r.archived?rows:active(),hit);
 }

 function homeOption(){
  if(!book.items.length&&setting('quoteHome',true))return '';
  return `<button data-q="home-toggle">首页穿插金句 <small>${setting('quoteHome',true)?'开':'关'}</small></button>`;
 }
 function home(next=false){
  const host=$('#shelf .tiles.grid');
  if(!host||readId||page!=='home')return;
  const old=host.querySelector('.q-home'),grid=host.querySelectorAll('.item');
  if(!setting('quoteHome',true)||!book.items.length||grid.length<9){old?.remove();return}
  const q=(!next&&find(homeId))||randomItem(book.items.filter(q=>q.id!==homeId))||book.items[0];homeId=q.id;
  const block=`<aside class="q-home" data-quote="${esc(q.id)}"><span aria-hidden="true">“</span><button data-q="view">${esc(q.text)}</button>${book.items.length>1?btn('home-next','换一句','mix','换一句'):''}</aside>`;
  const columns=getComputedStyle(host).gridTemplateColumns.split(' ').length;
  if(old)old.outerHTML=block;else grid[Math.min(columns*2,8)-1].insertAdjacentHTML('afterend',block);
 }

 function feedback(text,actions=[]){
  toast(text);const box=$('#toast');
  for(const [label,fn] of actions){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=()=>{box.hidden=true;fn()};box.append(b);
  }
 }
 async function commit(data,revision){
  if(writingQuote)throw Error('正在收录，请稍候');
  writingQuote=true;
  try{
   const x=await api('quotes',{...data,revision});
   update(x);return x;
  }finally{writingQuote=false}
 }
 async function remove(item,revision=book.revision,silent=false){
  if(!silent&&!confirm('取消收录这条金句？原文会保留，金句将移入本地回收站。'))return false;
  try{
   await commit({op:'remove',id:item.id},revision);
   if(panel.matches('.q-editor'))panel.close();
   toast(silent?'已撤销收录':'已取消收录');return true;
  }catch(e){
   if(panel.open&&$('#q-error'))$('#q-error').textContent=e.message;
   else toast(e.message);
   await poll();return false;
  }
 }
 async function submit(draft,revision,form=null){
  const tell=msg=>{if(form?.isConnected)form.querySelector('#q-error').textContent=msg;else toast(msg)};
  try{
   let x=await commit({...draft,op:'save'},revision);
   if(x.similarId){
    const similar=find(x.similarId);
    if(!confirm('库里已有相似的句子，仍要分开保存吗？\n\n'+similar.text.slice(0,240)))return false;
    x=await commit({...draft,op:'save',force:true},x.revision);
   }
   if(x.duplicateId){
    const old=find(x.duplicateId);
    if(form)tell('已经收录过这句话，无需重复保存。');
    else feedback('已收录过这句话',[['查看',()=>view(old)]]);
    return !form;
   }
   if(form?.isConnected)panel.close();
   const saved=find(x.savedId);
   if(!saved)return false;
   if(draft.id){toast(saved.pending?'已保存到待整理':'金句已更新');return true}
   window.Campfire?.quote();
   feedback(saved.pending?'已摘下 · 待整理':'已收为金句',[
    ...(saved.pending?[['加标签',()=>{const q=find(saved.id);if(q)edit(q);else toast('金句已更新')}]]:[]),
    ['撤销',()=>remove(saved,x.revision,true)]
   ]);
   return true;
  }catch(e){
   tell(e.message||'收录失败，原文未改动');
   if(!form)await poll();
   return false;
  }
 }
 async function ready(){
  if(!book.revision||issue)await poll();
  if(!book.revision||issue){toast(issue||'金句库还在加载，请稍后再试');return false}
  return true;
 }
 async function quick(draft){
  if(!await ready())return false;
  return submit({...draft,tags:[]},book.revision);
 }
 async function edit(draft={}){
  if(!await ready())return false;
  const tags=[...(draft.tags||[])],revision=book.revision,original=draft.anchor?.exact||'';
  modal(draft.id?'编辑金句':'收为金句',`<form id="q-edit">
   <textarea name="text" rows="3" required aria-label="金句" placeholder="值得记住的一句话…" maxlength="32000">${esc(draft.text)}</textarea>
   <details ${draft.context?'open':''}><summary>语境 / 原句</summary>
    <textarea name="context" rows="3" aria-label="语境或原句" placeholder="${original?'改写金句时，在这里保留选中的原句':'可选，记下这句话的上下文'}">${esc(draft.context)}</textarea>
   </details>
   <label class="q-origin">来源<input name="source" autocomplete="off" placeholder="文章、书名或作者（可选）" value="${esc(draft.source)}"></label>
   <div class="q-choices">${book.tags.map(t=>btn('pick',t,'',t.slice(1),`data-option="${esc(t)}"`)).join('')}</div>
   <p id="q-help"></p><div id="q-error" role="alert"></div>
   <footer>${draft.id?btn('remove','取消收录','qtrash','取消收录'):''}<button type="submit" class="primary">保存</button></footer></form>`,'q-editor');
  const form=$('#q-edit'),f=form.elements,submitter=form.querySelector('[type=submit]');
  const sync=()=>{
   for(const b of form.querySelectorAll('[data-option]')){
    const i=tags.indexOf(b.dataset.option);b.setAttribute('aria-pressed',String(i!==-1));
    b.disabled=tags.length===2&&i===-1;
    b.classList.toggle('q-main',i===0);
   }
   const required=draft.id&&!draft.pending;
   $('#q-help').textContent=tags.length?'首选为主标签，最多选两个。':required?'至少保留一个主标签。':'暂不选标签也能保存，稍后可在「待整理」补上。';
   submitter.disabled=!!required&&!tags.length;
   submitter.textContent=tags.length||required?'保存金句':'存到待整理';
  };
  sync();
  for(const b of form.querySelectorAll('[data-option]'))b.onclick=()=>{
   const t=b.dataset.option,i=tags.indexOf(t);
   if(i===-1)tags.push(t);else tags.splice(i,1);
   sync();
  };
  const del=form.querySelector('[data-q=remove]');
  if(del)del.onclick=()=>remove(draft,revision);
  form.onsubmit=async e=>{
   e.preventDefault();$('#q-error').textContent='';
   const text=f.text.value.trim();if(!text){$('#q-error').textContent='请填写金句';f.text.focus();return}
   const context=f.context.value.trim()||(original&&original.trim()!==text?original:'');
   submitter.disabled=true;
   await submit({id:draft.id,text,context,source:f.source.value.trim(),tags:[...tags],anchor:draft.anchor||null},revision,form);
   if(form.isConnected&&panel.open)sync();
  };
  f.text.focus({preventScroll:true});f.text.setSelectionRange(f.text.value.length,f.text.value.length);
  return true;
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-q]');if(!b||b.closest('#q-edit'))return;
  const el=b.closest('[data-quote]'),q=el&&find(el.dataset.quote);
  switch(b.dataset.q){
   case 'new':edit();break;
   case 'retry':poll();break;
   case 'edit':edit(q);break;
   case 'project':Projects.add(Projects.quote(q));break;
   case 'poster':Edition.poster({text:q.text,source:q.source});break;
   case 'copy':copyText(q.text);break;
   case 'cite':copyText(q.text+'\n—— '+q.source);break;
   case 'context':{
    const block=el.querySelector('.q-context');
    block.hidden=!block.hidden;
    if(block.hidden)opened.delete(q.id);else opened.add(q.id);
    b.setAttribute('aria-expanded',String(!block.hidden));
    b.lastChild.textContent=block.hidden?'语境':'收起';break;
   }
   case 'locate':locate(q);break;
   case 'view':view(q);break;
   case 'home-next':home(true);break;
   case 'home-toggle':save('quoteHome',!setting('quoteHome',true));home();showMenu();break;
   case 'more':state.n+=24;draw();cache();break;
   case 'reset':input.value='';filter();break;
   case 'filter':filter(b.dataset.filter);break;
   case 'immerse':scene();break;
   case 'leave':exitScene();break;
   case 'prev':case 'next':case 'shuffle':turn(b.dataset.q);break;
  }
 });
 document.addEventListener('input',e=>{
  if(e.target.id==='query'&&onPage())filter(state.quoteTag||'');
 });
 document.addEventListener('keydown',e=>{
  if(!onPage()||panel.open||e.isComposing)return;
  if(e.target===input&&e.key==='Escape'){
   if(input.value){input.value='';filter(state.quoteTag||'')}else input.blur();return;
  }
  if(!immersive||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape')exitScene();
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight')turn(e.key==='ArrowLeft'?'prev':'next');
  else if(e.key!=='/')return;
  e.preventDefault();e.stopImmediatePropagation();
 });
 // The reader runs in a modal frame. Report feedback there, not behind it.
 async function saveBook(draft,previous){
  await poll(true);
  if(!book.revision||issue)throw Error(issue||'金句库未就绪');
  if(previous && previous!==find(previous.id) && JSON.stringify(previous)!==JSON.stringify(find(previous.id)))
    throw Error('金句已在别处更新，请重新打开');
  const revision=book.revision, data={op:'save',...draft};
  let x=await commit(data,revision);
  if(x.similarId){
   if(!confirm('金句馆中已有相似内容，仍要单独收录吗？'))return null;
   x=await commit({...data,force:true},revision);
  }
  const item=find(x.savedId||x.duplicateId);
  if(!item)throw Error('未能保存金句');
  if(!draft.id&&x.savedId&&!x.duplicateId)window.Campfire?.quote();
  return {item,duplicate:!!x.duplicateId,undo:!draft.id&&x.savedId?async()=>{
    await commit({op:'remove',id:item.id},x.revision)
  }:null};
 }
 return {saveBook,get items(){return book.items},route,render,home,homeOption,poll,quick,edit,remove,view,locate,reveal,
  previewing:()=>!!preview&&preview===readId};
})();
