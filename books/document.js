function word(file, ext) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker('word-worker.js',{type:'module'});
    const timer=setTimeout(()=>finish(null),30000);
    function finish(result){
      clearTimeout(timer);
      worker.terminate();
      if(result?.body)resolve(result);else reject(new Error(result?.message || 'Word'));
    }
    worker.onmessage=e=>finish(e.data);
    worker.onerror=()=>finish(null);
    worker.postMessage({file,ext});
  });
}

function decode(bytes){
  const b=new Uint8Array(bytes);
  if(b[0]===255&&b[1]===254)return new TextDecoder('utf-16le').decode(b);
  if(b[0]===254&&b[1]===255)return new TextDecoder('utf-16be').decode(b);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}
  catch{return new TextDecoder('gb18030').decode(b);}
}

export async function read(file,ext,ui,last) {
  if(file.size>100*1024*1024 || (ext==='txt' && file.size>16*1024*1024))
    throw {hint:'为保证阅读流畅，Word 文件请控制在 100 MB 以内，TXT 请控制在 16 MB 以内。'};
  const {stage,actions,clamp}=ui;
  const article=document.createElement('article');
  article.style.setProperty('--measure',ui.width+'px');
  article.style.fontFamily=ui.font;
  article.style.fontWeight=ui.weight;
  let label='纯文本';
  if(ext==='txt') article.textContent=decode(await file.arrayBuffer());
  else {
    const result=await word(file,ext);
    if(result.kind==='doc'){
      article.textContent=result.body;
      label='旧版 Word · 正文';
    }else{
      // Keep only native, non-interactive text formatting and embedded raster images.
      const fragment=ui.purifier.sanitize(result.body,{
        RETURN_DOM_FRAGMENT:true, ALLOW_DATA_ATTR:false, ALLOW_ARIA_ATTR:false,
        ALLOWED_TAGS:'p h1 h2 h3 h4 h5 h6 br strong b i em u s del sub sup blockquote pre code hr ul ol li table thead tbody th td tr img'.split(' '),
        ALLOWED_ATTR:['src','alt','rowspan','colspan','start']
      });
      for (const img of fragment.querySelectorAll('img'))
        if(!/^data:image\/(?:png|jpeg|gif|webp|bmp);base64,/i.test(img.getAttribute('src')))img.remove();
      article.append(fragment);
      label='Word · 阅读版';
    }
  }
  if(!article.textContent.trim() && !article.querySelector('img'))throw Error('Empty document');
  stage.append(article);
  const items=[...article.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h=>({
    label:h.textContent, depth:Number(h.tagName[1])-1, node:h, jump:()=>h.scrollIntoView()
  }));
  ui.outline(items);
  const scrollRange=()=>Math.max(0,stage.scrollHeight-stage.clientHeight);
  let fraction=clamp(last.position,0,1), size, raf, ready=false;
  function update() {
    if(!ready)return;
    fraction=scrollRange()?stage.scrollTop/scrollRange():0;
    const section=items.findLast(item=>item.node.offsetTop<=stage.scrollTop+70);
    ui.mark(section);
    ui.progress({position:fraction,size},fraction,section?.label||label);
  }
  actions.seek=f=>{stage.scrollTop=f*scrollRange();update();};
  actions.step=dir=>stage.scrollBy({top:dir*stage.clientHeight*.88,behavior:'smooth'});
  ui.sizes(last.size||ui.fontSize,14,36,ui.fontSize,' px',n=>{
    size=n;
    article.style.fontSize=n+'px';
    if(ready)actions.seek(fraction);
  });
  await Promise.race([Promise.allSettled([document.fonts.ready,...[...article.querySelectorAll('img')].map(i=>i.decode())]),
    new Promise(resolve=>setTimeout(resolve,2000))]);
  ready=true;
  actions.seek(fraction);
  stage.onscroll=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(update);};
  new ResizeObserver(()=>actions.seek(fraction)).observe(article);
}
