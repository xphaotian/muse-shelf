(() => {
 for (const fig of document.querySelectorAll('figure.diagram')) {
   const zoom=document.createElement('button');zoom.type='button';zoom.className='zoom';zoom.textContent='⤢';zoom.setAttribute('aria-label','放大图解');
   function show(){
     const d=document.createElement('dialog'), close=document.createElement('button'), view=document.createElement('div');
     d.className='diagram-zoom';d.setAttribute('aria-label','放大图解');close.type='button';close.textContent='关闭';close.onclick=()=>d.close();
     const copy=fig.cloneNode(true);copy.querySelector('button').remove();view.className='view';view.tabIndex=0;view.setAttribute('aria-label','放大图，可用方向键滚动');view.append(copy);d.append(close,view);document.body.append(d);
     d.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))e.stopPropagation()});
     d.addEventListener('close',()=>{d.remove();zoom.focus({preventScroll:true})},{once:true});d.addEventListener('click',e=>{if(e.target===d)d.close()});d.showModal();view.focus({preventScroll:true});
   }
   zoom.onclick=show;fig.querySelector('svg').onclick=show;fig.append(zoom);
 }
})();
