// Deliberately offline: no local DB, directory picker, network, host or file IO
// outside the modules under test. Inject handles and observe the commit boundary.
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto,fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8');
function file(name,text='hello',stamp=1){
 const blob=Object.assign(new Blob([text]),{name,lastModified:stamp});
 return {kind:'file',name,getFile:async()=>blob};
}
function directory(...children){
 const handle={kind:'directory',queryPermission:async()=>'granted',entries:async function*(){for(const h of children)yield [h.name,h]}};
 return {key:'d',name:'目录',handle,rev:3,kinds:['txt','md'],auto:true,deep:true};
}
function room(rows=[],active=true){
 const commits=[];
 const c={desktopHost:true,document:{querySelector(){},addEventListener(){}},Blob,crypto,Uint8Array,window:null,Stacks:{snapshot:()=>rows,enabled:()=>active},
  saveSnapshot:async(dir,updates)=>commits.push({dir,updates})};
 c.window=c;
 const src=read('books/room.js').replace('await commit({...next','await saveSnapshot({...next');
 vm.runInNewContext(src,c);
 return {R:c.BookRoom,commits};
}
test('expired WebView2 grants lead to visible reconnect, not a stalled permission prompt',async()=>{
 const {R}=room();
 let prompted=0;
 const h={queryPermission:async()=>'prompt',requestPermission:async()=>{prompted++;return 'granted'}};
 assert.equal(await R.canRead(h),false);
 assert.equal(await R.canRead(h,false),false);
 assert.equal(prompted,0);
 h.queryPermission=async()=>'granted';
 assert.equal(await R.canRead(h),true);
});
test('top-level preview does not walk descendants; optional recursion has natural order and filters',async()=>{
 const {R}=room(),d=directory(file('.private.md'),file('~$notes.docx'),file('10.md'),file('2.md'),file('1.jpg'),
  {name:'里',...directory(file('3.TXT')).handle});
 const paths=async deep=>Array.from(await R.enumerate(d.handle,deep),f=>f.path);
 assert.deepEqual(await paths(false),['2.md','10.md']);
 assert.deepEqual((await paths(true)).sort(),['10.md','2.md','里/3.TXT']);
});
test('legacy folder registrations and manual books keep distinct membership',()=>{
 const {R}=room();
 const b={name:'one.txt',folder:'old',handle:{}};
 assert.equal(R.manual(b),false);assert.equal(R.links(b)[0].id,'old');
 assert.equal(R.manual({name:'manual.txt'}),true);
 assert.equal(R.manual({...b,manual:true}),true);
});
test('same content in two files commits only one book with both read-only locations',async()=>{
 const {R,commits}=room(),d=directory(file('01.txt'),file('02.txt'),file('a.docx'));
 const result=await R.rescan(d,null,()=>{},true);
 assert.equal(result.count,1);assert.equal(result.changed,1);
 const [{book,links}]=commits[0].updates.values();
 assert.equal(links.length,2);assert.equal(book.manual,false);assert.ok(!('body' in book));
});
test('no change: reuse snapshot and avoid hashing or writing the same files again',async()=>{
 const name='unchanged.txt',h={kind:'file',name,getFile:async()=>({name,size:40,lastModified:10})};
 const {R,commits}=room([{key:'old',manual:false,origins:[{id:'d',path:name,stamp:'10:40'}]}]);
 const result=await R.rescan(directory(h),null,()=>{},true);
 assert.equal(result.count,1);assert.equal(result.skipped,0);assert.equal(commits.length,0);
});
test('partial walk and disconnected directory cannot erase a valid index',async()=>{
 const {R,commits}=room(),d=directory();
 d.handle.entries=async function*(){yield ['chapter.md',file('chapter.md')];throw Error('offline')};
 await assert.rejects(R.rescan(d,null,()=>{},true),/offline/);
 assert.equal(commits.length,0);assert.equal(R.busy.size,0);
 d.handle.queryPermission=async()=>'prompt';
 await assert.rejects(R.rescan(d,null,()=>{},true),/授权/);
 assert.equal(commits.length,0);
});
test('keep a temporarily unreadable file and withdraw a genuinely removed path only',async()=>{
 const {R,commits}=room(['a','b'].map(x=>({key:x,manual:false,origins:[{id:'d',path:x+'.txt'}]})));
 const d=directory({name:'a.txt',kind:'file',getFile:async()=>{throw Error('locked')}});
 const r=await R.rescan(d,null,()=>{},true);
 assert.equal(r.skipped,1);assert.deepEqual([...commits[0].updates.keys()],['b']);
});
test('exclusion survives refresh and pausing a directory cancels changes',async()=>{
 const {R,commits}=room(),h=file('excluded.txt');
 const key=await R.identify(await h.getFile());
 const result=await R.rescan({...directory(h),exclude:[key]},null,()=>{},true);
 assert.equal(result.count,0);assert.equal(commits.length,0);
 const {R:paused,commits:other}=room([],false);
 assert.equal((await paused.rescan(directory(h),null,()=>{},true)).cancelled,true);
 assert.equal(other.length,0);
});
test('reading position and excerpt use the same projection across the page break',()=>{
 const c={};vm.runInNewContext(read('books/selections.js').replace(/^import.*$/m,'').replaceAll('export function','function'),c);
 const text='开头，一页的最后一行。\n新一页的第一行，结尾。';
 const first=c.excerpt(text,3,7),last=c.excerpt(text,15,19);
 const quote=c.joinSpan(text,first,last);
 assert.equal(quote.exact,text.slice(3,19));assert.equal(c.resolve(text,quote),3);
 assert.equal(c.joinSpan(text,last,first),undefined);
 assert.equal(c.joinSpan('其他章节',first,last),undefined);
});
test('a volume tracks chapter identities through reordering, missing chapters and fresh additions',()=>{
 const id='@group-test',rows=[{id:'a'},{id:'b'},{id:'c'}],c={BookRoom:{},window:{},setting:()=>[]};
 c.Stacks={enabled:()=>true,get:()=>({kind:'group',members:['b','a','c']}),folder:()=>null,articles:()=>rows};
 vm.runInNewContext(read('volumes.js').replace('return {owns,prepare','return {ordered,chapters,make,owns,prepare'),c);
 const v=c.window.Volumes,order=['a:c','a:b','a:gone'],spec={id,order};
 assert.deepEqual(Array.from(v.chapters(id),x=>x.id),['a:b','a:a','a:c']);
 assert.deepEqual(Array.from(v.ordered(spec,v.chapters(id)),x=>x.id),['a:c','a:b','a:a']);
 c.Stacks.enabled=()=>false;assert.equal(v.chapters(id).length,0);
});
