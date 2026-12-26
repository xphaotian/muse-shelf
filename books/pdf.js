import * as pdfjs from '../vendor/books/pdf.js';
import {project} from './selections.js';
import {el,$,message,run} from './study.js';
const root=new URL('../vendor/books/',import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc=root+'pdf.worker.js';

// Conservative common margins. Don't trim to a lonely title in the middle of a page.
function margins(canvas){
 const thumb=document.createElement('canvas'),w=thumb.width=180,h=thumb.height=220;
 const ctx=thumb.getContext('2d');ctx.drawImage(canvas,0,0,w,h);
 const data=ctx.getImageData(0,0,w,h).data;
 let left=w,right=0,top=h,bottom=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;
  if(Math.min(data[i],data[i+1],data[i+2])>237)continue;
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 if(left>right)return [0,0];
 return [Math.max(0,Math.min(.13,(Math.min(left,w-right-1)-4)/w)),Math.max(0,Math.min(.10,(Math.min(top,h-bottom-1)-4)/h))];
}
function capture(ui){
 let overlay;
 const cancel=()=>{
  if(!overlay)return false;
  overlay.remove();overlay=null;$('#clip').setAttribute('aria-pressed',false);return true;
 };
 ui.actions.cancelClip=cancel;ui.actions.clipping=()=>!!overlay;
 $('#clip').hidden=false;
 $('#clip').onclick=()=>{
  if(cancel())return;
  message('在一页上拖出矩形 · Esc 取消');
  $('#clip').setAttribute('aria-pressed',true);
  overlay=el('div');overlay.id='crop-layer';document.body.append(overlay);
  const rect=el('i');overlay.append(rect);
  overlay.onpointerdown=e=>{
   if(e.button!==0)return;
   const canvas=[...ui.stage.querySelectorAll('.page canvas')].find(c=>{
    const b=c.getBoundingClientRect();
    return e.clientX>b.left&&e.clientX<b.right&&e.clientY>b.top&&e.clientY<b.bottom;
   });
   if(!canvas){cancel();return}
   const box=canvas.getBoundingClientRect(),bounds=canvas.closest('.leaf').getBoundingClientRect();
   const num=Number(canvas.closest('.leaf').dataset.n);
   let x=e.clientX,y=e.clientY,left,top,width,height;
   overlay.setPointerCapture(e.pointerId);
   overlay.onpointermove=event=>{
    const endX=ui.clamp(event.clientX,bounds.left,bounds.right),endY=ui.clamp(event.clientY,bounds.top,bounds.bottom);
    left=Math.min(x,endX);top=Math.min(y,endY);width=Math.abs(x-endX);height=Math.abs(y-endY);
    Object.assign(rect.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
   };
   overlay.onpointercancel=cancel;
   overlay.onpointerup=()=>{
    cancel();$('#notice').hidden=true;
    if(!(width>8&&height>8)||!canvas.isConnected)return;
    const image=el('canvas'),sx=canvas.width/box.width,sy=canvas.height/box.height;
    image.width=Math.round(width*sx);image.height=Math.round(height*sy);
    image.getContext('2d').drawImage(canvas,(left-box.left)*sx,(top-box.top)*sy,image.width,image.height,0,0,image.width,image.height);
    image.toBlob(blob=>{
     if(!blob)return message('摘图失败，请重新选择');
     ui.dialog('阅读摘图 · 第 '+num+' 页',body=>{
      let saved;
      const save=async()=>saved??=await ui.host.collect(blob,ui.title,num);
      const bar=el('div');bar.className='actions';
      const status=el('p');
      const choice=(label,action)=>el('button',label,async()=>{
       for(const b of bar.children)b.disabled=true;
       try{await action()}catch(e){status.textContent=e.message||'未能保存'}
       finally{for(const b of bar.children)b.disabled=false}
      });
      bar.append(choice('复制图片',async()=>{
       await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);$('#drawer').close();message('已复制原色摘图');
      }),choice('保存到素材馆',async()=>{await save();$('#drawer').close();message('已存入「阅读摘图」画板')}),
      choice('保存并加入项目',async()=>{const item=await save();$('#drawer').close();await ui.host.toProject(item)}));
      body.append(image,el('small','保存会在素材馆新建一张图片，原 PDF 不变。'),bar,status);
     });
    },'image/png');
   };
  };
 };
}
export async function read(file,ext,ui,last){
 const {stage,actions,clamp,style}=ui;
 if(file.size>384*1024*1024)throw {hint:'本地 PDF 阅读支持 384 MB 以内的文件，请分卷后打开。'};
 const css=el('link');css.rel='stylesheet';css.href=root+'pdf-text.css';document.head.append(css);
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:root+'cmaps/',cMapPacked:true,
  standardFontDataUrl:root+'standard_fonts/',useSystemFonts:true,wasmUrl:root+'wasm/',iccUrl:root+'iccs/',enableXfa:false,isEvalSupported:false});
 actions.destroy=()=>task.destroy();
 const pdf=await task.promise,count=pdf.numPages,items=[];
 const info=await pdf.getMetadata().catch(()=>null);
 ui.meta(typeof info?.info?.Title==='string'&&!/^(untitled|无标题|document)$/i.test(info.info.Title.trim())?info.info.Title.slice(0,300):'',typeof info?.info?.Author==='string'?info.info.Author.slice(0,200):'');
 stage.classList.add('pdf');
 const first=await pdf.getPage(1),base=first.getViewport({scale:1});
 let zoom=clamp(last.zoom||100,60,400),now=clamp(Math.round(last.page||1),1,count),offset=last.offset||0,epoch=0,ready=false,dead=false;
 const leaves=[],active=new Map(),known=new Map(),cut=new Map();
 const scroll=el('div');scroll.id='pages';stage.append(scroll);
 for(let n=1;n<=count;n++){
  const leaf=el('div');leaf.className='leaf';leaf.dataset.n=n;
  leaves[n]=leaf;scroll.append(leaf);
 }
 function size(n){
  const {width,height}=known.get(n)||base;
  const [x,y]=style.trim&&cut.get(n)||[0,0];
  const sx=(stage.clientWidth-42)/(width*(1-2*x)),sy=(stage.clientHeight-36)/(height*(1-2*y));
  const scale=Math.max(.04,style.fit==='width'?sx:Math.min(sx,sy))*zoom/100;
  const w=scale*width,h=scale*height;
  leaves[n].style.width=w*(1-2*x)+'px';
  leaves[n].style.height=h*(1-2*y)+'px';
  return {scale,w,h,x,y};
 }
 function discard(n){
  const old=active.get(n);if(!old)return;
  active.delete(n);old.render?.cancel();old.layer?.cancel();
  ui.unbind(n);leaves[n].replaceChildren();
  if(old.canvas)old.canvas.width=old.canvas.height=0;
  old.page?.cleanup();
 }
 async function textLayer(page,container,viewport,job){
  const text=el('div');text.className='textLayer';container.append(text);
  const layer=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:text,viewport});
  if(job)job.layer=layer;
  await layer.render();
  return text;
 }
 function draw(n){
  if(!leaves[n]||dead)return;
  if(active.has(n))return active.get(n).promise;
  const job={};active.set(n,job);
  const current=()=>active.get(n)===job&&!dead;
  job.promise=(async()=>{
   const page=await pdf.getPage(n);
   if(!current())return;
   job.page=page;
   const top=leaves[n].offsetHeight;
   known.set(n,page.getViewport({scale:1}));
   let {scale,w,h,x,y}=size(n);
   if(ready&&n<now)stage.scrollTop+=leaves[n].offsetHeight-top;
   const viewport=page.getViewport({scale}),box=el('div'),canvas=job.canvas=el('canvas');
   const ratio=Math.min(Math.max(devicePixelRatio,1.35),Math.sqrt(6800000/(w*h)),10500/Math.max(w,h));
   canvas.width=Math.ceil(w*ratio);canvas.height=Math.ceil(h*ratio);
   box.className='page';box.append(canvas);
   job.render=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[ratio,0,0,ratio,0,0]});
   await job.render.promise;
   if(!current())return;
   if(style.trim&&!cut.has(n)){
    cut.set(n,margins(canvas));const old=leaves[n].offsetHeight;
    ({scale,w,h,x,y}=size(n));if(ready&&n<now)stage.scrollTop+=leaves[n].offsetHeight-old;
   }
   Object.assign(box.style,{width:w+'px',height:h+'px',left:-w*x+'px',top:-h*y+'px'});
   box.style.setProperty('--total-scale-factor',scale*page.userUnit);
   leaves[n].append(box);
   try{
    const text=await textLayer(page,box,page.getViewport({scale}),job);
    if(current())ui.bind(text,n,()=>'PDF 第 '+n+' 页');
   }catch{box.querySelector('.textLayer')?.remove()}
  })().catch(e=>{
   if(current()){leaves[n].textContent='此页暂时无法显示';if(!ready)throw e}
  });
  return job.promise;
 }
 function around(){
  for(const n of active.keys())if(Math.abs(n-now)>2)discard(n);
  for(const i of [now,now-1,now+1,now-2,now+2])draw(i);
 }
 function report(){
  // Use the reading line rather than a strip of the preceding page.
  const t=stage.scrollTop+Math.min(stage.clientHeight*.4,Math.max(20,leaves[now].offsetHeight*.45));
  let a=1,b=count;
  while(a<b){const mid=Math.ceil((a+b)/2);if(leaves[mid].offsetTop<=t)a=mid;else b=mid-1}
  now=a;
  const leaf=leaves[now];
  offset=clamp((stage.scrollTop-leaf.offsetTop+18)/leaf.offsetHeight,0,1);
  const item=items.findLast(x=>x.page&&x.page<=now);ui.mark(item);
  ui.progress({page:now,zoom,offset},count>1?(now-1)/(count-1):1,item?.label||'PDF',now,count);
  around();
 }
 async function go(n,f=0){
  n=clamp(Math.round(n),1,count);
  const v=++epoch;
  ready=false;now=n;
  for(const i of active.keys())if(Math.abs(i-n)>2)discard(i);
  const leaf=leaves[n];
  stage.scrollTop=leaf.offsetTop-18+leaf.offsetHeight*f;
  await draw(n);
  if(v!==epoch||dead)return;
  stage.scrollTop=leaf.offsetTop-18+leaf.offsetHeight*f;
  stage.scrollLeft=Math.max(0,(stage.scrollWidth-stage.clientWidth)/2);
  ready=true;report();
 }
 async function reflow(){
  ready=false;
  for(const n of active.keys())discard(n);
  scroll.classList.toggle('negative',!!style.night);
  for(let n=1;n<=count;n++)size(n);
  await go(now,offset);
 }
 let raf,resizeTimer;
 stage.onscroll=()=>{
  if(!ready)return;
  cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{if(ready)report()});
 };
 actions.restore=s=>go(s.page,s.offset||0);
 actions.step=d=>go(now+d);actions.jump=n=>go(n);
 actions.seek=f=>go(1+Math.round(f*(count-1)));
 actions.part=async n=>{if(n<1||n>count)throw Error('找不到对应页');await go(n)};
 actions.reveal=(r,part)=>{
  const box=r.getBoundingClientRect(),view=stage.getBoundingClientRect();
  const target=stage.scrollTop+box.top-view.top-stage.clientHeight*.35;
  stage.scrollTop=Math.max(leaves[part].offsetTop-18,target);
  if(box.left<view.left||box.right>view.right)stage.scrollLeft+=box.left-view.left-24;
  report();
 };
 actions.chapter=()=>leaves[now].querySelector('.textLayer')?.textContent||'';
 actions.parts=async function*(){
  for(let n=1;n<=count&&!dead;n++){
   const p=await pdf.getPage(n),container=el('div');
   try{
    const layer=await textLayer(p,container,p.getViewport({scale:1}));
    yield {part:n,label:'第 '+n+' 页',text:project(layer).text};
   }catch{}
   finally{if(!active.has(n))p.cleanup()}
  }
 };
 actions.restyle=async fields=>{
  if(fields.fit)return ui.resize(100);
  if('trim' in fields)return reflow();
  scroll.classList.toggle('negative',!!style.night);
 };
 ui.sizes(zoom,60,400,100,'%',n=>{zoom=n;if(ready)return reflow()});
 function collect(nodes,depth=0){
  for(const node of nodes||[]){
   if(node.dest){
    const item={label:node.title,depth,jump:async()=>{
     const dest=typeof node.dest==='string'?await pdf.getDestination(node.dest):node.dest;
     if(!dest?.length)return;
     item.page=(Number.isInteger(dest[0])?dest[0]:await pdf.getPageIndex(dest[0]))+1;
     await go(item.page);
    }};
    items.push(item);
   }
   if(node.items?.length)collect(node.items,depth+1);
  }
 }
 try{collect(await pdf.getOutline())}catch{}
 ui.outline(items);
 const thumbList=el('div'),switcher=el('button','页面缩略图',()=>{
  thumbList.hidden=!thumbList.hidden;
  if(!thumbList.hidden&&!thumbList.children.length){
   for(let i=1;i<=count;i++){
    const b=el('button','第 '+i+' 页',()=>{ui.fold();return go(i)});
    b.dataset.page=i;thumbList.append(b);thumbs.observe(b);
   }
   thumbList.children[now-1]?.scrollIntoView({block:'nearest'});
  }
 });
 thumbList.hidden=true;thumbList.id='thumbs';$('#toc').prepend(switcher,thumbList);
 const thumbs=new IntersectionObserver(entries=>{
  for(const {target:b,isIntersecting} of entries){
   if(!isIntersecting){b.querySelector('canvas')?.remove();continue}
   run(async()=>{
    const n=+b.dataset.page,p=await pdf.getPage(n),canvas=el('canvas');
    const base=p.getViewport({scale:1});
    const viewport=p.getViewport({scale:Math.min(115/base.width,148/base.height)});
    canvas.width=viewport.width;canvas.height=viewport.height;
    if(dead||b.querySelector('canvas')||!b.getClientRects().length)return;
    b.prepend(canvas);await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
    if(!active.has(n))p.cleanup();
   })();
  }
 },{root:$('#outline')});
 capture(ui);await reflow();
 let initial=true;
 const ro=new ResizeObserver(()=>{
  if(initial){initial=false;return}
  clearTimeout(resizeTimer);resizeTimer=setTimeout(run(reflow),180);
 });
 ro.observe(stage);
 actions.destroy=()=>{dead=true;ready=false;cancelAnimationFrame(raf);clearTimeout(resizeTimer);ro.disconnect();thumbs.disconnect();for(const n of active.keys())discard(n);task.destroy()};
}
