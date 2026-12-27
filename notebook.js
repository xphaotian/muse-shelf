"use strict";
// Every destination must match an entry in this one linked folder. A path
// in a document never becomes a new filesystem grant.
window.Notebook=(()=>{
 const lower=s=>s.normalize('NFC').toLowerCase(),base=s=>s.split('/').pop();
 const priority=p=>/^(index|总览)\.md$/i.test(p)?0:/^(readme|项目说明)\.md$/i.test(p)?1:p.includes('/')?3:2;
 function paths(id){
  return Stacks.byFolder(id).flatMap(b=>BookRoom.links(b).filter(l=>'@'+l.id===id&&/\.m(arkdown|d)$/i.test(l.path)))
   .map(l=>({...l})).sort((a,b)=>priority(a.path)-priority(b.path)||a.path.localeCompare(b.path,'zh',{numeric:true}));
 }
 function resolver(rows,folder,from){
  const exact=new Map(),short=new Map();
  for(const r of rows){const k=lower(r.path),n=base(k);exact.set(k,r);short.set(n,short.has(n)?null:r)}
  return value=>{
   let raw=value.trim().split('#')[0];try{raw=decodeURIComponent(raw)}catch{}
   raw=raw.replaceAll('\\','/');if(!raw||raw.length>1200||raw.startsWith('/')||/^\w+:/.test(raw)&&!/^[a-z]:\//i.test(raw))return;
   if(/^[a-z]:\//i.test(raw)){
    const key='/'+lower(folder)+'/',n=lower(raw).lastIndexOf(key);if(n<0)return;
    raw=raw.slice(n+key.length);if(raw.split('/').includes('..'))return;
    return exact.get(lower(raw));
   }
   const walk=parts=>{
    for(const p of lower(raw).split('/')){
     if(p==='..'){if(!parts.length)return;parts.pop()}
     else if(p&&p!=='.')parts.push(p);
    }
    const key=parts.join('/');return exact.get(key)||exact.get(key+'.md');
   };
   return walk(lower(from).split('/').slice(0,-1))||walk([])||(!raw.includes('/')&&(short.get(lower(raw))||short.get(lower(raw)+'.md')))||undefined;
  };
 }
 // Trim identical ends. For large edits, partition at common unique lines,
 // then use bounded LCS tables. A mixed block stays visible even at the cap.
 function diff(left,right){
  const A=left.split('\n'),B=right.split('\n'),out=[];
  const add=(op,i,j)=>out.push({op,n:(op==='-'?i:j)+1,text:op==='-'?A[i]:B[j]});
  function block(a,x,b,y,depth=0){
   while(a<x&&b<y&&A[a]===B[b]){a++;b++}
   while(a<x&&b<y&&A[x-1]===B[y-1]){x--;y--}
   const m=x-a,n=y-b;
   if(m&&n&&m*n<=500000){
    const stride=n+1,L=new Uint32Array((m+1)*stride);
    for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--){const k=i*stride+j;L[k]=A[a+i]===B[b+j]?1+L[k+stride+1]:Math.max(L[k+stride],L[k+1])}
    let i=0,j=0;while(i<m||j<n){
     if(i<m&&j<n&&A[a+i]===B[b+j]){i++;j++}
     else if(j>=n||i<m&&L[(i+1)*stride+j]>=L[i*stride+j+1])add('-',a+i++,b+j);
     else add('+',a+i,b+j++);
    }return;
   }
   if(m&&n&&depth<12){
    const seen=new Map();for(let j=b;j<y;j++)seen.set(B[j],seen.has(B[j])?-1:j);
    for(let d=0;d<m;d++){
     const i=a+Math.floor(m/2)+(d%2?-(d+1)/2:d/2),j=seen.get(A[i]);
     if(j>=b){block(a,i,b,j,depth+1);block(i+1,x,j+1,y,depth+1);return}
    }
   }
   for(;a<x;a++)add('-',a,b);for(;b<y;b++)add('+',a,b);
  }
  block(0,A.length,0,B.length);return out;
 }
 // Per-installation, local IndexedDB. No file contents in URLs/history.
 let connection;
 function database(){return connection??=new Promise((ok,no)=>{
  const request=indexedDB.open('muse-project-reviews',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('versions',{keyPath:'id'});
  request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);
 })}
 async function snapshots(id,write=null){
  const db=await database();return new Promise((ok,no)=>{
   const tx=db.transaction('versions',write?'readwrite':'readonly'),store=tx.objectStore('versions');
   const req=store.getAll();let rows;
   req.onsuccess=()=>{
    const all=req.result;rows=all.filter(r=>r.dir===id);
    if(write==='clear'){for(const r of rows)store.delete(r.id);return}
    if(!write)return;
    store.put(write);const rest=all.filter(r=>r.id!==write.id).sort((a,b)=>b.time-a.time);
    for(const r of rest.slice(31))store.delete(r.id);
   };
   tx.oncomplete=()=>ok(rows);tx.onabort=()=>no(tx.error);
  });
 }
 const clear=id=>snapshots(id,'clear');
 const stamp=f=>f.lastModified+':'+f.size;
 const date=t=>new Date(+t).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 function format(source,resolve){
  const t=document.createElement('template');
  t.innerHTML=marked.parse(source.replace(/^---\s*\n[\s\S]*?\n---\s*\n/,'').replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g,'![](<$1>)'),{gfm:true});
  for(const el of t.content.querySelectorAll('*')){
   const ref=el.localName==='a'?el.getAttribute('href'):el.localName==='img'?el.getAttribute('src'):'';
   for(const attr of [...el.attributes])if(!['alt','rowspan','colspan'].includes(attr.name))el.removeAttribute(attr.name);
   if(ref)el.setAttribute('data-local',ref);
  }
  const frag=MuseLib.purifier.sanitize(t.innerHTML,{RETURN_DOM_FRAGMENT:true,ALLOW_DATA_ATTR:false,
   ALLOWED_TAGS:'p div span h1 h2 h3 h4 h5 h6 b i em strong s del u br hr ul ol li pre code blockquote table thead tbody tr th td img figure figcaption sup sub a'.split(' '),
   ALLOWED_ATTR:['data-local','alt','colspan','rowspan']});
  function link(dest,label){const a=document.createElement('button');a.type='button';a.dataset.nbPath=dest.path;a.title=dest.path;a.textContent=label;return a}
  const walker=document.createTreeWalker(frag,NodeFilter.SHOW_TEXT),texts=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement?.closest('a,pre'))texts.push(walker.currentNode);
  for(const a of frag.querySelectorAll('a')){const dest=resolve(a.dataset.local||'');if(dest)a.replaceWith(link(dest,a.textContent));else a.replaceWith(...a.childNodes)}
  for(const node of texts){
   const text=node.data,whole=/\.m(arkdown|d)\s*$/i.test(text)?resolve(text):null;
   if(whole){node.replaceWith(link(whole,text));continue}
   if(!text.includes('[[')&&!(/\.m(?:arkdown|d)/i.test(text)))continue;
   const bits=[];let start=0;
   for(const m of text.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|(?<![\p{L}\p{N}_@~.+/\\-])(?:[A-Za-z]:[\\/])?(?:[\p{L}\p{N}_@~.+-]+[\\/])*[\p{L}\p{N}_@~.+-]+\.m(?:arkdown|d)(?![A-Za-z0-9])/giu)){
    if(!m[1]&&/[:/\\]/.test(text[m.index-1]||''))continue;
    const target=resolve(m[1]||m[0]);if(!target)continue;
    bits.push(text.slice(start,m.index),link(target,m[2]||m[1]||m[0]));start=m.index+m[0].length;
   }
   if(start)node.replaceWith(...bits,text.slice(start));
  }
  return frag;
 }
 let release=()=>{};
 async function mount(root){
  release();await Stacks.ready();if(!root.isConnected)return;
  const dirs=Stacks.known().filter(d=>d.kind==='folder'&&!d.off&&Stacks.folder(d.id)?.kinds?.includes('md'));
  const chosen=dirs.find(d=>d.id===history.state?.desk);
  if(chosen){
   root.parentElement.querySelectorAll(':scope > :not(#pj-folders)').forEach(el=>el.hidden=true);
   document.querySelector('.intro')?.setAttribute('hidden','');
   return open(root,chosen).catch(err=>{root.textContent=err.message;toast(err.message)});
  }
  document.querySelector('.intro')?.removeAttribute('hidden');
  root.innerHTML=`<div class="nb-top"><div><h2>项目阅读</h2><p>选择一个项目文件夹。只读 Markdown，原件留在原处。</p></div><button data-connect>${icon('folder')} 关联项目文件夹</button></div><div class="nb-cards"></div>`;
  root.querySelector('[data-connect]').onclick=BookRoom.guard(()=>Stacks.pick(true));
  for(const d of dirs){
   const rows=paths(d.id),button=document.createElement('button');button.dataset.desk=d.id;
   const last=rows.reduce((v,r)=>Math.max(v,+r.stamp.split(':')[0]),0);
   button.innerHTML=`${icon('folder',22)}<span><b>${esc(d.name)}</b><small>${rows.length} 篇${last?'　·　'+date(last)+' 更新':''}</small></span>${icon('next',15)}`;
   button.onclick=()=>gotoPage('projects',{desk:d.id});root.lastElementChild.append(button);
  }
 }
 async function open(root,d){
  const id=d.id,life=new AbortController(),urls=new Set(),historyList=[];
  let rows=paths(id),before=new Map(),current='',token=0,oldText='',version=null,loaded='',compare=false;
  const usable=()=>root.isConnected&&!life.signal.aborted&&Stacks.enabled(id);
  function free(){for(const url of urls)URL.revokeObjectURL(url);urls.clear()}
  const observer=new MutationObserver(()=>{if(!root.isConnected)stop()});
  function stop(){life.abort();observer.disconnect();free();token++}
  observer.observe(document.getElementById('app')||document.body,{childList:true,subtree:true});release=stop;
  root.innerHTML=`<div class="nb-top"><button data-nb-list>${icon('back',16)} 项目</button><h2>${esc(d.name)}</h2><button data-nb-refresh>${icon('refresh',16)} 刷新</button><button data-volume>${icon('books')} 作为一本书阅读</button><button data-manage aria-label="目录设置" title="目录设置">${icon('dots')}</button></div>
   <div class="nb-work"><aside><label>${icon('search',16)}<input type="search" placeholder="查文件名或路径" aria-label="查文件名或路径"></label>
   <div class="nb-tabs"><button data-nb-sort="all">目录</button><button data-nb-sort="time">最近</button><button data-nb-sort="changed">有改动</button></div><div class="nb-tree"></div></aside>
   <section><div class="nb-bar"><button data-nb-back title="上一篇" aria-label="上一篇">${icon('back',16)}</button><span></span><button data-diff hidden></button><button data-confirm hidden>标为已读</button></div>
   <div class="nb-paper" tabindex="0"><article></article></div><footer><span role="status"></span><button data-clear-reviews title="本机最多留 32 篇，每篇一版。无痕模式和超过 26 万字符的文档不留对比记录。">清除对比记录</button></footer></section></div>`;
  const $=s=>root.querySelector(s),body=$('article'),paper=$('.nb-paper'),tree=$('.nb-tree'),status=$('[role=status]');
  let order='all';
  const collapsed=new Set();
  tree.addEventListener('toggle',e=>{const el=e.target;if(!el.isConnected||!el.dataset.group||$('input').value)return;el.open?collapsed.delete(el.dataset.group):collapsed.add(el.dataset.group)},true);
  function draw(){
   const q=$('input').value.toLowerCase().trim();let list=rows.filter(r=>lower(r.path).includes(q));
   if(order==='time')list.sort((a,b)=>+b.stamp.split(':')[0]-a.stamp.split(':')[0]);
   const groups=new Map();
   for(const r of list){
    const old=before.get(r.path),changed=old&&old.stamp!==r.stamp;if(order==='changed'&&!changed)continue;
    const name=order==='all'?r.path.split('/').slice(0,-1).join(' / ')||'总览':'';
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(`<button data-nb-path="${esc(r.path)}" title="${esc(r.path)}" aria-pressed="${r.path===current}">${changed?'<i title="文件已更新"></i>':''}<span>${esc(base(r.path).replace(/\.m(arkdown|d)$/i,''))}</span>${order==='time'?'<small>'+date(r.stamp.split(':')[0])+'</small>':''}</button>`);
   }
   tree.innerHTML=[...groups].map(([name,items])=>`<details data-group="${esc(name)}" ${q||!collapsed.has(name)?'open':''}><summary>${esc(name|| (order==='time'?'最近更新':'待对比'))} <small>${items.length}</small></summary>${items.join('')}</details>`).join('')||'<p>暂无匹配的文档</p>';
   for(const b of root.querySelectorAll('[data-nb-sort]'))b.ariaPressed=String(b.dataset.nbSort===order);
  }
  function paint(){
   free();paper.scrollTop=0;const changed=version&&oldText!==loaded;
   $('[data-nb-back]').disabled=!historyList.length;$('[data-confirm]').hidden=$('[data-diff]').hidden=!changed;
   $('[data-diff]').textContent=compare?'返回全文':'只看改动';body.classList.toggle('nb-delta',compare);
   if(compare){
    const edits=diff(oldText,loaded),added=edits.filter(e=>e.op==='+').length;
    const h=document.createElement('h3');h.textContent=`对比 ${date(version.time)}　＋${added}　−${edits.length-added}`;
    body.replaceChildren(h);let cursor=0;
    function more(){
     for(const e of edits.slice(cursor,cursor+300)){
      const line=document.createElement('div');line.className=e.op==='+'?'nb-add':'nb-del';
      const number=document.createElement('small');number.textContent=e.op+' '+e.n;
      line.append(number,document.createTextNode(e.text||' '));body.append(line);
     }
     cursor+=300;if(cursor<edits.length){const b=document.createElement('button');b.textContent='继续查看改动';b.onclick=()=>{b.remove();more()};body.append(b)}
    }more();return;
   }
   body.replaceChildren(format(loaded,resolver(rows,Stacks.folder(id).handle.name,current)));
   const seq=token,images=body.querySelectorAll('img');
   (async()=>{for(const img of images){
    let url;try{url=await Volumes.image({path:current,folder:id},img.dataset.local||'')}catch{}
    if(!usable()||seq!==token||!img.isConnected){if(url?.startsWith('blob:'))URL.revokeObjectURL(url);return}
    if(url){if(url.startsWith('blob:'))urls.add(url);img.src=url}else img.replaceWith(document.createTextNode(img.alt||'〔图片暂不可用〕'));
   }})();
  }
  async function remember(row,text){
   const save={id:id+'\n'+row.path,dir:id,path:row.path,time:Date.now(),text,stamp:row.stamp};
   await snapshots(id,save);before.set(row.path,save);return save;
  }
  async function show(path,push=true){
   const link=rows.find(r=>r.path===path);if(!link||!usable())return;
   if(push&&current&&path!==current)historyList.push(current);
   const seq=++token;current=path;compare=false;free();draw();
   if(!privateMode()){state.reviewPath=path;history.replaceState({...history.state,reviewPath:path},'')}
   loaded='';version=null;oldText='';$('[data-nb-back]').disabled=!historyList.length;
   $('.nb-bar span').textContent=path;$('.nb-bar span').title=path;
   $('[data-confirm]').hidden=$('[data-diff]').hidden=true;body.textContent='正在读取…';status.textContent='';
   try{
    const file=await (await Stacks.fileHandle(link)).getFile();
    if(file.size>4*1024*1024)throw Error('文档大于 4 MB，请用「打开文件」阅读');
    const bytes=await file.arrayBuffer();if(!usable()||seq!==token)return;
    let raw;try{raw=new TextDecoder('utf8',{fatal:true}).decode(bytes)}catch{raw=new TextDecoder('gb18030').decode(bytes)}
    loaded=raw.replace(/\r\n?/g,'\n');link.stamp=stamp(file);
    const limited=privateMode()||loaded.length>260000;
    version=limited?null:before.get(path);oldText=version?.text??loaded;
    status.textContent='只读　·　'+date(file.lastModified)+(limited?'　·　此篇未存对比记录':version&&oldText!==loaded?'　·　标为已读后更新基准':'　·　已留本版供下次对比');
    if(!limited&&(!version||oldText===loaded&&version.stamp!==link.stamp)){
     try{await remember(link,loaded)}catch{status.textContent='只读　·　本机无法保存对比记录'}
    }
    if(!usable()||seq!==token)return;
    paint();draw();
    $('[data-confirm]').onclick=BookRoom.guard(async()=>{
     const f=await (await Stacks.fileHandle(link)).getFile();if(seq!==token||privateMode())return;
     if(stamp(f)!==link.stamp)return show(path,false);
     await remember(link,loaded);if(seq===token)await show(path,false);
    });
   }catch(e){if(seq===token){body.textContent='无法打开这篇文档。'+(e.message||'请重新授权');status.textContent='请通过目录设置检查关联。'}}
  }
  $('[data-nb-list]').onclick=()=>gotoPage('projects');$('[data-nb-back]').onclick=()=>show(historyList.pop(),false);
  $('[data-volume]').onclick=()=>Volumes.prepare(id);$('[data-manage]').onclick=()=>Stacks.edit(id);
  $('[data-diff]').onclick=()=>{compare=!compare;paint()};
  root.addEventListener('click',e=>{
   e.stopPropagation();
   const r=e.target.closest('[data-nb-path]');if(r)show(r.dataset.nbPath);
   const sort=e.target.closest('[data-nb-sort]');if(sort){order=sort.dataset.nbSort;draw()}
  },{signal:life.signal});$('input').oninput=draw;
  $('[data-clear-reviews]').onclick=BookRoom.guard(async()=>{
   if(!confirm('清除这个项目的本地对比记录？原文不会改变。'))return;
   ++token;await clear(id);before.clear();version=null;oldText='';compare=false;paint();draw();status.textContent='已清除本项目对比记录';
  });
  $('[data-nb-refresh]').onclick=BookRoom.guard(async()=>{
   const dir=Stacks.folder(id);if(!await Stacks.access(dir))throw Error('请重新授权项目文件夹');
   await BookRoom.rescan(dir);await Stacks.refresh();if(!usable())return;
   rows=paths(id);$('[data-nb-refresh]').classList.remove('nb-changed');draw();if(rows.some(r=>r.path===current))return show(current,false);
   if(rows.length)return show(rows[0].path,false);
   ++token;free();body.textContent='目录内没有 Markdown 文件。';$('[data-confirm]').hidden=$('[data-diff]').hidden=true;
  });
  if(!privateMode())try{before=new Map((await snapshots(id)).map(r=>[r.path,r]))}catch{}
  window.addEventListener('focus',async()=>{
   if(!usable()||!current||privateMode())return;
   const row=rows.find(r=>r.path===current);if(!row)return;
   try{
    const f=await (await Stacks.fileHandle(row)).getFile();
    if(usable()&&row.path===current&&stamp(f)!==row.stamp){
     status.textContent='文件已在外部更新，点击刷新查看改动';
     $('[data-nb-refresh]').classList.add('nb-changed');
    }
   }catch{}
  },{signal:life.signal});
  if(!usable())return;draw();
  if(!privateMode()&&before.size){
   const check=rows.filter(r=>before.has(r.path));
   (async()=>{
    for(const link of check){
     if(!usable()||link.path===current)continue;
     try{const file=await (await Stacks.fileHandle(link)).getFile();if(usable()&&link.path!==current)link.stamp=stamp(file)}catch{}
    }
    if(usable())draw();
   })();
  }
  if(rows.length)return show((!privateMode()&&rows.find(r=>r.path===history.state?.reviewPath)||rows[0]).path,false);
  body.textContent='还没有 Markdown 文件。放入文件后，点击刷新。';
 }
 return {mount,diff,resolver,clear};
})();
