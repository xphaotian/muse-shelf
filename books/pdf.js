import * as pdfjs from '../vendor/books/pdf.js';

const root=new URL('../vendor/books/',import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc=root+'pdf.worker.js';

export async function read(file,ext,ui,last){
  const {stage,actions,clamp}=ui;
  if(file.size>384*1024*1024)throw {hint:'本地 PDF 阅读支持 384 MB 以内的文件，请分卷后打开。'};
  const style=document.createElement('link');
  style.rel='stylesheet';style.href=root+'pdf-text.css';
  document.head.append(style);
  const task=pdfjs.getDocument({
    data:new Uint8Array(await file.arrayBuffer()), cMapUrl:root+'cmaps/',cMapPacked:true,
    standardFontDataUrl:root+'standard_fonts/',useSystemFonts:true,
    wasmUrl:root+'wasm/',iccUrl:root+'iccs/',enableXfa:false,isEvalSupported:false
  });
  actions.destroy=()=>task.destroy();
  const pdf=await task.promise;
  const count=pdf.numPages,items=[];
  stage.classList.add('pdf');
  let pageNumber=clamp(Math.round(last.page||1),1,count),zoom,serial=0,paint,layer,active,resize;
  async function draw(next, edge=0) {
    const job=++serial;
    pageNumber=clamp(Math.round(next),1,count);
    paint?.cancel();layer?.cancel();
    const page=await pdf.getPage(pageNumber);
    if(job!==serial)return;
    const base=page.getViewport({scale:1});
    const pad=parseFloat(getComputedStyle(stage).paddingLeft)*2;
    const fit=Math.max(.05,Math.min((stage.clientWidth-pad)/base.width,(stage.clientHeight-pad)/base.height));
    const viewport=page.getViewport({scale:fit*zoom/100});
    const box=document.createElement('div'), canvas=document.createElement('canvas');
    box.className='page';
    box.style.width=viewport.width+'px';box.style.height=viewport.height+'px';
    box.style.setProperty('--total-scale-factor',viewport.scale*page.userUnit);
    const ratio=Math.min(Math.max(devicePixelRatio,1.4),Math.sqrt(16000000/(viewport.width*viewport.height)),
        12000/Math.max(viewport.width,viewport.height));
    canvas.width=Math.ceil(viewport.width*ratio);canvas.height=Math.ceil(viewport.height*ratio);
    box.append(canvas);
    paint=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[ratio,0,0,ratio,0,0]});
    try {await paint.promise;} catch(e){ if(job!==serial)return;throw e; }
    if(job!==serial)return;
    paint=null;
    const previous=active;
    active=page;
    const old=stage.querySelector('canvas');
    stage.replaceChildren(box);
    if(old)old.width=old.height=0;
    if(previous && previous!==page)previous.cleanup();
    stage.scrollTop=edge<0?stage.scrollHeight:0;
    stage.scrollLeft=Math.max(0,(stage.scrollWidth-stage.clientWidth)/2);
    const current=items.findLast(item=>item.page && item.page<=pageNumber);
    ui.mark(current);
    ui.progress({page:pageNumber,zoom},count>1?(pageNumber-1)/(count-1):1,current?.label||'PDF',pageNumber,count);
    const text=document.createElement('div');text.className='textLayer';box.append(text);
    try {
      layer=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:text,viewport});
      await layer.render();
    } catch {text.remove();} // An image-only page remains readable without a text layer.
  }
  actions.jump=n=>draw(n);
  actions.seek=f=>draw(1+Math.round(f*(count-1)));
  actions.step=dir=>{
    if(pageNumber+dir>=1 && pageNumber+dir<=count)return draw(pageNumber+dir,dir);
  };
  actions.wheel=dir=>dir>0?stage.scrollTop+stage.clientHeight>=stage.scrollHeight-1:stage.scrollTop<=1;
  ui.sizes(last.zoom||100,60,400,100,'%',n=>{zoom=n;ui.run(()=>draw(pageNumber));});
  let initial=true;
  const observer=new ResizeObserver(()=>{
    if(initial){initial=false;return;}
    clearTimeout(resize);
    resize=setTimeout(()=>ui.run(()=>draw(pageNumber)),140);
  });
  observer.observe(stage);
  actions.destroy=()=>{++serial;clearTimeout(resize);observer.disconnect();paint?.cancel();layer?.cancel();task.destroy();};
  async function jump(item) {
    const dest=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest;
    if(!dest?.length)return;
    const index=Number.isInteger(dest[0])?dest[0]:await pdf.getPageIndex(dest[0]);
    item.page=index+1;
    return draw(item.page);
  }
  function collect(nodes,depth=0){
    for (const node of nodes||[]){
      if (node.dest) {
        const item={label:node.title,depth,dest:node.dest,jump:()=>jump(item)};
        items.push(item);
      }
      if(node.items?.length)collect(node.items,depth+1);
    }
  }
  try {collect(await pdf.getOutline());ui.outline(items);}catch{}
}
