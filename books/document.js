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
  if(ext==='txt'||ext==='doc')article.className='plain';
  let label='纯文本';
  if(ext==='txt'){
    const text=decode(await file.arrayBuffer());
    // Keep line separators and exact original characters; bound generated headings.
    const rx=/^[ \t　]{0,8}(?:第[零一二三四五六七八九十百千万〇两0-9]{1,16}[章卷篇节回部]|chapter\s+\d+)[^\r\n]{0,64}$/gmi;
    let offset=0,count=0;
    for(const m of text.matchAll(rx)){
      if(++count>2500)break;
      article.append(text.slice(offset,m.index));
      const h=document.createElement('h2');h.textContent=m[0];article.append(h);offset=m.index+m[0].length;
    }
    article.append(text.slice(offset));
  }
  else {
    // In browser mode there is no trusted path. Render the selected Markdown
    // read-only, with the same inert formatting allowlist as modern Word.
    const md=ui.host.room.markdown(file);
    const result=md?{body:ui.host.parseMarkdown(decode(await file.arrayBuffer()))}:await word(file,ext);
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
      label=md?'Markdown · 只读':'Word · 阅读版';
    }
  }
  if(!article.textContent.trim() && !article.querySelector('img'))throw Error('Empty document');
  stage.append(article);
  const items=[...article.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h=>({
    label:h.textContent, depth:Number(h.tagName[1])-1, node:h, jump:()=>h.scrollIntoView()
  }));
  ui.outline(items);
  const {project}=await import('./selections.js');
  // The first heading can sit below our tracking line because of paper padding.
  // Keep a real preface, but never hand off a blank preface instead of chapter 1.
  const lead=document.createRange();
  lead.selectNodeContents(article);
  if(items.length)lead.setEndBefore(items[0].node);
  const first=items.length&&!lead.toString().trim()?items[0]:undefined;
  const current=()=>items.findLast(item=>item.node.getBoundingClientRect().top<=stage.getBoundingClientRect().top+90)||first;
  const heading=r=>items.findLast(x=>r.comparePoint(x.node,0)<=0)?.label||label;
  ui.bind(article,0,heading);
  actions.parts=async function*(){yield {part:0,text:project(article).text,label:ui.title}};
  actions.part=async part=>{if(part!==0)throw Error('找不到对应章节')};
  actions.reveal=r=>{stage.scrollTop+=r.getBoundingClientRect().top-stage.getBoundingClientRect().top-stage.clientHeight*.34;update()};
  actions.chapter=()=>{
    const item=current(),next=items[items.indexOf(item)+1],r=document.createRange();
    r.selectNodeContents(article);
    if(item)r.setStartBefore(item.node);
    if(next)r.setEndBefore(next.node);
    const text=r.toString();
    if(!items.length&&text.length>10500){
      const offset=Math.round(fraction*(text.length-10500));return text.slice(offset,offset+10500);
    }
    return text;
  };
  const scrollRange=()=>Math.max(0,stage.scrollHeight-stage.clientHeight);
  let fraction=clamp(last.position,0,1), size, raf, ready=false;
  function update() {
    if(!ready)return;
    fraction=scrollRange()?stage.scrollTop/scrollRange():0;
    const section=current();
    ui.mark(section);
    ui.progress({position:fraction,size},fraction,section?.label||label);
  }
  actions.seek=f=>{stage.scrollTop=f*scrollRange();update();};
  actions.restore=s=>actions.seek(s.position||0);
  actions.restyle=()=>{
    article.style.setProperty('--measure',ui.style.width+'px');
    article.style.fontFamily=ui.font();article.style.fontWeight=ui.style.weight;
    article.style.lineHeight=ui.style.line;
    if(ready)actions.seek(fraction);
  };
  actions.restyle();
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
