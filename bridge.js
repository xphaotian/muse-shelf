(() => {
 const send=data=>parent.postMessage({muse:true,...data},'*');
 const headings=[...document.querySelectorAll('h1,h2,h3,h4')];
 const progress=()=>send({y:scrollY,progress:scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight),section:headings.findLastIndex(e=>e.getBoundingClientRect().top<100)});
 let lastPoint=0;
 // Only relay activity, never coordinates or selected text, out of the sandbox.
 addEventListener('pointermove',e=>{
  const now=performance.now();
  if(e.pointerType==='mouse'&&!e.buttons&&now-lastPoint>125){lastPoint=now;send({activity:'point'})}
 },{passive:true});
 addEventListener('scroll',()=>{progress();send({activity:'scroll'})},{passive:true});
 addEventListener('message',ev=>{
   if(ev.source!==parent)return;
   const {tone,query,hit,jump,y}=ev.data||{};
   if(tone){const root=document.documentElement;const b=document.getElementById('themeBtn');if(b&&root.dataset.theme!==tone)b.click();root.dataset.theme=tone;root.style.colorScheme=tone}
   if(jump!=null)headings[jump]?.scrollIntoView();
   if(y!=null){scrollTo({top:y,behavior:'instant'});progress()}
   if(query){
     document.querySelectorAll('mark[data-hit]').forEach(m=>m.replaceWith(m.textContent));document.body.normalize();
     const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n,count=0;
     while(n=w.nextNode()){
       if(n.parentElement.closest('script,style,noscript'))continue;
       const s=n.data.toLowerCase();let i=0;
       while((i=s.indexOf(query.toLowerCase(),i))>=0){
         if(count++===(hit||0)){const m=document.createElement('mark');m.dataset.hit='';m.style.cssText='background:#ffdb80;color:#202729';n.splitText(i);n.nextSibling.splitText(query.length);m.textContent=n.nextSibling.data;n.nextSibling.replaceWith(m);m.scrollIntoView({block:'center'});return}
         i+=query.length;
       }
     }
   }
 });
 addEventListener('keydown',e=>{if(e.isComposing||e.target.isContentEditable||e.target.closest?.('input,textarea,select'))return;if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest('input,textarea,select,video')&&!document.querySelector('.lightbox.on'))send({move:e.key==='ArrowLeft'?-1:1});if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'||e.key==='/'){e.preventDefault();send({search:true})}});
 send({heads:headings.map(x=>x.innerText),ready:true});
})();
