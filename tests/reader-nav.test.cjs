// Offline. Load the actual masthead logic with deterministic link widths.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const html = read('index.html').match(/<nav aria-label="主导航">([\s\S]*?)<\/nav>/)[1];
const pages = [...html.matchAll(/<a href="#([\w-]+)">([^<]+)<\/a>/g)].map(m=>m.slice(1));
function nav(extra=[]){
 const item = ([key,textContent])=>{
  const values=new Set();
  return {hash:'#'+key,textContent,hidden:false,
   setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
   classList:{toggle(k,v){if(v)values.add(k);else values.delete(k)},contains:k=>values.has(k)}};
 };
 const links=[...pages,...extra].map(item),menu=item(['more','更多']);
 let fit;
 const bar={clientWidth:1200,parentElement:{},get scrollWidth(){return links.filter(x=>!x.hidden).length*80}};
 const context={page:'home',esc:String,$:s=>s==='#mast nav'?bar:menu,$$:()=>links,
  ResizeObserver:class{constructor(f){fit=f}observe(el){assert.equal(el,bar.parentElement)}},
  document:{fonts:{ready:{then:fn=>fn()}}}};
 const code=read('app.js');
 const impl=code.slice(code.indexOf('const mastSections='),code.indexOf('function gallery('));
 const {more,sync}=vm.runInNewContext(impl+'\nmastSections;',context);
 return {menu,links,more,go(page){context.page=page;sync()},width(w){bar.clientWidth=w;fit()}};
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
 assert.equal(n.menu.title,'更多 · 新栏目');
});
test('a narrow header moves trailing links to More and restores them in order',()=>{
 const n=nav();n.go('trail');n.width(565);
 assert.deepEqual(n.links.filter(l=>l.hidden).map(l=>l.hash),['#projects','#trail']);
 assert.match(n.more(),/项目.*阅读足迹/);assert.ok(n.menu.classList.contains('active'));
 n.width(0);n.width(920);assert.equal(n.more(),'');assert.equal(n.menu.title,'更多');
 assert.equal(n.menu.classList.contains('active'),false);
});
