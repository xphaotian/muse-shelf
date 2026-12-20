'use strict';
const Blocks=(()=>{
 const {purifier,math,hl}=MuseLib;
 const online=new Set();
 function repair(src){
  const a=src.split('\n');let fence='';
  for(let i=0;i<a.length;i++){
   const edge=a[i].trim().match(/^(```+|~~~+)/);
   if(edge){if(!fence)fence=edge[1];else if(edge[1].startsWith(fence))fence='';continue}
   if(fence||!/^ *\|(?: *:?-{3,}:? *\|){2,} *$/.test(a[i])||a[i-1]?.trim()!=='|')continue;
   const n=a[i].split('|').length-2;
   let head=i-2;
   for(let j=0;j<n;j++){
    while(head>=0&&!a[head].trim())head--;
    if(head<0||a[head].includes('|'))break;
    head--;while(head>=0&&!a[head].trim())head--;
    if(a[head]?.trim()!=='|')break;
    if(j!==n-1)head--;
   }
   if(head<0||a[head].trim()!=='|')continue;
   const cells=lines=>lines.map(v=>v.trim()).filter(Boolean).join(' ').split('|').slice(1,-1).map(x=>x.trim());
   const headers=cells(a.slice(head,i));if(headers.length!==n||headers.some(x=>!x))continue;
   const group=[];let end=i+1;
   while(a[end]?.trim()==='|'){
    let j=end+1,c=0;
    for(;j<a.length&&j-end<10*n&&c<n;j++){
     const line=a[j].trim();if(line==='|')c++;else if(line.includes('|')||/^#/.test(line))break;
    }
    if(c!==n)break;
    const row=cells(a.slice(end,j));if(row.length!==n)break;
    group.push(row);end=j;
   }
   if(!group.length||a[end]?.trim()==='|')continue;
   const rows=[headers,Array(n).fill('---'),...group].map(v=>'| '+v.join(' | ')+' |');
   a.splice(head,end-head,...rows);i=head+rows.length-1;
  }
  return a.join('\n');
 }
 function group(root){
  const a=[...root.children],txt=i=>a[i]?.textContent.trim()||'',matches=(i,q,max=50)=>a[i]?.matches(q)&&txt(i).length<=max;
  const plain=i=>matches(i,'p')&&!a[i].children.length;
  const strong=i=>matches(i,'p',20)&&a[i].firstElementChild?.matches('strong:only-child')&&a[i].firstElementChild.textContent===txt(i);
  const picture=i=>matches(i,'p',0)&&a[i].firstElementChild?.matches('img:only-child');
  function grid(i,n,size,cols,kind){
   const g=document.createElement('section');g.className='ms-grid '+kind;g.dataset.archiveColumns=cols;a[i].before(g);
   for(let j=0;j<n;j++){const card=document.createElement('div');card.append(...a.slice(i+j*size,i+(j+1)*size));g.append(card)}
   return i+n*size;
  }
  for(let i=0;i<a.length;){
   if(matches(i,'h1,h2,h3',9)&&plain(i+1)&&txt(i+1).length<=16){
    let n=1;
    while(matches(i+2*n,a[i].tagName,9)&&plain(i+2*n+1)&&txt(i+2*n+1)===txt(i+1))n++;
    if(n>=4){i=grid(i,n,2,2,'ms-pairs');continue}
   }
   if(strong(i)){
    let n=0;
    while(true){
     const j=i+n*5;
     if(!strong(j)||!strong(j+1)||!strong(j+2)||!plain(j+3)||!plain(j+4)||!/^\d{1,3}$/.test(txt(j+4))||+txt(j+4)!==n+1||!txt(j+3).includes(txt(j+4))||txt(j+3).replace(/\d+/g,'#')!==txt(i+3).replace(/\d+/g,'#'))break;
     n++;
    }
    if(n>=3){
     const table=document.createElement('table');table.className='ms-map';a[i].before(table);
     for(let j=0;j<n;j++){
      const tr=table.insertRow();for(const pos of [4,0,1,2,3])tr.insertCell().append(a[i+j*5+pos]);
     }
     i+=5*n;continue;
    }
   }
   if(picture(i)){
    const size=j=>!picture(j)?0:strong(j+1)?matches(j+2,'h1,h2',10)?plain(j+3)?4:3:plain(j+2)?3:2:1;
    const step=size(i);let n=1;while(size(i+n*step)===step)n++;
    if(n>=2){i=grid(i,n,step,n===2||n===4?2:3,'ms-pictures');continue}
   }
   i++;
  }
 }
 function render(box,r,mode){
  box.classList.add('ms-article');
  const raw=normal(r.raw).replace(/^---\s*\n[\s\S]*?\n---[ \t]*\n/,'');
  const tokens=repair(raw).split(/(^ *(?:```|~~~)[^\n]*\n[\s\S]*?^ *(?:```|~~~)[^\n]*$)/gm);
  const src=tokens.map((v,i)=>i%2?v:v.replace(/!\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g,(_,file,alt)=>'!['+(alt||'')+'](<'+file+'>)')).join('');
  const temp=document.createElement('template');
  temp.innerHTML=mode==='layout'?r.layout:marked.parse(src,{gfm:true});
  const root=temp.content;
  root.querySelectorAll('script,style,iframe,object,template,svg,form,.archive-title,.archive-banner,.archive-image-note').forEach(n=>n.remove());
  for(const img of root.querySelectorAll('img,video,audio,source')){
   const f=img.getAttribute('src')||img.dataset.archiveSource||'';
   img.removeAttribute('src');img.removeAttribute('srcset');img.removeAttribute('poster');img.dataset.msSource=f;
  }
  const safe=purifier.sanitize(temp.innerHTML,{RETURN_DOM_FRAGMENT:true,ALLOW_DATA_ATTR:false,
    ALLOWED_TAGS:'main article section div span p h1 h2 h3 h4 h5 h6 br hr b strong em i u s del sub sup ul ol li blockquote pre code table thead tbody tfoot tr th td figure figcaption details summary a img video audio source'.split(' '),
    ALLOWED_ATTR:'href alt title colspan rowspan start data-archive-columns data-archive-align data-ms-source data-d-component data-d-align data-d-has-border'.split(' ')});
  if(mode==='raw')group(safe);
  for(const a of safe.querySelectorAll('a')){
   if(!/^https?:\/\//i.test(a.getAttribute('href')||''))a.removeAttribute('href');
   a.target='_blank';a.rel='noopener noreferrer';
  }
  for(const n of safe.querySelectorAll('details>summary>img:only-child'))n.closest('details').replaceWith(n);
  const missing=(el,f,external)=>{
   const note=document.createElement('span');note.className='ms-missing';
   note.textContent=(el.alt||'附件')+' · '+(external?(online.has(r.id)?'外链无法加载':'外链图片'):'请检查路径或打开上级目录');
   note.title=f;
   if(external){const a=document.createElement('a');a.href=f;a.target='_blank';a.rel='noreferrer noopener';a.textContent='查看来源 ↗';note.append(a)}
   el.replaceWith(note)
  };
  let remotes=0;
  for(const n of safe.querySelectorAll('img,video,audio,source')){
   const f=n.dataset.msSource||'';let local=r.assets[f];try{local||=r.assets[decodeURIComponent(f)]}catch{}
   const remote=/^https?:\/\//i.test(f);
   if(remote)remotes++;
   if(n.matches('video,audio')){n.controls=true;n.preload='metadata';if(!f&&n.children.length)continue}
   if(n.matches('img')){n.loading='lazy';n.decoding='async';n.referrerPolicy='no-referrer'}
   n.onerror=()=>missing(n,f,remote);
   if(typeof local==='string')n.src=urlFor(local);
   else if(n.matches('img')&&((remote&&online.has(r.id))||/^data:image\/(png|jpeg|webp|gif|avif|bmp);base64,/i.test(f)))n.src=f;
   else missing(n,f,remote);
  }
  for(const h of safe.querySelectorAll('h2,h3'))if(/^(你说|ChatGPT 说|You said|ChatGPT said)$/i.test(h.textContent.trim()))h.className='ms-turn';
  for(const q of safe.querySelectorAll('blockquote'))if(/^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]/.test(q.textContent.trim()))q.className='ms-callout';
  for(const p of safe.querySelectorAll('pre code'))if(p.textContent.length<18000)p.innerHTML=hl.highlightAuto(p.textContent,['javascript','python','json','bash','css','xml','sql']).value;
  if(safe.firstElementChild?.tagName==='H1'&&safe.firstElementChild.textContent.trim()===r.title)safe.firstElementChild.remove();
  box.append(safe);
  math(box,{output:'mathml',trust:false,throwOnError:false,maxExpand:300,maxSize:15,delimiters:[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}]});
  const toolbar=document.querySelector('.ms-bar');
  if(toolbar){
   toolbar.querySelectorAll('[data-ms=online],[data-ms=images]').forEach(b=>b.remove());
   if(remotes)toolbar.insertAdjacentHTML('beforeend',`<button data-ms="online" title="开启后浏览器会向图片来源发起请求，链接可能过期">${online.has(r.id)?'关闭外链':'加载外链'} · ${remotes}</button>`);
   if(box.querySelector('img'))toolbar.insertAdjacentHTML('beforeend','<button data-ms="images">只看图片</button>');
  }
 }
 return {render,repair,online};
})();
