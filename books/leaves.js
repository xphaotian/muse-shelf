// Turn a live Foliate spread. Only the reader surface participates in the
// transition. The markup, selection and focus remain in the original frame.
export function leaves(ui,view){
 const {stage,style,actions}=ui,root=document.documentElement;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let busy=false,drag=null,animation;
 const fold=document.createElement('div');
 fold.className='leaf-fold';fold.hidden=true;fold.ariaHidden='true';
 const edges=[-1,1].map(dir=>{
  const side=document.createElement('div');
  side.className='leaf-edge '+(dir>0?'right':'left');
  side.hidden=true;side.ariaHidden='true';
  side.onpointerdown=e=>{
   if(drag||busy||!e.isPrimary||e.button||!document.querySelector('#bubble').hidden)return;
   e.preventDefault();side.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,dir,x:e.clientX,y:e.clientY,amount:0};
   prepare(dir,e.clientY);paint(.008);
  };
  side.onpointermove=e=>{
   if(e.pointerId!==drag?.id)return;
   const raw=(drag.x-e.clientX)*dir/stage.clientWidth;
   drag.amount=Math.max(0,Math.min(.94,raw));paint(drag.amount);
  };
  side.onpointerup=e=>{
   if(e.pointerId!==drag?.id)return;
   const {x,y,amount}=drag;drag=null;
   if(amount>.12||style.edgeTurn&&Math.hypot(x-e.clientX,y-e.clientY)<5)ui.run(()=>turn(dir,amount))();
   else settle(amount);
  };
  side.onlostpointercapture=side.onpointercancel=e=>{
   if(e.pointerId===drag?.id){const a=drag.amount;drag=null;settle(a)}
  };
  return side;
 });
 stage.append(fold,...edges);
 const mode=()=>style.layout==='scroll'?'none':style.turn==='system'||!style.turn?(reduce.matches?'none':'cover'):style.turn;
 function sync(){
  for(const side of edges)side.hidden=mode()!=='curl'||actions.fixed;
  if(mode()!=='curl'){drag=null;fold.hidden=true}
 }
 function prepare(dir,y){
  animation?.cancel();fold.hidden=false;
  fold.style.transform=dir>0?'none':'scaleX(-1)';
  const rect=stage.getBoundingClientRect();
  fold.style.setProperty('--lean',((y??rect.bottom)-rect.top>rect.height/2?-1:1));
 }
 function paint(n){fold.style.setProperty('--peel',String(n))}
 function settle(n){
  animation?.cancel();
  animation=fold.animate([{opacity:1,'--peel':String(n)},{opacity:0,'--peel':'0'}],{duration:155,easing:'ease-out'});
  animation.onfinish=()=>fold.hidden=true;
 }
 async function turn(dir,amount=0){
  if(busy||drag)return;
  const effect=mode(),move=()=>dir>0?view.next():view.prev();
  busy=true;ui.readingScroll();
  try{
   if(effect==='none'||!view.lastLocation){await move();return}
   root.dataset.turn=effect;root.dataset.direction=dir>0?'next':'prev';
   if(effect==='curl'){
    if(!amount)prepare(dir);
    paint(amount);
    animation=fold.animate([{'--peel':String(amount),opacity:1},{'--peel':'1',opacity:0}],{duration:368,easing:'cubic-bezier(.25,.65,.29,1)'});
   }
   if(document.startViewTransition){
    let started=false;
    try{
     const t=document.startViewTransition(async()=>{started=true;await move()});
     t.ready.catch(()=>{});
     await t.updateCallbackDone;
     await t.finished.catch(()=>{});
    }catch(e){if(started)throw e}
    if(!started)await move();
   }else{
    await move();
    await view.animate([{transform:'translateX('+dir*6+'%)',opacity:.55},{transform:'none',opacity:1}],{duration:180,easing:'ease-out'}).finished;
   }
  }finally{
   animation?.cancel();fold.hidden=true;delete root.dataset.turn;delete root.dataset.direction;busy=false;
  }
 }
 reduce.addEventListener('change',sync);sync();
 return {turn,sync,destroy(){animation?.cancel();reduce.removeEventListener('change',sync)}};
}
