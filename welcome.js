'use strict';
(()=>{
 const form=document.querySelector('form'),path=document.querySelector('input'),submit=form.querySelector('[type=submit]');
 const message=form.querySelector('[role=alert]'),picker=document.querySelector('#z-pick');
 const host=window.chrome?.webview;
 if(host&&navigator.userAgent.includes('MuseZabu/1')){
  picker.hidden=false;
  picker.onclick=()=>host.postMessage('zabu:home');
  host.addEventListener('message',e=>{
   if(typeof e.data==='string'&&e.data.startsWith('zabu:home:')&&e.data.length>10)path.value=e.data.slice(10);
  });
 }
 async function info(){return (await fetch('/desktop-info')).json()}
 info().then(r=>{
  if(r.library)return location.reload();
  if(!path.value)path.value=r.suggestion;
  submit.disabled=false;
 }).catch(()=>message.textContent='服务暂不可用，请重新启动。');
 form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled||!e.isTrusted)return;
  submit.disabled=picker.disabled=path.disabled=true;message.textContent='';
  try{
   const r=await fetch('/zabu-library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({create:true,examples:document.querySelector('#z-examples').checked,path:path.value.trim().replace(/^"|"$/g,'')})});
   if(!r.ok)throw Error((await r.json()).error||'建馆未完成，请检查目标目录。');
   submit.textContent='正在开馆…';
   for(let n=0;n<40;n++){
    await new Promise(resolve=>setTimeout(resolve,200));
    if((await info()).library)return location.replace('/');
   }
   message.textContent='已建立目录，重新启动后继续。';
  }catch(err){message.textContent=err.message;submit.disabled=picker.disabled=path.disabled=false}
 };
})();
