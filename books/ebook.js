import {makeBook} from '../vendor/books/foliate.js';

export async function read(file,ext,ui,last) {
  const {stage,actions,clamp}=ui;
  const source=new File([file],file.name.toLowerCase(),{type:file.type});
  const book=await makeBook(source);
  if(!book.sections?.length)throw Error('No readable chapters');
  book.transformTarget?.addEventListener('load',({detail})=>{
    if (detail.isScript)detail.allow=false;
  });
  const view=document.createElement('foliate-view');
  stage.append(view);
  view.addEventListener('external-link',e=>e.preventDefault());
  view.addEventListener('load',({detail:{doc}})=>{
    doc.addEventListener('keydown',ui.keydown);
    doc.addEventListener('wheel',ui.wheel,{passive:false});
    doc.addEventListener('auxclick',e=>e.preventDefault());
    doc.addEventListener('dragover',e=>e.preventDefault());
    doc.addEventListener('drop',e=>{e.preventDefault();document.dispatchEvent(new DragEvent('drop',{dataTransfer:e.dataTransfer}));});
  });
  await view.open(book);
  const fixed=view.isFixedLayout, renderer=view.renderer;
  let size=clamp(last.size||ui.fontSize,14,36), index=0, position;
  function theme(){
    const style=getComputedStyle(document.documentElement);
    const color=key=>style.getPropertyValue('--'+key);
    const font=ui.font.includes('ShelfSerif')?'Serif':'Sans';
    const src=new URL('../fonts/SourceHan'+font+'SC-VF.otf.woff2',location.href).href;
    renderer.setStyles?.(`
      @font-face{font-family:Shelf${font};src:url("${src}");font-weight:200 900;font-display:swap}
      html,body{background:${color('bg')}!important;color:${color('text')}!important;
        font-family:${ui.font}!important;font-size:${size}px!important;line-height:1.86!important}
      body{font-weight:${ui.weight}!important}
      p,li,div,span,blockquote{color:inherit!important;background-color:transparent!important;line-height:1.86!important}
      h1,h2,h3,h4{color:${color('gold')}!important;line-height:1.48!important}
      a{color:${color('gold')}!important}
      img,svg{max-width:100%}::selection{background:#cb994966}`);
  }
  if(!fixed){
    renderer.setAttribute('max-column-count','1');
    renderer.setAttribute('max-inline-size',ui.width+'px');
    renderer.setAttribute('margin','24px');
    actions.tone=theme;
    ui.sizes(size,14,36,ui.fontSize,' px',n=>{
      size=n;theme();
      if(position)ui.progress({...position.state,size},position.fraction,position.label);
    });
  }
  const items=[];
  function collect(toc,depth=0){
    for(const item of toc||[]){
      if(item.href!=null)items.push({label:item.label,depth,ref:item,jump:()=>view.goTo(item.href)});
      if(item.subitems)collect(item.subitems,depth+1);
    }
  }
  collect(book.toc);
  if(!items.length && book.sections.length>1)book.sections.forEach((s,i)=>{
    if(s.linear!=='no')items.push({label:'第 '+(i+1)+(fixed?' 页':' 节'),index:i,jump:()=>view.goTo(i)});
  });
  ui.outline(items);
  const total=book.sections.length;
  view.addEventListener('relocate',({detail:d})=>{
    index=d.section?.current??renderer.index??0;
    const item=items.find(t=>t.ref ? t.ref===d.tocItem : t.index===index);
    const label=item?.label || '第 '+(index+1)+' / '+total+(fixed?' 页':' 节');
    ui.mark(item);
    const fraction=fixed?(total===1?1:index/(total-1)):clamp(d.fraction,0,1);
    const state={index,size,cfi:fixed?null:d.cfi};
    position={state,fraction,label};
    ui.progress(state,fraction,label,fixed?index+1:null,fixed?total:null);
  });
  actions.step=dir=>dir>0?view.next():view.prev();
  actions.wheel=()=>true;
  actions.jump=page=>view.goTo(clamp(Math.round(page)-1,0,total-1));
  actions.seek=f=>fixed?actions.jump(1+f*(total-1)):view.goToFraction(f);
  actions.destroy=()=>{view.close();book.destroy?.();};
  if (!fixed && typeof last.cfi==='string') {
    try {await view.init({lastLocation:last.cfi});} catch {}
  }
  if(!view.lastLocation){
    if(last.index>0 && last.index<total)await view.goTo(last.index);
    else await view.init({});
  }
  if(!view.lastLocation)throw Error('No readable pages');
}
