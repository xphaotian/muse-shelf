const $ = selector => document.querySelector(selector);
const stage = $('#stage'), slider = $('#seek'), number = $('#number');
const clamp = (n,min,max) => Math.min(max,Math.max(min,Number(n)||0));
const progressKey = 'muse-books';
let actions = {}, fingerprint, host, outlineLink, opened=false, timer;

function saved(){
  try { const rows=JSON.parse(localStorage.getItem(progressKey)); return Array.isArray(rows)?rows:[]; }
  catch { return []; }
}

async function identify(file) {
  // A bounded fingerprint, not a copy of a book, its title or its path.
  const bytes = await new Blob([file.name,':',String(file.size),file.slice(0,32768),file.slice(-32768)]).arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('');
}

function progress(state, fraction, label, page, total){
  if (!opened) {
    clearTimeout(timer);
    opened=true;
    $('#status').hidden=true;
  }
  slider.value=clamp(fraction,0,1)*1000;
  $('#section').textContent=label || (host.privateMode?'不记录进度':'本地阅读');
  number.hidden=!total;
  if (total && number!==document.activeElement) number.value=page;
  $('output').textContent=total?'/ '+total:Math.round(slider.value/10)+'%';
  slider.setAttribute('aria-valuetext',total?page+' / '+total:$('output').textContent);
  if (!fingerprint) return;
  try {
    const rows=saved().filter(r=>r?.key!==fingerprint);
    localStorage.setItem(progressKey,JSON.stringify([{key:fingerprint,...state},...rows.slice(0,99)]));
  } catch { fingerprint=null; }
}

function toggleMenu(show){
  $('#outline').hidden=!show;
  $('#menu').setAttribute('aria-expanded',String(show));
  if(show) outlineLink?.scrollIntoView({block:'nearest'});
}
function mark(item){
  if(outlineLink===item?.button)return;
  outlineLink?.removeAttribute('aria-current');
  outlineLink=item?.button;
  outlineLink?.setAttribute('aria-current','true');
}
function outline(items){
  const nav=$('nav');
  for(const item of items) {
    const el=document.createElement('button');
    item.button=el; el.textContent=item.label;
    el.style.paddingLeft=12+Math.min(5,item.depth||0)*13+'px';
    el.onclick=()=>{
      if(matchMedia('(max-width:850px)').matches) toggleMenu(false);
      mark(item); run(item.jump);
    };
    nav.append(el);
  }
  $('#menu').hidden=!items.length;
}

function sizes(value, min, max, initial, suffix, update){
  $('#sizes').hidden=false;
  function set(n) {
    value=clamp(n,min,max);
    $('#size').textContent=value+suffix;
    $('#minus').disabled=value===min;
    $('#plus').disabled=value===max;
    update(value);
  }
  const step=suffix==='%'?20:1;
  $('#minus').onclick=()=>set(value-step);
  $('#plus').onclick=()=>set(value+step);
  $('#size').onclick=()=>set(initial);
  set(value);
}

function fail(error) {
  clearTimeout(timer);
  $('#status').hidden=false;
  $('#status h1').textContent='这份文件暂时无法打开';
  $('#status p').textContent=error?.hint || (/password|encrypted|DRM/i.test(error?.name+' '+error?.message)
    ? '暂不支持需要密码或版权保护的文件，请使用有权阅读的未加密副本。'
    : '请确认文件完整、格式正确且未加密。旧版 Word 可另存为 DOCX 再打开。');
  $('#retry').hidden=false;
  $('footer').hidden=$('#menu').hidden=$('#sizes').hidden=true;
  toggleMenu(false);
}
async function run(action) {
  try { await action?.(); } catch(error){fail(error);}
}

