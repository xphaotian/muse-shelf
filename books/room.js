'use strict';
// Only explicit shelves hold read-only file handles. No document bodies in storage.
window.BookRoom=(()=>{
 const types='epub mobi azw azw3 fb2 fbz fb2.zip cbz pdf docx docm doc txt'.split(' ');
 // A single file can also be Markdown. Never sweep articles into a book folder.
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
   const cover=await book.getCover?.();
   if(cover?.size && cover.size<18e6){
    const img=await createImageBitmap(cover,{resizeWidth:288});
    if(img.height<1600){
     const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
     c.getContext('2d').drawImage(img,0,0);info.cover=c.toDataURL('image/webp',.8);
    }
    img.close();
   }
  }catch{}finally{book?.destroy?.()}
  return info;
 }
 async function pin(file,handle,folder='',key=null){
  validate(file);
  key=key||await identify(file);
  const prev=await find(key);
  const meta=prev||await metadata(file);
  const row={key,title:meta.title||title(file),author:meta.author||'',format:ext(file.name),name:file.name,
    cover:meta.cover||'',handle:handle||prev?.handle||null,folder:folder||prev?.folder||'',added:prev?.added||Date.now()};
  await run('put',row);
  return row;
 }
 async function add(rows,folder='',silent=false){
  if(!rows.length){if(!silent)toast('未发现支持的书籍');return []}
  const failed=[];
  for(const [i,{file,handle}] of rows.entries()){
   const label=document.querySelector('#sr-note');
   if(label)label.textContent='正在读取书目 '+(i+1)+' / '+rows.length;
   try{await pin(file,handle,folder)}catch{failed.push(file.name)}
  }
  if(page==='study'&&!readId)await render(false);
  if(!silent||failed.length)toast('已核对 '+(rows.length-failed.length)+' 本'+(failed.length?' · '+failed.length+' 本未能加入':''));
  return failed;
 }
 const scanning=new Set();
 async function scan(row,auto=false){
  if(scanning.has(row.key))return true;
  scanning.add(row.key);
  try{return await scanFolder(row,auto)}finally{scanning.delete(row.key)}
 }
 async function scanFolder(row,auto){
  const h=row.handle;
  if((await h.queryPermission())!=='granted' && (auto||await h.requestPermission()!=='granted'))return false;
  const updates=[],seen={};let skipped=0;
  const previous=(await run('get',row.key,'folders'))?.seen||{};
  for await(const [name,handle] of h.entries()){
   if(handle.kind!=='file'||!supports(handle))continue;
   let file;
   try{file=await handle.getFile()}catch{skipped++;continue}
   const stamp=file.lastModified+':'+file.size;
   seen[name]=stamp;
   if(!auto || previous[name]!==stamp)updates.push({file,handle});
  }
  const failed=await add(updates,row.key,auto);
  if(skipped)toast(skipped+' 本暂不可读，稍后可重新扫描');
  for(const name of failed)delete seen[name];
  if(await run('get',row.key,'folders'))await run('put',{...row,seen},'folders');
  return true;
 }
 async function folder(){
  if(!window.showDirectoryPicker){
   if(confirm('当前窗口不支持长期关联。仅导入此文件夹的书目，后续需重新选择原文件？'))pick(true,rows=>add(rows),true);
   return;
  }
  const handle=await showDirectoryPicker({mode:'read'});
  const roots=await run('getAll',null,'folders');
  let row={key:crypto.randomUUID(),handle,name:handle.name};
  for(const root of roots)if(await handle.isSameEntry(root.handle))row=root;
  await run('put',row,'folders');
  await scan(row);
  if(page==='study')render(false);
 }
 async function reconnect(key,anchor=null){
  const prev=await find(key);
  const name=prev?.title||anchor?.bookTitle||'原书';
  modal('重新关联', '<p class="sr-info">请选择《'+esc(name)+'》的原文件。会核对内容，版本不一致时不会跳转或改动摘录。</p><button id="sr-link" class="primary">选择原文件</button>','sr-dialog');
  document.querySelector('#sr-link').onclick=guard(()=>select(false,async rows=>{
   const {file,handle}=rows[0]||{};
   if(!file || await identify(file)!==key){toast('文件与原书不一致，请重新选择');return}
   if(prev&&!privateMode())await pin(file,handle,'',key);
   panel.close();BookLaunch.open(file,{handle,anchor,key});
  }));
 }
 async function read(key,anchor,linked=false){
  if(!linked&&window.FreeRead&&await FreeRead.open(key,anchor))return;
  const row=await find(key);
  if(row?.handle){
   try{
    const h=row.handle;
    if(await h.queryPermission()==='granted'||await h.requestPermission()==='granted'){
     const file=await h.getFile();
     if(await identify(file)===key){BookLaunch.open(file,{handle:h,anchor,key});return}
    }
   }catch{}
  }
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
 let query='',order='new',checking=false;
 async function render(auto=true){
  document.title='书房 · 灵感收藏馆';
  app.innerHTML='<section class="intro sr-intro"><div class="label"><i></i> READING ROOM</div><h1>书房 <span class="count"></span></h1><div class="sr-actions"><button data-page="trail">阅读足迹</button><button data-page="saved">收藏夹</button><button data-books>打开文件</button><button id="sr-dir">关联文件夹</button><button id="sr-add" class="primary">＋ 加入藏书</button></div></section><section class="sr-room"><p id="sr-note" role="status"></p><div id="sr-dirs"></div><div id="sr-current"></div><div class="sr-row"><h2>我的藏书</h2><label>'+icon('search',16)+'<input type="search" placeholder="搜索书名、作者或摘录" aria-label="搜索书房"></label><select aria-label="书房排序"><option value="new">最近加入</option><option value="read">最近阅读</option><option value="title">按书名</option><option value="quote">摘录最多</option></select></div><div class="sr-grid"></div></section>';
  const root=document.querySelector('.sr-room'),grid=root.querySelector('.sr-grid');
  document.querySelector('#sr-add').onclick=guard(()=>select(true,rows=>add(rows)));
  document.querySelector('#sr-dir').onclick=guard(folder);
  try{
   const [books,dirs]=await Promise.all([run('getAll'),run('getAll',null,'folders'),Quotes.poll(true)]);
   if(!root.isConnected)return;
   const log=progress(),details=new Map(books.map(b=>[b.key,{...b,p:log.find(x=>x.key===b.key),q:quotes(b.key)}]));
   const list=[...details.values()];
   document.querySelector('.sr-intro .count').textContent=books.length?books.length+' 本':'';
   document.querySelector('#sr-dirs').innerHTML=dirs.map((d,i)=>'<span><button data-refresh="'+i+'" title="重新扫描此目录（仅第一层）">'+icon('folder',15)+esc(d.name)+' ↻</button><button data-unlink="'+i+'" aria-label="解除目录关联">×</button></span>').join('');
   const last=log.map(x=>details.get(x.key)).find(Boolean);
   const info=b=>'<span>'+esc(b.author||b.format.toUpperCase())+'　·　'+(b.p?Math.round((b.p.fraction||0)*100)+'%':'未读')+(b.q.length?'　·　'+b.q.length+' 条摘录':'')+'</span>';
   if(last)root.querySelector('#sr-current').innerHTML='<button data-open="'+last.key+'">'+jacket(last)+'<span class="sr-resume"><small>继续阅读</small><b>'+esc(last.title)+'</b>'+info(last)+'<i><u style="width:'+Math.round((last.p.fraction||0)*100)+'%"></u></i></span>'+icon('go',26)+'</button>';
   function paint(){
    const q=query.trim().toLowerCase(),rows=list.filter(b=>!q||[b.title,b.name,b.author,...b.q.flatMap(x=>[x.text,x.context])].some(s=>s?.toLowerCase().includes(q)));
    rows.sort((a,b)=>order==='title'?a.title.localeCompare(b.title,'zh'):order==='read'?(b.p?.time||0)-(a.p?.time||0):order==='quote'?b.q.length-a.q.length:b.added-a.added);
    grid.innerHTML=rows.map(b=>'<div><button data-open="'+b.key+'">'+jacket(b)+'<strong>'+esc(b.title)+'</strong>'+info(b)+'</button><button class="sr-more" data-remove="'+b.key+'" title="移出书房" aria-label="移出书房">'+icon('x',15)+'</button></div>').join('')||
     '<section class="sr-empty">'+icon('book',36)+'<h3>'+(books.length?'没有匹配的藏书':'给想再读的书留个位置')+'</h3><p>'+(books.length?'试试书名、作者或记得的一句话。':'加入藏书只关联本地文件，不移动原书。也可以先拖进来读一读。')+'</p></section>';
   }
   const input=root.querySelector('input'),sort=root.querySelector('select');
   input.value=query;sort.value=order;
   input.oninput=()=>{query=input.value;paint()};sort.onchange=()=>{order=sort.value;paint()};paint();
   root.onclick=guard(async e=>{
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset;
    if(d.open)return read(d.open);
    if(d.remove && confirm('从书房移出《'+details.get(d.remove).title+'》？不删除文件、摘录或书签。手动重扫关联目录可重新加入。')){
     await run('delete',d.remove);render(false);
    }
    if(d.refresh!=null)await scan(dirs[d.refresh]);
    if(d.unlink!=null&&scanning.has(dirs[d.unlink].key)){toast('正在扫描，请稍后再解除关联');return}
    if(d.unlink!=null&&confirm('停止扫描这个文件夹？已加入的藏书将保留。')){
     await run('delete',dirs[d.unlink].key,'folders');render(false);
    }
   });
   if(auto&&!privateMode()&&!checking){
    checking=true;
    try{
     let denied=false;
     for(const d of dirs){
      if(page!=='study'||readId)break;
      try{if(!await scan(d,true))denied=true}catch{denied=true}
     }
     const note=document.querySelector('#sr-note');
     if(denied&&note)note.textContent='部分目录不可用，点击文件夹名重新授权。';
    }
    finally{checking=false}
   }
  }catch(e){root.querySelector('#sr-note').textContent='书目暂不可用，仍可临时阅读。'+e.message}
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest('[data-study]'))return;
  e.preventDefault();e.stopImmediatePropagation();gotoPage('study');
 },true);
 return {folder,render,locate,read,pin,find,validate,identify,legacy,supports,readable,markdown,accept,ext,title,select,quotes};
})();
