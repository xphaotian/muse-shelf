import {tools, $, message, run, el} from './study.js';
import {selectionTools} from './selections.js';
import {notebook} from './notes.js';

const stage=$('#stage'),slider=$('#seek'),number=$('#number');
const clamp=(n,min,max)=>Math.min(max,Math.max(min,Number(n)||0));
const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem('muse-'+k))??fallback}catch{return fallback}};
function store(k,value){
 try{localStorage.setItem('muse-'+k,JSON.stringify(value));return true}
 catch{message('本地空间不足，未能保存');return false}
}
function fail(error){
 $('#status').hidden=false;
 $('#status h1').textContent='这份文件暂时无法打开';
 $('#status p').textContent=error?.hint||(/password|encrypted|DRM/i.test(error?.name+' '+error?.message)?
 '暂不支持需要密码或版权保护的文件，请使用有权阅读的未加密副本。':
 '请确认文件完整、格式正确且未加密。旧版 Word 可另存为 DOCX 再打开。');
 $('#retry').hidden=false;
 $('footer').hidden=$('#outline').hidden=true;
 document.body.classList.remove('quiet');
}

window.openBook=async (file,host)=>{
 const timer=setTimeout(()=>fail({hint:'读取时间过长。请检查文件是否损坏，或改用较小的副本。'}),45000);
 $('#back').onclick=host.close;$('#retry').onclick=host.choose;
 try{
  if(!file.size)throw {hint:'文件是空的，请检查原文件。'};
  const {room,options,prefs,privateMode}=host;
  try{room.validate(file)}catch(e){throw {hint:e.message}}
  const ext=room.ext(file.name);
  const type=ext==='pdf'?'pdf':room.markdown(file)||['docx','docm','doc','txt'].includes(ext)?'document':'ebook';
  const [key,oldKey]=await Promise.all([options.key||room.identify(file),privateMode?null:room.legacy(file)]);
  const history=()=>{const rows=read('books',[]);return Array.isArray(rows)?rows.filter(x=>x?.key):[]};
  const saved=privateMode?[]:history();
  const last=saved.find(x=>x.key===key)||saved.find(x=>x.key===oldKey)||{};
  const initial={tone:host.tone||'dark',face:prefs.face==='song'?'song':'sans',
   weight:prefs.face==='light'?300:prefs.face==='medium'?500:400,
   width:clamp(prefs.width||680,450,1024),line:1.86,layout:'page',fit:'page',night:false,trim:false};
  const style={...initial,...(!privateMode?read('paper',{}):{}),...last.style};
  const ui={stage,actions:{},host,key,type,ext,style,clamp,run,last,file,read,store,
   title:room.title(file),author:'',privateMode,initial,
   fontSize:clamp(prefs.size||19,15,30),purifier:host.purifier,
   quotes:()=>room.quotes(key).sort((a,b)=>+a.anchor.part-b.anchor.part||+a.anchor.start-b.anchor.start),
   font:()=>style.face==='song'?'"FZQingKeBenYueSongS-R-GB","乐米月萤宋",ShelfSerif,serif':'"PingFang SC",ShelfSans,"Microsoft YaHei",sans-serif'};
  function meta(title,author){
   if(title)ui.title=title;
   if(author)ui.author=author;
   $('#title').textContent=ui.title;$('#title').title=[ui.title,ui.author].filter(Boolean).join(' · ');
  }
  ui.meta=meta;meta();
  $('#kind').textContent=ext.toUpperCase();
  document.documentElement.dataset.tone=style.tone;
  let currentLink,opened=false,origin=null,disposed=false,loadingTarget=!!options.anchor;
  const write=()=>{
   if(!ui.pos||privateMode||origin||loadingTarget||disposed)return;
   const {state,fraction}=ui.pos;
   const rest=history().filter(x=>x.key!==key && x.key!==oldKey);
   store('books',[{key,...state,fraction,style,time:Date.now()},...rest.slice(0,99)]);
  };
  ui.progress=(state,fraction,label,page,total)=>{
   if(disposed)return;
   if(!opened){
    opened=true;clearTimeout(timer);$('#status').hidden=true;$('footer').hidden=false;
   }
   fraction=clamp(fraction,0,1);
   ui.pos={state,fraction,label,page,total};
   slider.value=fraction*1000;$('#section').textContent=label||'本地阅读';
   number.hidden=!total;
   if(total && number!==document.activeElement)number.value=page;
   $('output').textContent=total?'/ '+total:Math.round(fraction*100)+'%';
   $('#folio').textContent=(privateMode?'无痕  ·  ':'')+(total?page+' / '+total:$('output').textContent);
   slider.setAttribute('aria-valuetext',$('#folio').textContent);
   ui.syncMark?.();write();
  };
  ui.saveStyle=()=>{
   if(privateMode)return;
   const {face,weight,tone,line,width}=style;
   store('paper',{face,weight,tone,line,width});write();
  };
  ui.explore=async action=>{
   if(!ui.pos)return;
   if(!origin)origin={...ui.pos.state};
   $('#return').hidden=false;
   await action();
  };
  $('#resume').onclick=run(async()=>{
   if(!origin)return;
   const before=origin;
   await ui.actions.restore(before);
   origin=null;$('#return').hidden=true;
  });
  $('#adopt').onclick=()=>{origin=null;$('#return').hidden=true;write();message('已更新续读位置')};
  ui.mark=item=>{
   if(currentLink===item?.button)return;
   currentLink?.removeAttribute('aria-current');
   currentLink=item?.button;currentLink?.setAttribute('aria-current','true');
  };
  ui.outline=items=>{
   const nav=$('#toc');nav.replaceChildren();
   for(const item of items){
    const btn=el('button',item.label);
    item.button=btn;btn.style.paddingLeft=12+Math.min(5,item.depth||0)*13+'px';
    btn.onclick=run(async()=>{ui.fold();ui.mark(item);await item.jump()});
    nav.append(btn);
   }
   if(!items.length)nav.append(el('p','这本书没有目录，可以用书签记下想读的位置。'));
  };
  ui.sizes=(value,min,max,start,suffix,update)=>{
   $('#sizes').hidden=false;
   ui.resize=n=>{
    value=clamp(n,min,max);
    $('#size').textContent=value+suffix;
    $('#minus').disabled=value===min;$('#plus').disabled=value===max;
    return update(value);
   };
   const step=suffix==='%'?20:1;
   $('#minus').onclick=run(()=>ui.resize(value-step));
   $('#plus').onclick=run(()=>ui.resize(value+step));
   $('#size').onclick=run(()=>ui.resize(start));
   ui.resize(value);
  };
  tools(ui);notebook(ui);selectionTools(ui);
  const api=ui.actions;
  window.addEventListener('pagehide',()=>{disposed=true;clearTimeout(timer);api.destroy?.()},{once:true});
  const notes=host.poll().then(()=>ui.paint());
  const module=await import('./'+type+'.js');
  await module.read(file,ext,ui,last);
  await ui.ready();
  if(options.anchor){
   // Keep the original progress intact when entering from a quote or project.
   try{await ui.explore(()=>ui.locate(options.anchor))}
   catch(e){message(e.message||'无法确认原句的位置')}
   finally{loadingTarget=false}
  }
  await notes;ui.paint();
 }catch(e){clearTimeout(timer);fail(e);console.warn('本地阅读',e?.message||e?.hint)}
};
