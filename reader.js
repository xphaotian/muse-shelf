'use strict';
let prefs={face:'regular',size:19,width:920,...setting('reader',{})};
if(!prefs.measureVersion){prefs.width=({600:560,680:920,780:1260})[prefs.width]||prefs.width;prefs.measureVersion=5}
let modes={},lastScroll=0;
const faceNames={light:'黑体 Light',regular:'黑体 Regular',medium:'黑体 Medium',song:'宋体'};
async function nameInstalledFaces(){
 const has=async family=>{try{return (await document.fonts.load(`400 16px ${family}`)).length>0}catch{return false}};
 const sans=await has('PF')?'苹方':'思源黑体';
 Object.assign(faceNames,{light:sans+' Light',regular:sans+' Regular',medium:sans+' Medium',song:await has('Yue')?'方正清刻本悦宋':await has('MoonSong')?'乐米月萤宋':'思源宋体'});
 for(const el of $$('[data-face]'))el.textContent=faceNames[el.dataset.face];
}
nameInstalledFaces();
const modeNames={literal:'Markdown',layout:'原始排版',full:'原文',digest:'摘录',note:'蒸馏',raw:'条目',recap:'纪要',text:'逐字稿',video:'视频',videoCompare:'视频对照'};
const normal=s=>String(s||'').replace(/\r+\n/g,'\n').replace(/\r/g,'\n').trim();
function markdown(raw,r){
 const files=new Map(r.images.map(f=>[f.split('/').pop(),f]));
 const renderer=new marked.Renderer();
 renderer.image=({href,text})=>{
  let name=href.split('/').pop();try{name=decodeURIComponent(name)}catch{}
  let file=files.get(name);return file?`<img src="${esc(urlFor(file))}" alt="${esc(text)}" loading="lazy">`:'';
 };
 renderer.link=({href,tokens})=>{const label=renderer.parser.parseInline(tokens);return /^https?:\/\//i.test(href)?`<a target="_blank" rel="noopener noreferrer" href="${esc(href)}">${label}</a>`:label};
 renderer.html=({text})=>/^<br\s*\/?>$/i.test(text)?'<br>':'';
 let src=normal(raw).replace(/^([一二三四五六七八九十]+、[^\n]{3,40})$/gm,'## $1');
 src=src.replace(/^> 原文链接：<https?:\/\/[^\n]+\n+/,'');
 return marked.parse(src,{renderer,gfm:true,async:false});
}
function applyPrefs(){
 app.style.setProperty('--fs',prefs.size+'px');app.style.setProperty('--measure',prefs.width+'px');app.dataset.font=prefs.face;
 $$('.type-choices button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.face===prefs.face));
 $$('[data-width]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.width)===prefs.width));
 const w=$('#fr-width');
 if(w){
  w.value=prefs.width;$('#fr-measure').textContent=prefs.width+' px';
  w.oninput=()=>$('#fr-measure').textContent=w.value+' px';
  w.onchange=()=>readerClick({dataset:{width:w.value}});
  w.ondblclick=()=>readerClick({dataset:{width:920}});
 }
 $$('[data-paper]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.paper===doc.dataset.tone));
 $('#current').textContent=prefs.size+' px';save('reader',prefs);
}
function settingsPanel(){return `<aside id="settings" popover><strong>阅读外观</strong><div class="type-choices">${Object.entries(faceNames).map(([id,t])=>`<button data-face="${id}">${t}</button>`).join('')}</div>
 <div class="size">字号 <button data-size="-1">A−</button><span id="current"></span><button data-size="1">A＋</button></div><div class="size">行宽 ${[560,920,1260].map((w,i)=>`<button data-width="${w}">${['窄','标准','宽'][i]}</button>`).join('')}</div><div class="size">自选 <input type="range" id="fr-width" aria-label="自定义版心宽度" title="双击恢复标准" min="460" max="1500" step="10" value="${prefs.width}"><span id="fr-measure"></span></div><div class="size">纸张 <button data-paper="light">暖白</button><button data-paper="green">护眼绿</button><button data-paper="dark">深墨</button></div></aside>`}
let current='',frameY=0,frameTarget=null,pin=setting('pinned',false),dockLib='',dockTimer;
function contents(r){
 const values={note:r.note,recap:r.htmlText||r.recapText||(r.hasRecap?'HTML 纪要':''),full:window.OTT_FULL?.[r.id],text:r.transcript,raw:r.raw,digest:r.raw?r.digest:''};
 if(r.external){values.layout=r.layout;values.literal=r.raw;}
 // An empty local source still has an editing target. Don't invent modes
 // for absent files, transcripts, derived views or a second blank literal tab.
 return Object.fromEntries(Object.entries(values).filter(([key,s])=>{
  if(typeof s!=='string')return false;
  if(s.trim())return true;
  const file=key==='raw'?r.local?.entry:key==='full'?r.local?.full:null;
  return !!file&&/\.(?:md|markdown)$/i.test(file);
 }));
}
function frameSend(obj){$('#recap')?.contentWindow?.postMessage(obj,'*')}
function toc(heads,frame=false){
 const html=heads.map((s,i)=>s.trim()?`<button data-${frame?'section':'jump'}="${frame?i:'h'+i}" title="${esc(s)}">${esc(s)}</button>`:'').join('');
 $('#chapters').innerHTML=html;$('.toc').hidden=!html;$('#mobile-toc').hidden=!html;$('#mobile-list').innerHTML=html;
}
window.addEventListener('message',ev=>{
 if(!$('#recap')||ev.source!==$('#recap').contentWindow||!ev.data?.muse)return;
 const m=ev.data;
 if(m.ready){$('#progress').style.transform='scaleX(0)';frameSend({type:'wb-scheme',mode:doc.dataset.tone,tone:doc.dataset.tone,...frameTarget});frameTarget=null;if(current==='recap')toc(m.heads,true)}
 if(m.activity==='point')Campfire.reader.move();
 if(m.activity==='scroll')Campfire.reader.reset();
 if(m.move)move(m.move);
 if(m.search)searchPanel('here');
 if(m.y!=null&&$('#recap')){
  frameY=m.y;$('#percent').textContent=Math.round(m.progress*100)+'%';$('#progress').style.transform=`scaleX(${m.progress})`;
  $$('#chapters button').forEach(b=>b.classList.toggle('active',+b.dataset.section===m.section));
 }
});
// Store each tab independently. A legacy {mode,y} entry remains usable.
let progressBook={},available=[],clipIndex=0;
const isVideoMode=k=>k==='video'||k==='videoCompare';
function remember(){
 if(!readId||!current||!$('.prose')||Quotes.previewing())return;
 const text=$('.article-text'),video=$('#movie');
 const position=progressBook[current]={y:scrollY};
 if(document.body.classList.contains('split'))position.text=text?.scrollTop||0;
 if($('#recap'))position.frame=frameTarget?.y??frameY;
 if(video&&video.readyState){
  progressBook.clip=clipIndex;
  (progressBook.times??={})[clipIndex]=video.ended?0:video.currentTime;
 }
 if(privateMode())return;
 const all=setting('positions',{});
 all[readId]={...all[readId],mode:current,y:position.frame??position.y,tabs:progressBook};save('positions',all);
}
function addCopy(parent,label,value,cls){
 const button=document.createElement('button');button.type='button';button.dataset.copyBlock='';button.className=cls;
 button.copyValue=value;button.textContent=label;parent.prepend(button);
}
function enhanceText(text,r){
 for(const block of text.querySelectorAll('blockquote,pre')){
  if(block.closest('blockquote')!==block&&block.closest('blockquote'))continue;
  const value=block.innerText.trim();if(!value)continue;
  const shots=[...block.querySelectorAll('p')].filter(p=>/^镜头\s*\d+/.test(p.textContent.trim()));
  const bulk=shots.length>1;
  if(bulk||block.matches('pre')||value.length>65||/提示词|prompt/i.test(value)){
   addCopy(block,bulk?`复制全部 ${shots.length} 个镜头`:'复制',value,'copy-group');
   if(bulk)for(const shot of shots)addCopy(shot,'复制本条',shot.innerText.trim(),'copy-one');
  }
 }
 if(r.videos.length)for(const p of text.querySelectorAll('p')){
  if(!/^\s*\[视频\]/.test(p.textContent))continue;
  const name=p.textContent.replace(/^\s*\[视频\]\s*/,'').trim();
  const exact=r.videos.findIndex(f=>f.endsWith('/'+name));
  const time=name.match(/\d{12}/)?.[0],matching=time?r.videos.filter(f=>f.includes(time)):[];
  const i=exact>=0?exact:r.videos.length===1?0:matching.length===1?r.videos.indexOf(matching[0]):-1;
  p.innerHTML=`<button class="open-clip" data-play-clip="${i}">▷ ${i<0?'选择视频':'观看视频'+(r.videos.length>1?' '+(i+1):'')}</button>`;
 }
}
function videoPane(r){
 const files=r.videos;
 clipIndex=Math.min(progressBook.clip||0,files.length-1);
 const section=document.createElement('section');section.className='cinema';
 section.innerHTML=`<div class="film-heading"><span>${esc(r.title)}</span>${files.length>1?`<select id="clips" aria-label="选择视频">${files.map((f,i)=>`<option value="${i}">视频 ${two(i+1)} / ${two(files.length)}</option>`).join('')}</select>`:''}</div>
 <video id="movie" controls playsinline preload="auto"></video><div class="film-caption"><span></span><a download>保存视频</a></div><p class="movie-error" hidden>此浏览器无法播放该文件，可保存后用本机播放器打开。</p>`;
 const player=section.querySelector('video'),picker=section.querySelector('select');
 const load=i=>{
  clipIndex=i;if(picker)picker.value=String(i);
  section.querySelector('.movie-error').hidden=true;
  const file=files[i];section.querySelector('.film-caption span').textContent=file.split('/').pop();
  section.querySelector('a').href=player.src=urlFor(file);
  player.onloadedmetadata=()=>{const time=progressBook.times?.[i];if(time>0&&time<player.duration)player.currentTime=time};
  player.onerror=()=>section.querySelector('.movie-error').hidden=false;
 };
 if(picker)picker.onchange=()=>{remember();load(Number(picker.value))};
 load(clipIndex);return section;
}
function highlight(body,q,hit){
 const tree=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);let n,idx=0,first;
 while(n=tree.nextNode()){
  let i=0;const s=n.data.toLowerCase();
  while((i=s.indexOf(q,i))>=0){
   first??=[n,i];if(idx++===hit)return mark(n,i);i+=q.length;
  }
 }
 if(first)mark(...first);else toast('已打开相关内容，匹配位于源文件标记中');
 function mark(node,i){const m=document.createElement('mark');node.splitText(i);node.nextSibling.splitText(q.length);m.textContent=node.nextSibling.data;node.nextSibling.replaceWith(m);m.scrollIntoView({block:'center',behavior:'instant'})}
}
function changeMode(key,hit=null){
 const r=records.get(readId);if(!r||!available.includes(key))return;
 if(current&&current!==key)window.Zabu?.hide();
 const playing=$('#movie')&&!$('#movie').paused;
 remember();const pos=progressBook[key]||{};
 current=key;frameY=0;const video=isVideoMode(key),compare=key==='compare'||key==='videoCompare';
 const framed=video||(key==='recap'||compare)&&(r.custom||r.hasFrame);
 document.body.classList.toggle('film',video);
 document.body.classList.toggle('framed',framed);document.body.classList.toggle('split',compare);
 $$('[data-version]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.version===key));
 const body=$('.prose');body.replaceChildren();toc([]);$('#progress').style.transform='scaleX(0)';
 if(video){
  body.append(videoPane(r));if(playing)$('#movie').play().catch(()=>{});
 }else if(framed){
  frameTarget=hit?{query:hit.q,hit:hit.hit}:{y:pos.frame??progressBook.recap?.frame??0};
  body.innerHTML=`<iframe sandbox="allow-scripts" title="可视化纪要 ${r.id}" id="recap" src="/frame/${r.id}/index.html"></iframe>`;
 }
 if(!framed||compare){
  const source=compare?(modes.text||modes.full||modes.raw):modes[key];
  const text=document.createElement('div');text.className='article-text';body.append(text);
  document.querySelectorAll('.ms-bar [data-ms=online],.ms-bar [data-ms=images]').forEach(b=>b.remove());
  if((key==='raw'||key==='full')&&!source.trim()){
   text.innerHTML='<button type="button" class="mde-start">开始写作</button>';
  }else if(key==='literal'){text.classList.add('ms-source');text.textContent=source}
  else if(r.external&&['raw','layout'].includes(key))Blocks.render(text,r,key);
  else text.innerHTML=markdown(source,r);
  if(key==='note'){
   text.classList.add('note-card');
   // The one-line conclusion is also bold. Accent only field labels followed by content.
   for(const label of text.querySelectorAll(':scope > p > strong:first-child')){
    if(label.nextSibling?.textContent.trim()&&/^(关键词|这篇的角度|反常识|是什么|如何运作|何时用|边界)$/.test(label.textContent.trim()))label.classList.add('note-field');
   }
   text.insertAdjacentHTML('afterbegin',contribution(r));bindRelation();
  }
  if(!r.external||!['raw','layout','literal'].includes(key)){
  if(key==='raw'||compare&&source===modes.raw)text.querySelector('h1:first-child')?.remove();
  for(const p of text.querySelectorAll('p'))if(key!=='note'&&p.children.length===1&&p.firstElementChild.tagName==='STRONG'&&p.innerText.trim()===p.firstElementChild.innerText.trim()&&p.innerText.length<55){const h=document.createElement('h2');h.textContent=p.innerText;p.replaceWith(h)}
  const walk=document.createTreeWalker(text,NodeFilter.SHOW_TEXT);let n;while(n=walk.nextNode())if(n.data.includes('**')&&!n.parentElement.closest('pre,code'))n.data=n.data.replace(/\*\*/g,'');
  }
  if(key==='digest'&&r.images.length)text.insertAdjacentHTML('beforeend',`<h2>馆藏图片</h2><div class="photos">${r.images.map(f=>`<img loading="lazy" src="${esc(urlFor(f))}" alt="馆藏图片">`).join('')}</div>`);
  for(const table of text.querySelectorAll('table')){const div=document.createElement('div');div.className='table-scroll';table.replaceWith(div);div.append(table)}
  if(key!=='literal')enhanceText(text,r);
  const heads=[...text.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h=>!h.closest('[data-archive-columns]')&&!(r.external&&/^[\d\s×=张]+$/.test(h.textContent)));toc(heads.map((el,i)=>{el.id='h'+i;return el.innerText}));
 }
 $('#estimate').textContent=(key==='raw'||key==='full')&&!modes[key].trim()?'空白文档':'约 '+Math.max(1,Math.ceil((modes[key]||'').replace(/\s/g,'').length/420))+' 分钟';
 window.scrollTo({top:framed?0:pos.y||0,behavior:'instant'});
 if(compare){
  const text=$('.article-text');text.scrollTop=pos.text||0;
  if(key==='videoCompare'&&pos.text==null){
   const block=text.querySelector('.copy-one')?.closest('blockquote')||[...text.querySelectorAll('h2')].find(h=>h.textContent.includes('原文全录'));
   if(block)text.scrollTop=block.getBoundingClientRect().top-text.getBoundingClientRect().top-12;
  }
 }
 if(hit?.q&&!framed)highlight(body,hit.q,hit.hit);
 lastScroll=scrollY;readingProgress();document.body.classList.remove('down');
 QuoteReader.refresh();
}
function dock(){return `<div id="dock"><button data-dock title="切换知识库">${icon('books',21)}</button><aside><div class="dock-head"><button data-shelf>全部馆藏 ${icon('up',15)}</button><button data-pin title="固定导航" aria-pressed="${pin}">${icon('pin',16)}</button><button data-collapse title="收起">${icon('x',16)}</button></div><div id="libraries"><button data-ms="files">${icon("folder",16)} 临时阅读</button><div class="dock-links"><button data-page="home">${icon('compass',16)}漫游</button><button data-page="likes">${icon('heart',16)}精品</button></div>${sources.filter(s=>Stacks.enabled(s)&&!Stacks.get(s)?.hidden).map(s=>`<button data-library="${esc(s)}">${esc(Stacks.name(s))}<small>${active().filter(r=>r.lib===s).length}</small></button>`).join('')}</div><div id="dock-list"></div></aside></div>`}
function closeDock(){clearTimeout(dockTimer);$('#dock')?.classList.remove('open')}
function showDock(lib){
 const box=$('#dock');if(!box)return;box.classList.add('open');dockLib=lib;
 $('#libraries').hidden=!!lib;const list=$('#dock-list');list.innerHTML='';if(!lib)return;
 list.innerHTML=`<button data-library="">${icon('prev',15)} ${esc(Stacks.name(lib))}</button><input type="search" placeholder="在此库内查找"><div></div>`;
 const input=list.querySelector('input');input.oninput=()=>{const q=input.value.trim().toLowerCase();const pool=active().filter(r=>r.lib===lib&&(!q||r.words.includes(q)||r.index.includes(q)||window.OTT_FULL?.[r.id]?.toLowerCase().includes(q)));list.lastElementChild.innerHTML=pool.map(r=>`<button data-switch="${r.id}" aria-pressed="${r.id===readId}">${esc(r.title)}</button>`).join('')||'<p>没有匹配</p>'};input.oninput();
}
// Article tools share the document reader's pin, not the library selector's pin.
function articlePin(on=!privateMode()&&!!setting('paper',{}).keep){
 const button=$('.read-head [data-article-pin]');if(!button)return;
 document.body.classList.toggle('read-pinned',on);
 button.setAttribute('aria-pressed',on);
 button.title=on?'取消钉住 · 恢复自动收起':'钉住导航栏与右侧工具';
}
window.addEventListener('storage',e=>{
 if(e.key==='muse-paper'&&readId&&!privateMode())articlePin();
});
async function renderReader(r){
 current='';app.innerHTML='<div class="empty">正在打开馆藏…</div>';document.title=r.title+' · 灵感收藏馆';
 if(r.fullFile)await loadFull();if(readId!==r.id)return;
 modes=contents(r);if(!r.temp)addRecent('recent',r.id);FreeRead.logArticle(r);
 const keys=modeList(r);const hit=targetHit;targetHit=null;const old=privateMode()?null:setting('positions',{})[r.id];
 progressBook=old?.tabs||{};
 if(old?.mode&&!old.tabs)progressBook[old.mode]=old.mode==='recap'?{frame:old.y}:{y:old.y};
 available=keys;
 const initial=(keys.includes(hit?.mode)?hit.mode:null)||(keys.includes(hit?.k)?hit.k:null)||(keys.includes(old?.mode)?old.mode:r.hasNote&&keys.includes('note')?'note':r.lib==='声音'&&modes.recap?'recap':modes.full?'full':modes.raw?'raw':keys[0]);
 sequence=(history.state?.sequence||sequence).filter(k=>records.has(k));if(!sequence.includes(r.id))sequence=(r.archived?rows:active()).map(e=>e.id);
 const i=sequence.indexOf(r.id),pager=r.temp?Muse.pager():`<div class="sequence"><button data-move="-1" title="上一篇" ${i<=0?'disabled':''}>${icon('prev',15)}</button>${i+1} / ${sequence.length}<button data-move="1" title="下一篇" ${i===sequence.length-1?'disabled':''}>${icon('next',15)}</button></div>`;
 app.innerHTML=`<div class="read-head"><div class="back"><button class="phone-dock" data-dock title="切换知识库">${icon('books',18)}</button><button data-return title="返回上次位置" aria-label="返回上次位置">${icon('back',19)} <span>返回</span></button><button data-page="home" aria-label="回到灵感馆首页" title="回到灵感馆首页 · 漫游">${icon('house',19)}</button>${pager}</div><div class="versions">${versions(r,keys)}</div>
 <div class="utilities"><button data-ms="files" title="打开文件">${icon("folder")}</button><button data-search="here" title="查找">${icon('search')}</button>${FreeRead.buttons(r.id)}<button popovertarget="mobile-list" id="mobile-toc" title="文章目录">${icon('list')}</button><button data-tone title="切换明暗">${icon(doc.dataset.tone==='dark'?'sun':'moon',19)}</button><button data-focus title="专注模式" aria-label="专注模式">${icon('focus',18)}</button><button class="type" popovertarget="settings" title="阅读外观">Aa</button><button data-info title="更多操作与生成提示词">${icon('dots',22)}</button><button data-article-pin aria-label="钉住导航栏">${icon('pin',18)}</button></div></div><div id="progress"></div>
 ${dock()}<div class="reader"><aside class="toc"><h4>文章目录</h4><div id="chapters"></div></aside>
 <article class="sheet"><div class="label"><i></i>${esc(r.category)} <em>${r.id}${r.archived?' · 已归档':''}</em></div><h1>${esc(r.title)}</h1><div class="byline">${esc(r.lib)} <i></i> ${esc(r.date)} <i></i> <span id="estimate"></span><button id="add-album" ${MINE.likes[r.id]?'':'hidden'} data-albums="${r.id}">${icon('folder',16)} 专辑</button></div>
 <div class="prose"></div><div class="finish">${star()}${pager}<button data-return>${icon('back')} 返回馆藏</button></div></article>
 <aside class="read-side"><button popovertarget="settings" title="阅读外观" class="type">Aa</button><button data-focus title="专注模式">${icon('focus')}</button><span id="percent"></span><button data-top title="回到开头">${icon('top')}</button><div id="z-camp">${window.Zabu?.wick()||''}</div></aside></div>${settingsPanel()}<div id="mobile-list" popover></div>`;
 Campfire.schedule();Campfire.reader.flash();articlePin();Muse.refreshBar();applyPrefs();changeMode(initial,hit?.k?hit:null);
 if(hit?.quote)Quotes.reveal(hit.quote);
 const box=$('#dock');if(pin&&innerWidth>1000)showDock(dockLib);
 box.onmouseenter=()=>{clearTimeout(dockTimer);if(matchMedia('(hover:hover)').matches&&!box.classList.contains('open'))dockTimer=setTimeout(()=>showDock(''),180)};
 box.onmouseleave=()=>{clearTimeout(dockTimer);if(!pin&&!box.contains(document.activeElement))dockTimer=setTimeout(closeDock,320)};
}
function readingProgress(){
 if(!readId||!$('#progress')||document.body.classList.contains('framed'))return;
 let value=Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)));
 $('#percent').textContent=Math.round(value*100)+'%';$('#progress').style.transform=`scaleX(${value})`;
 let index=$$('.prose [id^=h]').findLastIndex(h=>h.getBoundingClientRect().top<156);
 $$('#chapters button').forEach((btn,i)=>btn.classList.toggle('active',i===Math.max(index,0)));
 if(Math.abs(scrollY-lastScroll)>7||scrollY<85){document.body.classList.toggle('down',scrollY>lastScroll&&scrollY>110);lastScroll=scrollY}
}
function leaveReader(){remember();if(hasGallery)history.back();else gotoPage('home')}
function readerClick(el){
 const d=el.dataset;
 if(d.articlePin!=null){
  const on=el.getAttribute('aria-pressed')!=='true';
  document.body.classList.remove('down');
  articlePin(on);
  if(!privateMode())save('paper',{...setting('paper',{}),keep:on});
  return;
 }
 if(d.return!=null)leaveReader();
 if(d.move)move(+d.move);
 if(d.dock!=null){clearTimeout(dockTimer);showDock('')}
 if(d.library!=null)showDock(d.library);
 if(d.collapse!=null)closeDock();
 if(d.pin!=null){pin=!pin;el.setAttribute('aria-pressed',pin);save('pinned',pin)}
 if(d.shelf!=null)gotoPage('library',{lib:dockLib});
 if(d.switch)openRead(d.switch,$$('[data-switch]').map(b=>records.get(b.dataset.switch)));
 if(d.playClip!=null){if(+d.playClip>=0)progressBook.clip=+d.playClip;changeMode('video');$('#movie')?.play().catch(()=>{})}
 if(d.version&&d.version!==current)changeMode(d.version);
 if(d.focus!=null){window.Zabu?.hide();document.body.classList.toggle('focus');document.body.classList.remove('down');closeDock()}
 if(d.section!=null){$('#mobile-list').hidePopover();frameSend({jump:+d.section})}
 if(d.jump||d.top!=null){$('#mobile-list')?.hidePopover();if(d.jump)$('#'+d.jump).scrollIntoView({behavior:'instant'});else{frameSend({y:0});window.scrollTo(0,0)}lastScroll=scrollY;document.body.classList.remove('down');readingProgress()}
 if(d.paper)setTone(d.paper);
 if(d.face||d.size||d.width){
  const anchor=[...$('.article-text')?.children||[]].find(e=>e.getBoundingClientRect().bottom>90),old=anchor?.getBoundingClientRect().top;
  if(d.face)prefs.face=d.face;
  if(d.size)prefs.size=Math.min(30,Math.max(15,prefs.size+Number(d.size)));
  if(d.width)prefs.width=Number(d.width);
  applyPrefs();if(anchor&&old<120)scrollBy(0,anchor.getBoundingClientRect().top-old);readingProgress();
 }
}
document.addEventListener('pointerdown',e=>{if(!pin&&!e.target.closest('#dock'))closeDock()});
