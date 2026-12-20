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
 back:'M20 12H4m7-7-7 7 7 7',menu:'M4 6h16M4 12h16M4 18h10',book:'M4 20V4q4-2 8 1 4-3 8-1v16q-4-2-8 1-4-3-8-1M12 5v16M16 9v5m-2.5-2.5h5',
 mark:'M6 3h12v18l-6-5-6 5z',clip:'M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M7 7h10v10H7z',
 moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z',full:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4',
 folder:'M2 6h8l2 2h10v11H2z',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 close:'M6 6l12 12M6 18 18 6',pin:'M15 3l6 6-3 1-4 5-1 4-8-8 4-1 5-4zM9 15l-6 6'
};
function icons(){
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
 const same=(a,b)=>a?.page!=null?a.page===b.page:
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
 const optionsByButton=new Map();
 const refresh=()=>{for(const [b,{key,value}] of optionsByButton)b.setAttribute('aria-pressed',style[key]===value)};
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
  group('纸张','tone',[['暖白','white'],['米黄','light'],['浅灰','gray'],['深墨','dark']]);
  if(ui.type==='pdf'){
   group('适应','fit',[['整页','page'],['页宽','width']]);
   group('页边','trim',[['保留',false],['裁白边',true]]);
   group('原页','night',[['原色',false],['夜读',true]]);
  }else if(!actions.fixed){
   const row=el('div');row.append(el('small','预设'),
    el('button','舒适阅读',()=>change({weight:400,line:1.86,width:680},20)),
    el('button','高密度',()=>change({weight:400,line:1.58,width:840},17)));
   prefs.append(row);
   group('字体','face',[['苹方','sans'],['宋体','song']]);
   group('字重','weight',[['轻细',300],['常规',400],['适中',500]]);
   group('行距','line',[['紧凑',1.58],['标准',1.86],['舒展',2.1]]);
   group('版心','width',[['窄',540],['标准',680],['宽',840]]);
   if(ui.type==='ebook')group('排版','layout',[['翻页','page'],['滚动','scroll'],['双页','spread']]);
  }
  group('工具栏','keep',[['自动收起',false],['常驻',true]]);
  const extra=el('div');
  extra.append(el('button',ui.host.steward?.label||'交给 AI',()=>{prefs.hidden=true;return ui.assist()}),
   el('button','恢复默认',()=>change({...ui.initial,keep:false},ui.type==='pdf'?100:ui.fontSize)));
  prefs.append(extra);refresh();
 }
 async function change(fields,size){
  Object.assign(style,fields);
  document.documentElement.dataset.tone=style.tone;
  document.body.classList.toggle('keep',!!style.keep);
  if(size)await ui.resize?.(size);
  await actions.restyle?.(fields);
  ui.saveStyle();refresh();ui.reveal();
 }
 document.body.classList.toggle('keep',!!style.keep);
 $('#style').onclick=()=>{draw();prefs.hidden=!prefs.hidden;ui.reveal()};
 $('#tone').onclick=run(()=>change({tone:style.tone==='dark'?'light':'dark'}));
}
export function tools(ui){
 const {host,stage,actions}=ui,outline=$('#outline'),prefs=$('#preferences');
 icons();bookmarks(ui);finder(ui);settings(ui);
 const pinned=()=>document.body.classList.contains('fixed')&&innerWidth>850;
 const toggle=show=>{
  outline.hidden=!show;
  $('#menu').setAttribute('aria-expanded',show);
  document.body.classList.toggle('side',show);
  if(show){prefs.hidden=true;outline.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})}
  else ui.reveal();
 };
 let current='toc',hideTimer,lastWheel,edge=false;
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
 ui.reveal=(delay=300)=>{
  document.body.classList.remove('quiet');
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{
   if(edge||!ui.pos||!prefs.hidden||document.querySelector('header:hover,footer:hover')||$('#number')===document.activeElement)return;
   document.body.classList.add('quiet');
  },delay);
 };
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
 $('#choose').onclick=host.choose;
 const close=()=>{ui.stopSearch();host.close()};
 $('#back').onclick=close;
 function escape(){
  if($('#drawer').open)$('#drawer').close();
  else if(!$('#bubble').hidden)$('#bubble').hidden=true;
  else if(actions.cancelClip?.())return;
  else if(!prefs.hidden){prefs.hidden=true;ui.reveal()}
  else if(!outline.hidden)toggle(false);
  else if(!$('#return').hidden)$('#resume').click();
  else close();
 }
 window.exitReader=escape;
 ui.keydown=e=>{
  if(e.defaultPrevented||e.isComposing||$('#drawer').open)return;
  if(e.key==='Escape'){e.preventDefault();escape();return}
  if((e.ctrlKey||e.metaKey)&&!e.altKey){
   if(e.code==='KeyF'){e.preventDefault();toggle(true);tab('find');$('#find input').select()}
   if(e.code==='KeyD'){e.preventDefault();$('#bookmark').click()}
   if(e.code==='KeyO'){e.preventDefault();host.choose()}
   return;
  }
  if(e.altKey||e.shiftKey||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
  if(e.key===' '&&e.target.closest('button'))return;
  const dir=['ArrowRight','PageDown',' '].includes(e.key)?1:['ArrowLeft','PageUp'].includes(e.key)?-1:0;
  if(dir){e.preventDefault();run(()=>actions.step?.(dir))()}
 };
 ui.wheel=e=>{
  if(e.ctrlKey||Math.abs(e.deltaY)<3||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.defaultPrevented)return;
  const dir=Math.sign(e.deltaY);
  if(!actions.wheel?.(dir))return;
  e.preventDefault();
  const now=performance.now();
  if(!lastWheel||now-lastWheel>330){lastWheel=now;run(()=>actions.step?.(dir))()}
 };
 ui.pointer=e=>{
  if(e.target.closest?.('header,footer,#preferences,#outline,#bubble,#return,dialog,#notice')&&e.target.ownerDocument===document)return;
  prefs.hidden=true;ui.fold();ui.reveal();
 };
 $('#previous').onclick=run(()=>actions.step?.(-1));$('#next').onclick=run(()=>actions.step?.(1));
 $('#seek').onchange=run(()=>actions.seek?.($('#seek').value/1000));
 const number=$('#number');
 number.onfocus=()=>number.select();
 number.onchange=run(()=>{
  if(!/^\d+$/.test(number.value)){number.value=ui.pos.page;return}
  return actions.jump?.(Number(number.value));
 });
 number.onkeydown=e=>{if(e.key==='Enter')number.blur()};
 number.onblur=()=>ui.reveal();
 document.addEventListener('keydown',ui.keydown);
 document.addEventListener('dragover',e=>e.preventDefault());
 document.addEventListener('drop',e=>{e.preventDefault();const file=e.dataTransfer.files[0];if(host.supports(file))host.change(file)});
 stage.addEventListener('wheel',ui.wheel,{passive:false});
 document.addEventListener('pointerdown',ui.pointer);
 document.addEventListener('pointermove',e=>{
  const entering=e.pointerType!=='touch'&&(e.clientY<22||e.clientY>innerHeight-22);
  if(entering!==edge){edge=entering;ui.reveal()}
 });
 document.documentElement.addEventListener('pointerleave',()=>{if(edge){edge=false;ui.reveal()}});
 for(const b of document.querySelectorAll('header,footer')){
  b.onpointerenter=()=>ui.reveal();b.onpointerleave=()=>{edge=false;ui.reveal()};
  b.onfocusin=e=>{if(e.target.matches(':focus-visible'))ui.reveal(4000)};
 }
 ui.ready=async()=>{
  tab(current);ui.reveal(2200);
  const pin=$('#pin');if(ui.privateMode){pin.hidden=true;return}
  const pinned=()=>{pin.title='已加入书房';pin.setAttribute('aria-label',pin.title);pin.setAttribute('aria-pressed',true)};
  pin.onclick=run(async()=>{
   if(pin.getAttribute('aria-pressed')==='true'){message('已在书房中');return}
   const join=async(f,h)=>{
    if(!f||await host.room.identify(f)!==ui.key)throw Error('与当前书籍不一致，未添加');
    await host.room.pin(f,h,'',ui.key);pinned();message(h?'已加入书房':'已记录书目 · 下次可能需重选原文件');
   };
   if(host.options.handle)return join(ui.file,host.options.handle);
   if(!window.showOpenFilePicker)return join(ui.file);
   ui.dialog('加入书房',body=>{
    body.append(el('p','临时阅读不记住本地路径。重新选择这本书，允许书房以后直接打开，原文件不移动。'),
     el('button','选择原文件并关联',()=>host.room.select(false,async rows=>{
      $('#drawer').close();await join(rows[0]?.file,rows[0]?.handle)
     })),el('button','仅保存书目',()=>{$('#drawer').close();return join(ui.file)}));
   });
  });
  try{if(await host.room.find(ui.key))pinned()}catch{}
 };
}
