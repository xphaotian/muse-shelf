// Simulated desktop host. Does not open clients, read localStorage or use the clipboard.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../zabu-core.js');
function hostFixture(){
 const calls=[],turns=[],listeners=new Set();
 let timeout;
 const prefs={workbuddy:'扎布 · 我的书房',doubao:'小火 · 读书',isPrivate:false};
 const host={
  addEventListener:(_,fn)=>listeners.add(fn), removeEventListener:(_,fn)=>listeners.delete(fn),
  postMessage(raw){
   const [,id,payload]=raw.match(/^reading-task:([a-f0-9]{32}):([\s\S]+)$/);
   calls.push({id,...JSON.parse(payload)});
  }
 };
 const notify=(s,id=calls.at(-1).id)=>{for(const fn of listeners)fn({data:'reading-result:'+id+':'+s})};
 const surface={open:true};
 const win={
  addEventListener(){},chrome:{webview:host},
  Zabu:{enabled:()=>prefs.enabled!==false,thread:to=>prefs[to],checkLink:async title=>!prefs.stale&&title===prefs.workbuddy,recordTurn:id=>turns.push(id)}
 };
 let book,frame,picker;
 const createElement=tag=>{
  if(tag==='dialog')return book={setAttribute(){},showModal(){this.open=true},replaceChildren(el){this.firstChild=frame=el}};
  if(tag==='input')return picker={click(){picker.opened=true}};
  return {setAttribute(){},focus(){}};
 };
 const env={window:win,document:{createElement,body:{append(){}},
   querySelector:q=>q==='#zabu'?surface:null,addEventListener(){}},
   crypto:require('node:crypto'),ZabuCore:core,desktopHost:true,privateMode:()=>prefs.isPrivate,
   navigator:{userAgent:'MuseChamber/3',userActivation:{isActive:true}},
   setTimeout:f=>{timeout=f},clearTimeout:()=>{timeout=null}};
 env.panel={open:false};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../books/room.js'),'utf8'),env);
 env.BookRoom=win.BookRoom;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../books/launch.js'),'utf8'),env);
 const text=core.task(null,'小船在哪儿？','雨落在湖上。');
 const send=(to='workbuddy',opts={})=>win.BookLaunch.sendZabu(to,text,{expectedThread:prefs[to],...opts});
 function readBook(){
  env.closeMore=()=>{};
  env.Quotes={items:[]};env.prefs={};env.document.documentElement={dataset:{}};
  win.MuseLib={};let options;
  win.BookLaunch.open({name:'留白.txt'});
  frame.contentWindow={openBook:(_,o)=>{options=o}};
  frame.onload();
  return options;
 }
 return {send,surface,prefs,calls,turns,notify,env,text,readBook,picker,timeout:()=>timeout()};
}
test('fixed destination, only the question and material; one receipt per submission',async()=>{
 const h=hostFixture();
 for(const to of ['workbuddy','doubao']){
  const pending=h.send(to);await new Promise(setImmediate);
  const {id,...packet}=h.calls.at(-1);
  assert.deepEqual(packet,{to,thread:h.prefs[to],text:h.text,intent:to==='workbuddy'?'zabu':'ordinary'});
  h.notify('submitted','wrong');
  assert.equal(await h.send(to),'busy');
  h.notify('submitted');
  h.notify('submitted');
  assert.equal(await pending,'submitted');
  if(to==='workbuddy')assert.equal(h.turns.at(-1),id);
 }
 assert.equal(h.calls.length,2);assert.equal(h.turns.length,1);
});
test('changed binding, inactive host and hidden surface stop before dispatch',async()=>{
 const h=hostFixture();
 assert.equal(await h.send('workbuddy',{expectedThread:'另一对话'}),'unbound');
 h.prefs.workbuddy='无效/标题';
 assert.equal(await h.send(),'unbound');
 h.prefs.workbuddy='';assert.equal(await h.send(),'unbound');
 h.prefs.workbuddy='测试';h.prefs.stale=true;assert.equal(await h.send(),'unbound');h.prefs.stale=false;
 h.surface.open=false;assert.equal(await h.send(),'busy');
 h.surface.open=true;h.env.navigator.userActivation.isActive=false;
 assert.equal(await h.send(),'busy');
 assert.deepEqual(h.calls,[]);
});
test('no fall-through to a new chat or counting on unbound, draft, stale or unknown',async()=>{
 const h=hostFixture();
 for(const status of ['unbound','draft','unknown','expert','occupied','missing','idle']){
  const task=h.send();await new Promise(setImmediate);
  h.notify(status);assert.equal(await task,status);
  assert.notEqual(h.calls.at(-1).thread,'');
 }
 const last=h.send();await new Promise(setImmediate);h.timeout();h.notify('submitted');
 assert.equal(await last,'unknown');assert.equal(h.calls.length,8);
 assert.deepEqual(h.turns,[]);
});
test('no blank fallback, verify carries zero text; private and setup turns not counted',async()=>{
 const h=hostFixture();
 assert.equal(await h.send('workbuddy',{fresh:true,expectedThread:'',setup:true}),'unbound');
 assert.equal(h.calls.length,0);
 const title=h.prefs.workbuddy;
 const check=h.env.window.BookLaunch.verify(title);
 const {id,...probe}=h.calls[0];
 assert.deepEqual(probe,{to:'workbuddy',thread:title,text:'',intent:'verify'});
 h.notify('matched');assert.equal(await check,'matched');
 const setup=h.send('workbuddy',{setup:true});await new Promise(setImmediate);
 h.notify('submitted');await setup;
 h.prefs.isPrivate=true;
 const pending=h.send();await new Promise(setImmediate);h.prefs.isPrivate=false;
 h.notify('submitted');await pending;
 assert.deepEqual(h.turns,[]);
});
test('dialog close or link change while awaiting verification cancels the handoff',async()=>{
 const h=hostFixture();
 const first=h.send();h.surface.open=false;assert.equal(await first,'unbound');
 h.surface.open=true;
 const second=h.send();h.prefs.workbuddy='新对话';assert.equal(await second,'unbound');
 h.env.window.Zabu.checkLink=async()=>{throw Error('notebook offline')};
 assert.equal(await h.send(),'unbound');
 assert.deepEqual(h.calls,[]);
});

