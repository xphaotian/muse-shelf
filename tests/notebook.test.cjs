const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx={window:{},setting:()=>[],BookRoom:{}};
for(const file of ['notebook.js','volumes.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx);
const {resolver,diff}=ctx.window.Notebook,{outline}=ctx.window.Volumes;
const docs=['INDEX.md','01 资料/方法.md','笔记/方法.md','笔记/子页.md','简介.md'].map(path=>({path}));
test('local paths, percent escapes, Obsidian and absolute paths in this linked folder',()=>{
 const next=resolver(docs,'项目','笔记/子页.md');
 assert.equal(next('../INDEX.md#概览'),docs[0]);assert.equal(next('方法'),docs[2]);
 assert.equal(next('01%20资料/方法.md'),docs[1]);assert.equal(next('D:\\项目\\笔记\\子页.md'),docs[3]);
 assert.equal(next('../简介.md'),docs[4]);
});
test('ambiguous short names and unlinked paths are never opened',()=>{
 const next=resolver(docs,'项目','INDEX.md');
 for(const bad of ['方法.md','../简介.md','C:\\其他\\简介.md','\\\\net\\项目\\简介.md','https://x/简介.md','file:///简介.md','不存在.md'])assert.ok(!next(bad));
});
test('only changed lines, kept in source order, repeated lines do not hide deletions',()=>{
 const result=diff('a\nx\na\nz','a\ny\na\nz');assert.equal(JSON.stringify(result),JSON.stringify([{op:'-',n:2,text:'x'},{op:'+',n:2,text:'y'}]));
 assert.equal(diff('a\na\nc','a\nc').length,1);assert.equal(diff('copy','copy').length,0);
});
test('large revision comparison avoids a full quadratic matrix',()=>{
 const a=Array.from({length:12000},(_,i)=>'第'+i+'段'),b=a.slice();b[0]='开篇';b[6000]='转折';b[11999]='结尾';
 assert.equal(diff(a.join('\n'),b.join('\n')).length,6);
});
test('nested folder and custom TOCs retain the same reading destinations',()=>{
 const rows=[{id:'a',path:'总览.md',title:'总览'},{id:'b',path:'篇一/小节.md',title:'小节'},{id:'c',path:'篇一/小结.md',title:'小结'}];
 const nested=outline(rows,'folder');assert.equal(nested.length,2);assert.equal(nested[1].subitems.length,2);assert.equal(nested[1].subitems[1].href,'section:2');
 assert.equal(outline(rows,'custom',{a:'序',b:'正文',c:'正文'})[1].label,'正文');assert.equal(outline(rows,'flat').length,3);
});
