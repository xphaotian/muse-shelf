// Two local windows share a short-lived request, never a browser profile.
const desktopHost=!!window.chrome?.webview && navigator.userAgent.includes('MuseShelfDesktop/');
const resumeKey='muse-resume';
function checkpoint(){
 if(!desktopHost)return;
 remember();cache();
 try{
  if(privateMode()||location.hash==='#direct')localStorage.removeItem(resumeKey);
  else localStorage.setItem(resumeKey,location.hash||'#home');
 }catch{}
}
function desktopSetup(){
 if(!desktopHost)return;
 if(window.OTT_DATA&&navigator.userAgent.includes('MuseZabu/1'))window.chrome.webview.postMessage('zabu:ready');
 try{
  const last=localStorage.getItem(resumeKey);
  if(!privateMode()&&!location.hash&&/^#(?:[a-z]+|(?:read|extract)\/[a-zA-Z0-9_-]+)$/.test(last))history.replaceState(null,'',last);
 }catch{}
 window.addEventListener('pagehide',checkpoint);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()});
}
function readingSnapshot(){
 const data={};
 for(const key of ['recent','search','visits','reader','tone','positions','private','pinned',...Object.keys(pages).map(k=>'layout-'+k)]){
  const v=setting(key,null);if(v!==null)data[key]=v;
 }
 return data;
}
function mergeReading(data){
 const prev=readingSnapshot(),updates={};
 for(const [k,limit] of [['recent',60],['search',10]]){
  if(Array.isArray(data[k]))updates[k]=[...new Set([...(prev[k]||[]),...data[k].filter(x=>typeof x==='string'&&(k!=='recent'||records.has(x)))])].slice(0,limit);
 }
 const positions={...prev.positions};let count=0;
 for(const [id,p] of Object.entries(data.positions||{})){
  if(!records.has(id)||!p||typeof p!=='object'||Object.hasOwn(positions,id))continue;
  if(p.mode&&!/^(full|digest|note|raw|recap|text|video|videoCompare|compare)$/.test(p.mode))continue;
  if(p.tabs&&typeof p.tabs!=='object')continue;
  positions[id]=p;count++;
 }
 updates.positions=positions;
 if(data.visits){
  const visits={...prev.visits};
  for(const [id,n] of Object.entries(data.visits))if(records.has(id)&&Number.isInteger(n)&&n>0)visits[id]=Math.max(visits[id]||0,Math.min(999,n));
  updates.visits=visits;
 }
 const r=data.reader;
 if(r&&Object.hasOwn(faceNames,r.face)&&Number.isInteger(r.size)&&r.size>=15&&r.size<=30&&r.width>=460&&r.width<=1500)updates.reader={face:r.face,size:r.size,width:r.width};
 if(['dark','light','green'].includes(data.tone))updates.tone=data.tone;
 if(typeof data.pinned==='boolean')updates.pinned=data.pinned;
 if(data.private===true)updates.private=true;
 for(const name of Object.keys(pages)){
  const key='layout-'+name;if(['grid','list','compact','timeline'].includes(data[key]))updates[key]=data[key];
 }
 const written=[];
 try{for(const [k,v] of Object.entries(updates)){localStorage.setItem('muse-'+k,JSON.stringify(v));written.push(k)}}
 catch(error){for(const k of written.reverse()){if(k in prev)save(k,prev[k]);else localStorage.removeItem('muse-'+k)}throw error}
 return count;
}
let transferBusy=false;
async function importReading(){
 if(!desktopHost||transferBusy)return;
 transferBusy=true;
 const key=crypto.randomUUID().replaceAll('-','');
 try{
  await api('transfer',{op:'begin',key});
  const link=location.origin+'/#transfer/'+key;
  modal('从浏览器导入',`<p>请在原来阅读的浏览器里确认。若默认浏览器不对，把以下地址复制到原浏览器，3 分钟内有效。</p><input aria-label="一次性导入地址" readonly style="width:100%" value="${link}" onclick="this.select()"><p>原记录保留。同一篇文章优先保留桌面进度。字体和外观使用浏览器设置。</p>`);
  const field=panel.querySelector('input');window.chrome.webview.postMessage(key);
  while(panel.open&&field.isConnected){
   await new Promise(resolve=>setTimeout(resolve,1000));
   if(!panel.open||!field.isConnected)break;
   const data=await api('transfer',{op:'take',key});if(data===null)continue;
   if(!panel.open||!field.isConnected)break;
   panel.close();if(data.cancelled){toast('未导入，原有记录未变');return}
   checkpoint();const n=mergeReading(data);
   if(data.private===true)localStorage.removeItem(resumeKey);
   alert(`已导入阅读偏好，新增 ${n} 篇文章进度。`);location.reload();break;
  }
 }catch(e){toast('导入未完成，请重试。'+e.message)}finally{transferBusy=false}
}
async function offerReading(){
 const match=location.hash.match(/^#transfer\/([a-f0-9]{32})$/);if(!match||desktopHost)return;
 history.replaceState(null,'','#home');
 const key=match[1],data=readingSnapshot(),n=Object.keys(data.positions||{}).length;
 const ok=confirm(`将这个浏览器的 ${n} 篇文章进度、最近阅读、搜索记录和外观设置复制到本机桌面版？\n仅在你刚刚从托盘发起导入时确认。原记录会保留。`);
 try{await api('transfer',{op:'put',key,value:ok?data:{cancelled:true}});toast(ok?'已发送，请返回桌面版查看':'已取消')}
 catch{toast('未能发送，请在桌面版重新发起导入')}
}
