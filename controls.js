'use strict';
// Keep native select values, labels, validation and form events. Use a shared top-layer menu.
(()=>{
 let current=null;
 const eligible=t=>t?.matches?.('select:not([multiple]):not(:disabled)')&&t.size<=1;
 function popup(select,offset=0){
  if(!eligible(select)||!select.options.length||!HTMLElement.prototype.showPopover)return;
  if(document.querySelector('dialog:modal')&&!select.closest('dialog:modal'))return;
  if(current){const same=current.select===select;current.close();if(same)return}
  const life=new AbortController(),signal=life.signal;
  const menu=document.createElement('div');menu.className='ms-picker';menu.setAttribute('role','listbox');menu.popover='manual';
  menu.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels?.[0]?.firstChild?.textContent?.trim()||'选择');
  let index=select.selectedIndex,word='',last=0;
  const rows=Array.from(select.options,(opt,i)=>{
   const node=document.createElement('button');node.type='button';node.tabIndex=-1;node.setAttribute('role','option');
   node.disabled=opt.matches(':disabled');node.hidden=opt.hidden;node.setAttribute('aria-selected',String(i===index));
   node.textContent=opt.label;node.onpointerdown=e=>e.stopPropagation();node.onclick=e=>{e.preventDefault();e.stopPropagation();pick(i)};menu.append(node);return node;
  });
  function close(focus=false){if(signal.aborted)return;life.abort();menu.remove();select.removeAttribute('aria-expanded');if(focus&&select.isConnected)select.focus({preventScroll:true});current=null}
  function pick(i){if(!rows[i]||rows[i].disabled)return;close(true);if(select.selectedIndex!==i){select.selectedIndex=i;for(const type of ['input','change'])select.dispatchEvent(new Event(type,{bubbles:true}))}}
  function move(start,step=1){for(let k=0;k<rows.length;k++){const j=(start+k*step+rows.length)%rows.length;if(!rows[j].disabled&&!rows[j].hidden){index=j;rows[j].focus({preventScroll:true});rows[j].scrollIntoView({block:'nearest'});break}}}
  const parent=select.closest('dialog[open],:popover-open')||document.body;
  if(!rows.some(r=>!r.disabled&&!r.hidden))return;
  parent.append(menu);select.setAttribute('aria-expanded','true');menu.showPopover();current={close,select};
  const r=select.getBoundingClientRect(),below=innerHeight-r.bottom-14,above=r.top-14;
  menu.style.minWidth=Math.min(innerWidth-24,Math.max(146,r.width))+'px';
  const flip=below<Math.min(326,menu.scrollHeight)&&above>below;
  menu.style.maxHeight=Math.max(50,Math.min(326,flip?above:below))+'px';
  menu.style.left=Math.max(10,Math.min(r.left,innerWidth-menu.offsetWidth-10))+'px';
  menu.style.top=Math.max(6,flip?r.top-menu.offsetHeight-6:r.bottom+6)+'px';
  move(Math.max(0,index)+offset,offset<0?-1:1);
  window.addEventListener('keydown',e=>{
   const k=e.key;if(k==='Tab'){close(true);return}e.preventDefault();e.stopImmediatePropagation();
   if(k==='Escape')close(true);else if(k==='Enter'||k===' ')pick(index);
   else if(k==='Home'||k==='End')move(k==='Home'?0:rows.length-1,k==='Home'?1:-1);
   else if(['ArrowUp','ArrowDown'].includes(k)){const d=k==='ArrowUp'?-1:1;move(index+d,d)}
   else if(k.length===1){const t=Date.now();word=(t-last<750?word:'')+k.toLowerCase();last=t;const i=rows.findIndex(b=>b.textContent.toLowerCase().startsWith(word));if(i>=0)move(i)}
  },{capture:true,signal});
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&e.target!==select)close()},{capture:true,signal});
  document.addEventListener('scroll',e=>{if(!menu.contains(e.target))close()},{capture:true,signal});
  window.addEventListener('blur',()=>close(),{signal});window.addEventListener('resize',()=>close(),{signal});
  const observer=new MutationObserver(records=>{if(records.some(m=>m.target===select)||!select.isConnected||select.options.length!==rows.length||!select.getClientRects().length||!menu.matches(':popover-open'))close()});
  observer.observe(document.body,{subtree:true,childList:true});observer.observe(select,{childList:true,attributes:true,attributeFilter:['disabled','hidden']});signal.addEventListener('abort',()=>observer.disconnect());
  menu.addEventListener('toggle',e=>{if(e.newState==='closed')close()},{signal});
  parent.addEventListener('close',()=>close(),{signal});
 }
 document.addEventListener('mousedown',e=>{if(!e.button&&eligible(e.target)&&HTMLElement.prototype.showPopover){e.preventDefault();e.stopPropagation();popup(e.target)}},true);
 window.addEventListener('keydown',e=>{if(eligible(e.target)&&['Enter',' ','F4','ArrowDown','ArrowUp'].includes(e.key)&&HTMLElement.prototype.showPopover){e.preventDefault();e.stopPropagation();popup(e.target)}},true);
})();
