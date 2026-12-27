'use strict';
// Only explicit shelves hold read-only file handles. No document bodies in storage.
window.BookRoom=(()=>{
 const types='epub mobi azw azw3 fb2 fbz fb2.zip cbz pdf docx docm doc txt'.split(' ');
 // Markdown joins a folder only when its format is explicitly selected.
 const articles=['md','markdown'],single=types.concat(articles);
 const ext=name=>name.toLowerCase().endsWith('.fb2.zip')?'fbz':name.split('.').pop().toLowerCase();
 const supports=f=>!!f && types.some(t=>f.name.toLowerCase().endsWith('.'+t));
 const markdown=f=>!!f && articles.some(t=>f.name.toLowerCase().endsWith('.'+t));
 const readable=f=>supports(f)||markdown(f);
 const title=f=>f.name.replace(/\.(?:fb2\.zip|[^.]+)$/i,'');
 const extensions=list=>list.map(t=>'.'+t).join(',');
 const accept=extensions(single);
 const button=document.querySelector('#mast [data-study]');
 if(button)button.innerHTML=icon('book',19);
 const trouble=e=>{if(e.name!=='AbortError')toast(e.message||'请重新选择文件')};
 const guard=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(trouble);
 const idOf=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 const limits={pdf:384,doc:100,docx:100,docm:100,txt:16,md:16,markdown:16};
 function validate(file){
  const max=limits[ext(file.name)];
  if(!file.size||!readable(file))throw Error('文件为空或格式不支持');
  if(max&&file.size>max*1024*1024)throw Error('这份文件过大，请使用 '+max+' MB 以内的副本。');
 }
 async function identify(f){
  validate(f);
  // Content identity survives renames. Bound peak memory even for large PDFs.
  const chunks=[],step=8*1024*1024;
  for(let i=0;i<f.size;i+=step)chunks.push(await idOf(f.slice(i,i+step)));
  return idOf(new Blob([f.size+':',...chunks]));
 }
 const legacy=f=>idOf(new Blob([f.name,':',String(f.size),f.slice(0,32768),f.slice(-32768)]));
 let opening;
 function db(){
  return opening??=new Promise((resolve,reject)=>{
   const q=indexedDB.open('muse-reading-room',1);
   q.onupgradeneeded=()=>{for(const s of ['books','folders'])q.result.createObjectStore(s,{keyPath:'key'})};
   q.onsuccess=()=>resolve(q.result);
   q.onerror=()=>{opening=null;reject(q.error)};
  });
 }
 async function run(op,item,store='books'){
  const tx=(await db()).transaction(store,op.startsWith('get')?'readonly':'readwrite');
  const ob=tx.objectStore(store),req=op==='getAll'?ob.getAll():ob[op](item);
  return new Promise((res,rej)=>{tx.oncomplete=()=>res(req.result);tx.onabort=()=>rej(tx.error||Error('书房不可用'))});
 }
 const find=key=>run('get',key);
 const progress=()=>{const log=privateMode()?[]:setting('books',[]);return Array.isArray(log)?log.filter(x=>x?.key):[]};
 const quotes=key=>Quotes.items.filter(q=>q.anchor?.article==='BK_'+key);
 function pick(multi,done,folder=false){
  const p=document.createElement('input');p.type='file';p.accept=multi?extensions(types):accept;p.multiple=multi;
  if(folder)p.webkitdirectory=true;
  p.onchange=guard(()=>done([...p.files].filter(multi?supports:readable).filter(f=>!folder||!f.webkitRelativePath||f.webkitRelativePath.split('/').length===2).map(file=>({file}))));
  p.click();
 }
 async function select(multi,done){
  if(!window.showOpenFilePicker)return pick(multi,done);
  let handles;
  try{handles=await showOpenFilePicker({multiple:multi,types:[{description:'电子书、PDF、Word 与文本',accept:{'application/octet-stream':(multi?types:single).filter(t=>!t.includes('.')).map(t=>'.'+t).concat('.zip')}}]})}
  catch(e){if(e.name==='AbortError')return;return pick(multi,done)}
  const rows=await Promise.all(handles.map(async handle=>({file:await handle.getFile(),handle})));
  return done(rows.filter(x=>multi?supports(x.file):readable(x.file)));
 }
 async function metadata(file){
  const info={};
  if(!['epub','fb2','fbz','azw','azw3','mobi','cbz'].includes(ext(file.name)))return info;
  let book;
  try{
   const {makeBook}=await import('./../vendor/books/foliate.js');
   book=await makeBook(new File([file],file.name.toLowerCase()));
   const label=v=>typeof v==='string'?v:Array.isArray(v)?v.map(label).join('、'):v&&typeof v==='object'?label(v.name||v['zh-CN']||v.zh||Object.values(v)[0]):'';
   info.title=label(book.metadata?.title).trim().slice(0,300);
   info.author=label(book.metadata?.author).trim().slice(0,200);
   const description=label(book.metadata?.description).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
   info.description=description.slice(0,1600);
   info.chapters=(book.toc||[]).map(x=>String(x.label||'').slice(0,120)).filter(Boolean).slice(0,80);
   const cover=await book.getCover?.();
   if(cover?.size && cover.size<18e6){
    const img=await createImageBitmap(cover,{resizeWidth:288});
    if(img.height<1600){
     const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
     c.getContext('2d').drawImage(img,0,0);info.cover=c.toDataURL('image/webp',.8);
     const swatch=document.createElement('canvas');swatch.width=swatch.height=1;
     const ctx=swatch.getContext('2d');ctx.drawImage(c,0,0,1,1);
     info.ink=Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3)).join(' ');
    }
    img.close();
   }
  }catch{}finally{book?.destroy?.()}
  return info;
 }
 async function reconnect(key,anchor=null){
  const prev=await find(key);
  const name=prev?.title||anchor?.bookTitle||'原书';
  modal('重新关联', '<p class="sr-info">请选择《'+esc(name)+'》的原文件。会核对内容，版本不一致时不会跳转或改动摘录。</p><button id="sr-link" class="primary">选择原文件</button>','sr-dialog');
  document.querySelector('#sr-link').onclick=guard(()=>select(false,async rows=>{
   const {file,handle}=rows[0]||{};
   if(!file || await identify(file)!==key){toast('文件与原书不一致，请重新选择');return}
   if(prev&&!privateMode()){await pin(file,handle,'',key);await window.Stacks?.refresh()}
   panel.close();BookLaunch.open(file,{handle,anchor,key});
  }));
 }
 // A persisted WebView2 file handle can become "prompt" after exit. A
 // background permission dialog may never answer. Offer the visible reconnect
 // action instead. Folder links have their own explicit read-only grant.
 async function canRead(h,interactive=true){
  const state=await h.queryPermission();
  if(state==='granted')return true;
  if(!interactive||state!=='prompt'||desktopHost)return false;
  return await h.requestPermission()==='granted';
 }
 async function read(key,anchor,linked=false){
  if(window.Volumes?.owns(key))return Volumes.openKey(key,anchor);
  if(window.Stacks)await Stacks.ready();
  const row=await find(key);
  const viaFolder=row&&links(row).some(l=>available(l.id));
  if(!viaFolder&&!linked&&window.FreeRead&&await FreeRead.open(key,anchor))return;
  if(row)for(const source of [...links(row).filter(l=>available(l.id)),...(manual(row)&&row.handle?[{handle:row.handle}]:[])]){
   try{
    const h=source.id&&window.Stacks?await Stacks.fileHandle(source):source.handle;
    if(!h)continue;
    if(await canRead(h)){
     const file=await h.getFile();
     if(await identify(file)===key){BookLaunch.open(file,{handle:h,anchor,key,fromFolder:!!source.id});return}
    }
   }catch{}
  }
  if(viaFolder&&!linked&&window.FreeRead&&await FreeRead.open(key,anchor))return;
  return reconnect(key,anchor);
 }
 function locate(a){
  if(/^BK_[a-f0-9]{64}$/.test(a.article))return read(a.article.slice(3),a).catch(trouble);
  toast('原书信息不完整，摘录仍保留');
 }
 function jacket(b){
  const i=parseInt(b.key[0],16)%5;
  return '<span class="sr-cover sr-c'+i+'">'+(b.cover?'<img src="'+esc(b.cover)+'" alt="">':
   '<small>'+esc(b.format.toUpperCase())+'</small><b>'+esc(b.title)+'</b><em>'+esc(b.author||'私人藏书')+'</em>')+'</span>';
 }
 // A single content id may have several independent read-only origins. The
 // 5.1 shape (folder, handle) is read in place until its next successful scan.
 const links=b=>b.origins||(b.folder?[{id:b.folder,path:b.name,handle:b.handle}]:[]);
 const manual=b=>b.manual??!b.folder;
 const available=id=>!window.Stacks||Stacks.enabled('@'+id);
 function handles(b){
  return [manual(b)&&b.handle,...links(b).filter(l=>available(l.id)).map(l=>l.handle)].filter(Boolean);
 }
 const directories=()=>run('getAll',null,'folders');
 const list=()=>run('getAll');
 function row(file,key,meta){
  return {key,title:meta.title||title(file),author:meta.author||'',format:ext(file.name),name:file.name,
   cover:meta.cover||'',ink:meta.ink||'',description:meta.description||'',chapters:meta.chapters||[],added:Date.now()};
 }
 async function pin(file,handle,folder='',key=null){
  validate(file);key=key||await identify(file);
  const prev=await find(key);
  const b=prev||row(file,key,await metadata(file));
  const entry={...b,origins:links(b),manual:true,handle:handle||b.handle||null};
  await run('put',entry);return entry;
 }
 async function add(rows){
  let count=0;
  for(const {file,handle} of rows){
   try{await pin(file,handle);count++}catch{}
  }
  if(window.Stacks)await Stacks.refresh();if(page==='study'&&!readId)await render(false);
  toast('已核对 '+count+' 本'+(rows.length>count?' · '+(rows.length-count)+' 本未能加入':''));
 }
 const kind=name=>({md:'md',markdown:'md',txt:'txt',doc:'word',docx:'word',docm:'word',pdf:'pdf'})[ext(name)]||'ebook';
 const stamp=f=>f.lastModified+':'+f.size;
 async function enumerate(root,deep){
  const files=[];let visited=0;
  async function visit(dir,prefix,depth){
   if(depth>24)throw Error('子目录层级过深，请选择更具体的文件夹');
   for await(const [name,handle] of dir.entries()){
    if(++visited>24000||files.length>=8000)throw Error('目录过大，请选择更具体的子目录');
    if(name.startsWith('.')||name.startsWith('~$'))continue;
    if(handle.kind==='directory'){
     if(deep)await visit(handle,prefix+name+'/',depth+1);
    }else if(readable({name}))files.push({path:prefix+name,handle,kind:kind(name)});
   }
  }
  await visit(root,'',0);
  return files.sort((a,b)=>a.path.localeCompare(b.path,'zh',{numeric:true}));
 }
 // Commit the snapshot and all its changed memberships together; a partial or
 // cancelled walk must never erase a previously usable index.
 async function commit(dir,updates,remove=false){
  const tx=(await db()).transaction(['books','folders'],'readwrite');
  const books=tx.objectStore('books'),folders=tx.objectStore('folders');
  const req=folders.get(dir.key);
  req.onsuccess=()=>{
   if((req.result?.rev??0)!==(dir.rev??0)||(!req.result&&dir.rev!=null)){tx.abort();return}
   if(remove)folders.delete(dir.key);else folders.put({...dir,rev:(dir.rev||0)+1});
   for(const [key,u] of updates){
    const get=books.get(key);
    get.onsuccess=()=>{
     const b=get.result||u.book;if(!b)return;
     const own=manual(b),origins=links(b).filter(l=>l.id!==dir.key).concat(u.links);
     if(!own&&!origins.length){books.delete(key);return}
     books.put({...b,manual:own,folder:'',handle:own?b.handle:null,origins});
    };
   }
  };
  return new Promise((resolve,reject)=>{
   tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error||Error('其他窗口已更新目录，请刷新后重试'));
  });
 }
 const busy=new Set();
 async function rescan(dir,files=null,notify=()=>{},auto=false){
  if(busy.has(dir.key))throw Error('这个目录正在更新，请稍候');
  busy.add(dir.key);
  try{
   if(!files){
    const h=dir.handle;
    if(!await canRead(h,!auto))throw Error('请重新授权或关联目录');
    files=await enumerate(h,dir.deep);
   }
   const accepts=dir.kinds||['ebook','pdf','txt','word'];
   const chosen=files.filter(f=>accepts.includes(f.kind));
   const previous=new Map(),old=new Map(),updates=new Map(),seen=new Map();
   const exclude=new Set(dir.exclude||[]);
   for(const b of auto&&window.Stacks?Stacks.snapshot():await list()){
    previous.set(b.key,b);
    for(const link of links(b))if(link.id===dir.key)old.set(link.path,{key:b.key,link});
   }
   let skipped=0;
   function include(key,link,book){
    if(!updates.has(key))updates.set(key,{links:[],book});
    updates.get(key).links.push(link);
   }
   for(const [i,entry] of chosen.entries()){
    const {path,handle}=entry,prior=old.get(path);
    if(i%5===0)notify(i+1,chosen.length);
    if(auto&&!available(dir.key))return {cancelled:true};
    let file;
    try{file=await handle.getFile();validate(file)}catch{
     skipped++;if(prior){include(prior.key,prior.link);seen.set(path,prior.key)}continue;
    }
    const mark=stamp(file);
    if(auto&&prior?.link.stamp===mark){include(prior.key,prior.link);seen.set(path,prior.key);continue}
    let key;
    try{key=await identify(file)}catch{
     skipped++;if(prior){include(prior.key,prior.link);seen.set(path,prior.key)}continue;
    }
    if(exclude.has(key))continue;
    const b=previous.get(key)||updates.get(key)?.book||{...row(file,key,await metadata(file)),manual:false};
    include(key,{id:dir.key,path,handle,stamp:mark},b);seen.set(path,key);
   }
   for(const {key} of old.values())if(!updates.has(key))updates.set(key,{links:[]});
   for(const [key,u] of updates){
    if(auto&&u.links.length&&u.links.every(l=>old.get(l.path)?.link===l)&&
       links(previous.get(key)).filter(l=>l.id===dir.key).length===u.links.length)updates.delete(key);
   }
   if(auto&&!available(dir.key))return {cancelled:true};
   if(!auto||updates.size||!dir.rev){
    const {seen:legacy,...next}=dir;
    await commit({...next,kinds:accepts,count:new Set(seen.values()).size},updates);
   }
   return {changed:updates.size||Number(!dir.rev),skipped,count:new Set(seen.values()).size};
  }finally{busy.delete(dir.key)}
 }
 async function unlink(dir){
  if(busy.has(dir.key))throw Error('请等目录更新完成');
  const related=(await list()).filter(b=>links(b).some(l=>l.id===dir.key));
  await commit(dir,new Map(related.map(b=>[b.key,{links:[]}])),true);
 }
 async function remove(b){
  const dirs=await directories(),ids=links(b).map(l=>l.id);
  if(ids.some(id=>busy.has(id)))throw Error('请等目录更新完成');
  const tx=(await db()).transaction(['books','folders'],'readwrite');
  tx.objectStore('books').delete(b.key);
  for(const d of dirs.filter(d=>ids.includes(d.key)))tx.objectStore('folders').put({...d,
    rev:(d.rev||0)+1,count:Math.max(0,(d.count||1)-1),exclude:[...new Set([...(d.exclude||[]),b.key])]});
  return new Promise((r,j)=>{tx.oncomplete=()=>r();tx.onabort=()=>j(tx.error)});
 }
 function folder(){return Stacks.pick()}
 function render(auto=true){return Bookcase.render(auto)}
 document.addEventListener('click',e=>{
  if(!e.target.closest('[data-study]'))return;
  e.preventDefault();e.stopImmediatePropagation();Stacks.go('@shelf');
 },true);
 return {folder,render,locate,read,canRead,pin,find,validate,identify,legacy,supports,readable,markdown,accept,ext,title,select,quotes,
  list,directories,handles,links,manual,jacket,progress,enumerate,kind,rescan,unlink,remove,add,guard,busy};
})();
