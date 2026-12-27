import {makeBook} from '../vendor/books/foliate.js';
import {leaves} from './leaves.js';
import {$,el,message} from './study.js';
import {project} from './selections.js';
function name(v){
 if(Array.isArray(v))return v.map(name).join('、');
 if(v&&typeof v==='object')return name(v.name||v['zh-CN']||v.zh||Object.values(v)[0]);
 return typeof v==='string'?v:'';
}
export async function read(file,ext,ui,last){
 const {stage,actions,clamp,style}=ui;
 const volume=ui.host.options.volume;
 const book=volume||await makeBook(new File([file],file.name.toLowerCase(),{type:file.type}));
 if(!book.sections?.length)throw Error('No readable chapters');
 ui.meta(name(book.metadata?.title).slice(0,300),name(book.metadata?.author).slice(0,200));
 book.transformTarget?.addEventListener('load',({detail})=>{if(detail.isScript)detail.allow=false});
 const view=document.createElement('foliate-view');
 stage.append(view);
 view.addEventListener('external-link',e=>e.preventDefault());
 const items=[],total=book.sections.length;
 const part=i=>book.sections[i]?.slot??i;
 const currentPart=slot=>volume?book.sections.findIndex(s=>s.slot===slot):slot;
 view.addEventListener('link',e=>{
  const {a,href}=e.detail;
  const ref=a.getAttributeNS('http://www.idpf.org/2007/ops','type')||a.getAttribute('epub:type')||a.getAttribute('role')||'';
  if(!/noteref/i.test(ref)&&!a.closest('sup')&&!a.querySelector('sup')&&!/#(?:footnote|fn[-_]?\d|note[-_]?\d)/i.test(href))return;
  e.preventDefault();
  ui.run(async()=>{
   const jump=()=>ui.explore(()=>view.goTo(href));
   let content='';
   try{
    const target=await view.resolveNavigation(href);
    const doc=view.renderer.getContents().find(x=>x.index===target.index)?.doc||await book.sections[target.index].createDocument();
    const node=target.anchor(doc);
    const entry=node?.closest?.('aside,li,[role=doc-footnote],p')||node;
    if(entry&&entry!==doc.body&&entry!==doc.documentElement)content=entry.textContent?.trim()||'';
   }catch{}
   if(!content)return jump();
   ui.dialog('注释',box=>box.append(el('p',content.slice(0,3000)+(content.length>3000?'…':'')),
    el('button','查看原注',()=>{$('#drawer').close();return jump()})),'footnote');
  })();
 });
 let size=clamp(last.size||ui.fontSize,14,36),index=0,position;
 view.addEventListener('load',({detail:{doc,index:i}})=>{
  doc.addEventListener('keydown',ui.keydown);
  doc.addEventListener('wheel',ui.wheel,{passive:false});
  doc.addEventListener('pointermove',ui.edgeMove,{passive:true});
  doc.addEventListener('pointerdown',()=>ui.light?.reset(),true);
  doc.addEventListener('auxclick',e=>e.preventDefault());
  let down;
  doc.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,time:Date.now()}},true);
  doc.addEventListener('click',e=>{
   const picture=e.target.closest('img,image')||e.target.closest('svg')?.querySelector('image');
   if(picture&&!e.target.closest('a')&&doc.getSelection()?.isCollapsed){
    const src=picture.currentSrc||picture.src||picture.href?.baseVal||picture.getAttribute('href');
    if(typeof src==='string'&&/^(?:blob:|data:image\/)/i.test(src)){
     ui.dialog('插图',box=>{
      const img=el('img');img.src=src;img.alt=picture.getAttribute('alt')||'插图';img.title='点按放大或还原';
      img.onclick=()=>img.classList.toggle('full-image');box.append(img);
     },'plate');
    }
    return;
   }
   if(!style.edgeTurn||style.layout==='scroll'||e.button||e.defaultPrevented||e.detail!==1||
      !down||Date.now()-down.time>380||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5||
      e.target.closest('a,button,video,audio,input,img,svg')||!doc.getSelection()?.isCollapsed)return;
   const box=doc.defaultView.frameElement?.getBoundingClientRect(),outer=stage.getBoundingClientRect();
   const fraction=(e.clientX+(box?.x||0)-outer.x)/outer.width;
   if(fraction<.2||fraction>.8)ui.run(()=>actions.step(fraction<.2?-1:1))();
  });
  doc.addEventListener('dragover',e=>e.preventDefault());
  doc.addEventListener('drop',e=>{e.preventDefault();document.dispatchEvent(new DragEvent('drop',{dataTransfer:e.dataTransfer}))});
  if(actions.fixed)for(const j of [i-3,i+3])ui.unbind(j);
  ui.bind(doc.body,part(i),()=>ui.pos?.label||'第 '+(i+1)+' 节');
 });
 await view.open(book);
 const fixed=actions.fixed=view.isFixedLayout,renderer=view.renderer;
 const paging=leaves(ui,view);
 function spread(){return !fixed&&((style.layout==='auto'&&stage.clientWidth>=1080)||(style.layout==='spread'&&stage.clientWidth>=880))}
 let double;
 function theme(){
  paging.sync();
  if(fixed)return;
  const palette=getComputedStyle(document.documentElement);
  const color=key=>palette.getPropertyValue('--'+key);
  const font=style.face==='song'?'Serif':'Sans';
  const src=new URL('../fonts/SourceHan'+font+'SC-VF.otf.woff2',location.href).href;
  const line=style.line;
  double=spread();
  renderer.setAttribute('max-column-count',double?'2':'1');
  renderer.setAttribute('flow',style.layout==='scroll'?'scrolled':'paginated');
  renderer.setAttribute('max-inline-size',(double?Math.min(style.width,Math.floor(stage.clientWidth*.64)):style.width)+'px');
  renderer.setAttribute('margin','26px');
  const shared=`html{font-size:${size}px!important}html,body{background:${color('bg')}!important;color:${color('text')}!important}
   img,svg{max-width:100%;max-height:86vh;object-fit:contain}img{cursor:zoom-in}figure,figcaption{break-inside:avoid}
   ::selection{background:#cb994966}`;
  const ink=style.tone==='dark'?'p,li,div,span,blockquote,h1,h2,h3,h4{background-color:transparent!important;color:inherit!important}a{color:'+color('gold')+'!important}':'';
  renderer.setStyles?.(style.typeset==='original'?shared+ink:shared+`
   @font-face{font-family:Shelf${font};src:url("${src}");font-weight:200 900;font-display:swap}
   html,body{background:${color('bg')}!important;color:${color('text')}!important;
    font-family:${ui.font()}!important;font-size:${size}px!important;line-height:${line}!important}
   body{font-weight:${style.weight}!important}
   p,li,div,span,blockquote{color:inherit!important;background-color:transparent!important;line-height:${line}!important}
   h1,h2,h3,h4{color:${color('gold')}!important;line-height:1.48!important}
   a{color:${color('gold')}!important}
   img,svg{max-width:100%}::selection{background:#cb994966}`);
 }
 actions.restyle=fields=>{
  if(Object.keys(fields||{}).every(k=>['turn','edgeTurn'].includes(k)))paging.sync();
  else theme();
 };
 const observer=new ResizeObserver(()=>{if(!fixed&&double!==spread())theme()});
 observer.observe(stage);
 if(!fixed)ui.sizes(size,14,36,ui.fontSize,' px',n=>{
  size=n;theme();if(position)ui.progress({...position.state,size},position.fraction,position.label);
 });
 function collect(toc,depth=0){
  for(const item of toc||[]){
   if(item.href!=null)items.push({label:item.label,depth,ref:item,jump:()=>view.goTo(item.href)});
   if(item.subitems)collect(item.subitems,depth+1);
  }
 }
 collect(book.toc);
 if(!items.length&&total>1)book.sections.forEach((s,i)=>{
  if(s.linear!=='no')items.push({label:'第 '+(i+1)+(fixed?' 页':' 节'),index:i,jump:()=>view.goTo(i)});
 });
 ui.outline(items);
 view.addEventListener('relocate',({detail:d})=>{
  index=d.section?.current??renderer.index??0;
  const item=volume?items.findLast(t=>t.ref?.href==='section:'+index):items.find(t=>t.ref?t.ref===d.tocItem:t.index===index);
  const label=item?.label||'第 '+(index+1)+' / '+total+(fixed?' 页':' 节');
  ui.mark(item);ui.clearSelection();
  const fraction=fixed?(total===1?1:index/(total-1)):clamp(d.fraction,0,1);
  const state={index,size,cfi:fixed?null:d.cfi};
  if(volume)state.slot=part(index);
  const paired=!fixed&&!renderer.scrolled&&renderer.heads?.length===2;
  stage.classList.toggle('spread',paired);
  position={state,fraction,label};
  ui.progress(state,fraction,label,fixed?index+1:null,fixed?total:null);
  if(!fixed&&!renderer.scrolled&&renderer.pages>=3){
   const left=Math.max(0,renderer.pages-2-renderer.page);
   const hint=left?'本章还剩 '+left+(paired?' 屏':' 页'):index===total-1?'全书末页':'本章末页';
   $('#folio').textContent+='　·　'+hint;
   $('#location output').textContent=hint;
  }
 });
 actions.step=paging.turn;
 actions.wheel=dir=>!renderer.scrolled||(dir>0?renderer.viewSize-renderer.end<3:renderer.start<2);
 actions.jump=page=>view.goTo(clamp(Math.round(page)-1,0,total-1));
 actions.seek=f=>fixed?actions.jump(1+f*(total-1)):view.goToFraction(f);
 actions.restore=async s=>{
  if(volume&&s.slot!=null){
   const i=currentPart(s.slot);
   if(i<0)throw Error('该篇暂不在合订本中');
   if(s.cfi)try{
    const target=await view.resolveCFI(s.cfi);
    if(target){await renderer.goTo({...target,index:i});return}
   }catch{}
   return view.goTo(i);
  }
  if(!s.cfi||!await view.goTo(s.cfi))await view.goTo(s.index||0);
 };
 actions.part=async id=>{
  const i=currentPart(id);
  if(!Number.isSafeInteger(i)||i<0||i>=total)throw Error('找不到对应章节');
  if(index!==i)await view.goTo(i);
 };
 actions.reveal=async r=>{if(!fixed)await renderer.scrollToAnchor(r)};
 actions.parts=async function*(){
  for(let i=0;i<total;i++){
   const s=book.sections[i];if(!s.createDocument)continue;
   let doc;try{doc=await s.createDocument()}catch{continue}
   if(!doc?.body)continue;
   yield {part:part(i),label:doc.querySelector('h1,h2,h3')?.textContent?.trim().slice(0,90)||'第 '+(i+1)+' 节',text:project(doc.body).text};
  }
 };
 if(!fixed)actions.chapter=()=>renderer.getContents()[0]?.doc.body.innerText||'';
 actions.destroy=()=>{observer.disconnect();paging.destroy();view.close();book.destroy?.()};
 if(volume&&last.slot!=null){
  try{await actions.restore(last)}catch(e){message(e.message);await view.init({})}
 }else if(!fixed&&typeof last.cfi==='string')try{await view.init({lastLocation:last.cfi})}catch{}
 if(!view.lastLocation){
  if(last.index>0&&last.index<total)await view.goTo(last.index);
  else await view.init({});
 }
 if(!view.lastLocation)throw Error('No readable pages');
}