test('book window checks the same link, never silently downgrades to a plain task',async()=>{
 const h=hostFixture();
 h.env.window.Zabu.book=()=>({label:'问管家'});
 const b=h.readBook();
 assert.equal(b.steward.label,'问管家');
 assert.equal(await b.sendTask('workbuddy',h.text,'',false),'unbound');
 h.prefs.stale=true;
 assert.equal(await b.sendTask('workbuddy',h.text,h.prefs.workbuddy,true),'unbound');
 assert.deepEqual(h.calls,[]);
 h.prefs.stale=false;
 const pending=b.sendTask('workbuddy',h.text,h.prefs.workbuddy,true);
 await new Promise(setImmediate);
 assert.equal(h.calls[0].intent,'zabu');
 assert.equal(h.calls[0].text,h.text);
 h.notify('submitted');assert.equal(await pending,'submitted');
});
test('only when the steward is turned off can a book start an ordinary WorkBuddy task',async()=>{
 const h=hostFixture();h.prefs.enabled=false;
 h.env.window.Zabu.book=()=>null;
 const b=h.readBook();
 const pending=b.sendTask('workbuddy',h.text,'',false);
 assert.equal(h.calls[0].intent,'ordinary');
 assert.equal(h.calls[0].thread,'');
 h.notify('submitted');assert.equal(await pending,'submitted');
 assert.deepEqual(h.turns,[]);
});

test('temporary reader only closes its own panel after selecting a book',()=>{
 const {env,picker,surface}=hostFixture();
 env.closeMore=()=>{};
 env.panel={open:true,querySelector:selector=>selector==='.ms-open',close(){this.open=false}};
 env.window.BookLaunch.choose();
 assert.equal(picker.opened,true);
 assert.equal(env.panel.open,true);
 picker.files=[{name:'留白.pdf'}];picker.onchange();
 assert.equal(env.panel.open,false);
 assert.equal(surface.open,true);
});
