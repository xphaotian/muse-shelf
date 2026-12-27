import {textHits} from './selections.js';
export const $=s=>document.querySelector(s);
export function el(tag,text,click){
 const node=document.createElement(tag);
 if(text!=null)node.textContent=text;
 if(click)node.onclick=run(click);
 return node;
}
export const run=f=>(...args)=>Promise.resolve().then(()=>f(...args)).catch(e=>{
 if(e.name!=='AbortError')message(e.message||'未能完成操作');
});
let notification;
export function message(text,action,fn){
 const bar=$('#notice');
 clearTimeout(notification);
 bar.hidden=false;bar.replaceChildren(el('span',text));
 if(fn)bar.append(el('button',action,()=>{bar.hidden=true;return fn()}));
 notification=setTimeout(()=>bar.hidden=true,fn?5500:3200);
}
const paths={
 home:'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
 switch:'M5 5h11v13H5zM9 2h10v12M8 21h11',
 like:'M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z',star:'M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9Z',
 back:'M20 12H4m7-7-7 7 7 7',menu:'M4 6h16M4 12h16M4 18h10',book:'M4 20V4q4-2 8 1 4-3 8-1v16q-4-2-8 1-4-3-8-1M12 5v16M16 9v5m-2.5-2.5h5',
 mark:'M6 3h12v18l-6-5-6 5z',clip:'M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M7 7h10v10H7z',
 moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z',full:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4',
 folder:'M2 6h8l2 2h10v11H2z',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 close:'M6 6l12 12M6 18 18 6',pin:'M15 3l6 6-3 1-4 5-1 4-8-8 4-1 5-4zM9 15l-6 6'
};
export function icons(){
 for(const b of document.querySelectorAll('[data-icon]'))b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[b.dataset.icon]+'"/></svg>');
}
function finder(ui){
 const field=$('#find input'),results=$('#find nav'),count=$('#find small');
 let timer,serial=0;
 async function search(token,q){
  if(!q||!ui.actions.parts)return;
  let total=0,hasText=false;
  count.textContent='正在查找…';
  for await(const {part,text,label} of ui.actions.parts()){
   if(token!==serial)return;
   hasText ||= !!text.trim();
   for(const hit of textHits(text,q)){
    const a={part:String(part),...hit};
    const node=el('button',null,()=>{ui.fold();return ui.explore(()=>ui.locate(a))});
    node.append(el('small',label),document.createTextNode(a.before.slice(-24)),el('mark',a.exact),document.createTextNode(a.after.slice(0,45)));
    results.append(node);
    if(++total===180){count.textContent='显示前 180 处 · 可用更长的词缩小范围';return}
   }
   count.textContent='正在查找 · 已找到 '+total+' 处';
   if(part%8===0)await new Promise(r=>setTimeout(r,0));
  }
  if(serial===token)count.textContent=hasText?'找到 '+total+' 处':'没有可检索的文字层';
 }
 field.oninput=()=>{
  const q=field.value.trim(),token=++serial;
  clearTimeout(timer);results.replaceChildren();count.textContent='';
  timer=setTimeout(run(()=>search(token,q)),240);
 };
 field.onkeydown=e=>{if(e.key==='Enter')results.querySelector('button')?.click()};
 ui.stopSearch=()=>{++serial;clearTimeout(timer)};
}
function bookmarks(ui){
 const key='markers-'+ui.key;
 let marks=ui.privateMode?[]:ui.read(key,[]);
 const same=(a,b)=>a?.slot!=null&&a.slot!==b?.slot?false:a?.page!=null?a.page===b.page:
  a?.cfi?a.cfi===b.cfi:a?.index!=null?a.index===b.index:Math.abs(a?.position-b.position)<.002;
 const save=next=>{
  if(!ui.privateMode&&!ui.store(key,next))return false;
  marks=next;ui.syncMark();draw();return true;
 };
 const draw=()=>{
  const list=$('#marks');list.replaceChildren();
  list.append(el('button','＋ 在此处添加 / 移除书签',()=>$('#bookmark').click()));
  if(ui.privateMode)list.append(el('p','无痕阅读：书签在关闭后消失。'));
  if(!marks.length)list.append(el('p','还没有书签。按 Ctrl + D 留下位置。'));
  for(const m of marks){
   const row=el('div'),b=el('button',m.label,()=>{ui.fold();return ui.explore(()=>ui.actions.restore(m.state))});
   b.prepend(el('small',m.page?'第 '+m.page+' 页':Math.round(m.fraction*100)+'%'));
   const del=el('button','×',()=>save(marks.filter(x=>x!==m)));del.title='删除书签';
   row.append(b,del);list.append(row);
  }
 };
 ui.syncMark=()=>{
  const active=marks.some(m=>same(m.state,ui.pos.state));
  const button=$('#bookmark');button.setAttribute('aria-pressed',active);
  button.title=active?'移除书签':'添加书签 · Ctrl+D';button.setAttribute('aria-label',button.title);
 };
 $('#bookmark').onclick=()=>{
  if(!ui.pos)return;
  const hit=marks.find(m=>same(m.state,ui.pos.state));
  const next=hit?marks.filter(x=>x!==hit):[...marks,ui.pos].sort((a,b)=>a.fraction-b.fraction);
  if(save(next))message((hit?'已移除书签':'已加书签')+(ui.privateMode?' · 仅本次有效':''));
 };
 draw();
}
function settings(ui){
 const {style,actions}=ui,prefs=$('#preferences');
 const optionsByButton=new Map(),pin=$('#pin-tools');
 function syncPin(){
  document.body.classList.toggle('keep',!!style.keep);
  pin.setAttribute('aria-pressed',!!style.keep);
  pin.title=style.keep?'取消钉住 · 鼠标静止 45 秒后收起':'钉住导航栏与右侧工具';
 }
 ui.preferences=show=>{
  prefs.hidden=!show;
  $('#style').setAttribute('aria-expanded',show);
  ui.reveal();
 };
 const refresh=()=>{
  for(const [b,{key,value}] of optionsByButton){
   b.setAttribute('aria-pressed',style[key]===value);
   b.disabled=ui.type==='ebook'&&(style.layout==='scroll'&&['edgeTurn','turn'].includes(key)||style.typeset==='original'&&['face','line','weight'].includes(key));
   b.parentElement.classList.toggle('muted',b.disabled);
  }
 };
 function draw(){
  optionsByButton.clear();prefs.replaceChildren();
  function group(title,key,options){
   const row=el('div');row.append(el('small',title));
   for(const [label,value] of options){
    const b=el('button',label,()=>change({[key]:value}));
    optionsByButton.set(b,{key,value});row.append(b);
   }
   prefs.append(row);
  }
  group('纸张','tone',[['暖白','white'],['米黄','light'],['护眼绿','green'],['浅灰','gray'],['深墨','dark']]);
  if(ui.type==='pdf'){
   group('适应','fit',[['整页','page'],['页宽','width']]);
   group('页边','trim',[['保留',false],['裁白边',true]]);
   group('原页','night',[['原色',false],['夜读',true]]);
  }else if(!actions.fixed){
   const row=el('div');row.append(el('small','预设'),
    el('button','舒适阅读',()=>change({typeset:'comfort',weight:400,line:1.86,width:920},20)),
    el('button','高密度',()=>change({typeset:'comfort',weight:400,line:1.58,width:1260},17)));
   prefs.append(row);
   group('字体','face',[['苹方','sans'],['宋体','song']]);
   group('字重','weight',[['轻细',300],['常规',400],['适中',500]]);
   group('行距','line',[['紧凑',1.58],['标准',1.86],['舒展',2.1]]);
   group('版心','width',[['窄',560],['标准',920],['宽',1260]]);
   const custom=el('div'),slider=el('input'),width=el('span');
   slider.type='range';slider.min=460;slider.max=1500;slider.step=10;slider.value=style.width;
   slider.ariaLabel='自定义版心宽度';slider.title='拖动调节，双击恢复标准宽度';
   const sync=()=>{slider.value=style.width;width.textContent=style.width+' px'};
   slider.oninput=()=>{width.textContent=slider.value+' px'};
   slider.onchange=run(()=>change({width:Number(slider.value)}));
   slider.ondblclick=run(()=>change({width:920}));
   ui.syncWidth=sync;sync();custom.append(el('small','自选'),slider,width);prefs.append(custom);
   if(ui.type==='ebook'){
    group('排版','typeset',[['舒适','comfort'],['原书','original']]);
    group('版式','layout',[['自动','auto'],['单页','page'],['双页','spread'],['滚动','scroll']]);
    group('动效','turn',[['系统','system'],['覆盖','cover'],['滑动','slide'],['仿真','curl'],['无','none']]);
    const motion=el('small');motion.className='motion-tip';
    const describe=()=>{motion.textContent=style.turn==='curl'?'从书页左、右边缘向内拖。轻拖放开可取消。':
     style.turn==='system'?(matchMedia('(prefers-reduced-motion: reduce)').matches?'系统已减少动效。可手动选择翻页效果。':'默认覆盖翻页，系统减少动效时关闭。'):''};
    ui.motionTip=describe;describe();prefs.append(motion);
    group('翻页','edgeTurn',[['键盘 / 滚轮',false],['加点按两侧',true]]);
   }
  }
  const extra=el('div');
  if(!ui.host.options.volume&&!ui.host.free?.fresh&&!ui.privateMode)extra.append(el('button',$('#pin').title,()=>$('#pin').click()));
  extra.append(el('button',ui.host.steward?.label||'交给 AI',()=>{ui.preferences(false);return ui.assist()}),
   el('button','恢复默认',()=>change({...ui.initial,keep:false},ui.type==='pdf'?100:ui.fontSize)));
  prefs.append(extra);refresh();
 }
 async function change(fields,size){
  if(fields.tone==='green')fields.night=false;
  Object.assign(style,fields);ui.syncWidth?.();ui.motionTip?.();
  document.documentElement.dataset.tone=style.tone;
  syncPin();
  if(size)await ui.resize?.(size);
  await actions.restyle?.(fields);
  ui.saveStyle();refresh();ui.reveal();
 }
 syncPin();
 pin.onclick=run(()=>{
  style.keep=!style.keep;
  syncPin();ui.reveal();
  // A layout toggle must not replace another document's font, tone or size.
  if(!ui.privateMode)ui.store('paper',{...ui.read('paper',{}),keep:style.keep});
  if(ui.type==='ebook'&&style.layout==='spread')return actions.restyle?.({keep:style.keep});
 });
 $('#style').onclick=()=>{
  if(prefs.hidden){ui.fold();ui.hideChat?.();draw()}
  ui.preferences(prefs.hidden);
 };
 $('#tone').onclick=run(()=>change({tone:({dark:'light',light:'green',green:'dark'})[style.tone]||'dark'}));
}
// One visibility state for all three edges. Never resize a page just to show
// temporary controls; only an explicit pin changes the reading area.
function navigation(ui){
 const body=document.body,prefs=$('#preferences'),bars='header,footer,#reader-rail';
 const idleMs=45000;
 let timer,x,y;
 function later(){
  clearTimeout(timer);
  if(!ui.style.keep&&!body.classList.contains('quiet'))timer=setTimeout(hide,idleMs);
 }
 function hide(){
  if(ui.style.keep)return;
  // Let people finish a question, edit, selection or keyboard operation.
  if(!ui.pos||!$('#status').hidden||!prefs.hidden||!$('#outline').hidden&&!body.classList.contains('fixed')||
     !$('#bubble').hidden||$('#drawer').open||ui.actions.clipping?.()||
     document.querySelector('#book-chat:not([hidden]),#number:focus,:is(header,footer,#reader-rail) :focus-visible'))return later();
  body.classList.add('quiet');
 }
 ui.reveal=()=>{body.classList.remove('quiet');later()};
 ui.settle=later;
 // Use screen coordinates across nested EPUB pages. Scrolling and page
 // turns may change the element under the pointer, not the pointer itself.
 ui.readingScroll=()=>ui.light?.reset();
 ui.edgeMove=e=>{
  if(e.pointerType==='touch'||e.buttons||ui.actions.clipping?.()||$('#drawer').open)return;
  const doc=e.target.ownerDocument;
  if(!doc||!doc.getSelection()?.isCollapsed||!$('#bubble').hidden)return;
  if(x!=null&&Math.hypot(e.screenX-x,e.screenY-y)<4)return;
  x=e.screenX;y=e.screenY;
  if(!ui.style.keep)ui.reveal();
 };
 document.addEventListener('pointermove',ui.edgeMove,{passive:true});
 for(const bar of document.querySelectorAll(bars)){
  bar.onpointerdown=ui.reveal;
  bar.onfocusin=e=>{if(e.target.matches(':focus-visible'))ui.reveal()};
  bar.onfocusout=later;
 }
 window.addEventListener('pagehide',()=>clearTimeout(timer),{once:true});
}
export function tools(ui){
 const {host,stage,actions}=ui,outline=$('#outline'),prefs=$('#preferences');
 bookmarks(ui);finder(ui);settings(ui);
 const pinned=()=>document.body.classList.contains('fixed')&&innerWidth>850;
 const toggle=show=>{
  outline.hidden=!show;
  $('#menu').setAttribute('aria-expanded',show);
  document.body.classList.toggle('side',show);
  if(show){ui.preferences(false);ui.hideChat?.();outline.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})}
  else ui.reveal();
 };
 let current='toc',lastWheel;
 function tab(id){
  current=id;
  for(const b of document.querySelectorAll('[data-tab]')){
   const on=b.dataset.tab===id;
   b.setAttribute('aria-pressed',on);$('#'+b.dataset.tab).hidden=!on;
  }
  if(id==='find')$('#find input').focus();
  if(id==='quotes')ui.showQuotes();
  if(id==='toc')ui.actions.thumbnails?.();
 }
 ui.fold=()=>{if(!pinned())toggle(false)};
 navigation(ui);
 const fix=on=>{document.body.classList.toggle('fixed',on);$('#fix').setAttribute('aria-pressed',on)};
 fix(!ui.privateMode&&ui.read('side-pin',false));
 $('#fix').onclick=()=>{fix(!pinned());if(!ui.privateMode)ui.store('side-pin',pinned())};
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
 $('#menu').onclick=()=>{toggle(outline.hidden);if(!outline.hidden)tab(current)};
 $('#hide').onclick=()=>toggle(false);
 $('#fullscreen').onclick=async()=>{
  try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else await document.documentElement.requestFullscreen();
  }catch{message('当前窗口不允许全屏，已使用专注阅读');document.body.classList.add('quiet')}
 };
 $('#section').onclick=()=>{toggle(true);tab('toc')};
 $('#choose').onclick=()=>{if(window.canSwitch())host.choose();else message('请先处理正在编辑的问题')};
 window.canSwitch=()=>!$('#drawer').open&&!ui.hasQuestion?.();
 window.fileNotice=message;
 const close=(home=false)=>{
  if(ui.hasQuestion?.()&&!confirm('放弃当前提问并返回？'))return;
  ui.stopSearch();
  if(home)host.home();else host.close();
 };
 $('#back').onclick=()=>close();
 $('#book-home').onclick=()=>close(true);
 function escape(){
  if($('#drawer').open)$('#drawer').close();
  else if(!$('#bubble').hidden)$('#bubble').hidden=true;
  else if(ui.cancelSpan?.()||actions.cancelClip?.())return;
  else if(!prefs.hidden){ui.preferences(false);$('#style').focus({preventScroll:true})}
  else if(!outline.hidden)toggle(false);
  else if(!$('#return').hidden)$('#resume').click();
  else close();
 }
 window.exitReader=escape;
 ui.keydown=e=>{
  if(e.defaultPrevented||e.isComposing||$('#drawer').open)return;
  if(e.altKey&&e.code==='KeyJ'&&ui.toggleChat){e.preventDefault();ui.toggleChat();return}
  if(e.target.closest?.('#book-chat')&&e.key!=='Escape')return;
  if(e.key==='Escape'){
   const chat=$('#book-chat');
   if(chat&&!chat.hidden){e.preventDefault();chat.querySelector('button').click();return}
   e.preventDefault();escape();return
  }
  if((e.ctrlKey||e.metaKey)&&!e.altKey){
   if(['Equal','Minus','Digit0','NumpadAdd','NumpadSubtract'].includes(e.code)&&ui.adjust){
    e.preventDefault();if(e.code==='Digit0')$('#size').click();else run(()=>ui.adjust(['Minus','NumpadSubtract'].includes(e.code)?-1:1))();
   }
   if(e.code==='Tab'&&ui.switchBook){e.preventDefault();ui.switchBook(1);return}
   if(!e.target.closest?.('input,textarea,select,[contenteditable=true]')&&['ArrowLeft','ArrowRight'].includes(e.key)&&ui.skipChapter&&ui.type!=='pdf'){
    e.preventDefault();run(()=>ui.skipChapter(e.key==='ArrowRight'?1:-1))();return
   }
   if(e.code==='KeyF'){e.preventDefault();toggle(true);tab('find');$('#find input').select()}
   if(e.code==='KeyD'){e.preventDefault();$('#bookmark').click()}
   if(e.code==='KeyO'){e.preventDefault();$('#choose').click()}
   return;
  }
  if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
  if(e.altKey&&e.key==='ArrowLeft'&&!$('#return').hidden){e.preventDefault();$('#resume').click();return}
  if(e.altKey||e.shiftKey)return;
  if(e.key==='Home'||e.key==='End'){e.preventDefault();run(()=>ui.explore(()=>actions.seek(e.key==='Home'?0:1)))();return}
  if(e.key==='F11'){e.preventDefault();$('#fullscreen').click();return}
  if(e.key===' '&&e.target.closest('button'))return;
  const dir=['ArrowRight','PageDown',' '].includes(e.key)?1:['ArrowLeft','PageUp'].includes(e.key)?-1:0;
  if(dir){e.preventDefault();run(()=>actions.step?.(dir))()}
 };
 ui.wheel=e=>{
  ui.readingScroll();
  if(e.ctrlKey&&ui.adjust&&e.deltaY){e.preventDefault();run(()=>ui.adjust(-Math.sign(e.deltaY)))();return}
  if(e.ctrlKey||Math.abs(e.deltaY)<3||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.defaultPrevented)return;
  const dir=Math.sign(e.deltaY);
  if(!actions.wheel?.(dir))return;
  e.preventDefault();
  const now=performance.now();
  if(!lastWheel||now-lastWheel>330){lastWheel=now;run(()=>actions.step?.(dir))()}
 };
 ui.pointer=e=>{
  if(e.target.ownerDocument===document&&e.target.closest?.('header,footer,#preferences,#outline,#bubble,#return,dialog,#notice,#reader-rail,#book-chat')){
   if(!prefs.hidden&&e.target.closest('#clip,#fullscreen,#bookmark,#previous,#next,#seek'))ui.preferences(false);
   return;
  }
  if(!prefs.hidden)ui.preferences(false);
  if(!outline.hidden)ui.fold();
  if(!ui.hasQuestion?.())ui.hideChat?.();
  if(e.pointerType==='touch')ui.reveal();
 };
 $('#previous').onclick=run(()=>actions.step?.(-1));$('#next').onclick=run(()=>actions.step?.(1));
 $('#seek').oninput=()=>{$('#read-percent').textContent=Math.round($('#seek').value/10)+'%'};
 $('#seek').onchange=run(()=>ui.explore(()=>actions.seek?.($('#seek').value/1000)));
 const number=$('#number');
 number.onfocus=()=>number.select();
 number.onchange=run(()=>{
  if(!/^\d+$/.test(number.value)){number.value=ui.pos.page;return}
  return ui.explore(()=>actions.jump?.(Number(number.value)));
 });
 number.onkeydown=e=>{if(e.key==='Enter')number.blur()};
 number.onblur=()=>ui.reveal();
 document.addEventListener('keydown',ui.keydown);
 document.addEventListener('dragover',e=>e.preventDefault());
 document.addEventListener('drop',e=>{e.preventDefault();const file=e.dataTransfer.files[0];if(host.supports(file))host.change(file)});
 stage.addEventListener('wheel',ui.wheel,{passive:false});
 document.addEventListener('pointerdown',ui.pointer);
 ui.ready=async()=>{
  tab(current);ui.reveal();
  if(host.free?.fresh)return;
  host.free?.lamp(ui);
  const pin=$('#pin');if(ui.privateMode||host.options.volume){pin.hidden=true;return}
  const pinned=()=>{pin.title='已加入书架';pin.setAttribute('aria-label',pin.title);pin.setAttribute('aria-pressed',true)};
  pin.onclick=run(async()=>{
   if(pin.getAttribute('aria-pressed')==='true'){message('已在书架上');return}
   const join=async(f,h)=>{
    if(!f||await host.room.identify(f)!==ui.key)throw Error('与当前书籍不一致，未添加');
    await host.room.pin(f,h,'',ui.key);await host.refreshShelf?.();pinned();message(h?'已加入书架':'已记录书目 · 下次可能需重选原文件');
   };
   if(host.options.handle)return join(ui.file,host.options.handle);
   if(!window.showOpenFilePicker)return join(ui.file);
   ui.dialog('加入书架',body=>{
    body.append(el('p','临时阅读不记住本地路径。重新选择这本书，允许书架以后直接打开，原文件不移动。'),
     el('button','选择原文件并关联',()=>host.room.select(false,async rows=>{
      $('#drawer').close();await join(rows[0]?.file,rows[0]?.handle)
     })),el('button','仅保存书目',()=>{$('#drawer').close();return join(ui.file)}));
   });
  });
  try{const item=await host.room.find(ui.key);if(item&&(!host.room.markdown(ui.file)||host.room.manual(item)))pinned()}catch{}
 };
}
