'use strict';

(() => {
 const trigger = '#z-camp button[data-zabu]:enabled';
 let drawing = 0;


 function html(name = '扎布') {
  const label = String(name || '扎布').replaceAll('&', '&amp;').replaceAll('"', '&quot;')
   .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const id = 'z-campfire-' + ++drawing;

  return `<button type="button" class="z-campfire" title="停留提问 · 点击返回收藏馆 · Alt+J" data-zabu aria-label="召唤${label}" aria-haspopup="dialog">
   <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" fill="none">
    <defs>
     <radialGradient id="${id}-halo" cx=".49" cy=".56" r=".49">
      <stop stop-color="var(--cf-glow)" stop-opacity=".57"/>
      <stop offset=".46" stop-color="var(--cf-edge)" stop-opacity=".25"/>
      <stop offset="1" stop-color="var(--cf-edge)" stop-opacity="0"/>
     </radialGradient>
     <radialGradient id="${id}-ground">
      <stop stop-color="var(--cf-edge)" stop-opacity=".45"/>
      <stop offset="1" stop-color="var(--cf-edge)" stop-opacity="0"/>
     </radialGradient>
     <linearGradient id="${id}-flame" x1=".36" y1="0" x2=".63" y2="1">
      <stop stop-color="var(--cf-tip)"/>
      <stop offset=".52" stop-color="var(--cf-glow)"/>
      <stop offset="1" stop-color="var(--cf-edge)"/>
     </linearGradient>
     <linearGradient id="${id}-core" x1=".49" y1="0" x2=".62" y2="1">
      <stop stop-color="var(--cf-core)"/>
      <stop offset=".72" stop-color="var(--cf-tip)"/>
      <stop offset="1" stop-color="var(--cf-glow)"/>
     </linearGradient>
     <linearGradient id="${id}-wood" x2=".14" y2="1">
      <stop stop-color="var(--cf-bark-light)"/>
      <stop offset=".59" stop-color="var(--cf-bark)"/>
      <stop offset="1" stop-color="var(--cf-char)"/>
     </linearGradient>
    </defs>

    <ellipse cx="32" cy="31" rx="31" ry="29" fill="url(#${id}-halo)"/>
    <ellipse cx="32" cy="51.5" rx="26" ry="10" fill="url(#${id}-ground)"/>
    <ellipse cx="32" cy="54" rx="17" ry="3.1" fill="var(--cf-char)" opacity=".35"/>
    <g stroke-linecap="round" stroke-linejoin="round">
     <path d="M15.7 43.4 20 42.7l7.2 2.5 8.1 1.8 10.5 3.2c2.1 1 .4 5-1.7 5.2l-10.4-3.2-5.1-.9-2.5-1.5-10.7-1.3c-1.7-.8-1.3-4.4.3-5.1Z"
      fill="url(#${id}-wood)" stroke="var(--cf-char)" stroke-width=".9"/>
     <path d="m19.4 45.8 8.7 1.7 3.9 1.6 6.1 1.3m-18.4-2.8 4.1.7" stroke="var(--cf-bark-light)" stroke-width=".8"/>
     <path d="M16.2 43.6c2.2.2 2.9 5.2.2 5.3-2.5.1-3.1-4.6-.2-5.3Z"
      fill="var(--cf-cut)" stroke="var(--cf-char)" stroke-width=".8"/>
     <path d="M16.4 45.2c-1.2-.5-.9 1.8.1 2" stroke="var(--cf-bark)" stroke-width=".7"/>
     <path d="M27.8 46.9c-7.3-2.4-10.7-8.5-8.7-15 .6-2 1.5-3.7 1.6-6.1 1.1 1 2 3.7 3.9 3.9-.3-5.9 2.1-10.3 4.3-13.1 1.6-2.1 2.6-4.7 2.4-7.4 7 4.4 9.2 10.5 7.5 16.6 2.6-.5 3.8-2.1 4.7-4.1 4.8 5.5 5.9 12.1 2.6 18.2-3 5.6-11 9-18.3 7Z"
      fill="url(#${id}-flame)" stroke="var(--cf-rim)" stroke-width=".85"/>
     <path d="M23.4 39.1c-1.8-2.7-1.9-5.1-1.6-7.5m5.6-7.2c.8-3.6 2.8-5.1 3.7-7.7m12.1 15.4c.7 2.9-.5 6-2.9 8"
      stroke="var(--cf-tip)" stroke-width="1.1" opacity=".67"/>
     <g class="z-campfire__core">
      <path d="M31.2 45.5c-5-.8-7-4.7-5.1-8.7.7 2.1 1.7 3 3.2 3.3-1.4-4.9 2.6-8.6 3.8-11.6.6-1.4.8-3 .6-4.3 4.7 2.9 4.5 7.9 3.1 11.7 1.7-.3 2.7-1.4 3.4-2.5.8 2.5.7 5.4-.8 7.8-1.7 2.8-4.9 4.8-8.2 4.3Z" fill="url(#${id}-core)"/>
      <path d="M33.4 42.6c-1.5-1.3-.6-3.5 1.3-5.7.5 2.2 1.3 4.6-1.3 5.7Z" fill="var(--cf-core)"/>
     </g>
     <path d="m19.9 51 7.4-2.4 4.8-.7 2.2-1.5 7.5-1.8 4.2.4c2.3.9 2.7 4.7.7 5.5l-7.7 1.1-2.1 1.3-6 1-7.9 2.1c-2.3.2-5.7-3.4-3.1-5Z"
      fill="url(#${id}-wood)" stroke="var(--cf-char)" stroke-width=".9"/>
     <path d="m23.2 51.2 7.1-2 4.2-.6 4.2-1.7 4.1-.6m-13 5.7 4.3-.6 4.2-1.9 4-.7"
      stroke="var(--cf-bark-light)" stroke-width=".9"/>
     <path d="M44.8 45.1c2.8-1.2 5 3.6 2.6 5.2-2.6 1.7-4.8-3.9-2.6-5.2Z"
      fill="var(--cf-cut)" stroke="var(--cf-char)" stroke-width=".85"/>
     <path d="M45.8 46.5c-1.1.6.4 2.9 1 2" stroke="var(--cf-bark)" stroke-width=".75"/>
     <path d="m18 53.5-1.1.2m32.3-1.2 1 .6m-20.4 3.3 1.5-.3" stroke="var(--cf-edge)" stroke-width="1.15"/>
    </g>

    <g class="z-campfire__crystals" stroke="var(--cf-rim)" stroke-width=".65" stroke-linejoin="round">
     <path d="m12.1 41.2 1-4.4 3 1.9 1.2 4.2-3.2.9Z" fill="var(--cf-tip)"/>
     <path d="m13.1 36.8 1 7 2-5.1m32.5 2.2 2.9-4.6 1.1 4.3-1.9 2.3Z" fill="var(--cf-glow)"/>
     <path d="m51.5 36.3-.8 6.6" stroke="var(--cf-core)"/>
    </g>
    <g class="z-campfire__sparks" fill="var(--cf-tip)" stroke="var(--cf-rim)" stroke-width=".65">
     <path d="M19.2 19.2q.8-1.8 1.9-.4.5 1.1-.8 1.6-1.2.2-1.1-1.2Z"/>
     <circle cx="42" cy="14.8" r="1.15"/>
     <circle cx="48.1" cy="27.5" r=".8"/>
    </g>
    <g class="z-campfire__unread">
     <circle cx="50.5" cy="14.5" r="7" fill="url(#${id}-ground)"/>
     <path d="M50.4 9.3c.6 3.5 1.9 4.6 4.9 5.2-3.1.6-4.3 1.8-4.9 5.1-.7-3.3-1.8-4.4-4.9-5.1 3.1-.7 4.2-1.8 4.9-5.2Z"
      fill="var(--cf-core)" stroke="var(--cf-rim)" stroke-width=".85" stroke-linejoin="round"/>
    </g>
   </svg>
  </button>`;
 }

 // Do not treat vertical scrolling, a drag or a fly-by as a request.
 function watch(doc,hover,leave){
  let sleep,wait,until=0,over=null,px,py;
  const wrap=()=>doc.getElementById('z-camp');
  const selected=()=>!doc.getSelection()?.isCollapsed;
  const idle=()=>{
   clearTimeout(sleep);
   sleep=setTimeout(()=>{if(!over)wrap()?.classList.remove('lit')},2300);
  };
  function reset(){
   clearTimeout(wait);over=null;until=Date.now()+720;
   leave?.();idle();
  }
  function approach(event){
   if(event.pointerType!=='mouse'||event.buttons||Date.now()<until||selected()||doc.querySelector('dialog[open]'))return;
   const camp=wrap();if(!camp)return;
   const b=event.target.closest?.(trigger);
   if(!b&&event.type==='pointerover')return;
   if(event.type==='pointermove'&&px!=null&&Math.abs(px-event.clientX)+Math.abs(py-event.clientY)<4)return;
   px=event.clientX;py=event.clientY;
   camp.classList.add('lit');idle();
   clearTimeout(wait);over=b;
   if(!b)return;
   wait=setTimeout(()=>{
    if(over===b&&b.isConnected&&b.matches(':hover')&&!selected()&&!doc.querySelector('dialog[open]'))hover(b);
   },360);
  }
  doc.addEventListener('pointermove',approach,{passive:true});
  doc.addEventListener('pointerover',approach,{passive:true});
  doc.addEventListener('pointerout',e=>{if(over&&!over.contains(e.relatedTarget)){over=null;clearTimeout(wait);idle()}});
  doc.addEventListener('pointerdown',()=>{clearTimeout(wait);over=null},true);
  doc.addEventListener('wheel',reset,{passive:true,capture:true});
  doc.addEventListener('scroll',reset,{passive:true,capture:true});
  doc.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown',' '].includes(e.key))reset()},true);
  return {reset,move:()=>{if(Date.now()>=until){wrap()?.classList.add('lit');idle()}}};
 }
 watch(document,b=>window.Zabu?.hover(b),()=>window.Zabu?.readingScroll?.());
 window.Campfire={html,watch};
})();
