'use strict';
window.Bookcase=(()=>{
 const R=BookRoom;
 let filter='',order=setting('shelf-order','read');
 function booksWithNotes(){
  const positions=new Map(R.progress().map(x=>[x.key,x]));
  const byBook=new Map();
  for(const q of Quotes.items){
   const key=q.anchor?.article?.slice(3);if(!key)continue;
   if(!byBook.has(key))byBook.set(key,[]);
   byBook.get(key).push(q);
  }
  return b=>details(b,positions.get(b.key)||null,byBook.get(b.key)||[]);
 }
 function details(b,p=R.progress().find(x=>x.key===b.key),q=R.quotes(b.key)){
  return {...b,p,q,percent:p?Math.min(100,Math.round(p.fraction*100)):0};
 }
 const part=b=>b.p?esc(b.p.label||'上次阅读')+'　·　'+b.percent+'%':'未读';
 const meta=b=>[b.author,b.format.toUpperCase(),b.q.length?b.q.length+' 条摘录':''].filter(Boolean).map(esc).join('　·　');
 const color=b=>/^\d{1,3} \d{1,3} \d{1,3}$/.test(b.ink)?'--cover-color:rgb('+b.ink+')':'';
 const cover=b=>R.jacket(b).replace('<img ','<img loading="lazy" decoding="async" ');
 function locate(b){
  const paths=R.links(b).map(l=>[Stacks.folder('@'+l.id)?.handle.name,l.path].filter(Boolean).join(' / '));
  return paths.join('、')||b.name;
 }
 function detail(book){
  const b=details(book),c=b.chapters||[],marks=privateMode()?[]:setting('markers-'+b.key,[]);
  modal('书籍详情',`<section class="bc-details"><div>${cover(b)}<div><h3>${esc(b.title)}</h3><small>${meta(b)}</small><p>${part(b)}</p></div></div>
  <p>${esc(b.description||'')}</p>
  <button data-read class="primary">${b.p?'继续阅读':'开始阅读'} ${icon('go')}</button>
  ${b.volume?'<button data-bind>调整章节</button>':''}
  <div class="bc-info">${esc(locate(b))}</div>
  <details><summary>章节目录</summary>${c.length?c.map(esc).join('<br>'):'打开后点「目录」查看原书章节'}${c.length===80?'<br>完整目录见书内':''}</details>
  <details><summary>我的书签 · ${marks.length}</summary>${marks.map(m=>esc(m.label)+'　'+Math.round(m.fraction*100)+'%').join('<br>')}</details>
  <details><summary>金句与想法 · ${b.q.length}</summary>${b.q.map((q,i)=>`<button data-quote-index="${i}">${esc(q.text)}${q.context?'<em>'+esc(q.context)+'</em>':''}</button>`).join('')}</details>
  <button data-remove>移出书架</button></section>`,'st-dialog');
  $('[data-read]').onclick=R.guard(()=>{panel.close();return R.read(b.key)});
  if(b.volume)$('[data-bind]').onclick=R.guard(()=>Volumes.prepare(b.volume));
  panel.querySelectorAll('[data-quote-index]').forEach(el=>el.onclick=R.guard(()=>{panel.close();return R.read(b.key,b.q[el.dataset.quoteIndex].anchor)}));
  $('[data-remove]').onclick=R.guard(async()=>{
   if(!confirm('从书架及关联目录列表移出《'+b.title+'》？不删除原件、进度、收藏和摘录。'))return;
   if(b.volume)Volumes.hide(b.volume);
   else{await R.remove(b);await Stacks.refresh()}
   panel.close();gallery();
  });
 }
 function grid(root,rows,view,step=48){
  const cards=document.createElement('div');cards.className='bc-grid bc-'+view;
  const more=document.createElement('button');more.className='more';
  root.replaceChildren(cards,more);let shown=0;
  if(!rows.length)cards.innerHTML='<p class="empty">没有匹配的书籍</p>';
  function draw(){
   const page=rows.slice(shown,shown+step),withNotes=booksWithNotes();
   cards.insertAdjacentHTML('beforeend',page.map(item=>{
    const b=item.q?item:withNotes(item),desc=b.description||b.q[0]?.text||b.chapters?.slice(0,3).join(' / ')||'';
    return `<div class="bc-card" style="${color(b)}"><button data-open="${b.key}" title="打开《${esc(b.title)}》">
     ${cover(b)}<span class="bc-copy"><strong>${esc(b.title)}</strong>
     <small>${meta(b)}</small><span>${esc(desc)}</span>
     <small>${part(b)}</small>${b.p?`<i><u style="width:${b.percent}%"></u></i>`:''}</span></button>
     <button data-detail="${b.key}" aria-label="查看《${esc(b.title)}》详情" title="书籍详情">•••</button></div>`;
   }).join(''));
   shown+=page.length;more.hidden=shown>=rows.length;more.textContent='再看 '+Math.min(step,rows.length-shown)+' 本 ↓';
  }
  more.onclick=draw;draw();
  cards.onclick=R.guard(e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.open)return R.read(b.dataset.open);
   if(b.dataset.detail)detail(rows.find(x=>x.key===b.dataset.detail));
  });
  cards.oncontextmenu=e=>{
   const b=e.target.closest('.bc-card');if(!b)return;e.preventDefault();b.querySelector('[data-detail]').click();
  };
 }
 async function render(auto=true){
  if(!Stacks.enabled('@shelf'))return Stacks.go('');
  document.title=Stacks.name('@shelf')+' · 灵感收藏馆';
  const scroll=page==='study'?window.scrollY:0;
  const draw=()=>`<section class="intro sr-intro"><div class="label"><i></i> READING ROOM</div>
  <h1>${esc(Stacks.name('@shelf'))} <span class="count"></span></h1>
  <div class="sr-actions"><button data-books>打开文件</button><button id="sr-dir">${icon('folder',16)} 关联文件夹</button>
  <button id="sr-add" class="primary">＋ 加入藏书</button></div></section>
  <section class="sr-room"><div id="sr-note" role="status"></div><div id="sr-current"></div>
  <div class="sr-row"><h2>我的藏书</h2><label>${icon('search',16)}<input type="search" placeholder="书名、作者或摘录" aria-label="搜索书架"></label>
  <select aria-label="排序"><option value="read">最近阅读</option><option value="new">最近加入</option><option value="title">按书名</option><option value="quote">摘录最多</option></select>
  <div class="views">${['illustrated','classic','compact'].map((v,i)=>`<button data-bc="${v}">${['图文','封面','列表'][i]}</button>`).join('')}</div></div>
  <div id="sr-grid"></div></section>`;
  const gen=++renderId;
  try{
   await Promise.all([Stacks.ready(),Quotes.poll(true)]);if(page!=='study'||readId||gen!==renderId)return;
   app.innerHTML=draw();
   $('#sr-add').onclick=R.guard(()=>R.select(true,rows=>R.add(rows)));
   $('#sr-dir').onclick=R.guard(Stacks.pick);
   const list=Stacks.books().map(booksWithNotes()),first=list.filter(b=>b.p).sort((a,b)=>b.p.time-a.p.time)[0];
   $('.sr-intro .count').textContent=list.length+' 本';
   if(first){
    const b=first,quote=b.q.at(-1)?.text;
    $('#sr-current').innerHTML=`<button style="${color(b)}">${cover(b)}<span class="sr-resume"><small>继续阅读</small><b>${esc(b.title)}</b><span>${[esc(b.author),part(b)].filter(Boolean).join('　·　')}</span>
     ${quote&&!privateMode()?'<span class="bc-quote">“'+esc(quote.slice(0,120))+'”</span>':''}<i><u style="width:${b.percent}%"></u></i></span>${icon('go',25)}</button>`;
    $('#sr-current button').onclick=R.guard(()=>R.read(b.key));
   }
   const input=$('.sr-row input'),sort=$('.sr-row select'),gridEl=$('#sr-grid');
   const alert=[...Stacks.status.values()].find(Boolean);
   if(alert){$('#sr-note').innerHTML=esc(alert)+'　<button>管理目录 →</button>';$('#sr-note button').onclick=()=>Stacks.manage()}
   input.value=filter;sort.value=order;
   function paint(){
    const q=filter.trim().toLowerCase(),view=setting('book-view','illustrated');
    for(const b of $$('[data-bc]'))b.ariaPressed=String(b.dataset.bc===view);
    const rows=list.filter(b=>!q||[b.name,b.title,b.author,b.description,...b.q.map(x=>x.text+' '+x.context)].join(' ').toLowerCase().includes(q));
    rows.sort((a,b)=>order==='title'?a.title.localeCompare(b.title,'zh',{numeric:true}):(order==='read'?((b.p?.time||0)-(a.p?.time||0)):order==='quote'?b.q.length-a.q.length:0)||b.added-a.added);
    if(list.length)grid(gridEl,rows,view);
    else{
     gridEl.innerHTML=`<div class="sr-empty">${icon('books',40)}<h3>把放书的文件夹连到这里</h3><p>原书还在原处。以后放进文件夹的新书，也会出现在这里。</p><button class="primary">关联本地文件夹</button></div>`;
     gridEl.querySelector('button').onclick=R.guard(Stacks.pick);
    }
   }
   input.oninput=()=>{filter=input.value;paint()};
   sort.onchange=()=>{order=sort.value;save('shelf-order',order);paint()};
   for(const b of $$('[data-bc]'))b.onclick=()=>{save('book-view',b.dataset.bc);paint()};
   paint();scrollTo(0,scroll);if(auto)Stacks.rescan();
  }catch(e){if(page==='study')app.innerHTML='<p class="empty">书架暂不可用 · '+esc(e.message)+'</p>'}
 }
 let renderId=0;
 return {render,grid,detail};
})();
