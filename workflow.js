'use strict';
const relationship={新增:'相对参照文章，多了一个判断。',补充:'增加了视角、适用条件、更细的解释或具体做法。',案例:'给出了具体情境和结果。',修正:'提供了反例、限制或更准确的边界。',重复:'对照后没有发现实质差异。',待比对:'暂时没有足够的参照或差异依据。'};
function contribution(r){
 const c=r.card;if(!c)return '';
 return `<section class="relation"><div>这篇贡献了什么 <span>${esc(c.relation)}</span>
 <button type="button" class="why" aria-label="了解认知关系" aria-expanded="false" aria-controls="relation-help" aria-describedby="relation-help">?</button><small>AI 提炼</small></div>
 ${c.difference?`<p>${esc(c.difference)}</p>`:''}${c.angle&&!r.note.includes(c.angle)?`<p>${esc(c.angle)}</p>`:''}
 ${c.against.length?`<div class="refs">参照 ${c.against.map(id=>`<a data-ref="${id}" href="#read/${id}">${esc(records.get(id)?.title||id)}</a>`).join(' · ')}</div>`:''}
 <div id="relation-help" role="tooltip" hidden>${Object.entries(relationship).map(([k,v])=>`<div><b>${k}</b>${v}</div>`).join('')}</div></section>`;
}
function bindRelation(){
 const btn=$('.why'),tip=$('#relation-help');if(!btn)return;
 let timer,pressed=false;
 function show(open){clearTimeout(timer);tip.hidden=!open;btn.setAttribute('aria-expanded',String(open))}
 function defer(){timer=setTimeout(()=>show(false),350)}
 for(const el of [btn,tip]){
  el.onpointerenter=e=>{if(e.pointerType==='mouse')show(true)};
  el.onpointerleave=e=>{if(e.pointerType==='mouse')defer()};
 }
 btn.onpointerdown=()=>pressed=true;
 btn.onfocus=()=>{if(!pressed)show(true)};btn.onblur=defer;
 btn.onclick=e=>{pressed=false;show(e.pointerType==='mouse'||tip.hidden)};
}
function hideRelation(){const tip=$('#relation-help');if(!tip||tip.hidden)return false;tip.hidden=true;$('.why').setAttribute('aria-expanded','false');return true}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.why,#relation-help'))hideRelation()});
function statusLine(r){
 const note=r.card?'认知卡':r.hasNote?'旧版蒸馏':'未蒸馏';
 const recap=r.recapStyle?'图解':r.custom?'手工纪要':r.hasRecap?'录音纪要':'无图解';
 return [note+(r.noteStale?'待更新':''),recap+(r.recapStale?'待更新':''),r.issue].filter(Boolean).join(' · ');
}
function badge(r){
 const label=r.issue||(r.noteStale||r.recapStale?'待更新':[r.hasNote?'蒸馏':'',r.hasRecap?'图解':''].filter(Boolean).join(' · '));
 return label?`<small class="product" title="${esc(statusLine(r))}">${esc(label)}</small>`:'';
}
function versions(r,keys){
 return keys.length>1?keys.map(k=>`<button data-version="${k}" aria-pressed="${k===current}" title="${esc(statusLine(r))}">${k==='compare'?'对照':k==='raw'&&r.external?'阅读版':k==='raw'&&!modes.full?'原文':k==='recap'&&r.recapStyle?'图解纪要':modeNames[k]}${k==='note'&&r.noteStale||k==='recap'&&r.recapStale?' · 待更新':''}</button>`).join(''):'';
}
function modeList(r){
 const keys=Object.keys(modes);
 if((r.custom||r.hasFrame)&&(modes.full||modes.text||modes.raw))keys.push('compare');
 if(r.videos.length){keys.push('video');if(modes.full||modes.text||modes.raw)keys.push('videoCompare')}
 return keys;
}
function readingStatus(id){
 const pos=setting('positions',{})[id];
 return pos?.finished?'已读完':pos||setting('recent',[]).includes(id)?'读过':'未读';
}
function archiveActions(r){
 const linked=(OTT_DATA.batches||[]).filter(b=>b.includedIds?.includes(r.id));
 return `${privateMode()?'':`<button data-finished>${readingStatus(r.id)==='已读完'?'取消读完标记':'标为读完'}</button>`}<button data-archive="${r.id}">${r.archived?'恢复到馆藏':'归档'}</button>${linked.map(b=>`<button data-batch="${b.batchId}">参与萃取 · ${esc(b.topic)}</button>`).join('')}`;
}
function extractionShelf(){
 return `<div class="extract-bar"><button class="primary" data-extract="all">发起专题萃取 ${icon('go',16)}</button></div><div class="batch-list">${(OTT_DATA.batches||[]).map(b=>`<button data-batch="${b.batchId}"><small>${esc(b.topic)}　·　${b.created}</small><strong>${esc(b.question)}</strong><span>${b.status==='cancelled'?'已取消':b.status==='completed'?`纳入 ${b.includedIds.length} / ${b.selectedIds.length} 篇${b.undone?' · 已撤销本批归档':''}`:esc(b.issue)}</span></button>`).join('')}</div>`;
}
function compose(which){
 const topic=topics[Number(which)],pool=topic?topic.章节.flatMap(s=>s.条目).map(k=>records.get(k)).filter(Boolean):which==='filter'?results:rows;
 const label=topic?.标题||(which==='filter'?state.tags.join('、'):'');
 modal('专题萃取',`<form id="compose"><input name="topic" required maxlength="80" placeholder="专题名称" aria-label="专题名称" value="${esc(label)}"><input name="question" required maxlength="300" placeholder="希望这批文章回答什么问题？" aria-label="萃取问题">
 <input type="search" placeholder="按标题、标签或编号找来源" aria-label="筛选来源"><div class="pick-list">${pool.map(r=>`<label><input type="checkbox" value="${r.id}"><span>${esc(r.title)} <small>${r.id}${r.archived?' · 已归档':''}</small></span></label>`).join('')}</div>
 <details><summary id="picked" aria-live="polite"></summary><div id="chosen"></div></details><p>萃取完成后将自动归档本批实际纳入的文章，支持恢复。</p><button class="primary" disabled>生成任务</button></form>`,'extract-panel');
 const form=$('#compose'),boxes=$$('.pick-list input'),chosen=()=>boxes.filter(x=>x.checked).map(x=>x.value);
 function count(){const ids=chosen();$('#picked').textContent=`已选 ${ids.length} 篇 · 查看名单`;$('#chosen').textContent=ids.map(k=>records.get(k).title).join('、');form.querySelector('button').disabled=ids.length<2}
 form.onchange=count;count();
 form.querySelector('[type=search]').oninput=e=>{const q=e.target.value.trim().toLowerCase();boxes.forEach(box=>{const r=records.get(box.value);box.closest('label').hidden=![r.words,...r.labels,...r.tags].join(' ').toLowerCase().includes(q)})};
 form.onsubmit=async e=>{e.preventDefault();form.querySelector('button').disabled=true;
  try{const x=await workflow({op:'create',topic:form.elements.topic.value,question:form.elements.question.value,selectedIds:chosen()});panel.close();gotoPage('extract/'+x.batchId)}catch(err){count();alert(err.message)}
 };
}
function batchPage(id){
 const b=OTT_DATA.batches.find(x=>x.batchId===id);if(!b)return gotoPage('topics');
 const done=b.status==='completed',pending=b.status==='pending';
 const source=k=>records.has(k)?`<a href="#read/${k}" data-ref="${k}" data-original>${esc(b.titles[k])} <small>${k} ↗</small></a>`:esc(b.titles[k]+' · '+k);
 document.title=b.topic+' · 专题萃取';
 app.style.setProperty('--fs',prefs.size+'px');app.style.setProperty('--measure',prefs.width+'px');app.dataset.font=prefs.face;
 app.innerHTML=`<article class="report sheet"><button data-batch-back>${icon('back',16)} 返回</button><div class="label">专题萃取　/　${esc(b.topic)}</div><h1>${esc(b.question)}</h1><p>${b.created}　·　已选 ${b.selectedIds.length} 篇${done?`　·　纳入 ${b.includedIds.length} 篇`:''}</p>
 ${done?`<div class="prose">${markdown(b.body,{images:[]})}</div><button data-project-batch="${id}">加入项目</button><h2>来源与贡献</h2>${b.contributions.map(c=>`<section>${source(c.id)}<p>${esc(c.contribution)}</p><small>${esc(c.locator)}</small></section>`).join('')}
 ${b.skipped.length?`<h3>未纳入</h3>${b.skipped.map(s=>`<p>${source(s.id)} · ${esc(s.reason)}</p>`).join('')}`:''}
 ${b.undone?'<small>本批归档已撤销</small>':`<button data-reverse="${id}">撤销本批归档</button>`}`:`<p role="status">${pending?esc(b.issue):'已取消，不会自动归档。'}</p>${pending?`<div class="batch-controls"><button class="primary" data-task="${id}">复制萃取提示词</button><button data-recheck>重新检查</button><button data-cancel-task="${id}">取消任务</button></div>`:''}<h2>本批来源</h2>${b.selectedIds.map(k=>`<section>${source(k)}</section>`).join('')}`}</article>`;
 if(done){
  const walker=document.createTreeWalker($('.report .prose'),NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){if(node.parentElement.closest('a,pre,code'))continue;
   const parts=node.data.split(/(\[[A-Z]+_\d+\])/g);if(parts.length<2)continue;
   node.replaceWith(...parts.map(part=>{const k=part.slice(1,-1);if(!b.includedIds.includes(k)||!records.has(k))return part;
    const a=document.createElement('a');a.href='#read/'+k;a.dataset.ref=k;a.dataset.original='';a.textContent=part;a.title=b.titles[k];return a}));
  }
 }
}
async function workflow(data){
 const x=await api('workflow',data);applySnapshot(x);return x;
}
function handleWorkflow(el,event){
 const d=el.dataset;
 if(d.extract!=null)compose(d.extract);
 else if(d.batch){gotoPage('extract/'+d.batch,{back:true})}
 else if(d.batchBack!=null){if(history.state?.back)history.back();else gotoPage('topics')}
 else if(d.task)api('workflow',{op:'prompt',batchId:d.task}).then(x=>copyText(x.prompt)).catch(e=>toast(e.message));
 else if(d.ref&&!event.ctrlKey&&!event.metaKey){
  event.preventDefault();const r=records.get(d.ref);remember();cache();targetHit=d.original!=null?{mode:r.fullFile?'full':r.transcript?'text':r.raw?'raw':undefined}:null;
  history.pushState({from:true,sequence:[r.id]},'','#read/'+r.id);route();
 }
 else if(d.finished!=null){
  const all=setting('positions',{}),pos=all[readId]??={};pos.finished=!pos.finished;save('positions',all);info();
 }
 else if(d.archive){const op=records.get(d.archive).archived?'restore':'archive';closeMore();workflow({op,id:d.archive}).then(()=>toast(op==='archive'?'已归档':'已恢复到馆藏')).catch(e=>toast(e.message))}
 else if(d.reverse||d.cancelTask){if(confirm(d.reverse?'仅撤销本批的归档，保留专题成果及其他归档原因？':'取消后，这批交付将不再被接收。'))workflow({op:d.reverse?'undo':'cancel',batchId:d.reverse||d.cancelTask}).catch(e=>toast(e.message))}
 else if(d.recheck!=null)watchNow();
 else if(d.product!=null){state.product=d.product;state.n=24;gallery();if(panel.open)tagPanel()}
 else return false;
 return true;
}
function applySnapshot(x){
 const r=records.get(readId),old=r&&{...r},oldModes=modes;
 if(x.entries){
  const temp=[...records.values()].filter(a=>a.temp);rows.splice(0,rows.length,...x.entries.map(rowFor));records.clear();for(const a of temp)records.set(a.id,a);updateSources();for(const a of rows)records.set(a.id,a);
  topics=x.topics;fullPromise=null;loadFull().then(()=>{if(readId&&records.has(readId))updateReader(old,oldModes)});
 }else if(x.patch){
  for(const e of x.patch){const a=records.get(e.id);if(a)Object.assign(a,rowFor(e))}
 }
 Object.assign(OTT_DATA,x);textCache.clear();
 for(const a of rows)a.archived=!!x.reasons?.[a.id]?.length;
 resetFeatured();
 if(readId){Muse.refreshBar();if(!x.entries&&current)updateReader(old,oldModes);return}
 if(['projects','edition','document','talk','sources','media'].includes(page))return;
 const y=scrollY;
 if(page==='extract')batchPage(location.hash.split('/')[1]);else gallery();
 scrollTo(0,y);cache();
}
function updateReader(old,oldModes){
 const r=records.get(readId);if(!current||!r||r.id!==old?.id||!$('.versions'))return;
 modes=contents(r);available=modeList(r);
 $('.versions').innerHTML=versions(r,available);
 $('.sheet .label em').textContent=r.id+(r.archived?' · 已归档':'');
 if(moreOpen())info();
 if(!available.includes(current)){changeMode(available[0]);return}
 const frameChanged=(current==='recap'||current==='compare')&&(old.frameHash!==r.frameHash||old.recapText!==r.recapText);
 if(frameChanged||oldModes[current]!==modes[current]||current==='note'&&JSON.stringify(old.card)!==JSON.stringify(r.card))changeMode(current);
}
let polling=false;
async function watchNow(){
 if(polling||document.hidden||panel.open||$('#zabu')?.open||$('#photo').open||writing)return;
 polling=true;
 Quotes.poll();
 try{
  const x=await api('revision');
  if(x.personal!==MINE.revision&&!writing){window.MINE=await api('personal');refreshLikes()}
  if(x.rev!==OTT_DATA.rev||x.archiveRev!==OTT_DATA.archiveRev){
   const rev=OTT_DATA.archiveRev,update=await api('changes?from='+encodeURIComponent(OTT_DATA.rev));
   if(!panel.open&&!$('#photo').open&&rev===OTT_DATA.archiveRev)applySnapshot(update);
  }
 }catch{toast('无法刷新馆藏，请检查服务窗口和维护文件')}finally{polling=false}
}
function startWatching(){setInterval(watchNow,10000);window.addEventListener('focus',watchNow);document.addEventListener('visibilitychange',watchNow)}
