'use strict';

(() => {
 const trigger = '#z-camp button[data-zabu]:enabled';
 function art(season=''){
  return `<span class="hearth" aria-hidden="true" ${season?'data-fire="'+season+'"':''}><span class="hearth-air"></span></span>`;
 }
 function html(name='扎布'){
  const caption=String(name||'扎布').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  return `<button type="button" class="z-campfire" title="停留提问 · 点击返回收藏馆 · Alt+J" data-zabu aria-label="召唤${caption}" aria-haspopup="dialog">${art()}</button>`;
 }
 // Do not treat vertical scrolling, a drag or a fly-by as a request.
 function watch(doc,hover,leave){
  let sleep,wait,until=0,over=null,px,py;
  doc.addEventListener('input',onInput);
  schedule();
  const wrap=()=>doc.getElementById('z-camp');
  doc.addEventListener('visibilitychange',()=>doc.documentElement.toggleAttribute('data-z-paused',doc.hidden));
  const selected=()=>doc.getSelection()?.isCollapsed===false;
  const idle=()=>{
   clearTimeout(sleep);
   sleep=setTimeout(()=>{
    sleep=0;
    if(!over)wrap()?.classList.remove('lit');
   },45000);
  };
  function reset(){
   clearTimeout(wait);
   if(over&&!sleep)wrap()?.classList.remove('lit');
   over=null;until=Date.now()+720;
   leave?.(); // Wheel travel never starts a fresh visibility period.
  }
  function approach(event){
   if(event.pointerType!=='mouse'||event.buttons||Date.now()<until||selected()||doc.querySelector('dialog[open]'))return;
   const camp=wrap();if(!camp)return;
   const b=event.target.closest?.(trigger);
   if(!b&&event.type==='pointerover')return;
   if(event.type==='pointermove'&&px!=null&&Math.abs(px-event.clientX)+Math.abs(py-event.clientY)<4)return;
   px=event.clientX;py=event.clientY;
   camp.classList.add('lit');idle();
   clearTimeout(wait);over=b;
   if(!b)return;
   wait=setTimeout(()=>{
    if(over===b&&b.isConnected&&b.matches(':hover')&&!selected()&&!doc.querySelector('dialog[open]'))hover(b);
   },360);
  }
  doc.addEventListener('pointermove',approach,{passive:true});
  doc.addEventListener('pointerover',approach,{passive:true});
  doc.addEventListener('pointerout',e=>{if(over&&!over.contains(e.relatedTarget)){over=null;clearTimeout(wait);idle()}});
  doc.addEventListener('pointerdown',()=>{clearTimeout(wait);if(over)idle();over=null},true);
  doc.addEventListener('wheel',reset,{passive:true,capture:true});
  doc.addEventListener('scroll',reset,{passive:true,capture:true});
  doc.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown',' '].includes(e.key))reset()},true);
  return {reset,flash:()=>{wrap()?.classList.add('lit');idle()},move:()=>{if(Date.now()>=until){wrap()?.classList.add('lit');idle()}}};
 }
 // A single player follows the foreground surface, including the same-origin
 // reader. No work on hidden pages, offscreen branding or quiet toolbars.
 const root=document.documentElement,quiet=matchMedia('(prefers-reduced-motion: reduce)');
 const assets=new Map();
 function source(name){
  if(!assets.has(name)){
   const img=new Image();img.src='art/zabu-'+name+'.webp';
   assets.set(name,img.decode().then(()=>img));
  }
  return assets.get(name);
 }
 let node,canvas,engine,theme,playing=false,visible=false,stamp=0,frame=0,queued=0;
 let mood='',pulse='',pulseTimer,typing=false,typingTimer,holder;
 const changes=new MutationObserver(schedule);
 const view=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.target===node)visible=e.isIntersecting;
  update();
 });
 const observe=(el,attrs)=>{if(el)changes.observe(el,{attributes:true,attributeFilter:attrs.split(' ')})};
 function stop(){
  playing=false;stamp=0;cancelAnimationFrame(frame);frame=0;
 }
 function tick(now){
  if(!playing||!node?.isConnected||document.hidden){stop();return}
  if(!stamp)stamp=now;
  // Only the small transparent surface repaints. Source animation: 18 poses/s.
  if(now-stamp>=1000/24-1){engine.tick(Math.min(.12,(now-stamp)/1000));stamp=now}
  frame=requestAnimationFrame(tick);
 }
 function schedule(){if(!queued)queued=requestAnimationFrame(sync)}
 function update(){
  if(!node||!visible||document.hidden||!node.isConnected||document.querySelector('#panel[open],#photo[open]')){stop();return}
  const d=node.ownerDocument,b=node.closest('button'),camp=node.closest('#z-camp');
  const preview=node.hasAttribute('data-fire');
  const active=preview?node.closest('.hearth-live'):
    !root.hasAttribute('data-z-quiet')&&(!quiet.matches||root.hasAttribute('data-z-animate'));
  const shown=!camp||(d===document?camp.matches('.lit,:focus-within,:has([aria-expanded=true])')||d.body.classList.contains('read-pinned'):
    !d.body.matches('.quiet:not(.keep)')||camp.closest('#reader-rail').matches(':has(:focus-visible)'));
  if(!shown||!active||!preview&&d===document&&d.body.classList.contains('focus')){
   stop();
   if(!active){canvas?.remove();node.removeAttribute('data-mood');mood=''}
   return;
  }
  if(!engine){
   if(!canvas){
    const target=node,fresh=canvas=d.createElement('canvas');
    const [season,light]=theme.split(':');
    Promise.all([source(season),source('pine')]).then(([atlas,wood])=>{
     if(canvas!==fresh||node!==target||!target.isConnected)return;
     engine=hearthPlayer(fresh,atlas,wood,season,light==='light');update();
    }).catch(()=>{ /* Keep the static pose when decoding isn't available. */ });
   }
   return;
  }
  const expanded=b?.getAttribute('aria-expanded')==='true';
  const next=preview?'rest':typing&&expanded?'listen':pulse||
   (root.hasAttribute('data-z-unread')?'diary':'rest');
  if(next!==mood){engine.select(next,false);node.dataset.mood=mood=next}
  if(!canvas.isConnected)node.querySelector('.hearth-air').appendChild(canvas);
  if(!playing){playing=true;frame=requestAnimationFrame(tick)}
 }
 function clearPulse(){clearTimeout(pulseTimer);pulse='';clearTimeout(typingTimer);typing=false}
 function signal(name){
  if(!node||node.hasAttribute('data-fire'))return;
  if(name==='listen'){
   typing=true;clearTimeout(typingTimer);engine?.note();
   typingTimer=setTimeout(()=>{typing=false;update()},1800);
  }else{
   clearPulse();pulse=name;mood='';
   pulseTimer=setTimeout(()=>{pulse='';update()},3600);
  }
  update();
 }
 function sync(){
  queued=0;
  const book=document.getElementById('book-sheet'),dialog=document.getElementById('zabu');
  const d=book?.open?book.querySelector('iframe')?.contentDocument:document;
  const preview=dialog?.open&&dialog.querySelector('#z-fires [aria-pressed=true] .hearth');
  const next=preview||d?.querySelector(d!==document||document.body.classList.contains('reading')?'#z-camp .hearth':'.logo .hearth');
  const season=next?.dataset.fire||root.dataset.zSeason||'winter';
  const tone=next?.ownerDocument.documentElement.dataset.tone||'dark';
  const paint=season+':'+(tone==='dark'?'dark':'light');
  if(next!==node||paint!==theme){
   view.disconnect();stop();clearPulse();canvas?.remove();node?.removeAttribute('data-mood');
   node=next;theme=paint;mood='';visible=false;canvas=engine=null;
   if(node)view.observe(node);
  }
  changes.disconnect();
  observe(root,'data-z-season data-z-quiet data-z-animate data-z-unread data-tone');
  observe(document.body,'class');observe(dialog,'open data-view');observe(book,'open');
  observe(document.getElementById('panel'),'open');observe(document.getElementById('photo'),'open');
  if(book)changes.observe(book,{childList:true,attributes:true,attributeFilter:['open']});
  if(d&&d!==document){observe(d.body,'class');observe(d.documentElement,'data-tone')}
  observe(node?.closest('#z-camp'),'class');observe(node?.closest('button'),'aria-expanded');
  const expanded=node?.closest('button[aria-expanded=true]');
  if(expanded!==holder){
   holder=expanded;
   if(expanded)signal('wake');else if(pulse==='wake'||typing)clearPulse();
  }
  if(document.querySelector('#panel[open],#photo[open]')||document.body.classList.contains('focus')&&d===document&&!preview){stop();return}
  update();
 }
 function onInput(e){if(e.target.matches('#z-question,#z-prompt,#book-chat textarea'))signal('listen')}
 function quote(){
  const camp=node?.closest('#z-camp');
  if(camp?.ownerDocument===document)reader.flash();
  signal('quote');
 }
 document.addEventListener('visibilitychange',()=>document.hidden?stop():schedule());
 addEventListener('pagehide',stop);addEventListener('pageshow',schedule);
 quiet.addEventListener('change',schedule);
 document.addEventListener('DOMContentLoaded',schedule);
 const reader=watch(document,b=>window.Zabu?.hover(b),()=>window.Zabu?.readingScroll?.());
 window.Campfire={html,watch,art,quote,schedule,reader};
})();
