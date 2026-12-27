'use strict';
const app=$('#app'),input=$('#query'),doc=document.documentElement;
function rowFor(e){
 const summary=e.card?.line||String(e.summary||e.digest||e.recapText||'').replace(/^#+\s*|[*`⭐]|^(?:这是什么|一句话讲清楚)[：:]/g,'').trim().slice(0,150);
 const name=e.topic||e.title||e.id;
 const alternate=String(e.digest||e.recapText||'').replace(/^#+\s*|[*`⭐]/gm,'').replace(/^(这是什么|一句话讲清楚)[：:]/,'').trim().slice(0,150);
 const detail=summary===name ? (alternate!==name?alternate:'') : summary;
 const tags=(e.tags||[]).map(t=>t.replace(/^#/,''));
 return {...e,title:name,category:e.lib,desc:detail,images:(e.assetFiles||[]).filter(imageFile),videos:(e.assetFiles||[]).filter(f=>/\.(mp4|mov|webm|m4v)$/i.test(f)),
  words:[e.id,name,e.topic].join(' ').toLowerCase(),index:[e.lib,e.card?.name,e.card?.keywords,e.card?.angle,e.card?.difference,e.note,...tags,...e.labels,summary,e.raw,e.digest,e.recapText,e.transcript].join(' ').toLowerCase()};
}
const rows=(window.OTT_DATA?.entries||[]).map(rowFor);
const records=new Map(rows.map(e=>[e.id,e]));
let sources=[];
const defaults=()=>({lib:'',product:'',q:'',cat:'全部',n:24,folds:{},tags:[],album:null,media:'全部',slide:0,sort:'new',y:0});
let state=defaults(),page='home',results=[],readId='',animationId=0;
let fullPromise;
let hasGallery=false;
function loadFull(){
 if(!fullPromise)fullPromise=new Promise(resolve=>{
  const js=document.createElement('script');js.src=root+'full.js';js.onload=js.onerror=()=>resolve(window.OTT_FULL||{});document.head.append(js);
 });return fullPromise;
}
function setTone(t){if(desktopHost)window.chrome.webview.postMessage("tone:"+(t==='green'?'light':t));doc.dataset.tone=t;frameSend({type:'wb-scheme',mode:t,tone:t});save('tone',t);$$('button[data-tone]').forEach(el=>{el.innerHTML=icon(t==='dark'?'sun':'moon',20);el.title=({dark:'切换到浅色',light:'切换到护眼绿',green:'切换到深色'})[t];el.setAttribute('aria-label',el.title);$$('[data-paper]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.paper===t));if(t==='light')el.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 18C-1 7 12 6 20 3c0 12-3 19-15 15ZM3 21l11-11"/></svg>'})}
setTone(setting('tone','dark'));$$('[data-symbol]').forEach(el=>el.innerHTML=icon(el.dataset.symbol));
function randomItem(arr){return arr[Math.floor(Math.random()*arr.length)]}
function featuredBlock(){
 if(state.slide>=featured.length)state.slide=0;
 const r=records.get(featured[state.slide])||active()[0];if(!r)return '';
 const heading=esc(r.title).replace(/^(.{2,10}，)(.{2,12})$/, '$1<br><span>$2</span>');
 return `<section class="hero">
 <a class="portrait" href="#read/${r.id}" aria-label="阅读${esc(r.title)}"><img src="${esc(cover(r))}" alt=""></a>
 <div class="hero-copy"><div class="label"><i></i>偶然重逢 <em>REDISCOVER</em></div>
 <h1 class="${r.title.length>16?'long':''}"><a title="${esc(r.title)}" href="#read/${r.id}">${heading}</a></h1><p>${esc(r.desc)}</p>
 <div class="go"><a class="primary" href="#read/${r.id}">开始阅读 ${icon('go',19)}</a><button data-luck>${icon('mix',17)}随机读一篇</button></div></div>
 ${homeTools(r)}
 <div class="pager"><button data-step="-1" aria-label="上一篇推荐">${icon('prev',17)}</button><span>${two(state.slide+1)} <i></i> ${two(featured.length)}</span><button data-step="1" aria-label="下一篇推荐">${icon('next',17)}</button></div>
 </section>`;
}
const active=()=>rows.filter(r=>!r.archived&&Stacks.enabled(r.lib));
const pages={saved:['收藏夹','COLLECTIONS'],loved:['点赞','LIKES'],trail:['阅读足迹','HISTORY'],study:['书架','READING ROOM'],home:['漫游','DISCOVER'],library:['全部馆藏','COLLECTION'],voice:['声音','VOICE NOTES'],likes:['精品','FAVORITES'],quotes:['金句','QUOTES'],archive:['归档','ARCHIVE'],topics:['专题','CURATED'],recent:['最近阅读','HISTORY'],media:['素材馆','ATELIER'],projects:['项目','PROJECTS'],talk:['对谈','CONVERSATIONS'],sources:['检索来源','SOURCES'],document:['文档','DOCUMENT'],edition:['私人出版','EDITION']};
let topics=window.OTT_DATA?.topics||[];
function updateSources(){
 const libs=new Set(rows.map(r=>r.lib));
 sources=[...new Set(['认知','AI','GitHub','写作','设计','实验室','声音',...libs])].filter(x=>libs.has(x));
}
resetFeatured();
function basePool(){
 if(page==='likes')return Object.keys(MINE.likes).reverse().map(k=>records.get(k)).filter(r=>r&&(state.album===null||(state.album?MINE.likes[r.id].includes(state.album):!MINE.likes[r.id].length)));
 if(page==='recent')return setting('recent',[]).map(id=>records.get(id)).filter(Boolean);
 if(page==='archive')return rows.filter(r=>r.archived);
 return active().filter(r=>page!=='voice'||r.lib==='声音');
}
const pressed=(a,b)=>`aria-pressed="${a===b}"`;
function toolbar(home){
 if(page==='library'&&Stacks.get(state.lib)?.kind==='folder')return '<div class="toolbar">'+Stacks.rail()+'</div>';
 const pool=basePool();const tabs=home?['全部',...sources.filter(Stacks.enabled).slice(0,3)]:['',...sources];
 const choices=tabs.map(k=>`<button data-${home?'cat':'lib'}="${esc(k)}" ${pressed(home?state.cat:state.lib,k)}>${esc(k||'全部')}${home?'':`<small>${k?pool.filter(e=>e.lib===k).length:pool.length}</small>`}</button>`).join('');
 const view=layout();
 return `<div class="toolbar ${home?'home-tools':''}">
 ${home?`<h2>${star()}灵感拾选</h2>`:''}
 ${page==='voice'?`<span class="rec-hint">${icon('sound')} 按月浏览</span><button data-sync>同步录音</button>`:`${page==='library'?Stacks.rail():'<div class="rail">'+choices+'</div>'}`}
 ${home?`<button class="refresh" data-mix>${icon('mix',16)}换一组</button>`:`<button data-luck title="从当前结果随机阅读">${icon('mix')}</button><button data-tags title="按标签筛选">${icon('tag')}${state.tags.length+Number(!!state.product)||''}</button><label class="sorting" title="排序">${icon('order',18)}<select aria-label="排序" id="sort">${[...(['likes','recent'].includes(page)&&view!=='timeline'?[['saved','最近添加']]:[]),['new','最新优先'],['old','最早优先'],['title','标题排序']].map(([v,t])=>`<option value="${v}" ${v===state.sort?'selected':''}>${t}</option>`).join('')}</select></label>`}
 <div class="views">${(home?['grid','list']:['grid','list','compact','timeline']).map((v,i)=>`<button data-view="${v}" aria-label="${['画廊','列表','紧凑','时间轴'][i]}" title="${['画廊','列表','紧凑','时间轴'][i]}" ${pressed(view,v)}>${icon(v,17)}</button>`).join('')}</div></div>`;
}
function layout(){return setting('layout-'+page,page==='voice'||page==='recent'?'list':'grid')}
function selectRows(){
 if(page==='home')return homeOrder.map(id=>records.get(id)).filter(r=>r&&!r.archived&&Stacks.enabled(r.lib)&&r.id!==featured[state.slide]&&(state.cat==='全部'||state.cat===r.category));
 let pool=basePool().filter(e=>Stacks.matches(e,state.lib)&&state.tags.every(t=>e.labels.includes(t))&&(!state.product||(state.product==='none'?!e.hasNote:e[state.product])));
 if(layout()!=='timeline'&&state.sort==='saved')return pool;
 return pool.sort((a,b)=>state.sort==='title'&&layout()!=='timeline'?a.title.localeCompare(b.title,'zh'):(state.sort==='old'?1:-1)*(a.date.localeCompare(b.date)||a.id.localeCompare(b.id)));
}
const textSnippet=r=>esc(r.desc);
function tile(r,i){
 const image=suppliedCover(r);
 const media=`<img ${image?`src="${esc(image)}"`:`data-print="${esc(r.id)}"`} loading="${i<5?'eager':'lazy'}" alt="">`;
 const subtype=r.category===r.lib?'':`<i></i>${esc(r.category)}`;
 return `<a class="tile" style="--delay:${Math.min(i,7)*35}ms" href="#read/${r.id}"><div class="thumb">${media}<span class="stamp">${esc(r.id.replace('_',' · '))}</span></div>
 <div class="tile-txt"><div class="meta">${esc(r.lib)}${subtype}${badge(r)}<time>${r.date.replaceAll('-','.')}</time></div><h3><span>${esc(r.title)}</span></h3><p>${textSnippet(r)}</p></div>${r.archived&&page!=='archive'?'<small class="arch">已归档</small>':''}</a>`;
}
function item(r,i){
 return `<div class="item">${tile(r,i)}${FreeRead.buttons(r.id)}${page==='archive'?`<button class="restore" data-archive="${r.id}">恢复</button>`:''}${page==='likes'?`<button class="assign" data-albums="${r.id}" title="整理专辑">${icon('folder',16)}</button>`:''}</div>`;
}
// Keep a whole week together, regardless of the gallery page size.
let weeks=new Map();
function weekRows(group){
 let day='';
 return group.map((r,i)=>{
  const date=r.date.slice(8),label=date&&date!==day?`<time class="day" datetime="${r.date}">${date}<small>日</small></time>`:'';
  day=date;
  return `<div class="day-row">${label}${item(r,i+8)}</div>`;
 }).join('');
}
function timeline(){
 weeks=new Map();
 for(const r of results){
  const day=Number(r.date.slice(8)),bucket=day?Math.floor((day-1)/7):'month';
  const key=r.date.slice(0,7)+'/'+bucket;
  if(!weeks.has(key))weeks.set(key,[]);
  weeks.get(key).push(r);
 }
 let html='',prev='';
 for(const [key,group] of weeks){
  const [month,bucket]=key.split('/');
  if(month!==prev){html+=`<h3 class="month">${month.replace('-',' 年 ')} 月</h3>`;prev=month}
  const first=Number(bucket)*7+1,last=Math.min(first+6,new Date(...month.split('-').map(Number),0).getDate());
  const range=bucket==='month'?'仅记录到月':`${two(first)} – ${two(last)} 日`;
  const open=state.folds[key]??(group===weeks.values().next().value||group.length<7);
  html+=`<details data-week="${key}" ${open?'open data-initial':''}><summary>${icon('next',14)} ${range}<small>${group.length} 篇</small></summary><div>${open?weekRows(group):''}</div></details>`;
 }
 return html;
}
app.addEventListener('toggle',ev=>{
 const group=ev.target,key=group.dataset.week;
 if(!key||!group.isConnected||!weeks.has(key))return;
 if(group.open&&!group.lastElementChild.childElementCount)group.lastElementChild.innerHTML=weekRows(weeks.get(key));
 if(ev.oldState==='closed'&&group.open&&state.folds[key]===undefined&&group.hasAttribute('data-initial')){group.removeAttribute('data-initial');return}
 state.folds[key]=group.open;cache();
},true);
function fill(){
 results=selectRows();let month='';const view=layout();
 const body=view==='timeline'?timeline():results.slice(0,state.n).map((r,i)=>{
  let group='';if((page==='voice'&&state.sort!=='title')&&r.date.slice(0,7)!==month){month=r.date.slice(0,7);group=`<h3 class="month">${month.replace('-',' 年 ')} 月</h3>`}
  return group+item(r,i);
 }).join('');
 const empty=state.lib||state.product||state.tags.length?'没有同时满足条件的内容 <button data-reset>清除筛选</button>':({voice:'把微信输入法导出的逐字稿放进 inbox/ 下的独立文件夹，再点「同步录音」。',likes:'馆内同时点赞和收藏的文章会在这里按专辑展示。',archive:'手动归档和专题萃取已纳入的文章会出现在这里。',recent:'还没有阅读记录。'}[page]||'这里暂时没有内容');
 $('#shelf').innerHTML=`<div class="tiles ${view} ${view==='timeline'?'list':''}">${body}</div>`+(!results.length?`<div class="empty">${empty}</div>`:view!=='timeline'&&results.length>state.n?'<button class="more" data-more>加载更多</button>':page==='home'?`<a class="more" href="#library">全部 ${active().length} 条馆藏 ${icon('go')}</a>`:'');
 if(page==='home')Quotes.home();
 if($('.count'))$('.count').textContent=`${results.length} 条`;
 if(page==='library'){Stacks.showFiles();FreeRead.library($('#shelf'),results.length)}
}
// Order is local to a room. A narrow window never changes saved preferences.
const mastSections=(()=>{
 const bar=$('#mast nav'),menu=$('#mast [data-sections]'),links=$$('#mast nav a');
 const key='navigation-'+(window.OTT_DATA?.roomKey||'local'),cap=9;
 const byId=new Map(links.map(a=>[a.hash.slice(1),a]));
 const defaults=[...byId.keys()];
 const legacyShelf=Stacks.get('@shelf');
 const fallback=defaults.slice(0,cap).filter(id=>id!=='study'||!legacyShelf?.hidden&&!legacyShelf?.off);
 function restore(){
  const value=setting(key,null);
  const valid=Array.isArray(value)?[...new Set(value.filter(id=>byId.has(id)))].slice(0,cap):[];
  return valid.length?valid:fallback.slice();
 }
 let primary=restore();
 const order=()=>primary.concat(defaults.filter(id=>!primary.includes(id)));
 function sync(){
  const dest=['loved','likes'].includes(page)?'saved':page;
  const active=byId.get(dest);
  for(const a of links){
   a.classList.toggle('active',a===active);
   if(a===active)a.setAttribute('aria-current','page');
   else a.removeAttribute('aria-current');
  }
  menu.classList.toggle('active',!!active?.hidden);
  menu.title=menu.ariaLabel=active?.hidden?'更多栏目 · '+active.textContent:'更多栏目与导航管理';
 }
 function fit(){
  if(!bar.clientWidth)return;
  const visible=primary.map(id=>byId.get(id));
  for(const a of links)a.hidden=!visible.includes(a);
  while(visible.length>1&&bar.scrollWidth>bar.clientWidth+1)visible.pop().hidden=true;
  sync();
 }
 function arrange(){
  for(const id of order())bar.insertBefore(byId.get(id),menu);
  fit();
 }
 function commit(ids){
  if(!ids.length||ids.length>cap)return;
  try{localStorage.setItem('muse-'+key,JSON.stringify(ids))}
  catch{toast('本机空间不足，未能保存导航偏好');return}
  primary=ids;arrange();
 }
 function move(id,target){
  const ids=primary.slice(),i=ids.indexOf(id),j=ids.indexOf(target);
  if(i>=0&&j>=0&&i!==j){ids.splice(j,0,...ids.splice(i,1));commit(ids)}
 }
 function pin(id){
  if(!byId.has(id))return;
  if(primary.includes(id))commit(primary.filter(k=>k!==id));
  else commit([...primary.slice(0,cap-1),id]);
 }
 function manage(){
  modal('管理主导航','<div class="nav-prefs"><p>拖动排序，或用箭头移动。收起的栏目仍可从「…」打开。</p><div class="nav-rows"></div><footer><button data-defaults>恢复默认</button><button data-close class="primary">完成</button></footer></div>','st-dialog');
  const box=panel.querySelector('.nav-rows');
  function paint(focus,control){
   const label=id=>esc(byId.get(id).textContent);
   const full=primary.length===cap;
   const row=(id,i)=>{
    const direct=i<primary.length;
    const title=label(id);
    return '<div data-column="'+id+'" draggable="'+direct+'">'+
     (direct?'<span aria-hidden="true">⠿</span>':'')+'<b>'+title+'</b>'+
     (direct?'<button data-action="up" aria-label="上移'+title+'" '+(!i?'disabled':'')+'>↑</button>'+
      '<button data-action="down" aria-label="下移'+title+'" '+(i===primary.length-1?'disabled':'')+'>↓</button>':'')+
     '<button data-action="pin" aria-pressed="'+direct+'" aria-label="'+(direct?'收起':'放回')+title+'" '+(direct&&primary.length===1?'disabled':'')+'>'+(direct?'收起':'放到顶栏')+'</button></div>';
   };
   const all=order();
   box.innerHTML='<h3>顶栏　'+primary.length+' / '+cap+'</h3>'+primary.map(row).join('')+
    (all.length>primary.length?'<h3>更多栏目'+(full?'　·　放回一项将收起「'+label(primary.at(-1))+'」':'')+'</h3>'+all.map((id,i)=>i<primary.length?'':row(id,i)).join(''):'');
   if(focus){
    const el=box.querySelector('[data-column="'+focus+'"]');
    (el?.querySelector('[data-action="'+control+'"]:enabled')||el?.querySelector('[data-action="pin"]'))?.focus();
   }
  }
  box.onclick=e=>{
   const b=e.target.closest('[data-action]');if(!b)return;
   const id=b.closest('[data-column]').dataset.column,action=b.dataset.action;
   if(action==='pin')pin(id);
   else move(id,primary[primary.indexOf(id)+(action==='up'?-1:1)]);
   paint(id,action);
  };
  Stacks.drag(box,'[draggable=true]',(a,b)=>{move(a.dataset.column,b.dataset.column);paint()});
  panel.querySelector('[data-defaults]').onclick=()=>{commit(defaults.slice(0,cap));paint()};
  paint();
 }
 const more=()=>order().filter(id=>byId.get(id).hidden).map(id=>{
  const a=byId.get(id);
  return '<button data-page="'+id+'"'+(a.classList.contains('active')?' aria-current="page"':'')+'>'+esc(a.textContent)+'</button>';
 }).join('');
 function open(){
  openMore('更多栏目','<div class="menu-list nav-pop">'+more()+'<button data-manage-nav>管理主导航'+icon('sliders',16)+'</button></div>',menu);
 }
 arrange();
 new ResizeObserver(fit).observe(bar.parentElement);
 document.fonts.ready.then(fit);
 window.addEventListener('storage',e=>{if(e.key==='muse-'+key){primary=restore();arrange()}});
 return {sync,open,manage,fit};
})();
function gallery(restoreList){
 const home=page==='home';const [title,en]=pages[page];
 mastSections.fit();
 if(home&&!active().length){
  results=[];
  app.innerHTML='<section class="z-empty"><h1>从一篇喜欢的文字开始。</h1><p>打开就能读，想留下再点 ☆ 收藏。</p><div><button data-ms="files">'+icon('folder')+' 打开文件</button><button data-study>'+icon('book')+' 去书架</button></div></section>';
  cache();return
 }
 if(page==='study'){results=[];BookRoom.render();cache();return}
 if(page==='quotes'){results=[];Quotes.render();cache();return}
 app.innerHTML=home?featuredBlock():`<section class="intro"><div class="label"><i></i>${en}</div><h1>${title} <span class="count"></span></h1></section>`;
 if(['saved','loved','trail','likes'].includes(page)&&!state.classic){
  const target=document.createElement('section');target.className='fr-list';app.append(target);
  if(restoreList?.page===page)FreeRead.mount(page,target,restoreList.term,restoreList.y);
  else FreeRead.mount(page,target);
  results=[];cache();return
 }
 if(page==='likes'){
  $('.intro h1').firstChild.textContent='文章专辑 ';
  app.insertAdjacentHTML('beforeend','<button data-page="likes">← 全部精品</button>');
 }
 if(page==='topics'){
  results=[];app.insertAdjacentHTML('beforeend',extractionShelf()+`<div class="collections">${topics.map((t,i)=>`<section><div class="label">${two(i+1)} / ${two(topics.length)}</div><h2>${esc(t.标题)}</h2><p>${esc(t.说明)}</p><button class="inline-extract" data-extract="${i}">从这个专题萃取 ↗</button>${t.章节.map(s=>`<h4>${esc(s.标题)}</h4>`+s.条目.map(k=>records.get(k)).filter(r=>r&&!r.archived).map(r=>{results.push(r);return `<a href="#read/${r.id}"><img ${suppliedCover(r)?`src="${esc(suppliedCover(r))}"`:`data-print="${esc(r.id)}"`} loading="lazy" alt=""><span>${esc(r.title)}</span>${icon('up')}</a>`}).join('')).join('')}</section>`).join('')}</div>`);
 }else if(['media','projects','talk','sources','document','edition'].includes(page)){
  results=[];
  const draw={media:()=>Atelier.render(),projects:Projects.render,talk:Desk.sourcesPage,sources:Desk.sourcesPage,document:Desk.documentPage,edition:()=>Edition.render()};
  draw[page]();
 }
 else{
  const filters=(state.product?`<button data-product="">${({none:"未蒸馏",hasNote:"已有蒸馏",hasRecap:"已有图解"})[state.product]} ×</button>`:"")+state.tags.map(t=>`<button data-tag="${esc(t)}">${esc(t)} ×</button>`).join('');
  app.insertAdjacentHTML('beforeend',(page==='likes'?albumsBar():'')+(filters?`<div class="pills">${filters}<button data-extract="filter">萃取 ↗</button></div>`:'')+toolbar(home)+'<section id="shelf"></section>');if(page==='library')Stacks.decorate();fill();
 }
 cache();
}
function cache(){if(!readId)history.replaceState({...state,y:scrollY},'')}
// Article navigation replaces the list DOM. Keep a single in-memory return point.
let articleList=null;
function route(){
 window.Zabu?.hide();closeMore();panel.close();$('#photo').close();
 const [dest,id]=location.hash.slice(1).split('/');
 Quotes.route(dest);
 if(dest==='read'&&records.has(id)){
  if(!readId){
   const field=$('.fr-list .fr-filter input');
   articleList=field&&!privateMode()?{page,term:field.value,y:scrollY}:null;
  }
  if(readId!==id&&!records.get(id).temp)recordVisit(id);
  hasGallery=!!history.state?.from;readId=id;document.body.className='reading';window.scrollTo(0,0);renderReader(records.get(id));return;
 }
 const restoreList=readId&&!privateMode()?articleList:null;
 articleList=null;
 hasGallery=true;readId='';document.title='灵感收藏馆';document.body.className='';
 if(dest==='extract'){page=dest;state=history.state||{};results=[];batchPage(id);scrollTo(0,state.y||0);return}
 page=Object.hasOwn(pages,dest)?dest:'home';state={...defaults(),...(['likes','recent'].includes(page)?{sort:'saved'}:{}),...history.state};
 const oldY=state.y;gallery(restoreList);scrollTo(0,oldY);cache();
}
let sequence=[],targetHit=null;
function openRead(id,pool=results,hit=null){
 remember();cache();targetHit=hit;sequence=[...new Set(pool.map(r=>r.id))];if(!sequence.includes(id))sequence.unshift(id);
 const dest='#read/'+id;
 if(readId)history.replaceState({sequence,from:hasGallery},'',dest);else history.pushState({sequence,from:true},'',dest);
 route();
}
function gotoPage(name,extra={}){remember();cache();history.pushState(extra,'','#'+name);route()}
function move(delta){if(records.get(readId)?.temp)return Muse.step(delta);sequence=sequence.filter(k=>records.has(k));const id=sequence[sequence.indexOf(readId)+delta];if(id)openRead(id,sequence.map(k=>records.get(k)))}
input.addEventListener('click',()=>{if(page!=='quotes'||readId)searchPanel()});
input.addEventListener('keydown',e=>{if(page==='quotes'&&!readId)return;if(e.key==='Enter'||e.key==='/'){e.preventDefault();e.stopPropagation();searchPanel()}});
document.addEventListener('click',ev=>{
 const el=ev.target.closest('a,button');if(!el)return;
 const d=el.dataset;
 if(d.projectArticle!=null){const r=records.get(readId);if(r)Projects.add(Projects.article(r,current));return}
 if(d.projectBatch){const b=OTT_DATA.batches.find(x=>x.batchId===d.projectBatch);if(b)Projects.add(Projects.extract(b));return}
 if(d.keepImage!=null){const img=$('#stage img');if(img){const a=shown[picture];Atelier.collect(img.getAttribute('src'),a.r.id);$('#photo').close()}return}
 if(handleWorkflow(el,ev)||handleTool(el,ev))return;
 if(el.matches('a[href^="#read/"]')&&!ev.ctrlKey&&!ev.metaKey){ev.preventDefault();openRead(el.hash.split('/')[1]);return}
 if(el.matches('nav a[href="#study"]')){ev.preventDefault();Stacks.go('@shelf');return}
 if(el.matches('nav a,.logo a')){ev.preventDefault();gotoPage(el.hash.slice(1));return}
 if(el.matches('button[data-tone]'))setTone(({dark:'light',light:'green',green:'dark'})[doc.dataset.tone]||'dark');
 if(readId){readerClick(el);return}
 if(d.hold!=null||d.picture!=null){
  const id=featured[state.slide],r=records.get(id);if(!r)return;
  if(d.picture!=null)chooseCover(r);
  else editHome({op:Object.values(homePrefs.pins).includes(id)?'unpin':'pin',id,slot:state.slide});
  return;
 }
 if(d.luck!=null){if(page==='home'){resetFeatured(true);cache()}const pool=page==='home'?active().filter(r=>state.cat==='全部'||r.category===state.cat):results;if(pool.length)openRead(randomItem(pool).id,pool);else toast('没有可读条目');return}
 if(d.step&&featured.length){state.slide=(state.slide+featured.length+Number(d.step))%featured.length;$('.hero').outerHTML=featuredBlock();fill();cache();return}
 if(d.more!=null){state.n+=24;$('#shelf').classList.add('expanded');fill();cache();return}
 if(d.mix!=null){
  resetFeatured(true);
  if(results.length&&selectRows()[0]?.id===results[0]?.id){const id=results[0].id;homeOrder=homeOrder.filter(x=>x!==id).concat(id)}
 }else if(d.cat!=null)state.cat=d.cat;
 else if(d.lib!=null){if(state.lib!==d.lib){state.tags=[];state.folds={}}state.lib=d.lib}
 else if(d.view){save('layout-'+page,d.view);if(d.view==='timeline'&&!['old','new'].includes(state.sort))state.sort='new'}
 else if(d.reset!=null){state=defaults();gallery();return}
 else return;
 const y=$('.toolbar').offsetTop,railOffset=$('.rail')?.scrollLeft||0;
 state.n=24;const hero=$('.hero');gallery();if(d.mix==null&&hero&&$('.hero'))$('.hero').replaceWith(hero);if($('.rail'))$('.rail').scrollLeft=railOffset;
 if(scrollY>y)scrollTo(0,y);cache();
});
document.addEventListener('change',ev=>{if(ev.target.id==='sort'){state.sort=ev.target.value;state.n=24;if(layout()==='timeline'&&state.sort==='title'){save('layout-'+page,'list');gallery()}else fill();cache()}});
document.addEventListener('keydown',ev=>{
 if(ev.isComposing||ev.defaultPrevented)return;
 if(ev.target.closest('#zabu')||$('dialog[open]:not(#panel):not(#photo):not([data-anchored])'))return;
 if(ev.key==='Escape'&&hideRelation()){ev.preventDefault();return}
 if($('#photo').open){if(ev.key.startsWith('Arrow'))viewStep(ev.key==='ArrowLeft'?-1:1);return}
 if(panel.open){panelKeys(ev);return}
 if(ev.key==='Escape'&&moreOpen()){ev.preventDefault();closeMore(true);return}
 if(ev.target.closest('video,summary'))return;
 if(ev.key==='Escape'&&$(':popover-open'))return;
 if(ev.key==='Escape'&&$('#dock.open')){closeDock();return}
 if(ev.target.matches('input,textarea,select')&&ev.target!==input)return;
 if(ev.key==='/'||((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k')){ev.preventDefault();if(!readId&&page==='quotes')input.focus();else searchPanel();return}
 if(!readId)return;
 if(ev.key==='Escape'){if(document.body.classList.contains('focus'))document.body.classList.remove('focus');else leaveReader()}
 if(!ev.altKey&&!ev.ctrlKey&&!ev.metaKey&&['ArrowLeft','ArrowRight'].includes(ev.key))move(ev.key==='ArrowLeft'?-1:1);
});
window.addEventListener('scroll',()=>{if(readId&&!animationId)animationId=requestAnimationFrame(()=>{animationId=0;readingProgress()})},{passive:true});
history.scrollRestoration='manual';window.addEventListener('popstate',()=>{remember();route()});
window.addEventListener('pagehide',()=>{remember();cache()});
if(rows.length||window.OTT_DATA){Stacks.boot();desktopSetup();if(location.hash!=='#direct'){route();loadFull();offerReading()}startWatching()}
else if(location.protocol!=='file:')app.innerHTML='<p class="empty">请使用灵感收藏馆.exe 或 python -X utf8 serve.py 启动本地服务。</p>';
