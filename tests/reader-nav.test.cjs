// Offline. Load the actual masthead logic with deterministic link widths.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const html = read('index.html').match(/<nav aria-label="主导航">([\s\S]*?)<\/nav>/)[1];
const pages = [...html.matchAll(/<a href="#([\w-]+)">([^<]+)<\/a>/g)].map(m=>m.slice(1));
function nav(extra=[],preference=null,legacy=null){
 const item = ([key,textContent])=>{
  const values=new Set();
  return {hash:'#'+key,textContent,hidden:false,
   setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
   classList:{toggle(k,v){if(v)values.add(k);else values.delete(k)},contains:k=>values.has(k)}};
 };
 const links=[...pages,...extra].map(item),menu=item(['more','更多']);
 let fit,html,listener;
 const bar={clientWidth:1200,parentElement:{},insertBefore(node,ref){
  assert.equal(ref,menu);links.splice(links.indexOf(node),1);links.push(node);
 },get scrollWidth(){return links.filter(x=>!x.hidden).length*80}};
 const context={page:'home',esc:String,$:s=>s==='#mast nav'?bar:menu,$$:()=>links,
  window:{OTT_DATA:{roomKey:'qa'},addEventListener(type,fn){assert.equal(type,'storage');listener=fn}},
  Stacks:{get:id=>id==='@shelf'?legacy:null},setting(key){assert.equal(key,'navigation-qa');return preference},
  openMore(title,body,trigger){assert.equal(trigger,menu);html=body},icon:()=>'',
  ResizeObserver:class{constructor(f){fit=f}observe(el){assert.equal(el,bar.parentElement)}},
  document:{fonts:{ready:{then:fn=>fn()}}}};
 const code=read('app.js');
 const impl=code.slice(code.indexOf('const mastSections='),code.indexOf('function gallery('));
 const {open,sync}=vm.runInNewContext(impl+'\nmastSections;',context);
 return {menu,links,more(){open();return html},set(ids,key='muse-navigation-qa'){preference=ids;listener({key})},go(page){context.page=page;sync()},width(w){bar.clientWidth=w;fit()}};
}
test('history is the ninth section after projects, with no duplicate menu entry',()=>{
 assert.deepEqual(pages.slice(7,9),[['projects','项目'],['trail','阅读足迹']]);
 const n=nav();n.go('trail');assert.equal(n.links[8]['aria-current'],'page');
 assert.doesNotMatch(n.more(),/data-page="trail"/);
 for(const page of ['likes','loved','saved']){
  n.go(page);assert.equal(n.links.find(l=>l.hash==='#saved')['aria-current'],'page');
  assert.equal(n.links.filter(l=>l['aria-current']).length,1);
 }
});
test('a tenth section stays in More even on wide screens',()=>{
 const n=nav([['other','新栏目']]);n.width(2600);n.go('other');
 assert.equal(n.links.filter(l=>!l.hidden).length,9);
 assert.match(n.more(),/data-page="other" aria-current="page">新栏目/);
 assert.equal(n.menu.title,'更多栏目 · 新栏目');
});
test('a narrow header moves trailing links to More and restores them in order',()=>{
 const n=nav();n.go('trail');n.width(565);
 assert.deepEqual(n.links.filter(l=>l.hidden).map(l=>l.hash),['#projects','#trail','#topics']);
 assert.match(n.more(),/项目.*阅读足迹/);assert.ok(n.menu.classList.contains('active'));
 n.width(0);n.width(920);assert.doesNotMatch(n.more(),/阅读足迹|项目/);assert.match(n.more(),/专题.*管理主导航/);assert.equal(n.menu.title,'更多栏目与导航管理');
 assert.equal(n.menu.classList.contains('active'),false);
});

test('books have a single main entry, preserving a previously hidden shelf',()=>{
 assert.deepEqual(pages[2],['study','书架']);
 const n=nav([],null,{hidden:true});n.go('study');
 assert.match(n.more(),/data-page="study" aria-current="page">书架/);
 n.set(['library','study','home']);assert.equal(n.links[1]['aria-current'],'page');
 assert.doesNotMatch(n.more(),/data-page="study"/);
});
test('remembered order rejects duplicate and retired entries and ignores another room',()=>{
 const n=nav([],['topics','study','topics','retired','home']);
 const shown=()=>n.links.filter(l=>!l.hidden).map(l=>l.hash);
 assert.deepEqual(shown(),['#topics','#study','#home']);
 n.width(95);assert.deepEqual(shown(),['#topics']);
 n.width(810);n.set(['home'],'muse-navigation-elsewhere');assert.deepEqual(shown(),['#topics','#study','#home']);
 n.set(['unknown']);assert.deepEqual(shown(),pages.slice(0,9).map(([id])=>'#'+id));
 n.set(pages.map(([id])=>id).reverse());assert.equal(shown().length,9);
});
