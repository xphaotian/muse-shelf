'use strict';
// Classic script. Keep the rendered article intact, including search matches and copy buttons.
window.QuoteReader = (() => {
 const marksKey='muse-quotations', jumpKey='muse-quotation-target';
 const registry=typeof window.Highlight==='function' && window.CSS?.highlights;
 const headings='h1,h2,h3,h4,h5,h6';
 const blocks=headings+',p,li,div,pre,td,th,blockquote,section,figure,figcaption,summary,details';
 const exclude='button,input,textarea,select,video,audio,iframe,script,style,svg,[hidden],[aria-hidden="true"],[role=tooltip],[contenteditable=true],.ms-missing,.katex,.relation>div:first-child,.relation .refs';
 const scope='.prose .article-text';
 const record=()=>typeof readId!=='undefined' && readId && records.get(readId);
 const enabled=()=>prefs.quoteMarks!==false;
 const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
 const pathKey=s=>String(s||'').replace(/\\/g,'/').toLowerCase();
 const externalPath=r=>r.external && (r.file||r.local?.entry);
 const belongs=(a,r)=>a && (a.article===r.id || (a.path && externalPath(r) && pathKey(a.path)===pathKey(externalPath(r))));
 function itemsFor(r){
  const items=window.Quotes?.items;
  return Array.isArray(items)?items.filter(q=>belongs(q?.anchor,r)):[];
 }
 // A comparison renders one of these same texts beside the frame/movie.
 const bodyMode=k=>k==='compare'||k==='videoCompare' ? (modes.text?'text':modes.full?'full':'raw') : k;
 function modeLabel(mode,r){
  const key=bodyMode(mode);
  const labels={note:'蒸馏（AI 提炼）',recap:r.custom?'手工纪要':'纪要（AI 整理）',
   raw:r.external?'阅读版':modes.full?'条目':'原文',text:'逐字稿',layout:'原始排版',literal:'Markdown'};
  const name=labels[key]||modeNames[key]||key;
  return mode===key?name:(mode==='videoCompare'?'视频对照':'对照')+' · '+name;
 }

 let root=null, index=null, marks=[], flashTimer, bar, selectTimer, hoverTimer, leaveTimer, dragging=false;
 // Offset map for the rendered text, built only on selection or if there are marks.
 // Synthetic line breaks separate blocks. Inline formatting and search <mark>s do not.
 function textIndex(){
  if(index)return index;
  const runs=[], sections=[], chunks=[];
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
   acceptNode:n=>n.nodeType===3?NodeFilter.FILTER_ACCEPT:n.matches(exclude)?NodeFilter.FILTER_REJECT:
    n.matches('br,'+headings)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP
  });
  let length=0, previous=null, n;
  while(n=walk.nextNode()){
   if(n.nodeType===1){
    if(n.tagName==='BR'){chunks.push('\n');length++}
    else sections.push({at:length,title:clean(n.textContent)});
    continue;
   }
   if(!n.length)continue;
   const block=n.parentElement.closest(blocks);
   if(previous && block!==previous && !chunks.at(-1).endsWith('\n') && !n.data.startsWith('\n')){
    chunks.push('\n');length++;
   }
   runs.push({node:n,start:length,end:length+n.length});
   chunks.push(n.data);length+=n.length;previous=block;
  }
  const text=chunks.join('');
  if(current==='literal')for(const m of text.matchAll(/^ {0,3}#{1,6}[ \t]+(.+)$/gm)){
   sections.push({at:m.index,title:clean(m[1])});
  }
  const heading=pos=>{
   for(let i=sections.length-1;i>=0;i--)if(sections[i].at<=pos)return sections[i].title;
   return '';
  };
  return index={text,runs,heading};
 }
 function draftFor(range,r){
  const {text,runs,heading}=textIndex();
  let start,end;
  for(const run of runs){
   if(!range.intersectsNode(run.node)){if(start!=null)break;continue}
   start??=run.start+(range.startContainer===run.node?range.startOffset:0);
   end=range.endContainer===run.node?run.start+range.endOffset:run.end;
  }
  if(start==null)return;
  const raw=text.slice(start,end), exact=raw.trim();
  if(!exact)return;
  start+=raw.length-raw.trimStart().length;end=start+exact.length;
  // Trim a split surrogate pair at the outside edge of either context window.
  const before=text.slice(Math.max(0,start-64),start).replace(/^[\uDC00-\uDFFF]/,'');
  const after=text.slice(end,end+64).replace(/[\uD800-\uDBFF]$/,'');
  const anchor={article:r.id,mode:current,exact,before,after,heading:heading(start)};
  if(externalPath(r))anchor.path=externalPath(r);
  return {text:exact,context:'',source:'《'+(r.title||r.id)+'》 · '+modeLabel(current,r),anchor};
 }
 function commonEdge(a,b,backwards){
  let n=0;
  while(n<a.length && n<b.length && a.at(backwards?-n-1:n)===b.at(backwards?-n-1:n))n++;
  return n;
 }
 function findRange(a){
  const exact=String(a?.exact||'').trim();
  if(!exact)return;
  const {text,runs,heading}=textIndex();
  let best,score=-1,tied=false;
  const before=clean(a.before),after=clean(a.after);
  function consider(start,end){
   const weight=commonEdge(before,clean(text.slice(Math.max(0,start-128),start)),true)
    +commonEdge(after,clean(text.slice(end,end+128)),false)
    +(a.heading && heading(start)===a.heading?12:0);
   if(weight>score){best={start,end};score=weight;tied=false}
   else if(weight===score)tied=true;
  }
  for(let i=text.indexOf(exact);i!==-1;i=text.indexOf(exact,i+1))consider(i,i+exact.length);
  // Markdown reflows may replace newlines with spaces or vice versa.
  if(!best && /\s/.test(exact)){
   const flat=text.replace(/\s+/g,' '), needle=clean(exact);
   let delta=0;
   const gaps=[];
   for(const m of text.matchAll(/\s{2,}/g)){
    delta+=m[0].length-1;
    gaps.push({at:m.index+m[0].length-delta,delta});
   }
   const original=i=>{
    for(let j=gaps.length-1;j>=0;j--)if(gaps[j].at<=i)return i+gaps[j].delta;
    return i;
   };
   for(let i=flat.indexOf(needle);i!==-1;i=flat.indexOf(needle,i+1))consider(original(i),original(i+needle.length));
  }
  if(!best || tied)return;
  const first=runs.find(n=>n.end>best.start),last=runs.find(n=>n.end>=best.end);
  if(!first||!last)return;
  const range=document.createRange();
  range.setStart(first.node,best.start-first.start);
  range.setEnd(last.node,best.end-last.start);
  return range;
 }

 function paint(items){
  marks=[];
  if(!registry)return;
  registry.delete(marksKey);
  if(!root||!enabled())return;
  for(const item of items){
   if(bodyMode(item.anchor.mode)!==bodyMode(current))continue;
   const range=findRange(item.anchor);
   if(range)marks.push({item,range});
  }
  if(marks.length)registry.set(marksKey,new Highlight(...marks.map(m=>m.range)));
 }
 function jump(item){
  refresh();
  const r=record(),a=item?.anchor;
  const range=root && r && belongs(a,r) && bodyMode(current)===bodyMode(a.mode) && findRange(a);
  if(!range){toast('未能唯一定位原句，正文或上下文可能已变化');return false}
  dismiss();
  const start=range.startContainer.parentElement;
  for(let el=start;el && el!==root;el=el.parentElement)if(el.matches('details'))el.open=true;
  const rect=range.getClientRects()[0];
  if(!rect){toast('此处原文暂不可见');return false}
  const horizontal=start.closest('pre,.table-scroll');
  if(horizontal)horizontal.scrollLeft+=rect.left-horizontal.getBoundingClientRect().left-24;
  const split=document.body.classList.contains('split');
  const top=split?root.getBoundingClientRect().top:document.querySelector('.read-head')?.offsetHeight||0;
  const height=split?root.clientHeight:innerHeight-top;
  (split?root:window).scrollBy({top:rect.top-top-height*.38,behavior:'instant'});
  if(registry){
   registry.set(jumpKey,new Highlight(range));
   clearTimeout(flashTimer);flashTimer=setTimeout(()=>registry.delete(jumpKey),2100);
  }
  return true;
 }

 function dismiss(){
  clearTimeout(selectTimer);clearTimeout(hoverTimer);clearTimeout(leaveTimer);
  bar?.remove();bar=null;
 }
 async function perform(action,value){
  dismiss();
  try{
   if(action==='zabu')return window.Zabu.ask(value.text);
   if(action==='copy')return await copyText(value.text);
   if(action==='project')return Projects.add(Projects.article(record(),current,value.text));
   const api=window.Quotes;
   if(typeof api?.[action]!=='function')return toast('金句功能暂不可用');
   const selection=action==='quick' && selectedRange();
   const result=await api[action](value);
   if(result===false)return;
   if(action==='quick'||action==='remove'){
    if(selection && selection===selectedRange())getSelection().removeAllRanges();
    refresh();
   }
  }catch(e){toast(e.message||'金句操作未完成')}
 }
 function floatingTools(value,first,last,saved=false){
  dismiss();
  const tools=document.createElement('div');
  tools.className='qr-tools';
  tools.setAttribute('role','group');
  tools.setAttribute('aria-label',saved?'已收录金句':'选中文字');
  const actions=saved?[['view','查看金句'],['copy','复制'],['remove','取消收录']]:
   [['quick','收为金句'],['copy','复制'],['edit','编辑后收录'],['project','加入项目']];
  if(window.Zabu?.enabled())actions.splice(1,0,['zabu','问'+window.Zabu.profile().name]);
  for(const [action,label] of actions){
   if(!['copy','project','zabu'].includes(action) && typeof window.Quotes?.[action]!=='function')continue;
   const b=document.createElement('button');
   b.type='button';b.dataset.qr=action;b.textContent=label;b.setAttribute('aria-label',label);
   b.onclick=()=>perform(action,value);
   tools.append(b);
  }
  tools.onpointerdown=e=>{if(e.button===0)e.preventDefault()};
  tools.onpointerenter=()=>{clearTimeout(leaveTimer);clearTimeout(hoverTimer)};
  if(saved){
   tools.onpointerleave=deferLeave;
   tools.addEventListener('focusout',deferLeave);
   tools.quote=value;
  }
  document.body.append(tools);bar=tools;
  const width=tools.offsetWidth, height=tools.offsetHeight, margin=8;
  const top=Math.max(margin,(document.querySelector('.read-head')?.getBoundingClientRect().bottom||0)+4);
  const above=first.top-height-margin, below=last.bottom+margin;
  const under=above<top && below+height<=innerHeight-margin;
  const line=under?last:first;
  const x=Math.min(document.documentElement.clientWidth-width-margin,line.left+(line.width-width)/2);
  const y=under?below:Math.max(top,above);
  tools.style.left=Math.max(margin,x)+'px';
  tools.style.top=Math.min(y,innerHeight-height-margin)+'px';
 }
 function selectedRange(){
  const s=getSelection();
  if(!root?.isConnected || !s || s.isCollapsed || s.rangeCount!==1)return;
  const range=s.getRangeAt(0);
  if(root.contains(range.commonAncestorContainer))return range;
 }
 const busy=()=>dragging || document.querySelector('dialog[open],#quick-menu:not([hidden])');
 function showSelection(){
  const range=selectedRange(), r=record();
  if(!range || !r || !window.Quotes || busy())return;
  const bounds=root.getBoundingClientRect();
  const lines=Array.from(range.getClientRects()).filter(b=>b.width && b.height && b.bottom>Math.max(0,bounds.top) && b.top<Math.min(innerHeight,bounds.bottom));
  if(!lines.length)return;
  const draft=draftFor(range,r);
  if(draft)floatingTools(draft,lines[0],lines.at(-1));
 }
 function scheduleSelection(){
  if(!root)return;
  if(!bar?.quote || selectedRange())dismiss();
  if(!dragging && selectedRange())selectTimer=setTimeout(showSelection,110);
 }
 function deferLeave(){
  clearTimeout(hoverTimer);clearTimeout(leaveTimer);
  if(bar?.quote)leaveTimer=setTimeout(()=>{
   if(!bar?.matches(':hover,:focus-within'))dismiss();
  },440);
 }
 function showMark(x,y){
  if(!root?.isConnected || !marks.length || busy() || !getSelection()?.isCollapsed)return;
  const hit=document.caretPositionFromPoint?.(x,y);
  const caret=hit?null:document.caretRangeFromPoint?.(x,y);
  const node=hit?.offsetNode||caret?.startContainer, offset=hit?.offset??caret?.startOffset;
  for(const {item,range} of marks){
   if(node && !range.isPointInRange(node,offset))continue;
   const line=Array.from(range.getClientRects()).find(b=>x>=b.left && x<=b.right && y>=b.top && y<=b.bottom+2);
   if(!line)continue;
   clearTimeout(leaveTimer);
   if(bar?.quote!==item)floatingTools(item,line,line,true);
   return;
  }
  deferLeave();
 }
 function hover(e){
  if(!marks.length || e.pointerType!=='mouse' || e.buttons || dragging)return;
  clearTimeout(hoverTimer);
  if(e.target.closest(exclude))return deferLeave();
  hoverTimer=setTimeout(()=>showMark(e.clientX,e.clientY),bar?.quote?55:210);
 }
 function press(e){
  if(!marks.length || e.defaultPrevented || e.button!==0 || e.target.closest('a,summary,'+exclude))return;
  showMark(e.clientX,e.clientY);
 }
 document.addEventListener('pointerdown',e=>{
  if(!root || bar?.contains(e.target))return;
  dismiss();
  dragging=e.button===0 && root.contains(e.target);
 },true);
 document.addEventListener('pointerup',()=>{
  if(!dragging)return;
  dragging=false;scheduleSelection();
 },true);
 document.addEventListener('pointercancel',()=>{dragging=false},true);
 document.addEventListener('selectionchange',scheduleSelection);
 document.addEventListener('keydown',e=>{
  if(!root || e.isComposing || busy() || e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(e.key==='Escape' && bar){
   e.preventDefault();e.stopImmediatePropagation();dismiss();
  }
  // Let the browser extend a selection, without the host treating it as page navigation.
  if(e.shiftKey && ['ArrowLeft','ArrowRight'].includes(e.key) && root.contains(getSelection()?.anchorNode)){
   e.stopPropagation();
  }
 },true);
 // Selection can trigger an automatic scroll just before the toolbar is measured.
 document.addEventListener('scroll',()=>{
  if(bar)dismiss();
  else if(root)clearTimeout(hoverTimer);
 },true);
 window.addEventListener('resize',dismiss);
 window.addEventListener('blur',()=>{dragging=false;dismiss()});

 function listDialog(){
  const r=record(), items=r && itemsFor(r);
  if(!items?.length)return;
  modal('本文金句','<div class="qr-list"></div>','qr-dialog');
  const list=document.querySelector('#panel .qr-list');
  for(const item of items){
   const button=document.createElement('button'), label=document.createElement('small'), text=document.createElement('span');
   button.type='button';button.dataset.qr='locate';
   label.textContent=[modeLabel(item.anchor.mode,r),item.anchor.heading].filter(Boolean).join(' · ');
   text.textContent=item.text;
   button.append(label,text);
   button.onclick=()=>{list.closest('dialog').close();perform('locate',item)};
   list.append(button);
  }
 }
 function updateMenu(items){
  const menu=document.querySelector('#quick-menu .menu-list')||document.querySelector('#panel [data-copy-body]')?.closest('.menu-list');
  if(!menu)return;
  let entry=menu.querySelector('[data-qr=list]');
  if(!items.length){entry?.remove();return}
  if(!entry){
   entry=document.createElement('button');entry.type='button';entry.dataset.qr='list';
   entry.append('本文金句 ',document.createElement('small'));entry.onclick=listDialog;
   menu.prepend(entry);
  }
  entry.lastElementChild.textContent='· '+items.length;
 }
 function updateSettings(){
  const settings=document.querySelector('#settings');
  if(!settings || !registry || !window.Quotes)return;
  let toggle=settings.querySelector('[data-qr=marks]');
  if(!toggle){
   const row=document.createElement('div');row.className='size qr-setting';
   toggle=document.createElement('button');toggle.type='button';toggle.dataset.qr='marks';
   toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','金句下划线');
   toggle.onclick=()=>{prefs.quoteMarks=!enabled();save('reader',prefs);refresh()};
   row.append('金句下划线',toggle);settings.append(row);
  }
  toggle.setAttribute('aria-checked',String(enabled()));
 }
 // A route can replace the entire reader without calling changeMode on exit.
 const observer=new MutationObserver(()=>{
  if(!root?.isConnected || index){index=null;refresh()}
 });
 function refresh(){
  const r=record(), next=r?document.querySelector(scope):null;
  if(root!==next){
   observer.disconnect();
   root?.removeEventListener('pointermove',hover);
   root?.removeEventListener('pointerleave',deferLeave);
   root?.removeEventListener('click',press);
   dismiss();root=next;index=null;dragging=false;
   clearTimeout(flashTimer);if(registry)registry.delete(jumpKey);
   if(root){
    root.addEventListener('pointermove',hover);
    root.addEventListener('pointerleave',deferLeave);
    root.addEventListener('click',press);
    observer.observe(root,{subtree:true,childList:true,characterData:true});
    const app=document.querySelector('#app');
    if(app)observer.observe(app,{childList:true});
   }
  }else if(observer.takeRecords().length)index=null;
  const items=r?itemsFor(r):[];
  if(r){updateSettings();updateMenu(items)}
  paint(items);
  if(bar?.quote && !marks.some(m=>m.item===bar.quote))dismiss();
 }
 return {refresh,jump};
})();
