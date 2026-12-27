'use strict';
window.Zabu=(()=>{
 const core=ZabuCore,profile=()=>core.profile(setting('steward',null)),enabled=()=>profile().enabled;
 const supports=desktopHost&&navigator.userAgent.includes('MuseChamber/3');
 const canPick=desktopHost&&navigator.userAgent.includes('MuseZabu/1');
 const destinations={workbuddy:'WorkBuddy',doubao:'豆包工作 · 普通',copy:'只复制'};
 const dialog=document.createElement('dialog');
 dialog.id='zabu';dialog.setAttribute('aria-labelledby','z-heading');
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s);
 let origin,context,hideTimer,stage='',busy=false,revision=0,entry='',chosen='',onBack,runAction;
 const brand=$('.logo [data-zabu]');
 if(brand)brand.innerHTML=Campfire.art();
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||!profile().motion;
 const wick=()=>enabled()?Campfire.html(profile().name):'';
 const book=()=>{
  const p=profile();
  return enabled()?{label:'问'+p.name,thread:pagesUI.thread,to:p.to,
   connect:done=>{
    if(dialog.open||busy)return;
    const finish=()=>{hide();done()};
    return pagesUI.bind(finish,'workbuddy','',finish);
   }}:null
 };
 const lamp=`<svg class="z-lamp" aria-hidden="true" viewBox="0 0 166 108" fill="none">
  <defs><linearGradient id="z-fire" x1=".25" y1=".12" x2=".48" y2=".96">
   <stop stop-color="#ffda89"/><stop offset=".47" stop-color="#ff9546"/><stop offset="1" stop-color="#e45128"/>
  </linearGradient></defs>
  <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
   <ellipse cx="93" cy="96" rx="49" ry="2.7" opacity=".26"/>
   <path d="M25 67q13 4 33 3c15-1 23-3 38-3 18 0 24 4 35 2-6 14-15 16-28 18l1 4q7 0 10 3H77q3-3 10-3l1-4c-17-3-19-8-33-11Q38 73 25 67Z" fill="currentColor" fill-opacity=".08" stroke-width="1.35"/>
   <path d="M130 70c5-7 15-13 19-7 5 10-12 15-23 14m6-5q10-11 14-7t-17 10M69 69q8-5 18-6l3-3q4-1 7 .5l2.5 2.5q10 1 19 6M90 59l3-4 4 4M66 73q31-3 58 0m-50 4q25-3 45-.5M88 87h15m-15 4h16"/>
   <path d="M17 61C-9 26 70 41 26 16m-3 45C8 35 79 49 60 15" class="z-trail" opacity=".48"/>
   <g class="z-stars"><path d="M81 17q0 6-5 6 5 0 5 6 0-6 5-6-5 0-5-6ZM12 21v6m-3-3h6m88 11v5m-2.5-2.5h5"/><circle cx="64" cy="47" r="1"/><circle cx="123" cy="53" r="1"/></g>
  </g>
  <g class="z-flare"><path fill="url(#z-fire)" d="M29 64C8 36 62 37 42 4c35 33-9 34-2 43 3 4 10-3 11-9 8 18-15 15-22 26Z"/>
   <path fill="#ffe2a3" d="M31 59C24 48 48 40 46 23c8 18-13 20-15 36Z"/></g>
 </svg>`;
 const button=(id,text,glyph='',cls='')=>`<button type="button" data-za="${id}" class="${cls}">${glyph?icon(glyph,17):''}${text}</button>`;
 const field=(id,label,value,hint='',max=220)=>`<label>${label}<input id="z-${id}" autocomplete="off" maxlength="${max}" value="${esc(value)}" placeholder="${esc(hint)}"></label>`;
 const options=(pairs,value)=>Object.entries(pairs).map(([id,t])=>`<option value="${id}" ${value===id?'selected':''}>${esc(t)}</option>`).join('');
 const footer=(left,right)=>`<div class="z-bar">${left}${right}</div>`;
 const message=(s,error=false)=>{const out=q('[role=status]');if(out){out.textContent=s;out.className=error?'z-err':''}};
 const saveLocal=(k,v)=>{try{localStorage.setItem('muse-'+k,JSON.stringify(v))}catch{throw Error('本地空间不可用，设置未保存。')}};
 const guard=()=>{const turn=revision;return ()=>turn===revision&&dialog.open&&!dialog.classList.contains('z-out')};
 const pagesUI=ZabuPages({draw,esc,q,button,footer,field,options,profile,home,more:moreServices,
  dialog,hide,message,copy,guard,send:(question,material,back)=>{
    const original=context;
    context={place:'星火',kind:'related',summary:'',material};
    return askPanel(question,()=>{context=original;return back()})
  }});
 function refresh(){
  const p=profile();
  doc.toggleAttribute('data-z-quiet',!p.motion||!p.enabled);
  doc.toggleAttribute('data-z-animate',p.motion&&p.enabled&&setting('camp-animate',false));
  brand.title=p.enabled?'召唤'+p.name+' · Alt + J':'返回漫游';
  brand.setAttribute('aria-label',brand.title);
  if(p.enabled)brand.setAttribute('aria-haspopup','dialog');else brand.removeAttribute('aria-haspopup');
  doc.dataset.zSeason=core.season(p.season);
  const camp=$('#z-camp');
  if(camp){
   const follow=anchored&&camp.contains(origin);
   camp.innerHTML=wick();
   if(follow&&camp.firstElementChild){origin=camp.firstElementChild;origin.setAttribute('aria-expanded','true');reflow()}
  }
  pagesUI.refresh();Campfire.schedule();
 }
 // A hover is a glance, not a modal operation. Keep the reader's selection,
 // focus and scroll position intact until the reader acts inside the panel.
 let anchored=false,glance=false,composing=false,linger=0,frame=0;
 const inPair=node=>node instanceof Node&&(dialog.contains(node)||origin?.contains(node));
 const hasDraft=()=>composing||!!q('#z-question')?.value.length;
 function clearLinger(){clearTimeout(linger);linger=0}
 function mayLeave(){
  return anchored&&glance&&stage==='home'&&!busy&&!hasDraft();
 }
 function leave(){
  if(!mayLeave()||linger)return;
  linger=setTimeout(()=>{linger=0;if(mayLeave())hide()},300);
 }
 function placePanel(){
  frame=0;
  if(!anchored||!dialog.open)return;
  if(!origin?.isConnected||!origin.getClientRects().length){hide();return}
  const b=origin.getBoundingClientRect(),w=dialog.offsetWidth,pad=10,gap=8;
  const vw=document.documentElement.clientWidth,vh=innerHeight;
  const clamp=(v,max)=>Math.round(Math.max(pad,Math.min(v,max-pad)));
  const left=b.left-gap-w,right=b.right+gap,side=left>=pad||right+w<=vw-pad;
  const below=vh-pad-b.bottom-gap,above=b.top-gap-pad;
  // With no horizontal room, keep the trigger clear even at 420 × 360.
  const cap=!side&&Math.max(above,below)>=156?Math.floor(Math.max(above,below))+'px':'';
  if(cap!==dialog.style.getPropertyValue('--z-room'))dialog.style.setProperty('--z-room',cap);
  const h=dialog.offsetHeight;
  const x=side?(left>=pad?left:right):b.right-w;
  const y=side?b.top+(b.height-h)/2:below>=h||below>=above?b.bottom+gap:b.top-h-gap;
  dialog.style.left=clamp(x,vw-w)+'px';
  dialog.style.top=clamp(y,vh-h)+'px';
  dialog.style.setProperty('--zx',Math.max(0,Math.min(w,b.left+b.width/2-dialog.offsetLeft))+'px');
  dialog.style.setProperty('--zy',Math.max(0,Math.min(h,b.top+b.height/2-dialog.offsetTop))+'px');
 }
 function reflow(){if(anchored&&!frame)frame=requestAnimationFrame(placePanel)}
 const sizing=new ResizeObserver(reflow);
 document.addEventListener('pointerover',e=>{
  if(!anchored||e.pointerType!=='mouse')return;
  if(inPair(e.target))clearLinger();else leave();
 },true);
 document.addEventListener('pointerout',e=>{
  if(anchored&&e.pointerType==='mouse'&&inPair(e.target)&&!inPair(e.relatedTarget))leave();
 },true);
 document.addEventListener('pointerdown',e=>{
  if(anchored&&!inPair(e.target)&&!busy&&stage==='home'&&!hasDraft())hide();
 },true);
 dialog.addEventListener('compositionstart',()=>{composing=true;clearLinger()});
 dialog.addEventListener('compositionend',()=>{composing=false;if(!dialog.matches(':hover')&&!origin?.matches(':hover'))leave()});
 dialog.addEventListener('input',()=>{
  clearLinger();
  if(!dialog.matches(':hover')&&!origin?.matches(':hover'))leave();
 });
 window.addEventListener('blur',leave);
 window.addEventListener('scroll',reflow,{passive:true});
 window.addEventListener('resize',reflow);
 function hide(){
  clearTimeout(hideTimer);clearLinger();cancelAnimationFrame(frame);frame=0;
  if(anchored){
   sizing.disconnect();origin?.setAttribute('aria-expanded','false');
   dialog.style.removeProperty('left');dialog.style.removeProperty('top');dialog.style.removeProperty('--z-room');
   dialog.removeAttribute('data-anchored');
  }
  anchored=glance=composing=false;
  if(dialog.open)dialog.close();
  dialog.classList.remove('z-out');dialog.replaceChildren();
  revision++;chosen=entry='';stage='';context=runAction=onBack=origin=null;
 }
 function dismiss(fromAction=false){
  if(dialog.classList.contains('z-out')||busy&&!fromAction)return;
  if(stage==='welcome'&&!onBack&&!setting('steward',null))save('zabuLater',true);
  if(reduced())return hide();
  if(origin?.isConnected)origin.animate([{filter:'none'},{filter:'drop-shadow(0 0 7px #ee9a53aa)',transform:'scale(1.09)'},{filter:'none'}],{duration:420,easing:'ease-out'});
  dialog.classList.add('z-out');hideTimer=setTimeout(hide,156);
 }
 const originPoint=()=>{
  const b=origin?.getBoundingClientRect(),p=dialog.getBoundingClientRect();
  dialog.style.setProperty('--zx',b?.width?b.left+b.width/2-p.left+'px':'50%');
  dialog.style.setProperty('--zy',b?.width?b.top+b.height/2-p.top+'px':'48%');
 };
 function draw(id,title,body,action,back=null,focus='',eyebrow=''){
  const first=!dialog.open;
  if(first){closeMore();if(!origin)origin=brand}
  stage=id;onBack=back;runAction=action;revision++;
  dialog.dataset.view=id;
  dialog.innerHTML=`<div class="z-shell">
   <div class="z-top">${back?`<button data-za="back" aria-label="上一步">${icon('back',18)}</button>`:''}
    <span class="z-eyebrow">${esc(eyebrow||'书房管家　 /　'+profile().name)}</span>
    ${id==='home'&&profile().motion&&matchMedia('(prefers-reduced-motion: reduce)').matches&&!setting('camp-animate',false)?'<button class="z-play-fire" data-za="play-fire" title="只为营火开启动画，不改系统设置">▷ 播放营火</button>':''}
    ${id==='home'?`<button data-za="more" title="更多服务与设置" aria-label="更多服务与设置">${icon('dots',20)}</button>`:''}
    <button data-za="close" aria-label="收起管家">${icon('x',16)}</button></div>
   ${['home','welcome'].includes(id)?lamp:''}
   <h2 id="z-heading" tabindex="-1">${esc(title)}</h2>
   <section class="z-body">${body}</section><div role="status" aria-live="polite"></div></div>`;
  clearLinger();composing=false;
  if(id!=='home')glance=false;
  if(first){
   if(anchored){
    origin.setAttribute('aria-expanded','true');
    dialog.setAttribute('data-anchored','');
    // show() would run the native dialog focusing steps even on a hover.
    dialog.setAttribute('open','');
    sizing.observe(dialog);
   }else{dialog.showModal();originPoint()}
  }
  if(anchored)placePanel();
  if(!dialog.open)return;
  dialog.scrollTop=0;
  if(!first||!glance)(q(focus||'#z-heading')||q('#z-heading')).focus({preventScroll:true});
 }
 const go=name=>{hide();gotoPage(name)};
 function localSearch(term=''){
  hide();Desk.search();
  if(term){$('#term').value=term.slice(0,160);$('#term').dispatchEvent(new Event('input'))}
 }
 function visiblePassage(block){
  const edge=Math.max($('.read-head')?.getBoundingClientRect().bottom||0,block.getBoundingClientRect().top);
  const parts=[];let length=0;
  for(const el of block.children){
   const r=el.getBoundingClientRect();
   if(!r.height||r.bottom<edge||el.matches('button,iframe,script,style,video'))continue;
   const t=el.innerText?.trim();
   if(t){parts.push(t);length+=t.length}
   if(length>=1600)break;
  }
  return parts.join('\n')||block.innerText.trim();
 }
 function currentContext(selection){
  const r=readId&&records.get(readId);
  if(r){
   const block=$('.prose .article-text');
   const s=getSelection();
   const range=s?.rangeCount===1&&!s.isCollapsed&&s.getRangeAt(0);
   const slice=selection?.trim()||(range&&block?.contains(range.commonAncestorContainer)?s.toString().trim():'');
   const label=current==='raw'&&!modes.full?'原文':modeNames[current]||'正文';
   const text=slice||(block?visiblePassage(block):'');
   const excerpt=text.slice(0,slice?4000:1600);
   const material=excerpt?'《'+r.title+'》 · '+label+(slice?'选段':'节选')+'\n'+excerpt+(text.length>excerpt.length?'\n（仅前 '+excerpt.length+' 字）':''):'';
   return {place:'文章阅读',summary:slice?'选中 '+slice.length+' 字':r.title,material,kind:slice?'selection':'article',r};
  }
  if(page==='media'&&$('.atelier[data-space=ai]'))return {place:'AI 资产库',kind:'media',summary:'',material:''};
  const quote=page==='quotes'&&$('.q-lead .q-line')?.innerText;
  return {place:pages[page]?.[0]||'专题萃取',summary:quote||'',material:quote?'金句 · '+quote.slice(0,1500):'',kind:quote?'quote':page};
 }
 function open(trigger,selection='',settingsOnly=false,hover=false){
  if(dialog.open&&anchored&&trigger===origin&&!hover){
   clearLinger();glance=false;q('#z-question')?.focus({preventScroll:true});return
  }
  if(busy||dialog.open||$('dialog[open]')||!window.OTT_DATA)return;
  if(!enabled()&&!settingsOnly)return go('home');
  origin=trigger||$('#z-camp [data-zabu]')||brand;
  anchored=!settingsOnly&&!selection&&!!origin?.getClientRects().length;
  glance=anchored&&hover;
  context=currentContext(selection);
  if(settingsOnly)return setup(false);
  if(selection)return askPanel('这句话是什么意思？请用一个例子说明。',home);
  home();
 }
 function home(){
  const p=profile(),c=context;
  const title=c.material?'读到哪儿，想聊聊？':p.user?p.user+'，我在。':'想聊点什么？';
  const recent=!privateMode()&&setting('recent',[]).find(id=>records.has(id));
  const actions=c.material?[['read','读懂这段','book'],['counter','换个角度','compass'],['search','找相关内容','search']]:
    c.kind==='study'?[['book','打开一本书','book'],['link','关联书籍目录','folder'],['quotes','翻翻金句','star']]:
    c.kind==='media'?[['design','构思画面','star'],['mediaHelp','采集与画板','grid'],['projects','去项目','folder']]:
    c.kind==='projects'?[['outline','起草项目简报','book'],['media','找素材','grid'],['search','找资料','search']]:
    c.kind==='topics'?[['extract','如何萃取','books'],['library','选文章','folder'],['search','找资料','search']]:
    [['search','找馆藏','search'],recent?['resume','接着读','book']:['study','去书房','book'],['files','整理资料','folder']];
  const first=!setting('steward',null)&&!setting('zabuLater',false);
  draw('home',title,`${c.summary?`<p class="z-context">${esc(c.summary)}</p>`:''}
   <form id="z-compose"><textarea id="z-question" rows="2" aria-label="对管家说" maxlength="800" placeholder="${c.material?'写下你的问题…':'说说近况，或让我找篇文章…'}">${esc(entry)}</textarea>
    <button aria-label="继续" type="submit">${icon('go',20)}</button></form>
   <div class="z-chips">${actions.map(a=>button(...a)).join('')}</div>
   ${footer(pagesUI.signalButton()||(first?button('first','初次见面，安顿书房','star'):'<span>在本机查找 · 发送前可预览</span>'),button('journal','日记本','book'))}`,
    (a)=>{
     entry=q('#z-question').value.trim();
     if(a==='submit'&&!entry)return q('#z-question').focus();
     if(a==='submit'){
      const route=core.intent(entry);
      if(route.go)return go(route.go);
      if(route.action==='remember')return pagesUI.memory(home,{text:route.text});
      if(route.action==='search')return localSearch(route.query);
      a=route.action;
     }
     if(a==='play-fire'){
      saveLocal('camp-animate',true);doc.setAttribute('data-z-animate','');
      q('.z-play-fire')?.remove();q('#z-question')?.focus({preventScroll:true});return
     }
     if(a==='more')return moreServices();
     if(a==='journal')return pagesUI.journal(home);
     if(a==='memory')return pagesUI.memory(home);
     if(a==='spark')return pagesUI.spark();
     if(a==='first')return meet(home);
     if(a==='resume'){hide();return openRead(recent,rows)}
     if(a==='search')return localSearch(entry||(c.r?.labels?.[0]||c.r?.title||c.summary.slice(0,20)));
     if(a==='feedback')return feedback(home);
     if(a==='settings')return setup(false,home);
     if(a==='help'||a==='mediaHelp'||a==='extract')return help(home,a==='help'?entry:'');
     if(a==='files')return files(home);
     if(a==='link')return linkBooks();
     if(a==='book'){hide();return BookLaunch.choose()}
     if(Object.hasOwn(pages,a))return go(a);
     const prompts={read:'请用一个具体例子解释这段文字的核心判断。',counter:'这个判断在哪些情况下不成立？请给一个反例。',design:'帮我把下面的创意整理成一份可用于 AI 绘图的提示词，先问我最关键的问题。',outline:'帮我梳理项目目标、使用者和交付物。信息不足时只问最重要的一个问题。'};
     return askPanel(prompts[a]||entry,home)
    },null,'#z-question',p.name+'　 /　'+c.place);
 }
 function moreServices(){
  const row=(id,text,g)=>button(id,text+icon('next',15),g);
  draw('more','书房里的小事',`<div class="z-list">
   ${row('bind','专属对话','star')}${row('memory','记忆笺','book')}${row('settings','称呼与偏好','heart')}${row('files','位置与资料整理','folder')}
   ${row('help','使用指引与检查','compass')}${row('feedback','反馈给开发者','up')}</div>`,
   a=>({bind:()=>pagesUI.bind(moreServices),memory:()=>pagesUI.memory(moreServices),settings:()=>setup(false,moreServices),files:()=>files(moreServices),help:()=>help(moreServices),feedback:()=>feedback(moreServices)})[a]?.(),home);
 }
 function linkBooks(){
  hide();if(readId||page!=='study')gotoPage('study');
  return BookRoom.folder().catch(e=>{if(e.name!=='AbortError')toast(e.message)});
 }
 function meet(back=null){
  const p=profile();
  draw('welcome','你好，我是'+p.name+'。',`<p>已经攒了一些书和文章，还是想先逛逛？</p>
   <div class="z-list">
   ${button('files','我有自己的收藏'+icon('next',15),'folder')}
   ${button('new','先设置阅读偏好'+icon('next',15),'book')}
   ${button('talk','先接上专属对话'+icon('next',15),'star')}</div>
   ${footer(button('rename','换个名字'),button('later','随便逛逛','','z-solid'))}`,
   async a=>{
    const again=()=>meet(back);
    if(a==='rename')return setup(false,again);
    if(a==='talk')return pagesUI.bind(again);
    if(a==='files')return files(again,true);
    if(a==='new')return setup(true,again);
    if(a==='later'){saveLocal('zabuLater',true);dismiss(true)}
   },back,'','灵 感 收 藏 馆　 /　初见');
 }
 function setup(first=false,back=null){
  const p=profile();
  draw(first?'welcome':'settings',first?'怎么称呼你？':'称呼与偏好',`
   <form id="z-prefs">
    <div class="z-pair">${field('name','管家名字 · 可修改',p.name,'扎布',10)}${field('user','怎么称呼你',p.user,'可不填',12)}</div>
    <div class="z-pair"><label>回答方式<select id="z-style">${options({brief:'简短直接',warm:'温和易懂',deep:'深入展开'},p.style)}</select></label>
    <label>交给谁处理<select id="z-to">${options(destinations,p.to)}</select></label></div>
    <label class="z-path">灵感库位置<small>${esc(OTT_DATA.library)}</small></label>
    ${pagesUI.thread('workbuddy')?'<small>改名、口吻和小习惯先在本馆生效。要带到对话里，请到「专属对话」重新接入。</small>':''}
    <details ${!p.enabled?'open':''}><summary>更多偏好</summary>
     ${field('dest','新文章默认存入 · 馆内子目录',p.rel,'每次选择，如「认知/新收录」',180)}
     <small>只影响下次入库。旧馆不迁移，目录在确认移动时建立。</small>
     <label>营火<select id="z-season">${options({auto:'跟随四季',spring:'春 · 杏黄',summer:'夏 · 冰蓝',autumn:'秋 · 琥珀',winter:'冬 · 橘红'},p.season)}</select></label>
     <div id="z-fires">${['spring','summer','autumn','winter'].map((s,i)=>`<button type="button" data-preview="${s}">${Campfire.art(s)}${['春','夏','秋','冬'][i]}</button>`).join('')}</div>
     <label class="z-tick"><input type="checkbox" id="z-shuffle">这次重新抽一个小习惯</label>
     <label class="z-tick"><input type="checkbox" id="z-motion" ${p.motion?'checked':''}>火焰光影</label>
     ${matchMedia('(prefers-reduced-motion: reduce)').matches?`<label class="z-tick"><input type="checkbox" id="z-animate" ${setting('camp-animate',false)?'checked':''}>系统减少动画时也让营火飘动</label>`:''}
     <label class="z-tick"><input type="checkbox" id="z-enabled" ${p.enabled?'checked':''}>启用管家</label>
    </details>
    ${footer(first?button('later','稍后再说'):button('files','整理文件夹','folder'),`<button type="submit" class="z-solid">${first?'下一步':'保存'}</button>`)}
   </form>`,async a=>{
    if(a==='later'){saveLocal('zabuLater',true);return dismiss(true)}
    if(a!=='submit'&&a!=='files')return;
    const name=q('#z-name').value.trim(),user=q('#z-user').value.trim();
    const next=core.profile({name,user,season:q('#z-season').value,style:q('#z-style').value,to:q('#z-to').value,enabled:q('#z-enabled').checked,motion:q('#z-motion').checked});
    if(name&&name!==next.name||user!==next.user)throw Error('称呼请用文字、数字、空格、间隔号或短横线。');
    const raw=q('#z-dest').value.trim();
    if(raw)next.rel=(await api('zabu',{op:'destination',rel:raw})).rel;
    await pagesUI.pref(next,q('#z-shuffle').checked);saveLocal('steward',next);if(q('#z-animate'))saveLocal('camp-animate',q('#z-animate').checked);refresh();
    if(a==='files'&&next.enabled)return files(()=>setup(false,back),first);
    if(first&&next.enabled)return ready(back);
    if(back&&next.enabled){toast('偏好已保存');return back()}
    hide();toast(next.enabled?'已为你保存偏好':'管家已收起，可从「更多 → 书房管家」重新开启');
   },back,'',first?'初 见　 /　01':'');
   const fires=q('#z-fires'),season=q('#z-season'),motion=q('#z-motion');
   function preview(){
    fires.classList.toggle('hearth-pause',!motion.checked);
    fires.classList.toggle('hearth-live',motion.checked&&(!q('#z-animate')||q('#z-animate').checked));
    if(q('#z-animate'))q('#z-animate').disabled=!motion.checked;
    for(const b of fires.children)b.ariaPressed=String(b.dataset.preview===core.season(season.value));
    Campfire.schedule();
   }
   fires.onclick=e=>{const b=e.target.closest('button');if(b){season.value=b.dataset.preview;preview()}};
   season.onchange=motion.onchange=preview;if(q('#z-animate'))q('#z-animate').onchange=preview;preview();
 }
 function ready(back){
  draw('ready','书房安顿好了。',`<p>选中文字可以收为金句。想聊聊，碰一下火苗就好。</p>
   ${footer(button('bind','接上专属对话','star'),button('finish','进入收藏馆','','z-solid'))}`,
   a=>a==='bind'?pagesUI.bind(()=>ready(back)):dismiss(true),back);
 }
 function files(back,first=false){
  const p=profile(),pinned=setting('folders',[]);
  draw('files',first?'要把哪些资料带进来？':'位置与资料整理',`
   <p class="z-path">灵感库 · ${esc(OTT_DATA.library)}${p.rel?' / '+esc(p.rel):''}</p>
   <p>可以只关联，文件留在原处。想把文章移入馆内，先选目录，再逐篇确认。</p>
   <div class="z-list">
   ${button('add','文章文件夹 <small>Markdown</small>'+icon('next',15),'folder')}
   ${button('book','关联书籍目录 <small>可选子目录，不移动</small>'+icon('next',15),'book')}</div>
   ${pinned.length?`<details><summary>已固定的阅读目录 · ${pinned.length}</summary>${pinned.map((s,i)=>`<div class="z-pinned"><button data-za="pin:${i}" title="${esc(s)}">${esc(s)}</button>${button('forget:'+i,'解除')}</div>`).join('')}</details>`:''}
   ${footer(button('undo','撤销上次移动'),button('finish',first?'进入收藏馆':'完成','','z-solid'))}`,
   async a=>{
    if(a==='finish'){if(first)save('zabuLater',true);return dismiss(true)}
    if(a==='book')return linkBooks();
    if(a==='undo'){
     const o=await api('shelf',{op:'options'});
     if(!o.undo.length)return message('没有可撤销的移动。');
     if(!confirm('按原位置撤销最近一次文章移动？有变化的资料会保留现状。'))return;
     await restore(o.undo[0]);return message('已撤销，文件已回到原处。')
    }
    const idx=+a.split(':')[1],folder=pinned[idx];
    if(a.startsWith('forget:')){
     saveLocal('folders',setting('folders',[]).filter(item=>item!==folder));
     return files(back,first);
    }
    const previous=()=>files(back,first);
    if(a==='add')return chooseFolder(previous);
    if(a.startsWith('pin:'))return scan(folder,previous);
   },back,'',first?'初 见　 /　02':'');
 }
 function chooseFolder(back){
  draw('folder','选一个文章文件夹',`<p>先看看里面有什么，不改动文件。</p>
   <form><label>本机目录</label><div class="z-inline">
    <input id="z-folder" autocomplete="off" aria-label="本机目录" required placeholder="粘贴完整路径" value="${esc(chosen)}">
    ${canPick?button('pick','选择…'):''}</div>${footer('<span>只列出 Markdown 文章</span>','<button type="submit" class="z-solid">查看目录</button>')}</form>`,
    a=>{
     if(a==='pick')return window.chrome.webview.postMessage('zabu:folder');
     chosen=q('#z-folder').value.trim().replace(/^"|"$/g,'');
     return scan(chosen,()=>chooseFolder(back));
    },back,'#z-folder');
 }
 if(canPick)window.chrome.webview.addEventListener('message',e=>{
  const prefix='zabu:folder:';
  if(!busy&&stage==='folder'&&typeof e.data==='string'&&e.data.startsWith(prefix)&&e.data.length>prefix.length){
   q('#z-folder').value=e.data.slice(prefix.length);q('form').requestSubmit();
  }
 });
 async function scan(folder,back){
  const data=await api('zabu',{op:'scan',root:folder});
  if(!data.files.length)throw Error('前五层没有找到 Markdown 文章。书籍请用「关联书籍目录」。');
  const pinned=setting('folders',[]).includes(data.root);
  draw('scan',data.files.length+(data.limit?'+':'')+' 篇可阅读的文章',`
   <p class="z-path">${esc(data.root)}</p>
   <p>固定后，可从「打开文件」随时进入原目录，不会加入首页或移动文件。</p>
   <div class="z-samples">${data.files.slice(0,4).map(x=>'<span>'+esc(x.name)+'</span>').join('')}${data.files.length>4?'…':''}</div>
   ${footer(button('select','挑选文章移入…'),button('pin',pinned?'打开目录':'只固定目录','','z-solid'))}`,
   a=>{
    if(a==='select')return selectFiles(data,()=>scan(data.root,back));
    if(pinned){hide();return Muse.open(data.root)}
    saveLocal('folders',[...new Set([...setting('folders',[]),data.root])]);
    chosen='';
    draw('pinned','已经安顿好了。','<p>从「打开文件」可随时进入这个目录。所有文章都留在原处。</p>'+
     footer(button('again','再加一个文件夹'),button('finish','完成','','z-solid')),
     a=>a==='again'?chooseFolder(()=>files(home)):dismiss(true));
   },back);
 }
 function selectFiles(data,back,ids=new Set(),rel=profile().rel||'新收录'){
  draw('select','哪些文章要移入？',`<form>
   ${field('target','目标 · '+esc(OTT_DATA.library),rel,'填写馆内子目录',180)}
   <input type="search" id="z-filter" placeholder="筛选文件名" aria-label="筛选文件名">
   <div class="z-checks">${data.files.map((x,i)=>`<label class="z-tick"><input type="checkbox" value="${i}" ${ids.has(i)?'checked':''}>${esc(x.name)}</label>`).join('')}</div>
   ${footer('<span id="z-count"></span>','<button class="z-solid" type="submit">预览移动</button>')}</form>`,
   async a=>{
    rel=q('#z-target').value.trim();
    const args={root:data.root,items:[...ids].map(i=>({path:data.files[i].path})),rel};
    const {plans}=await api('zabu',{op:'preview',...args});
    confirmFiles(args,plans,()=>selectFiles(data,back,ids,rel));
   },back);
  const count=()=>{
   q('#z-count').textContent='已选 '+ids.size+' / 20 篇';
   q('[type=submit]').disabled=!ids.size||ids.size>20;
  };
  count();
  q('.z-checks').onchange=e=>{
   if(e.target.checked&&ids.size>=20){e.target.checked=false;return message('每次最多 20 篇。')}
   ids[e.target.checked?'add':'delete'](+e.target.value);count();
  };
  q('#z-filter').oninput=e=>{for(const label of q('.z-checks').children)label.hidden=!label.textContent.toLowerCase().includes(e.target.value.toLowerCase())};
 }
 function confirmFiles(args,plans,back){
  draw('confirm','请核对移动清单',`<p>原位置的正文或整包会移走。单篇引用的附件只复制，其他文件保持不变。</p>
   <div class="z-checks">${plans.map(m=>`<details><summary>${m.whole?'整包':'正文'} · ${esc(m.path.split(/[\\/]/).pop())} · ${m.count} 个文件</summary>
    <p>从 ${esc(m.src)}<br>到 ${esc(m.dest)}</p><small>${m.files.map(esc).join('<br>')}</small></details>`).join('')}</div>
   <small class="z-path">到 ${esc(OTT_DATA.library)} / ${esc(plans[0].rel)}</small>
   ${footer(button('back','重新选择'),button('commit','确认移动 '+plans.length+' 篇','','z-solid'))}`,async a=>{
    if(a!=='commit')return;
    const result=await api('zabu',{op:'commit',...args,items:plans.map(({id,key,path})=>({id,key,path}))});
    if(result.snapshot)applySnapshot(result.snapshot);
    const moved=result.moved;
    if(moved.length)save('files',setting('files',[]).filter(x=>!moved.some(m=>m.id===x.id)));
    draw('done','已移入 '+moved.length+' 篇',`${result.stopped?'<p>已停止：'+esc(result.stopped)+'</p>':''}
     <p>未选择的文件留在原位。修改文章前，可按原位置撤销。</p>
     <div class="z-checks">${moved.map((m,i)=>`<div class="z-pinned"><span>${esc(m.name)}</span>${button('restore:'+i,'撤销')}</div>`).join('')}</div>
     ${footer(button('close','关闭'),button('view','查看馆藏','','z-solid'))}`,
     async (action,b)=>{
      if(action==='view')return go('library');
      const row=moved[+action.split(':')[1]];
      if(row?.log){await restore(row.log);row.log='';b.replaceWith('已还原');const remain=moved.filter(x=>x.log).length;q('#z-heading').textContent=remain?'已移入 '+remain+' 篇':'已全部还原'}
     });
   },back);
 }
 async function restore(log){
  const result=await api('shelf',{op:'undo',log});
  if(result.snapshot){
   if(result.temp&&result.id===readId)gotoPage('home');
   applySnapshot(result.snapshot);
  }
  if(result.temp&&MINE.likes[result.id])await editLikes(d=>{FreeRead.editCatalog(d,result.id,true,false);FreeRead.editCatalog(d,result.id,false,false)});
 }
 function askPanel(question,back,saved=null){
  const p=profile(),c=context;
  const dest=saved?.to||p.to,has=!!c.material;
  let reconnect=false;
  draw('ask','问'+p.name,`<label>你的问题<textarea id="z-prompt" rows="2" maxlength="1600">${esc(question)}</textarea></label>
   ${has?`<label class="z-tick"><input type="checkbox" id="z-use" checked>附上${({article:'当前正文节选',quote:'这一则金句',selection:'选中文字',related:'三篇简介'})[c.kind]} <small>可编辑，不改原文</small></label>
   <textarea id="z-excerpt" rows="4" maxlength="6000" aria-label="随附节选">${esc(c.material)}</textarea>`:''}
   <details id="z-preview"><summary>查看发送内容</summary><textarea aria-label="发送内容" id="z-material" rows="6" readonly></textarea></details>
   <small id="z-warn"></small>
   <button type="button" data-za="connect" class="z-connect" hidden>接上专属对话</button>
   ${footer(`<select id="z-dest" aria-label="发送到">${options(destinations,dest)}</select>`,button('copy','复制')+button('send','发送','','z-solid'))}`,async (a,b,e)=>{
    if(a==='copy')return copy(q('#z-material'));
    if((a==='connect'||(a==='send'&&q('#z-dest').value==='workbuddy'&&!expectedThread))&&!attempted){
     const value=q('#z-prompt').value;
     const state={to:q('#z-dest').value,use:q('#z-use')?.checked,material:q('#z-excerpt')?.value};
     const resume=()=>askPanel(value,back,state);
     return pagesUI.bind(resume,state.to,'',resume);
    }
    if(a!=='send'||!e.isTrusted||attempted||!supports||!allowed())return;
    const target=q('#z-dest').value,name=destinations[target];
    message('正在交给 '+name+'，请暂时不要操作键鼠。');
    const controls=[...dialog.querySelectorAll('input,textarea,select,button')];
    controls.forEach(i=>i.disabled=true);
    const turn=revision;
    const result=await BookLaunch.sendZabu(target,q('#z-material').value,{expectedThread}).catch(()=>'unknown');
    if(turn!==revision)return;
    attempted=!core.retryable(result);
    reconnect=['unbound','expert'].includes(result);
    controls.forEach(i=>i.disabled=attempted&&i.matches('input,select,#z-prompt,#z-excerpt'));
    update();
    if(result==='submitted'){hide();return toast('已交给 '+name)}
    message(core.receipt(result,target));
   },back);
  let attempted=false,expectedThread='';
  const allowed=()=>q('#z-prompt').value.trim()&&q('#z-material').value.length<=18000;
  function update(){
   const to=q('#z-dest').value,send=supports&&to!=='copy',preview=q('#z-material');
   expectedThread=pagesUI.thread(to);
   if(has)q('#z-excerpt').hidden=!q('#z-use').checked;
   const first=to==='workbuddy'&&!expectedThread;
   const connect=q('[data-za=connect]');
   connect.hidden=attempted||to==='copy'||(!reconnect&&(to==='workbuddy'?!!expectedThread||send:!!expectedThread));
   connect.textContent=reconnect?'重新连接':to==='doubao'?'指定豆包对话':'接上专属对话';
   preview.value=core.task(p,q('#z-prompt').value,q('#z-use')?.checked?q('#z-excerpt').value:'');
   q('#z-preview summary').textContent='查看完整任务 · '+preview.value.length+' 字';
   q('#z-warn').textContent=send?(first?'先接上专属对话，问题会留在这里，不会发给普通任务。':pagesUI.route(to)+' · 仅发预览文字，会替换剪贴板并使用对方额度。'):to==='copy'?'复制后由你决定在哪里使用。':'浏览器仅复制；桌面版可一键发送。';
   const primary=q('[data-za=send]'),secondary=q('[data-za=copy]');
   primary.hidden=!send;primary.disabled=attempted||!allowed();
   primary.textContent=first?'接上'+p.name:to==='workbuddy'?'问'+p.name:'发送给豆包';
   secondary.classList.toggle('z-solid',!send);secondary.disabled=!allowed();
   secondary.textContent=send?'复制':'复制任务';
  }
  if(has&&saved){q('#z-use').checked=saved.use;q('#z-excerpt').value=saved.material}
  q('#z-prompt').oninput=()=>{if(back===home)entry=q('#z-prompt').value;update()};
  q('#z-dest').onchange=()=>{reconnect=false;message('');update()};
  if(has)q('#z-use').onchange=q('#z-excerpt').oninput=update;
  update();
 }
 async function copy(input){
  try{await navigator.clipboard.writeText(input.value);message('已复制到剪贴板。')}
  catch{const d=input.closest('details');if(d)d.open=true;input.select();message('请按 Ctrl + C 复制。')}
 }
 function help(back,topic=''){
  const place=context?.kind;
  const guides={
   media:['怎样收集图片和视频？','把素材放进「图片素材」里的画板文件夹。文档配图不会自动加入。自己的生成作品放在 AI 资产库。'],
   study:['怎样让书留在书房？','关联一个书籍文件夹，或阅读时点击「加入书架」。选中原文可收为金句，问管家时先确认所附材料。'],
   quote:['怎样摘录和找回原句？','阅读时选中文字，点「收为金句」。在金句卡片上点来源，回到收藏时的位置。原书换过位置，可重新关联同一份文件。'],
   article:['怎么边读边记？','选中文字，就能收为金句、加入项目或问管家。文章右上角的更多菜单里可复制单篇蒸馏和画画吧任务。'],
   topics:['蒸馏和萃取有什么不同？','单篇蒸馏、图解均不归档。专题萃取从馆藏筛选后发起，校验通过才归档纳入的来源。要找回原文，去「更多 → 归档」。'],
   home:['怎样找回一篇文章？','按 / 打开搜索。只记得大意时，试试「放宽匹配」。选中书或文章里的句子，可以直接问管家。']
  };
  const requested=/画板|素材|图片|视频/.test(topic)?'media':/摘录|金句|原句/.test(topic)?'quote':/蒸馏|萃取|归档/.test(topic)?'topics':/书|PDF|Word/i.test(topic)?'study':'';
  const initial=requested|| (place==='selection'?'article':place==='quotes'?'quote':Object.hasOwn(guides,place)?place:'home');
  draw('help','使用指引与检查',`<div class="z-guides">
   ${[...new Set([initial,...Object.keys(guides)])].map((k,i)=>`<details ${i?'':'open'}><summary>${guides[k][0]}</summary><p>${guides[k][1]}</p></details>`).join('')}
   </div>${footer(button('check','检查本机状态','compass'),button('feedback','反馈问题','up'))}`,
   async a=>{
    if(a==='feedback')return feedback(()=>help(back));
    const r=await api('revision');
    message('本地服务正常 · '+(r.rev===OTT_DATA.rev?'索引已同步':'索引有更新，请刷新')+' · '+(supports?'桌面交接可用，未检查客户端登录':'仅支持手动复制')+'。');
   },back);
 }
 function feedback(back,draft=''){
  const place=context?.place||'收藏馆';
  draw('feedback','哪里还不够顺手？',`<label>问题或建议<textarea rows="5" maxlength="2000" id="z-issue" placeholder="做了什么？实际发生了什么？希望怎样？">${esc(draft)}</textarea></label>
   <p>只附版本、页面类型和运行方式，不自动附上正文、路径、截图或日志。</p>
   ${footer('<span>GitHub 反馈会公开</span>',button('preview','检查公开内容','','z-solid'))}`,
   ()=>{
    const raw=q('#z-issue').value.trim();
    if(!raw)throw Error('请先写下问题或建议。');
    const clean=core.scrub(raw);
    const body='灵感收藏馆 5.5 · '+place+' · '+(desktopHost?'桌面版':'浏览器')+'\n\n'+clean;
    draw('review','确认公开内容',`<p>${raw!==clean?'已遮盖部分疑似隐私。':''}仍请人工检查，书名、人名等可能未被识别。</p>
     <textarea id="z-public" rows="7" aria-label="脱敏后反馈" readonly>${esc(body)}</textarea>
     <small>复制后打开空白 Issue，在 GitHub 填标题、粘贴并决定是否发布。这里不会代发。</small>
     ${footer(button('copy','复制反馈'),'<a class="z-solid" rel="noopener noreferrer" target="_blank" href="https://github.com/xphaotian/muse-shelf/issues/new">打开 GitHub '+icon('up',15)+'</a>')}`,
      ()=>copy(q('#z-public')),()=>feedback(back,raw));
   },back,'#z-issue',place+'　 /　反馈');
 }
 async function invoke(a,b,e){
  if(busy||!dialog.open||dialog.classList.contains('z-out'))return;
  if(a==='info'){
   const hint=b.closest('.z-hint');hint?.classList.toggle('z-pinned-tip');return
  }
  if(a==='close')return dismiss();
  if(a==='back'&&!onBack)return dismiss();
  const turn=revision;
  busy=true;dialog.setAttribute('aria-busy','true');
  message('');
  try{await (a==='back'?onBack():runAction?.(a,b,e))}
  catch(err){if(turn===revision)message(err.message||'操作没有完成，请重试。',true)}
  finally{busy=false;dialog.removeAttribute('aria-busy')}
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
 dialog.addEventListener('submit',e=>{e.preventDefault();invoke('submit',e.submitter,e)});
 dialog.addEventListener('click',e=>{
  e.stopPropagation();
  if(e.target===dialog){
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
   return;
  }
  const b=e.target.closest('[data-za]');
  if(b)invoke(b.dataset.za,b,e);
 });
 dialog.addEventListener('keydown',e=>{
  if(e.target.id==='z-question'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
   e.preventDefault();q('form').requestSubmit();
  }
 });
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-zabu],[data-zabu-settings]');
  if(!b)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(b.closest('#z-camp')&&readId&&e.detail>0&&e.pointerType!=='touch'){
   if(busy||hasDraft()&&!confirm('放弃当前提问并返回收藏馆？'))return;
   hide();gotoPage('home');return
  }
  open(b.hasAttribute('data-zabu')?b:null,'',b.hasAttribute('data-zabu-settings'));
 },true);
 window.addEventListener('keydown',e=>{
  if(e.isComposing||composing)return;
  if(anchored&&dialog.open){
   if(e.key==='Escape'){
    if(document.querySelector('dialog:modal'))return;
    e.preventDefault();e.stopImmediatePropagation();dismiss();return
   }
   if(e.altKey&&e.code==='KeyJ'){e.preventDefault();e.stopImmediatePropagation();open(origin);return}
   if(!dialog.contains(e.target))return;
   if(e.key==='Tab'){glance=false;clearLinger()}
  }
  if(dialog.open&&e.ctrlKey&&['KeyO','KeyF'].includes(e.code)){e.preventDefault();e.stopImmediatePropagation();return}
  if(e.altKey&&e.code==='KeyJ'&&!e.ctrlKey&&!e.metaKey&&enabled()&&!$('dialog[open]')){
   e.preventDefault();e.stopImmediatePropagation();open();
  }
 },true);
 window.addEventListener('DOMContentLoaded',()=>{
  if(!window.OTT_DATA)return;
  refresh();
  if(OTT_DATA.managed&&!setting('steward',null)&&!setting('zabuLater',false)&&!location.hash&&!$('dialog[open]')){
   context=currentContext();meet();
  }
 });
 window.addEventListener('focus',()=>{if(window.OTT_DATA){doc.dataset.zSeason=core.season(profile().season);pagesUI.refresh()}});
 window.addEventListener('storage',e=>{if(e.key==='muse-steward'||e.key==='muse-private')refresh()});
 // Catch a completed local diary even on a long reading session. No model or other client is started.
 setInterval(()=>{if(!document.hidden&&window.OTT_DATA&&enabled())pagesUI.refresh()},120000);
 return {wick,profile,enabled,hide,book,readingScroll:()=>{if(mayLeave())hide()},hover:b=>open(b,'',false,true),ask:text=>open(null,text),thread:pagesUI.thread,checkLink:pagesUI.checkLink,recordTurn:pagesUI.recordTurn};
})();