function keydown(e){
  if(e.isComposing || e.defaultPrevented) return;
  if(e.key==='Escape'){
    e.preventDefault();
    if(!$('#outline').hidden) toggleMenu(false); else host.close();
    return;
  }
  if((e.ctrlKey||e.metaKey) && e.code==='KeyO'){ e.preventDefault();host.choose();return; }
  if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,select,textarea,[contenteditable]'))return;
  if(e.key===' ' && e.target.closest?.('button'))return;
  const step=['ArrowRight','PageDown',' '].includes(e.key)?1:['ArrowLeft','PageUp'].includes(e.key)?-1:0;
  if(step) { e.preventDefault();run(()=>actions.step?.(step)); }
}
let lastWheel=0;
function wheel(e) {
  if(e.ctrlKey||!actions.wheel||Math.abs(e.deltaY)<3||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  const dir=Math.sign(e.deltaY);
  if(!actions.wheel(dir))return;
  e.preventDefault();
  const now=performance.now();
  if(!lastWheel || now-lastWheel>330){
    lastWheel=now;
    run(()=>actions.step?.(dir));
  }
}

function configure(){
  $('#back').onclick=host.close;
  $('#choose').onclick=$('#retry').onclick=host.choose;
  $('#menu').onclick=()=>toggleMenu($('#outline').hidden);
  $('#previous').onclick=()=>run(()=>actions.step?.(-1));
  $('#next').onclick=()=>run(()=>actions.step?.(1));
  slider.onchange=()=>run(()=>actions.seek?.(slider.value/1000));
  let oldPage;
  number.onfocus=()=>{oldPage=number.value;number.select();};
  number.onchange=()=>{
    if(!/^\d+$/.test(number.value)){number.value=oldPage;return;}
    run(()=>actions.jump?.(Number(number.value)));
  };
  number.onkeydown=e=>{if(e.key==='Enter')number.blur();};
  const root=document.documentElement;
  root.dataset.tone=host.tone;
  $('#tone').onclick=()=>{
    root.dataset.tone=root.dataset.tone==='dark'?'light':'dark';
    actions.tone?.();
  };
  document.addEventListener('keydown',keydown);
  document.addEventListener('dragover',e=>e.preventDefault());
  document.addEventListener('drop',e=>{
    e.preventDefault();
    const file=e.dataTransfer.files[0];
    if(host.supports(file))host.change(file);
  });
  stage.addEventListener('wheel',wheel,{passive:false});
  stage.addEventListener('pointerdown',()=>{
    if(matchMedia('(max-width:850px)').matches)toggleMenu(false);
  });
  window.addEventListener('pagehide',()=>{clearTimeout(timer);actions.destroy?.();},{once:true});
}
window.openBook=async (file,options)=>{
  host=options;
  configure();
  const name=file.name.toLowerCase();
  const ext=name.endsWith('.fb2.zip')?'fbz':name.split('.').pop();
  $('#kind').textContent=ext.toUpperCase();
  $('#title').textContent=file.name.replace(/\.(?:fb2\.zip|[^.]+)$/i,'');
  $('#title').title=file.name;
  const config=host.prefs;
  const ui = {stage,progress,sizes,outline,mark,clamp,run,keydown,wheel,
    fontSize:clamp(config.size||19,15,30), width:clamp(config.width||680,450,1024),
    font:config.face==='song'?'"FZQingKeBenYueSongS-R-GB","乐米月萤宋",ShelfSerif,serif':'"PingFang SC",ShelfSans,"Microsoft YaHei",sans-serif',
    weight:config.face==='light'?300:config.face==='medium'?500:400,
    purifier:host.purifier,actions};
  timer=setTimeout(()=>fail({hint:'读取时间过长。请检查文件是否损坏，或改用较小的副本。'}),45000);
  try {
    if (!file.size) throw {hint:'文件是空的，请检查原文件。'};
    if (!host.privateMode) try {fingerprint=await identify(file);} catch {}
    const last=fingerprint && saved().find(r=>r?.key===fingerprint) || {};
    const type=ext==='pdf'?'pdf':['docx','docm','doc','txt'].includes(ext)?'document':'ebook';
    const module=await import('./'+type+'.js');
    $('footer').hidden=false;
    await module.read(file,ext,ui,last);
  } catch(error){fail(error);}
};
