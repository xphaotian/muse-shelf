// Use the shipped handlers with a deterministic clock. No network or library.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
function part(name, start, end) {
 const source=fs.readFileSync(path.join(__dirname,'..',name),'utf8');
 const a=source.indexOf(start), b=source.indexOf(end,a);
 assert.ok(a>=0 && b>a);
 return source.slice(a,b);
}
const attach=part('books/study.js','function navigation(ui)','export function tools');
function reader() {
 let now=0,token=0,timer,focus=false,clipping=false;
 const classes=new Set(),bars=[{},{},{}],elements={},events={};
 const $=key=>elements[key]??={hidden:true};
 const ui={style:{keep:false},pos:{page:1},actions:{clipping:()=>clipping}};
 const document={body:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)}},
  querySelectorAll:()=>bars,querySelector:()=>focus,getSelection:()=>({isCollapsed:true}),
  addEventListener:(name,fn)=>{events[name]=fn}};
 const window={addEventListener:document.addEventListener};
 const setTimeout=(fn,ms)=>{timer={time:now+ms,id:++token,fn};return token};
 const clearTimeout=id=>{if(timer?.id===id)timer=null};
 vm.runInNewContext(attach+'\nnavigation(ui)',{ui,$,document,window,setTimeout,clearTimeout});
 ui.reveal();
 return {ui,$,events,move:(x,opts={})=>events.pointermove({screenX:x,screenY:25,pointerType:'mouse',target:{ownerDocument:document},...opts}),
  focus:value=>focus=value,clip:value=>clipping=value,quiet:()=>classes.has('quiet'),
  tick(ms){const end=now+ms;while(timer&&timer.time<=end){now=timer.time;const fn=timer.fn;timer=null;fn()}now=end}};
}
test('reading: 45 seconds after movement; scrolling does not reset or reveal',()=>{
 const r=reader();r.tick(30000);r.move(100);r.tick(44999);r.ui.readingScroll();
 assert.equal(r.quiet(),false);r.tick(1);assert.equal(r.quiet(),true);
 r.ui.readingScroll();r.move(102);r.move(180,{buttons:1});r.move(160,{pointerType:'touch'});
 assert.equal(r.quiet(),true);r.move(104);assert.equal(r.quiet(),false);
});
test('reading: pin and page exit cancel the pending hide',()=>{
 const r=reader();r.ui.style.keep=true;r.ui.reveal();r.tick(120000);assert.equal(r.quiet(),false);
 r.ui.style.keep=false;r.ui.reveal();r.tick(45000);assert.equal(r.quiet(),true);
 r.ui.reveal();r.events.pagehide();r.tick(50000);assert.equal(r.quiet(),false);
});
test('reading: active controls, selections and loading postpone hide',()=>{
 for(const key of ['#preferences','#outline','#bubble','#status','#drawer','focus','clip']){
  const r=reader();
  function active(on){
   if(key==='focus'||key==='clip')r[key](on);
   else if(key==='#drawer')r.$(key).open=on;
   else r.$(key).hidden=!on;
  }
  active(true);r.tick(46000);assert.equal(r.quiet(),false,key);
  active(false);r.tick(44000);assert.equal(r.quiet(),true,key);
 }
});
test('blank Markdown keeps only the editable local mode',()=>{
 const source=part('reader.js','function contents(r)','function frameSend');
 const modes=(r,full)=>Object.keys(vm.runInNewContext(source+'\ncontents(r)',{r,window:{OTT_FULL:{doc:full}}}));
 assert.deepEqual(modes({raw:'',external:true,local:{entry:'空.MD'}}),['raw']);
 assert.deepEqual(modes({id:'doc',raw:'',local:{full:'原文.markdown'}},' \r\n'),['full']);
 assert.deepEqual(modes({raw:'',local:{entry:'notes.txt'},transcript:' ',note:''}),[]);
 assert.deepEqual(modes({raw:'  ',external:true}),[]);
 assert.deepEqual(modes({raw:'正文',external:true,local:{entry:'test.md'}}),['raw','literal']);
});
