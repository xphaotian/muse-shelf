import {$,el,message,run} from './study.js';
// A part is a PDF page (1-based), e-book section (0-based) or one flowing document.
// The same text projection drives search, highlighting, excerpts and exact relocation.
const blocks='p,li,div,h1,h2,h3,h4,h5,h6,td,th,section,blockquote,pre,article,figcaption';
export function project(root){
 const doc=root.ownerDocument,walk=doc.createTreeWalker(root,5,{acceptNode:n=>
  n.nodeType===3?1:n.matches('script,style,noscript,button,textarea,svg,[hidden],rt')?2:n.matches('br')?1:3});
 const chunks=[],runs=[];
 let n,prev,len=0;
 while(n=walk.nextNode()){
  if(n.nodeType===1){chunks.push('\n');len++;continue}
  if(!n.length)continue;
  const block=n.parentElement.closest(blocks);
  if(prev&&block!==prev&&chunks.at(-1)!=='\n'){chunks.push('\n');len++}
  prev=block;
  runs.push({n,l:len,r:len+n.length});chunks.push(n.data);len+=n.length;
 }
 const text=chunks.join('');
 const fromRange=r=>{
  let first,end;
  for(const run of runs){
   if(!r.intersectsNode(run.n)){if(first!=null)break;continue}
   first??=run.l+(r.startContainer===run.n?r.startOffset:0);
   end=run.l+(r.endContainer===run.n?r.endOffset:run.n.length);
  }
  if(first==null)return;
  const raw=text.slice(first,end),start=first+raw.length-raw.trimStart().length;
  return excerpt(text,start,start+raw.trim().length);
 };
 const range=a=>{
  const pos=resolve(text,a);
  if(pos==null)return;
  const first=runs.find(x=>x.r>pos),last=runs.find(x=>x.r>=pos+a.exact.length);
  if(!first||!last)return;
  const r=doc.createRange();r.setStart(first.n,Math.max(0,pos-first.l));r.setEnd(last.n,Math.max(0,pos+a.exact.length-last.l));
  return r;
 };
 return {text,fromRange,range};
}
function excerpt(text,start,end){
 return {start:String(start),exact:text.slice(start,end),before:text.slice(Math.max(0,start-70),start).replace(/^[\uDC00-\uDFFF]/,''),
  after:text.slice(end,end+70).replace(/[\uD800-\uDBFF]$/,'')};
}
export function joinSpan(text,a,b){
 const start=resolve(text,a),at=resolve(text,b);
 if(start==null||at==null||at<start+a.exact.length)return;
 return excerpt(text,start,at+b.exact.length);
}
export function resolve(text,a){
 if(!a.exact)return;
 const offset=Number(a.start);
 const context=i=>(!a.before||text.slice(0,i).endsWith(a.before))&&(!a.after||text.startsWith(a.after,i+a.exact.length));
 if(Number.isSafeInteger(offset)&&offset>=0&&text.startsWith(a.exact,offset)&&context(offset))return offset;
 let found;
 for(let i=text.indexOf(a.exact);i>=0;i=text.indexOf(a.exact,i+1)){
  if(!context(i))continue;
  if(found!=null)return;
  found=i;
 }
 return found;
}
export function* textHits(text,q){
 if(!q)return;
 const needle=q.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&').replace(/\s+/g,'\\s+');
 for(const m of text.matchAll(new RegExp(needle,'giu')))yield excerpt(text,m.index,m.index+m[0].length);
}
function client(rect,doc){
 const f=doc.defaultView.frameElement;
 if(doc===document||!f)return rect;
 const box=f.getBoundingClientRect(),sx=box.width/Math.max(1,f.offsetWidth),sy=box.height/Math.max(1,f.offsetHeight);
 return new DOMRect(box.x+rect.x*sx,box.y+rect.y*sy,rect.width*sx,rect.height*sy);
}
export function selectionTools(ui){
 const bubble=$('#bubble'),roots=new Map(),bound=new WeakSet();
 let timer,hover,dragging=false,active,flash,pending;
 ui.cancelSpan=()=>{
  if(!pending)return false;
  pending=null;$('#span-quote')?.remove();return true;
 };
 const clear=()=>{clearTimeout(timer);clearTimeout(hover);bubble.hidden=true;active=null};
 function paint(entry){
  const {root,part}=entry,w=root.ownerDocument.defaultView;
  if(!w)return;
  const rows=ui.quotes().filter(q=>+q.anchor.part===part);
  entry.marks=rows.map(q=>({q,r:(entry.map??=project(root)).range(q.anchor)})).filter(m=>m.r);
  refreshMarks(w);
 }
 function refreshMarks(w){
  if(!w?.CSS?.highlights)return;
  // PDF text layers share a document. A newly rendered page must not erase earlier marks.
  const set=[...roots.values()].filter(v=>v.root.ownerDocument.defaultView===w).flatMap(v=>(v.marks||[]).map(m=>m.r));
  if(set.length&&ui.host.prefs.quoteMarks!==false)w.CSS.highlights.set('mine',new w.Highlight(...set));
  else w.CSS.highlights.delete('mine');
 }
 ui.paint=()=>{for(const entry of roots.values())paint(entry);ui.showQuotes?.()};
 ui.locate=async a=>{
  clear();
  const part=Number(a.part);
  await ui.actions.part(part);
  const entry=roots.get(part);
  const r=entry&&(entry.map??=project(entry.root)).range(a);
  if(!r)throw Error('未能唯一定位原句，摘录仍然保留');
  await ui.actions.reveal(r,part);
  const w=entry.root.ownerDocument.defaultView;
  if(w?.CSS?.highlights){
   w.CSS.highlights.set('here',new w.Highlight(r));
   clearTimeout(flash);flash=setTimeout(()=>w.CSS?.highlights?.delete('here'),2400);
  }
 };
 function show(entry,r,item){
  clear();
  const {root,part}=entry,doc=root.ownerDocument,box=ui.stage.getBoundingClientRect();
  const rect=[...r.getClientRects()].map(x=>client(x,doc)).find(b=>b.width>0&&b.height>0&&b.right>=box.left&&b.left<=box.right&&b.top<box.bottom&&b.bottom>=box.top);
  if(!rect)return;
  let draft=item;
  if(!draft){
   let a=(entry.map??=project(root)).fromRange(r);
   if(!a?.exact)return;
   if(pending){
    if(part!==pending.part){ui.cancelSpan();message('跨页摘录仅限同一章，已取消起点');return}
    a=joinSpan(entry.map.text,pending.anchor,a);
    if(!a){message('请在起点之后选择结尾，或按 Esc 取消');return}
    ui.cancelSpan();
   }
   if(a.exact.length>32000){message('请将摘录控制在 32000 字以内');return}
   const heading=entry.label?.(r)||ui.pos?.label||'';
   const anchor={mode:'book',article:'BK_'+ui.key,part:String(part),...a,heading,author:ui.author,bookTitle:ui.title,format:ui.ext,stamp:new Date().toISOString()};
   draft={anchor,source:'《'+ui.title+'》'+(ui.author?' · '+ui.author:''),context:'',text:a.exact,tags:[]};
  }
  const saved=item||ui.quotes().find(q=>q.anchor.part===draft.anchor.part&&q.anchor.start===draft.anchor.start&&q.anchor.exact===draft.anchor.exact);
  active=saved?.id;
  bubble.replaceChildren();
  function option(label,fn){
   bubble.append(el('button',label,async()=>{clear();await fn()}));
  }
  if(saved){
   if(saved.context)bubble.append(el('span',saved.context));
   option('查看金句',()=>ui.host.showQuote(saved));
   option('想法',()=>ui.thought(saved));
  }else{
   option('收为金句',async()=>{if(await ui.save(draft))doc.getSelection()?.removeAllRanges()});
   option('写想法',()=>ui.thought(draft));
  }
  if(ui.type==='ebook'&&!ui.actions.fixed&&ui.style.layout!=='scroll'){
   option('跨页',async()=>{
    ui.cancelSpan();pending={part,anchor:draft.anchor};
    doc.getSelection()?.removeAllRanges();
    const bar=el('div','选到哪里结束？同一章内可继续翻页　');bar.id='span-quote';
    bar.append(el('button','取消',ui.cancelSpan));document.body.append(bar);
    try{await ui.actions.step(1)}catch(e){ui.cancelSpan();throw e}
   });
  }
  option('复制',()=>ui.copy(draft.text));
  option(ui.host.steward?.label||'交给 AI',()=>ui.assist(draft));
  option('···',()=>ui.more(saved||draft));
  bubble.hidden=false;
  const w=bubble.offsetWidth,h=bubble.offsetHeight,top=rect.top-h-9;
  bubble.style.left=ui.clamp(rect.left+Math.min(rect.width,320)/2-w/2,8,innerWidth-w-8)+'px';
  bubble.style.top=ui.clamp(top>8?top:rect.bottom+9,8,innerHeight-h-8)+'px';
 }
 function schedule(doc){
  if(dragging||$('#drawer').open||ui.actions.clipping?.())return;
  clearTimeout(timer);
  const s=doc.getSelection();
  if(!s||s.isCollapsed||s.rangeCount!==1){if(!active)clear();return}
  const range=s.getRangeAt(0).cloneRange();
  const entry=[...roots.values()].find(b=>b.root.contains(range.commonAncestorContainer));
  if(entry)timer=setTimeout(()=>show(entry,range),100);
 }
 function observe(doc){
  if(bound.has(doc))return;
  bound.add(doc);
  if(doc!==document){
   const css=doc.createElement('style');css.textContent='::highlight(mine){text-decoration:underline #cb9949; background-color:#cb994913}::highlight(here){background-color:#cb994980}';doc.head?.append(css);
   doc.addEventListener('pointerdown',ui.pointer);
  }
  doc.addEventListener('pointerdown',e=>{
   if(doc===document&&bubble.contains(e.target))return;
   clear();dragging=e.button===0;
  },true);
  doc.addEventListener('pointerup',()=>{dragging=false;schedule(doc)},true);
  doc.addEventListener('pointercancel',()=>dragging=false);
  doc.addEventListener('selectionchange',()=>schedule(doc));
  doc.addEventListener('scroll',clear,true);
  doc.addEventListener('wheel',clear,{passive:true});
  doc.addEventListener('pointermove',e=>{
   if(dragging||!doc.getSelection()?.isCollapsed||bubble.contains(e.target)||ui.actions.clipping?.())return;
   const entry=[...roots.values()].find(b=>b.root.contains(e.target));
   const match=entry?.marks?.find(m=>[...m.r.getClientRects()].some(b=>e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom+3));
   clearTimeout(hover);
   if(match){if(active!==match.q.id)hover=setTimeout(()=>show(entry,match.r,match.q),210)}
   else if(active)hover=setTimeout(clear,300);
  });
 }
 bubble.onpointerdown=e=>e.preventDefault();
 bubble.onpointerenter=()=>clearTimeout(hover);
 bubble.onpointerleave=()=>{if(active)hover=setTimeout(clear,300)};
 ui.bind=(root,part,label)=>{
  if(!root)return;
  if(pending&&pending.part!==part){ui.cancelSpan();message('已到下一章，跨页摘录只保留同一章的内容')}
  if(ui.type!=='pdf'&&!ui.actions.fixed)roots.clear();
  const entry={root,part,label};
  roots.set(part,entry);
  observe(root.ownerDocument);paint(entry);
 };
 ui.unbind=part=>{
  const entry=roots.get(part);
  roots.delete(part);
  if(entry)refreshMarks(entry.root.ownerDocument.defaultView);
  clear();
 };
 ui.clearSelection=clear;
 window.addEventListener('resize',clear);
 observe(document);
}
