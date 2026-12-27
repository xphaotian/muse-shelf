'use strict';
// A session keeps its five positions while reading. Explicit reshuffles replace only unlocked slots.
let homePrefs=window.OTT_DATA?.home||{pins:{},covers:{},revision:0};
let homeOrder=[];
function shuffled(items){
 const a=items.slice();
 for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a;
}
function recordVisit(id){
 if(privateMode())return;
 const visits=setting('visits',{});visits[id]=Math.min(999,(visits[id]||0)+1);save('visits',visits);
}
function resetFeatured(renew=false){
 updateSources();
 const pool=active(),n=Math.min(pool.length,5),next=Array(n).fill(null),used=new Set();
 const previous=new Set(renew?featured:setting('lastHero',[]));
 const visits=privateMode()?{}:setting('visits',{}),recent=new Set(privateMode()?[]:setting('recent',[]));
 function place(i,id){if(i<n&&id&&!next[i]&&!used.has(id)&&records.has(id)&&Stacks.enabled(records.get(id).lib)&&!records.get(id).archived){next[i]=id;used.add(id)}}
 for(const [i,id] of Object.entries(homePrefs.pins))place(+i,id);
 for(const id of Object.values(homePrefs.pins))if(next.includes(null))place(next.indexOf(null),id);
 if(!renew)featured.forEach((id,i)=>place(i,id));
 const choices=shuffled(pool).map(r=>({r,weight:Math.max(r.raw?.length||0,r.transcript?.length||0,window.OTT_FULL?.[r.id]?.length||0,r.fullSize||0)}));
 const long=new Set(choices.filter(x=>x.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,Math.ceil(pool.length/4)).map(x=>x.r.id));
 const lanes=[r=>MINE.likes[r.id]?5:0,r=>visits[r.id]?Math.min(6,1+Math.log2(visits[r.id])):recent.has(r.id)?1:0,
  r=>r.hasRecap||r.images.length||r.videos.length?4:0,r=>long.has(r.id)?4:0,()=>0];
 const available=shuffled(lanes);
 for(let i=0;i<n;i++){
  if(next[i])continue;
  const rank=available.pop(),libs=new Set(next.filter(Boolean).map(k=>records.get(k).lib));
  let best,score=-Infinity;
  for(const {r} of choices){
   if(used.has(r.id))continue;
   const value=rank(r)+(libs.has(r.lib)?0:1.3)+(MINE.likes[r.id]?0.4:0)+Math.random()*2-(previous.has(r.id)?30:0)-(featured[i]===r.id?15:0);
   if(value>score){score=value;best=r.id}
  }
  place(i,best);
 }
 featured=next;
 if(!privateMode()&&featured.length)save('lastHero',featured);
 if(renew||!homeOrder.length)homeOrder=shuffled(pool.map(r=>r.id));
 else{const known=new Set(homeOrder);homeOrder=pool.filter(r=>!known.has(r.id)).map(r=>r.id).concat(homeOrder.filter(id=>records.has(id)))}
 if(renew){
  const free=featured.findIndex(id=>!Object.values(homePrefs.pins).includes(id));
  state.slide=free<0?(state.slide+1)%Math.max(1,n):free;
 }
}
function homeTools(r){
 const pinned=Object.values(homePrefs.pins).includes(r.id);
 const label=pinned?'取消固定':'固定在首页';
 return `<div class="hero-tools ${pinned?'is-held':''}"><button data-hold aria-pressed="${pinned}" aria-label="${label}" title="${label}">${icon('pin',17)}</button><button data-picture aria-label="更换封面" title="更换封面">${icon('picture',17)}</button></div>`;
}
paths.picture='M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2ZM2 17l6-6 5 5 3-3 6 6M17 7a1.5 1.5 0 1 0 .01 3A1.5 1.5 0 0 0 17 7';
function suppliedCover(r){return homePrefs.covers[r.id]?'/cover/'+homePrefs.covers[r.id]:originalCover(r)}
function cover(r){return suppliedCover(r)||generatedCover(r.id)}
document.addEventListener('error',e=>{
 const img=e.target;
 if(!img.matches?.('.portrait img,.thumb img,.collections img')||img.dataset.fallback)return;
 const id=img.closest('a')?.hash.split('/')[1];if(!id)return;
 img.dataset.fallback='1';img.src=generatedCover(id);
},true);
let editingHome=false;
async function editHome(data,blob){
 if(editingHome)return;
 editingHome=true;
 try{
  const body={...data,revision:homePrefs.revision};
  if(blob){
   const res=await fetch('/cover?'+new URLSearchParams(body),{method:'POST',body:blob});
   if(!res.ok)throw Error((await res.json()).error||'无法保存图片');homePrefs=await res.json();
  }else homePrefs=await api('home',body);
  resetFeatured();if(!readId&&page==='home')gallery();
  toast(({pin:'已固定，换一组时保留',unpin:'已取消固定',cover:'已更换封面',reset:'已恢复默认封面'})[data.op]);
 }catch(e){toast(e.message)}finally{editingHome=false}
}
function chooseCover(r){
 const original=cover(r);
 modal('更换封面',`<div class="cover-form"><div class="cover-preview"><img src="${esc(original)}" alt="封面预览"></div><p>图片会等比适配。拖动滑块调整显示位置，不会改动文章原图。</p>
 <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden id="new-cover"><div class="pills"><button data-choose>选择图片</button><button data-generate>随机插画</button>${homePrefs.covers[r.id]?'<button data-default-cover>恢复默认</button>':''}</div>
 <label hidden>取景 <input type="range" aria-label="取景位置" min="0" max="100" value="50"></label>
 <button class="primary" data-apply-cover disabled>保存封面</button></div>`);
 const form=panel.querySelector('.cover-form'),preview=form.querySelector('img'),picker=form.querySelector('#new-cover'),range=form.querySelector('input[type=range]'),submit=form.querySelector('[data-apply-cover]');
 let bitmap=null,seq=0;
 const render=()=>{preview.style.objectPosition=`${range.value}% ${range.value}%`};range.oninput=render;
 async function load(blob){
  const turn=++seq;submit.disabled=true;
  try{
   if(blob.size>32*1024*1024)throw Error('请选择 32 MB 以内的图片');
   const next=await createImageBitmap(blob,{imageOrientation:'from-image'});
   if(turn!==seq||!form.isConnected){next.close();return}
   bitmap?.close();bitmap=next;
   if(preview.src.startsWith('blob:'))URL.revokeObjectURL(preview.src);
   preview.src=URL.createObjectURL(blob);range.value=50;render();range.parentElement.hidden=false;submit.disabled=false;
  }catch(e){alert(e.message||'无法打开这张图片')}
 }
 form.querySelector('[data-choose]').onclick=()=>picker.click();
 picker.onchange=()=>{if(picker.files[0])load(picker.files[0])};
 form.querySelector('[data-generate]').onclick=async()=>load(await (await fetch(generatedCover(crypto.randomUUID()))).blob());
 const reset=form.querySelector('[data-default-cover]');if(reset)reset.onclick=()=>{panel.close();editHome({op:'reset',id:r.id})};
 panel.addEventListener('close',()=>{seq++;bitmap?.close();if(preview.src.startsWith('blob:'))URL.revokeObjectURL(preview.src)},{once:true});
 submit.onclick=()=>{
  if(!bitmap)return;
  const canvas=document.createElement('canvas'),w=bitmap.width,h=bitmap.height;
  const sw=Math.min(w,h*2),sh=sw/2,t=range.value/100;
  canvas.width=Math.min(1920,Math.max(2,Math.floor(sw/2)*2));canvas.height=canvas.width/2;
  canvas.getContext('2d').drawImage(bitmap,(w-sw)*t,(h-sh)*t,sw,sh,0,0,canvas.width,canvas.height);
  submit.disabled=true;canvas.toBlob(blob=>{if(!form.isConnected)return;if(!blob){submit.disabled=false;return}panel.close();editHome({op:'cover',id:r.id},blob)},'image/webp',.9);
 };
}
