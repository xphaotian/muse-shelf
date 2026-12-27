"use strict";
(()=>{
 const seen='muse-tour-5.5';
 const steps=[
  ['打开就能读，想留下再收藏','把文档拖进窗口，或按 Ctrl + O。点心形表示喜欢，点星形留一份收藏。两项都选中，它就会出现在精品里。',
   `<div class="tr-page"><b>窗边的书桌</b><i></i><i></i><i></i><span>${icon('heart')} 喜欢　☆ 收藏</span></div>`],
  ['书架和馆藏目录放在一起','按目录或类型整理藏书。右键合适的目录，选「作为一本书阅读」；整理的是目录与章节，原文件仍在原处。',
   `<div class="tr-tree">${icon('folder')} 旅行手记<br>　 01　山路<br>　 02　湖畔</div>${icon('go')}<div class="tr-book">旅行<br>手记<small>上下两篇</small></div>`],
  ['栏目各归其位，营火不打扰','点顶栏「…」管理最多九个常用栏目。阅读时，营火与右侧工具对齐；停下来悬停会唤起扎布，滚动翻页不会打断你。',
   `<div class="tr-page tr-edits"><b>我的阅读台</b><div class="nb-del">漫游　书架　项目</div><div class="nb-add">更多……　管理主导航</div></div>`]
 ];
 function done(){try{localStorage.setItem(seen,'1')}catch{}document.querySelector('#tr-start')?.remove()}
 function show(i=0){
  done();const [title,body,art]=steps[i];
  modal('快速上手　·　0'+(i+1)+' / 03',`<div class="tr-scene" aria-hidden="true">${art}${Campfire.art()}</div><h3>${title}</h3><p>${body}</p><div class="tr-next"><button data-close>跳过</button>${i?'<button data-prev-step>上一步</button>':''}<button class="primary" data-step>${i===2?'开始阅读':'下一步'} ${icon('go',16)}</button></div>`,'tr-dialog');
  panel.querySelector('[data-step]').onclick=()=>i<2?show(i+1):panel.close();
  const prev=panel.querySelector('[data-prev-step]');if(prev)prev.onclick=()=>show(i-1);
 }
 document.addEventListener('click',e=>{if(e.target.closest('[data-tour]'))show()},true);
 // A quiet invitation, never a startup modal on top of a book or setup flow.
 function invite(){
  if(location.hash==='#direct'||readId||!window.OTT_DATA||document.querySelector('#tr-start'))return;
  try{if(localStorage.getItem(seen))return}catch{return}
  const bar=document.createElement('div');bar.id='tr-start';bar.className='wrap';
  bar.innerHTML=`<button data-tour>${icon('books',17)} 5.5 快速上手 <small>书架、导航与扎布</small> ${icon('next',14)}</button><button aria-label="不再提示">${icon('x',15)}</button>`;
  bar.lastElementChild.onclick=done;document.querySelector('#mast').after(bar);
  try{localStorage.setItem(seen,'1')}catch{}
 }
 window.addEventListener('DOMContentLoaded',invite);window.addEventListener('popstate',invite);
})();
