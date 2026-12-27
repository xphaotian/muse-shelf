'use strict';
// A volume is a list of chapter identities. Never persist the body or synthesize
// an EPUB on disk. Slots are immutable even if a chapter moves or goes offline.
window.Volumes=(()=>{
 const store='bound-'+(window.OTT_DATA?.roomKey||'local');
 const specs=setting(store,[]),spec=id=>specs.find(v=>v.id===id);
 const R=BookRoom,owns=key=>specs.some(s=>s.key===key);
 const persist=()=>localStorage.setItem('muse-'+store,JSON.stringify(specs));
 const order=(a,b)=>a.localeCompare(b,'zh',{numeric:true});
 function chapters(id){
  if(!Stacks.enabled(id)||!Stacks.get(id))return [];
  if(Stacks.folder(id)){
   const ids=new Set(),prior=new Map(spec(id)?.paths||[]);
   const files=Stacks.byFolder(id);
   const reserved=new Map(files.flatMap(b=>R.links(b).filter(l=>'@'+l.id===id&&prior.has(l.path)).map(l=>[prior.get(l.path),l.path])));
   return files.filter(b=>['md','markdown','txt'].includes(b.format)).map(b=>{
    const link=R.links(b).find(l=>'@'+l.id===id);
    let key=prior.get(link.path)||'f:'+b.key;
    if(ids.has(key)||reserved.has(key)&&reserved.get(key)!==link.path)key='file:'+link.path;ids.add(key);
    return {id:key,title:b.title,b,link,path:link.path};
   }).sort((a,b)=>order(a.path,b.path));
  }
  const group=Stacks.get(id);
  const rank=new Map((group.members||[]).map((n,i)=>[n,i]));
  const rows=Stacks.articles(id).map(r=>({id:'a:'+r.id,title:r.title,r}));
  return rows.sort((a,b)=>group.kind==='group'?rank.get(a.r.id)-rank.get(b.r.id):order(a.r.id,b.r.id));
 }
 function section(row,mode,custom){
  if(mode==='custom')return custom?.[row.id]?.trim()||'未分章';
  if(mode==='folder')return row.path?.split('/').slice(0,-1).join(' / ')||row.r?.lib||'总览';
  if(mode==='type')return row.b?(row.b.format==='txt'?'纯文本':'Markdown'):(row.r?.labels?.[0]||row.r?.topic||row.r?.lib||'其他');
  return '';
 }
 function arranged(list,mode,custom){
  if(!mode||mode==='flat')return list;
  const groups=new Map();
  for(const r of list){const name=section(r,mode,custom);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(r)}
  return [...groups.values()].flat();
 }
 function ordered(v,list){
  const rank=new Map(v?.order?.map((id,i)=>[id,i]));
  return arranged(list.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)),v?.mode,v?.custom);
 }
 function outline(rows,mode,custom){
  const toc=[];let group;
  rows.forEach((r,i)=>{
   const label=section(r,mode,custom),href='section:'+i;
   if(!label){toc.push({label:r.title,href});return}
   if(group?.label!==label){group={label,href,subitems:[]};toc.push(group)}
   group.subitems.push({label:r.title,href});
  });return toc;
 }
 function books(){
  return specs.filter(v=>!v.hidden).flatMap(v=>{
   const rows=ordered(v,chapters(v.id));if(!rows.length)return [];
   const title=Stacks.name(v.id);
   return [{key:v.key,volume:v.id,title,author:rows.length+' 篇',format:'合订本',name:title+' · 馆藏合订本',added:v.added,
     description:rows.slice(0,4).map(r=>r.title).join(' / '),chapters:rows.slice(0,80).map(r=>[section(r,v.mode,v.custom),r.title].filter(Boolean).join(' · '))}];
  });
 }
 function hide(id){spec(id).hidden=true;persist()}
 function prepare(id){
  const v=spec(id),rows=ordered(v,chapters(id));
  if(!rows.length){
   modal('作为一本书阅读','<p>这个目录还没有可以合订的文章。支持馆藏文章、关联目录里的 Markdown 和 TXT。不会将 PDF、Word 或电子书重复装订。</p><button data-close>知道了</button>','st-dialog');return;
  }
  let mode=v?.mode||(Stacks.folder(id)&&rows.some(c=>c.path.includes('/'))?'folder':'flat');
  const custom={...v?.custom};
  modal('作为一本书阅读',`<div class="st-form"><p>《${esc(Stacks.name(id))}》 · ${rows.length} 篇。拖动调整章节，新增文章会排在后面。不会生成文件或修改原文。</p>
   <label>目录结构<select id="vol-mode"><option value="flat">自由排序</option><option value="folder">${Stacks.folder(id)?'按文件夹':'按来源'}</option><option value="type">${Stacks.folder(id)?'按文件类型':'按标签'}</option><option value="custom">自定义篇章</option></select></label>
   <div class="vol-order"><button data-orig>原始顺序</button><button data-az>按标题</button><button data-reverse>倒序</button></div>
   <small id="vol-tip" hidden>填写篇章名，按回车预览。同名归在一章。跨章移动会调整整章顺序。</small><div class="st-list vol-list"></div><button class="primary" data-bind-read>${v?'继续阅读':'开始阅读'} ${icon('go')}</button>
   <small>合订本会显示在书架上，可从详情移出。</small></div>`,'st-dialog');
  const list=$('.vol-list');
  const picker=$('#vol-mode');picker.value=mode;
  picker.onchange=()=>{mode=picker.value;draw()};
  function draw(){
   $('#vol-tip').hidden=mode!=='custom';
   rows.splice(0,rows.length,...arranged(rows,mode,custom));
   let last='';list.innerHTML=rows.map((r,i)=>{
    const group=section(r,mode,custom),heading=group!==last?`<h4>${esc(group)}</h4>`:'';last=group;
    const edit=mode==='custom'?`<input aria-label="篇章名" maxlength="50" placeholder="填写篇章名" value="${esc(custom[r.id]||'')}">`:'';
    return `${heading}<div draggable="true" data-pos="${i}"><span>⠿　${i+1}</span><b>${esc(r.title)}${edit}</b><button aria-label="上移">↑</button><button aria-label="下移">↓</button></div>`;
   }).join('');
  }
  list.addEventListener('keydown',e=>{if(e.target.matches('input')&&e.key==='Enter'){e.preventDefault();draw()}});
  list.oninput=e=>{if(e.target.matches('input'))custom[rows[+e.target.closest('[data-pos]').dataset.pos].id]=e.target.value.trim()};
  function move(a,b){
   if(b<0||b>=rows.length)return;
   const g=r=>section(r,mode,custom),first=g(rows[a]),second=g(rows[b]);
   if(first!==second){
    const order=[...new Set(rows.map(g))],p=order.indexOf(first),q=order.indexOf(second);
    order.splice(q,0,...order.splice(p,1));rows.sort((x,y)=>order.indexOf(g(x))-order.indexOf(g(y)));
   }else rows.splice(b,0,...rows.splice(a,1));draw();
  }
  Stacks.drag(list,'[data-pos]',(a,b)=>move(+a.dataset.pos,+b.dataset.pos));
  list.onclick=e=>{if(e.target.tagName==='BUTTON'){const i=+e.target.parentElement.dataset.pos;move(i,i+(e.target.textContent==='↑'?-1:1))}};
  $('[data-orig]').onclick=()=>{rows.splice(0,rows.length,...chapters(id));draw()};
  $('[data-az]').onclick=()=>{rows.sort((a,b)=>order(a.title,b.title));draw()};
  $('[data-reverse]').onclick=()=>{rows.reverse();draw()};draw();
  const start=$('[data-bind-read]');
  start.onclick=R.guard(async()=>{
   if(!start.isConnected||!panel.open||start.disabled)return;
   start.disabled=true;
   const volume=v||{key:(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-',''),id,added:Date.now(),slots:[]};
   if(rows[0].link)volume.paths=rows.map(r=>[r.path,r.id]);
   volume.mode=mode;volume.custom=custom;volume.order=arranged(rows,mode,custom).map(r=>r.id);volume.hidden=false;
   if(!v)specs.push(volume);
   try{persist()}catch(e){if(!v)specs.pop();start.disabled=false;throw e}
   panel.close();await openKey(volume.key);
  });
 }
 // Only resolve images within the explicitly linked root or the existing
 // catalogue's attachment map. Never evaluate HTML, links or remote media.
 async function image(c,src){
  if(/^data:image\/(?:png|jpeg|webp|gif|bmp|avif);base64,/i.test(src))return src;
  try{src=decodeURIComponent(src)}catch{}
  if(c.r){
   const f=c.r.assets?.[src]||c.r.images?.find(p=>p.endsWith('/'+src.split('/').pop())||p===src);
   if(typeof f==='string'&&imageFile(f)){
    const resource=await fetch(urlFor(f),{mode:'same-origin',redirect:'error'});
    if(resource.ok&&resource.headers.get('Content-Type')?.startsWith('image/'))return URL.createObjectURL(await resource.blob());
   }
   return '';
  }
  if(!imageFile(src)||/^[/\\]|[:\x00]/.test(src))return '';
  let dir=Stacks.folder(c.folder)?.handle;if(!dir)return '';
  const parts=c.path.split('/').slice(0,-1);
  for(const piece of src.replaceAll('\\','/').split('/')){
   if(piece==='..'){if(!parts.length)return '';parts.pop()}
   else if(piece&&piece!=='.')parts.push(piece);
  }
  const name=parts.pop();
  for(const d of parts)dir=await dir.getDirectoryHandle(d);
  const file=await (await dir.getFileHandle(name)).getFile();
  if(file.size>32*1024*1024)return '';
  return URL.createObjectURL(file);
 }
 async function chapter(c,urls,images=true){
  let raw;
  if(c.r){const v=contents(c.r);raw=v.full||v.raw||v.text||v.digest||v.note||c.r.recapText||c.r.desc||''}
  else{
   const file=await (await Stacks.fileHandle(c.link)).getFile();
   if(await R.identify(file)!==c.b.key)throw Error('文件内容已变更，请刷新目录');
   const bytes=await file.arrayBuffer();
   try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{raw=new TextDecoder('gb18030').decode(bytes)}
  }
  const template=document.createElement('template');
  const md=String(raw).replace(/^---\s*\n[\s\S]*?\n---\s*\n/,'').replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g,'![](<$1>)');
  template.innerHTML=c.b?.format==='txt'?'<p>'+esc(raw).replace(/\r?\n/g,'<br>')+'</p>':marked.parse(md,{gfm:true});
  for(const el of template.content.querySelectorAll('*')){
   const src=el.tagName==='IMG'?el.getAttribute('src'):'';
   for(const attribute of [...el.attributes])if(!['alt','rowspan','colspan'].includes(attribute.name))el.removeAttribute(attribute.name);
   if(src)el.setAttribute('data-local',src);
  }
  const frag=MuseLib.purifier.sanitize(template.innerHTML,{RETURN_DOM_FRAGMENT:true,ALLOW_DATA_ATTR:false,
   ALLOWED_TAGS:'p div span h1 h2 h3 h4 h5 h6 b i em strong s del u br hr ul ol li pre code blockquote table thead tbody tr th td img figure figcaption sup sub'.split(' '),
   ALLOWED_ATTR:['data-local','alt','colspan','rowspan']});
  const box=document.createElement('div');
  if(frag.firstElementChild?.tagName!=='H1'){const h=document.createElement('h1');h.textContent=c.title;box.append(h)}
  box.append(frag);
  for(const img of box.querySelectorAll('img')){
   const ref=img.dataset.local||'';img.removeAttribute('data-local');if(!images)continue;
   let src='';try{src=await image(c,ref)}catch{}
   if(!src){img.replaceWith(document.createTextNode(img.alt||'〔图片暂不可用〕'));continue}
   if(src.startsWith('blob:'))urls.add(src);
   img.src=src;
  }
  return '<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>body{overflow-wrap:anywhere}img{max-width:100%;max-height:78vh;object-fit:contain}pre{white-space:pre-wrap}table{max-width:100%}h1{font-size:1.55em;line-height:1.5}p{line-height:1.8}</style></head><body>'+box.innerHTML+'</body></html>';
 }
 function make(v,rows){
  const slots=new Map(v.slots.map((k,n)=>[k,n]));
  const sections=rows.map((c,i)=>{
   let url;const assets=new Set();
   return {id:String(i),slot:slots.get(c.id),title:c.title,size:Math.max(1,Number(c.link?.stamp?.split(':')[1])||c.r?.raw?.length||c.r?.fullSize||1600),
    async load(){
     if(url)return url;
     let body;
     try{body=await chapter(c,assets)}
     catch{body='<html><body><h1>'+esc(c.title)+'</h1><p>原文暂不可用，请检查磁盘或刷新目录。其他章节仍可继续阅读。</p></body></html>'}
     url=URL.createObjectURL(new Blob([body],{type:'text/html;charset=utf-8'}));return url;
    },
    unload(){if(url)URL.revokeObjectURL(url);url=null;for(const a of assets)URL.revokeObjectURL(a);assets.clear()},
    async createDocument(){return new DOMParser().parseFromString(await chapter(c,assets,false),'text/html')}
   };
  });
  return {sections,toc:outline(rows,v.mode,v.custom),metadata:{title:Stacks.name(v.id),author:'馆藏合订本',language:'zh'},
   splitTOCHref:href=>[href.slice(8),null],getTOCFragment:doc=>doc.body,resolveHref:href=>({index:+href.slice(8)}),
   destroy(){for(const s of sections)s.unload()}};
 }
 async function openKey(key,anchor){
  await Stacks.ready();
  const v=specs.find(v=>v.key===key);if(!v)return;
  const dir=Stacks.folder(v.id);
  if(dir&&!await Stacks.access(dir))return toast('请先在馆藏管理里重新授权原目录');
  const list=ordered(v,chapters(v.id));
  if(!list.length)return toast('合订本原目录未启用或已移除，进度与金句已保留');
  if(list[0].r)await loadFull();
  if(list[0].link)v.paths=list.map(r=>[r.path,r.id]);
  const known=new Set(v.slots);
  for(const c of list){
   c.folder=v.id;
   if(!known.has(c.id)){v.slots.push(c.id);known.add(c.id)}
  }
  if(!privateMode())persist();
  const file=new File(['volume'],Stacks.name(v.id)+'.epub');
  BookLaunch.open(file,{key,anchor,volume:make(v,list),direct:true});
 }
 return {owns,prepare,books,hide,openKey,outline,image};
})();
