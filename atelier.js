/* Native gallery for #media. The catalogue is read-only; saved fields are an overlay. */
(() => {
'use strict';
const BATCH = 64;
const standalone = document.documentElement.dataset.edition==='visual';
function mediaCount(items) {
  const videos=items.filter(x=>x.kind==='video').length, photos=items.length-videos;
  if(!items.length)return '0 项';
  return [photos?photos+' 张':'',videos?videos+' 段':''].filter(Boolean).join(' · ');
}
const matchesType=(x,kind)=>!kind || (kind==='clips'?!!x.clips?.length:
  kind==='gif'?extension(x)==='gif':kind===x.kind && (kind!=='image'||extension(x)!=='gif'));
const ACCEPT = '.png,.jpg,.jpeg,.webp,.avif,.gif,.bmp';
const colors = [
  ['红','#bd5850'], ['橙','#d98b4e'], ['黄','#e3c06d'], ['绿','#66956d'],
  ['青','#53a3a3'], ['蓝','#6485ba'], ['紫','#9670ae'], ['粉','#d592b1'],
  ['白','#f8f6ed'], ['灰','#979e9c'], ['黑','#222628']
];
const icons = {
  recycle:'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  copy:'M8 8h12v13H8zM4 17V4h12',
  crop:'M6 2v16h16M2 6h16v16',
  flow:'M3 3h7v11H3zM3 18h7v3H3zM14 3h7v5h-7zM14 12h7v9h-7z',
  rows:'M3 3h11v7H3zM18 3h3v7h-3zM3 14h5v7H3zM12 14h9v7h-9z',
  plus:'M12 5v14M5 12h14', minus:'M5 12h14', x:'M6 6l12 12M18 6 6 18',
  heart:'M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z',
  search:'M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  split:'M3 4h7v16H3zM14 4h7v16h-7z', arrow:'M5 19 19 5M5 5h14v14',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3z',
  inbox:'M3 13l3-9h12l3 9v6H3zM3 13h5l2 3h4l2-3h5',
  prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', tick:'M4 12l5 5L20 6',
  similar:'M13 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0M23 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
  down:'M6 9l6 6 6-6', play:'M7 4l12 8-12 8Z'
};
const glyph = (name, size=17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const safe = s => String(s ?? '').replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const asset = f => '/asset?f=' + encodeURIComponent(f);
const byId = id => typeof records !== 'undefined' ? records.get(id) : window.OTT_DATA?.entries?.find(r=>r.id===id);
const fileName = f => f.split(/[/\\]/).pop();
const imported = item => item.url.startsWith('/atelier/');
const removable = item => !!item && (imported(item)||item.url.startsWith('/visual-file/'));
const samples = new Map();
let mounted, previousRevision;
let layout = 'flow';
try { if (localStorage.getItem('muse-atelier-view') === 'rows') layout='rows'; } catch {}

async function api(data) {
  const response = await fetch('/atelier',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result = await response.json().catch(()=>null);
  if (!response.ok || !result || result.error) throw Error(result?.error || '暂时无法读写素材馆');
  return result;
}


const inbox='采集箱';
const remembers=(k,def='')=>{try{return JSON.parse(localStorage.getItem('at31:'+k)??'null')??def}catch{return def}};
function rememberUI(k,val){try{localStorage.setItem('at31:'+k,JSON.stringify(val))}catch{}}
const preferences={
  wheel:remembers('wheel')==='zoom'?'zoom':'turn',
  showEmpty:remembers('showEmpty')===true
};
function togglePreference(key){
  if(key==='wheel')preferences.wheel=preferences.wheel==='turn'?'zoom':'turn';
  else if(key==='showEmpty')preferences.showEmpty=!preferences.showEmpty;
  else return;
  rememberUI(key,preferences[key]);
  if(key==='showEmpty'&&mounted?.data&&mounted.filter.scope==='boards')mounted.boardCovers();
  return preferences[key];
}
// Count explicit visits and saves, never automatic refreshes or history restores.
function useBoard(space,name){
  if(!name)return;
  const key='uses:'+space, uses=remembers(key,{});
  rememberUI(key,{...uses,[name]:(Number(uses[name])||0)+1});
}
const ignoreEye=name=>name&&name!==inbox?'<span class="at-ignore" data-at="ignore-board" data-value="'+safe(name)+'" title="忽略画板 · Delete"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></span>':'';
const boardIcon=name=>glyph(!name?'grid':name===inbox?'inbox':'folder',16);
const spaceLabel=s=>s==='ai'?'AI 资产库':'灵感画板';
const naturalOrder=new Intl.Collator('zh',{numeric:true});
async function wall(data={op:'list'}) {
  const r=await fetch('/visual-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d||d.error)throw Error(d?.error||'无法连接画板，请从托盘完全退出收藏馆后重新启动');
  return d;
}

async function pictures() {
  const {items}=await wall();
  return items.filter(x=>!x.hidden && x.kind==='image')
    .sort((a,b)=>Number(!!b.liked)-Number(!!a.liked)||(b.taken||0)-(a.taken||0))
    .map(({title,url})=>({title,url}));
}

function destination(names,space,defaultName,create=false,group=false){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');
    const label=space==='ref'?'画板':'创作分类';
    const list=[...new Set([...(defaultName?[defaultName]:[]),...names])];
    d.className='at-picker';
    d.innerHTML=`<form>
      <div class="at-line"><strong>${create?'新建':'保存到'}${label}</strong><button type="button" aria-label="取消">${glyph('x')}</button></div>
      ${!create?`<select aria-label="选择${label}">${list.map(n=>`<option>${safe(n)}</option>`).join('')}<option value="">＋ 新建${label}</option></select>`:''}
      <input name="title" placeholder="输入新${label}名称" maxlength="80" aria-label="新${label}名称" ${!create&&list.length?'hidden':''}>
      ${group?'<label><input name="group" type="checkbox">整组文章配图一起收入</label>':''}
      <div role="alert"></div><button class="primary">${create?'新建':'确认保存'}</button>
    </form>`;
    document.body.append(d);
    const form=d.querySelector('form'),input=d.querySelector('input'),select=d.querySelector('select');
    if(select)select.onchange=()=>{input.hidden=!!select.value;if(!input.hidden)input.focus()};
    let result=null;
    d.querySelector('button').onclick=()=>d.close();
    d.onclose=()=>{d.remove();resolve(result)};
    form.onsubmit=async e=>{
      e.preventDefault();
      const name=select?.value||input.value.trim();
      if(!name)return input.focus();
      const submit=form.querySelector('.primary');
      submit.disabled=true;
      try{
        if(!select?.value)await wall({op:'board',space,name});
        result={name,all:!!form.elements.group?.checked};d.close();
      }catch(err){form.querySelector('[role=alert]').textContent=err.message;submit.disabled=false}
    };
    d.showModal();
    (input.hidden?select:input)?.focus();
  });
}

function cleanName(name){
  const n=name.replace(/[<>:"/\\|?*\x00-\x1F]/g,' ').trim();
  return n.length>76?n.slice(0,64)+n.slice(-10):n;
}
async function upload(blob,name,space,board,derived=false){
  const query=new URLSearchParams({space,board,name:cleanName(name)});
  if(derived)query.set('derived','1');
  const r=await fetch('/visual-upload?'+query,{method:'POST',body:blob,headers:{'Content-Type':'application/octet-stream'}});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d||d.error)throw Error(d?.error||'导入中断');
  return d;
}
async function collect(url,articleId) {
  try {
    const lib=await wall(),r=byId(articleId);
    const names=lib.boards.ref,prev=remembers('last:ref');
    const chosen=await destination(names,'ref',names.includes(prev)?prev:inbox,false,!r?.temp&&r?.images?.length>1);
    if(!chosen)return;
    const {name,all}=chosen;
    const u=new URL(url,location.href);
    const f=u.searchParams.get('f');
    const first=f&&u.pathname==='/asset'?asset(f):u.pathname;
    if(u.origin===location.origin&&/^https?:$/.test(u.protocol)&&!r?.temp){
      const targets=all?r.images.map(asset):[first];
      const existing=new Map(lib.items.map(i=>[i.url,i]));
      const items=targets.map(url=>{
        const old=existing.get(url);
        return {url,articleId,kind:'image',title:(old?.title||r?.title||'文章配图').slice(0,300),
          version:old?.version,boardIds:old?.boardIds,seriesId:all?articleId:old?.seriesId};
      });
      for(let n=0;n<items.length;n+=60)await wall({op:'attach',space:'ref',name,items:items.slice(n,n+60)});
    }else{
      if(!/^(blob:|data:|https?:)$/.test(u.protocol))throw Error('不支持的图片地址');
      const reply=await fetch(u.href,{credentials:'omit',referrerPolicy:'no-referrer'});
      if(!reply.ok)throw Error('请将原图拖入目标画板');
      const blob=await reply.blob();
      await upload(blob,(r?.title||'文章配图').slice(0,55)+'.'+blob.type.split('/').pop(),'ref',name);
    }
    useBoard('ref',name);rememberUI('last:ref',name);toast('已收入「'+name+'」');
  }catch(err){toast(err.message)}
}

function mood(items){
  return VisualBoard.mood(items.filter(x=>x.kind==='image'),async(blob,recipe)=>{
    const item=await upload(blob,'情绪板 '+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.png','ai','情绪板',true);
    if(recipe)await api({...item,op:'update',recipe});
    await mounted?.refresh();
  });
}

function parameters(text){
  const unique=new Set();
  for(const m of String(text).matchAll(/--(?:sref|cref|oref|seed|stylize|style|ar|chaos|profile|v|version|niji|sw|cw|quality|s|q|raw|hd)\b(?:[ \t]+(?:https?:\/\/[^\s，。]+|[\w.:/-]+))*/gi))unique.add(m[0]);
  return [...unique].slice(0,24);
}

async function copyImage(url){
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  canvas.getContext('2d').drawImage(img,0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error('原图过大，请先框选局部');
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
}

// Quantize a tiny canvas into hue families, retaining actual representative tones.
// The 8×8 spatial signature distinguishes layouts even for a shared palette.
function family(r,g,b) {
  const high=Math.max(r,g,b), delta=high-Math.min(r,g,b);
  if (high<39 || (high<62 && delta<17)) return 10;
  if (delta<Math.max(10,high*.13)) return high>=218 ? 8 : 9;
  const h=((high===r ? (g-b)/delta : high===g ? 2+(b-r)/delta : 4+(r-g)/delta)*60+360)%360;
  return h<14 || h>=346 ? 0 : h<41 ? 1 : h<69 ? 2 : h<158 ? 3 :
         h<193 ? 4 : h<254 ? 5 : h<302 ? 6 : 7;
}
function sample(media) {
  const w=media.naturalWidth || media.videoWidth, h=media.naturalHeight || media.videoHeight;
  if (!w || !h) return {};
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=32;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if (!ctx) return {w,h};
  try {
    ctx.drawImage(media,0,0,32,32);
    const pixels=ctx.getImageData(0,0,32,32).data;
    const bins=colors.map((_,i)=>({i,n:0,r:0,g:0,b:0}));
    const sig=new Uint8Array(64*3), sums=new Uint16Array(sig.length);
    for(let p=0;p<1024;p++){
      const a=pixels[4*p+3]/255;
      const k=(Math.floor(p/128)*8+Math.floor((p%32)/4))*3;
      const r=pixels[p*4],g=pixels[p*4+1],b=pixels[p*4+2];
      sums[k]+=r*a+255*(1-a); sums[k+1]+=g*a+255*(1-a); sums[k+2]+=b*a+255*(1-a);
      if(a<.2) continue;
      const bin=bins[family(r,g,b)];
      bin.n++; bin.r+=r; bin.g+=g; bin.b+=b;
    }
    for (let i=0;i<sig.length;i++) sig[i]=sums[i]/16;
    const total=bins.reduce((n,b)=>n+b.n,0);
    const palette=bins.filter(b=>b.n && b.n>=total*.065).sort((a,b)=>b.n-a.n).slice(0,5)
      .map(b=>({i:b.i,hex:'#'+[b.r,b.g,b.b].map(v=>Math.round(v/b.n).toString(16).padStart(2,'0')).join('')}));
    return {w,h,palette,sig};
  } catch { return {w,h}; }
}
function distance(a,b) {
  if (!a?.sig || !b?.sig) return Infinity;
  let delta=0;
  for(let i=0;i<a.sig.length;i++) delta+=Math.abs(a.sig[i]-b.sig[i]);
  return delta/a.sig.length + 14*Math.min(2,Math.abs(Math.log(a.w*b.h/(a.h*b.w))));
}
function orientation(s) {
  if (!s?.w) return '';
  return s.w/s.h>1.08 ? 'wide' : s.w/s.h<.925 ? 'tall' : 'square';
}
function dims(s) { return s?.w ? `${s.w} × ${s.h}` : ''; }

// Keep original URLs and byte hashes separate: a visual match is never
// described as a duplicate until the bytes have also been checked.
async function digest(item,signal) {
  if (imported(item)) return item.url.slice(9).split('.')[0];
  const r=await fetch(item.url,{signal});
  if (!r.ok || +r.headers.get('Content-Length')>48*1024*1024) {
    await r.body?.cancel(); return '';
  }
  const hash=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}

const btn = (act,name,label,extra='') => `<button type="button" data-at="${act}" title="${label}" aria-label="${label}" ${extra}>${glyph(name)}</button>`;
const recycleButton = x=>removable(x)?btn('recycle','recycle','删除素材 · 移到回收站','aria-keyshortcuts="Delete"'):'';

function confirmRecycle(entries,ai,dirty){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');
    d.className='at-picker at-recycle';
    d.setAttribute('aria-labelledby','at-recycle-head');
    d.setAttribute('aria-describedby','at-recycle-hint');
    const count=entries.length;
    const names=entries.map(x=>{
      const path=imported(x)?'个人数据/素材馆/images/'+fileName(x.url):(ai?'AI资产库/':'图片素材/')+x.path;
      return '<li><strong>'+safe(x.title)+'</strong><small>'+safe(path)+'</small></li>';
    }).join('');
    d.innerHTML=`<form method="dialog">
      <h2 id="at-recycle-head">移到回收站？</h2>
      <ul>${names}</ul>
      <p id="at-recycle-hint">将从所有画板移除这 ${count} 件素材，并把对应的源文件移到 Windows 回收站。其他文件会保留。</p>
      ${dirty?'<p class="at-unsaved">尚未保存的修改会丢失。</p>':''}
      <div><span>可按 Ctrl + Z 撤销</span><button value="cancel" autofocus>取消</button><button value="yes">移到回收站</button></div>
    </form>`;
    document.body.append(d);
    d.onclose=()=>{d.remove();resolve(d.returnValue==='yes')};
    d.showModal();
  });
}
const select = (field,title,choices) => `<label class="at-select"><select data-at-field="${field}" aria-label="${title}">${choices.map(([v,t])=>`<option value="${safe(v)}">${safe(t)}</option>`).join('')}</select>${glyph('down',13)}</label>`;
const extension = x => (x.path || x.url).split('.').at(-1).toLowerCase().replace(/^jpeg$/,'jpg');
const initFilter = () => ({q:'',scope:'',kind:'',format:'',shape:'',album:'',color:-1,near:null,
  source:'',time:'',pixels:'',sort:'',board:'',from:'',until:'',width:'',height:'',tint:''});
const html=()=>`
  <div class="at-head">
    <div class="at-spaces"><button data-at="space" data-value="ref">素材馆</button><i></i><button data-at="space" data-value="ai">AI 资产库</button></div>
    <div class="at-actions">
      <label class="at-search">${glyph('search')}<input data-at-field="q" type="search" placeholder="搜索标题、文案、SREF 或提示词" aria-label="搜索素材"></label>
      <button data-at="new-board">${glyph('plus',16)}新建画板</button>
      <button class="at-import" data-at="import">${glyph('folder')}导入素材</button>
      <input type="file" hidden multiple accept="${ACCEPT}" aria-label="导入素材">
    </div>
  </div>
  <div class="at-browse">
    <div class="at-tabs">
      <button data-at="scope" data-value="">全部素材</button>
      <button data-at="scope" data-value="boards">我的画板</button>
      <button data-at="scope" data-value="liked">${glyph('heart',15)}精品</button>
      <button data-at="scope" data-value="inbox">采集箱</button>
      <button data-at="scope" data-value="recent">最近采集</button>
    </div>
    <div class="at-aux">
      <button data-at="mood" title="拼贴参考图，生成给 AI 的说明">${glyph('flow',15)}情绪板</button>
      <button data-at="sync" title="立即同步目录">刷新</button>
    </div>
  </div>
  <div class="at-boards" hidden></div>
  <div class="at-tools">
    <div class="at-board-filter">
      <button type="button" data-at="board-menu" data-at-field="board" aria-haspopup="listbox" aria-controls="at-board-options" aria-expanded="false"></button>
      <div id="at-board-options" role="listbox" hidden></div>
    </div>
    ${select('kind','素材类型',[['','全部类型'],['image','图片'],['video','视频'],['gif','动图 · GIF'],['clips','已存片段']])}
    ${select('sort','排序',[['','最近采集'],['old','最早采集'],['modified','最近修改'],['random','随机']])}
    ${select('format','格式',[['','格式']])}
    ${select('shape','比例',[['','比例'],['wide','横版'],['tall','竖版'],['square','方形'],['long','超长图']])}
    ${select('pixels','尺寸',[['','尺寸'],['1080','高清 · 长边 ≥ 1080'],['2048','长边 ≥ 2048'],['3840','4K · 长边 ≥ 3840'],['custom','最小宽高…']])}
    <div class="at-custom at-dimensions" hidden><input data-at-field="width" type="number" min="1" max="65536" aria-label="最小宽度" placeholder="宽"> × <input data-at-field="height" type="number" min="1" max="65536" aria-label="最小高度" placeholder="高"></div>
    <details class="at-tints"><summary>颜色 ${glyph('down',13)}</summary>
      <div class="at-colors" role="group" aria-label="按颜色筛选">
        ${colors.map(([name,hex],i)=>`<button data-at="color" data-value="${i}" style="--chip:${hex}" title="${name}色" aria-label="${name}色"></button>`).join('')}
        <label>近似色 <input type="color" aria-label="自定义颜色" value="#619575"></label>
      </div></details>
    ${select('time','采集时间',[['','时间'],['today','今天'],['7','近 7 天'],['30','近 30 天'],['custom','自定义…']])}
    <div class="at-custom at-dates" hidden><input data-at-field="from" type="date" aria-label="开始日期">–<input data-at-field="until" type="date" aria-label="结束日期"></div>
    ${select('source','来源',[['','来源']])}
    <div class="at-views">
      <button data-at="stacks" aria-pressed="false">套图</button>
      ${btn('flow','flow','瀑布流')}${btn('rows','rows','等高排列')}${btn('grid','grid','方格')}
      <input type="range" min="145" max="480" step="5" title="缩略图大小" aria-label="缩略图大小">
      <details class="at-manage"><summary title="更多选项">···</summary>
        <div>
          <button data-at="reference">以图找图</button>
          <button data-at="scope" data-value="duplicates">查找重复图片</button>
          <button data-at="scope" data-value="hidden">已隐藏</button>
          ${select('album','原有专辑',[['','原有专辑']])}
        </div>
      </details>
    </div>
  </div>
  <div class="at-sub">
    <span class="at-state" role="status"></span>
    <button data-at="reset" hidden>清除筛选 ${glyph('x',13)}</button>
  </div>
  <div class="at-notice" role="status" hidden></div>
  <div class="at-wall"></div>
  <div class="at-empty" hidden></div>
  <button data-at="more" class="at-more" hidden></button>
  <div class="at-pair" hidden></div>
  <div class="at-drop" hidden><strong>松开以导入</strong><span>将保留原文件</span></div>
  <dialog class="at-dialog" aria-label="查看素材"></dialog>`;

class Gallery {
  constructor(host) {
    this.el=document.createElement('section');
    this.el.className='atelier';
    this.el.setAttribute('aria-label','素材馆');
    this.el.innerHTML=html();
    host.append(this.el);
    this.$=s=>this.el.querySelector(s);
    this.wall=this.$('.at-wall');
    this.dialog=this.$('dialog');
    this.state=this.$('.at-state');
    this.count=document.createElement('span');this.count.className='count';
    this.filter=initFilter();
    this.items=[];
    this.found=[];
    this.index=new Map();
    this.picked=[];
    this.limit=BATCH;
    this.busy=new Set();
    this.life=new AbortController();
    this.cards=new Map();
    this.preview=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries) {
        if(!target.isConnected) continue;
        const holder=target.querySelector('.at-media');
        if(isIntersecting && !holder.firstChild) this.loadCard(target);
        else if(!isIntersecting && holder.firstChild) this.unloadCard(target);
      }
    },{rootMargin:'560px 0px'});
    this.resize=new ResizeObserver(()=>this.position());
    this.resize.observe(this.el);
    this.observer=new MutationObserver(()=>{ if(!this.el.isConnected) this.dispose(); });
    this.observer.observe(host,{childList:true});
    this.sequence=0;this.bind();
  }

  dispose() {
    clearInterval(this.timer);clearTimeout(this.drawerDelay);clearTimeout(this.hideDrawer);if(this.uploadProbe)samples.delete(this.uploadProbe);
    this.exitViewerFullscreen();
    this.endViewer();
    this.unmountBoards();
    for(const card of this.cards.values())this.unloadCard(card);
    this.life.abort(); this.scan?.abort();
    this.preview.disconnect(); this.resize.disconnect(); this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.delay); clearTimeout(this.refreshTimer); clearTimeout(this.noteTimer);
    this.dialog.close();
    this.el.remove();
    if(mounted===this) mounted=null;
  }

  async init(){
    this.space=remembers('space','ref')==='ai'?'ai':'ref';
    // Keep a return trip to the originating article in browser history only.
    const back=history.state?.atelier;
    if(back?.space==='ref'||back?.space==='ai'){
      this.space=back.space;
      this.filter={...initFilter(),...back.filters,near:null};
      this.limit=back.limit||BATCH;
    }
    this.pinned=false;
    this.state.textContent='正在读取画板…';
    await this.refresh(true);
    if(!this.el.isConnected)return;
    if(back?.y)requestAnimationFrame(()=>{if(this.el.isConnected)window.scrollTo(0,back.y)});
    this.timer=setInterval(()=>{
      if(!document.hidden&&this.el.isConnected&&!document.querySelector('dialog[open]')&&!this.importing&&!this.busy.size&&!this.loading&&!this.recycling&&!document.querySelector('.ms-picker')&&!this.el.querySelector('details[open],select:focus,.at-board-filter [aria-expanded=true]')){
        this.refresh(false).catch(()=>{});
      }
    },6000);
  }

  async refresh(force=true){
    const seq=++this.sequence;
    this.loading=true;
    try{
      const data=await wall({op:'list',rev:force?null:this.rev});
      if(seq!==this.sequence||!this.el.isConnected||!data.items)return;
      if(!force&&(this.dialog.open||this.busy.size||this.importing||this.recycling))return;
      this.rev=data.rev;
      this.data=data;
      const prev=this.index;
      this.items=data.items.filter(x=>x.space===this.space).map(x=>{
        const old=prev.get(x.url);
        if(old && (old.modified!==x.modified || old.coverTime!==x.coverTime || old.sidecar!==x.sidecar || old.sidecarModified!==x.sidecarModified)){
          samples.delete(x.url);
          const card=this.cards.get(old);
          if(card){this.preview.unobserve(card);this.unloadCard(card);this.preview.observe(card)}
        }
        x.series=x.split?'':x.series||x.seriesId||'';
        x.platform=x.platform||'馆藏';
        if(old){
          const random=old.random;
          for(const key of Object.keys(old))delete old[key];
          return Object.assign(old,x,{random});
        }
        return x;
      });
      this.index=new Map(this.items.map(x=>[x.url,x]));
      this.picked=this.picked.filter(x=>this.index.has(x.url));
      this.updateAlbums();this.apply(false);
      if(this.count)this.count.title=data.roots[this.space];
      return true;
    }catch(err){
      if(force){this.state.textContent='';this.message(err.message,true)}
    }finally{if(seq===this.sequence)this.loading=false}
  }

  get names(){return this.data.boards[this.space]}
  get ai(){return this.space==='ai'}
  get destination(){
    const last=remembers('last:'+this.space);
    return this.filter.board||(this.filter.scope==='inbox'?inbox:null)||(this.names.includes(last)&&!this.ignored().has(last)?last:this.ai?'我的创作':inbox);
  }
  get key(){return 'layout:'+this.space+':'+(this.data.ids[this.space][this.filter.board]||this.filter.board)}
  saveView(){
    rememberUI(this.key,{layout,size:this.size,stacks:this.stacks});
  }
  getView(){
    const pref=remembers(this.key,{});
    this.size=pref.size||245;
    this.stacks=!!pref.stacks;
    layout=pref.layout||'flow';
    this.$('input[type=range]').value=this.size;
  }
  updateAlbums(){
    const set=(k,placeholder,values)=>{
      const el=this.$('[data-at-field='+k+']');
      const sorted=[...new Set(values.filter(Boolean))].sort(naturalOrder.compare);
      el.replaceChildren(new Option(placeholder,''),...sorted.map(v=>new Option(k==='format'?v.toUpperCase():v,v)));
      if(!sorted.includes(this.filter[k]))this.filter[k]='';
      el.value=this.filter[k];
    };
    if(this.ignored().has(this.filter.board)||!this.names.includes(this.filter.board))this.filter.board='';
    set('format','格式',this.items.map(extension).filter(v=>/^[a-z0-9]{2,5}$/.test(v)));
    set('source','来源',this.items.map(x=>x.platform));
    this.albums=[...new Set(this.items.flatMap(x=>x.albums))];
    set('album','旧专辑',this.albums);
    this.$('[data-at-field=album]').parentElement.hidden=!this.albums.length;
    this.$('[data-value=inbox]').hidden=this.ai;
    this.$('[data-at=scope][data-value=""]').textContent=this.ai?'全部作品':'全部素材';
    this.$('[data-value=boards]').textContent=this.ai?'创作分类':'我的画板';
    this.$('[data-value=recent]').textContent=this.ai?'最近创作':'最近采集';
    this.$('[data-at=new-board]').innerHTML=glyph('plus',15)+(this.ai?'新建分类':'新建画板');
    this.$('[data-at=import]').innerHTML=glyph('folder')+(this.ai?'导入作品':'导入素材');
    this.$('input[type=file]').accept=ACCEPT+',.mp4,.mov,.m4v,.webm';
    this.$('[data-at-field=sort]').options[0].textContent=this.ai?'最近创作':'最近采集';
    this.el.dataset.space=this.space;
    this.getView();
  }
  ignored(){const list=remembers('ignore:'+this.space,[]);return new Set(Array.isArray(list)?list:[])}
  setIgnore(name,off){
    const names=this.ignored();if(!name||name===inbox)return;
    if(off)names.add(name);else names.delete(name);
    rememberUI('ignore:'+this.space,[...names]);
    if(off&&this.filter.board===name){this.filter.board='';this.getView()}
    if(off)this.picked=this.picked.filter(x=>!x.effectiveBoards.length||!x.effectiveBoards.every(n=>names.has(n)));
    this.boardMenu(false);this.apply();this.message(off?'已忽略「'+name+'」，可从画板菜单恢复':'已恢复「'+name+'」');
  }
  ignoreDialog(name){
    const d=document.createElement('dialog');d.className='at-ignored';
    const rows=name?[name]:[...this.ignored()];
    d.innerHTML='<div><strong>'+(name?'画板选项':'已忽略画板')+'</strong><button type="button" aria-label="关闭">'+glyph('x',16)+'</button></div><p>只影响此处浏览和搜索。原文件、喜欢标记与其他画板的收录都会保留。</p>'+rows.map((n,i)=>'<div>'+safe(n)+'<button data-row="'+i+'">'+(name?'忽略画板':'恢复显示')+'</button></div>').join('');
    document.body.append(d);d.onclose=()=>d.remove();d.onclick=e=>{const b=e.target.closest('button');if(!b)return;d.close();d.remove();if(b.dataset.row!=null)this.setIgnore(rows[b.dataset.row],!!name)};d.showModal();
  }
  boardLabel(name){
    return name||(this.ai?'全部分类':'全部画板');
  }
  boardMenu(open,restore=false){
    const button=this.$('[data-at=board-menu]'),list=this.$('#at-board-options');
    button.setAttribute('aria-expanded',String(open));
    list.hidden=!open;
    if(!open){
      if(restore)button.focus({preventScroll:true});
      return;
    }
    const uses=remembers('uses:'+this.space,{});
    const ignored=this.ignored();const names=[...this.names].filter(n=>!ignored.has(n)).sort((a,b)=>(uses[b]||0)-(uses[a]||0)||naturalOrder.compare(a,b));
    list.setAttribute('aria-label',this.ai?'创作分类':'所在画板');
    list.innerHTML=['',...names].map(name=>{
      const selected=name===this.filter.board,label=safe(this.boardLabel(name));
      return `<button type="button" role="option" tabindex="-1" data-at="filter-board" data-value="${safe(name)}" aria-selected="${selected}" title="${label}">
        ${boardIcon(name)}<span>${label}</span>${selected?glyph('tick',15):''}${ignoreEye(name)}</button>`;
    }).join('');
    if(ignored.size)list.insertAdjacentHTML('beforeend','<button type="button" data-at="restore-boards" role="option" tabindex="-1">已忽略画板 · '+ignored.size+'</button>');
    const rect=button.getBoundingClientRect(),below=innerHeight-rect.bottom;
    const above=below<Math.min(320,list.scrollHeight+16)&&rect.top>below;
    list.classList.toggle('at-above',above);
    list.style.maxHeight=Math.min(320,Math.max(80,(above?rect.top:below)-18))+'px';
    list.style.left='0px';
    const pos=list.getBoundingClientRect();
    list.style.left=Math.max(10-pos.left,Math.min(0,innerWidth-12-pos.right))+'px';
    (list.querySelector('[aria-selected=true]')||list.firstElementChild)?.focus();
  }
  boardKeys(e){
    const list=this.$('#at-board-options');
    if(e.key==='Delete'&&!list.hidden&&e.target.dataset.value){e.preventDefault();this.setIgnore(e.target.dataset.value,true);return}
    if(e.key==='Escape'&&!list.hidden){
      e.preventDefault();this.boardMenu(false,true);return;
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();
    if(list.hidden)this.boardMenu(true);
    const options=[...list.children],i=options.indexOf(document.activeElement);
    const index=e.key==='Home'?0:e.key==='End'?options.length-1:i+(e.key==='ArrowDown'?1:-1);
    options[clamp(index,0,options.length-1)].focus();
  }
  unmountBoards(){
    for(const holder of this.el.querySelectorAll('.at-cover .vc-holder'))VideoCards.unmount(holder);
  }
  boardCovers(){
    this.unmountBoards();
    const list=this.$('.at-boards');
    const q=this.filter.q.toLowerCase();
    const all=this.items.filter(x=>!x.hidden).sort((a,b)=>b.taken-a.taken);
    const contents=new Map(this.names.map(n=>[n,[]]));
    for(const x of all)for(const n of x.effectiveBoards)contents.get(n)?.push(x);
    const ignored=this.ignored();
    const names=this.names.filter(n=>{
      if(ignored.has(n))return false;
      const items=contents.get(n);
      if(!this.ai&&!preferences.showEmpty&&!items.length)return false;
      return n.toLowerCase().includes(q)||items.some(x=>[x.title,x.caption,x.recipe].join(' ').toLowerCase().includes(q));
    });
    const movies=[];
    list.innerHTML=names.map(n=>{
      const items=contents.get(n);
      const cover=remembers('cover:'+this.space+':'+n);
      const chosen=items.find(x=>x.url===cover);
      const top=chosen?[chosen]:items.slice(0,4);
      const tiles=top.map(x=>x.kind==='video'
        ?'<span class="at-cover-film" data-film="'+(movies.push(x)-1)+'"></span>'
        :'<img alt="" loading="lazy" src="'+safe(x.url)+'">').join('');
      return `<button class="at-board" data-at="board" data-value="${safe(n)}">
        <span class="at-cover" data-n="${top.length}">${tiles||glyph('folder',32)}</span>
        <strong>${safe(n)}</strong><small>${mediaCount(items)}</small>${ignoreEye(n)}
      </button>`;
    }).join('')||`<p class="at-empty">${q?'没有匹配的画板':this.ai?'还没有创作分类':'还没有可展示的画板，导入素材后就会出现在这里'}</p>`;
    if(ignored.size)list.insertAdjacentHTML('beforeend','<button class="at-show-ignored" data-at="restore-boards">已忽略画板 · '+ignored.size+'　恢复显示</button>');
    for(const tile of list.querySelectorAll('[data-film]'))VideoCards.mount(tile,movies[+tile.dataset.film],null,{board:true});
    if(this.count)this.count.textContent=names.length+(this.ai?' 个分类':' 个画板');
  }

  async chooseBoard(items){
    const chosen=await destination(this.names,this.space,this.destination);
    if(!chosen)return;
    const {name}=chosen;
    await wall({op:'attach',space:this.space,name,items:items.map(({title,kind,url,version,boardIds,articleId,seriesId})=>({title,kind,url,version,boardIds,articleId,seriesId}))});
    useBoard(this.space,name);rememberUI('last:'+this.space,name);
    await this.refresh();
    if(this.dialog.open&&this.current?.length===1)this.open(this.current);
    this.message('已收入「'+name+'」，原文件保留一份');
  }
  async crop(x){
    const {saved}=await VisualBoard.crop(x,async(blob,rect)=>{
      const choice=await destination(this.names,this.space,this.destination);
      if(!choice)throw Error('已取消选择画板');
      const item=await upload(blob,x.title.slice(0,50)+' · 局部.png',this.space,choice.name,true);
      await api({...item,op:'update',parentUrl:x.url,cropRect:JSON.stringify(rect),recipe:x.recipe||x.caption?.slice(0,16000)||''});
      useBoard(this.space,choice.name);
      await this.refresh();
    });
    if(saved)this.message('局部已保存，可从详情回看原图');
  }
  async findByFile(){
    const input=document.createElement('input');
    input.type='file';input.accept=ACCEPT;
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      const url=URL.createObjectURL(file);
      try{
        const img=new Image();img.src=url;await img.decode();
        if(this.uploadProbe)samples.delete(this.uploadProbe);
        this.uploadProbe=url;samples.set(url,sample(img));
        this.filter.near={url,title:file.name};this.apply();
      }catch{this.message('无法解读这张图片')}finally{URL.revokeObjectURL(url)}
    };
    input.click();
  }
  message(text,stay=false,undo=false) {
    const box=this.dialog.open ? this.$('.at-feedback') : this.$('.at-notice');
    if (!box) return;
    clearTimeout(this.noteTimer);
    box.hidden=false; box.textContent=text;
    if(undo){
      const button=document.createElement('button');
      button.type='button';button.dataset.at='restore';
      button.textContent='撤销  Ctrl + Z';
      box.append(button);
    }
    if (!stay) this.noteTimer=setTimeout(()=>box.hidden=true,undo?8000:4200);
  }

  bind() {
    const {signal}=this.life;
    document.addEventListener('keydown',e=>{
      if(e.isComposing||e.defaultPrevented||e.altKey||e.shiftKey||e.target.isContentEditable||
         e.target.closest('input,textarea,select,[role=textbox]')||!this.el.isConnected||
         document.querySelector('dialog[open]:not(.at-dialog)'))return;
      if(e.target!==document.body && !this.el.contains(e.target))return;
      const undo=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z';
      const del=e.key==='Delete'&&!e.ctrlKey&&!e.metaKey;
      if(!undo&&!del)return;
      const card=e.target.closest('.at-card')?.item;
      const items=this.dialog.open?this.current:this.picked.length?this.picked:card?[card]:[];
      if(undo?!this.data?.undo?.[this.space]:!items?.length)return;
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)(undo?this.restore():this.recycle(items)).catch(err=>this.message(err.message));
    },{signal,capture:true});
    this.el.addEventListener('click',e=>{
      if(this.justDismissed && !this.dialog.open && !e.composedPath().includes(this.dialog) &&
         e.timeStamp-this.justDismissed.when<420 &&
         Math.hypot(e.clientX-this.justDismissed.x,e.clientY-this.justDismissed.y)<6 && e.detail){
        this.justDismissed=null;e.preventDefault();return;
      }
      const b=e.target.closest('[data-at]');
      if (!b || b.disabled) return;
      this.action(b).catch(err=>this.message(err.message));
    });
    this.el.addEventListener('input',e=>{
      if(e.target.matches('.at-views input[type=range]')){this.size=+e.target.value;this.saveView();this.position();return}
      if(e.target.dataset.atField!=='q')return;
      this.filter.q=e.target.value;
      clearTimeout(this.delay);
      this.delay=setTimeout(()=>this.apply(),150);
    });
    this.el.addEventListener('change',e=>{
      const k=e.target.dataset.atField;
      if(e.target.type==='color'){
        this.filter.tint=e.target.value;this.filter.color=-1;this.$('.at-tints').open=false;this.apply();
      }else if(e.target.type==='file'){
        this.importFiles(Array.from(e.target.files)); e.target.value='';
      } else if (k && k!=='q') {
        this.filter[k]=e.target.value;
        if(k==='album')this.$('.at-manage').open=false;
        if(k==='kind'&&this.filter.scope==='duplicates')this.filter.scope='';
        if(k==='sort')for(const x of this.items)delete x.random;
        this.apply();
      }
    });
    const boardFilter=this.$('.at-board-filter');
    this.el.addEventListener('keydown',e=>{
      const b=e.target.closest('.at-board');if(!b||e.key!=='Delete')return;
      e.preventDefault();e.stopPropagation();this.setIgnore(b.dataset.value,true);
    });
    this.el.addEventListener('contextmenu',e=>{const b=e.target.closest('[data-at=board],[data-at=filter-board]');if(!b||!b.dataset.value||b.dataset.value===inbox)return;e.preventDefault();this.boardMenu(false);this.ignoreDialog(b.dataset.value)});
    boardFilter.addEventListener('keydown',e=>this.boardKeys(e));
    boardFilter.addEventListener('focusout',e=>{
      if(!boardFilter.contains(e.relatedTarget))this.boardMenu(false);
    });
    document.addEventListener('click',e=>{
      if(!boardFilter.contains(e.target)&&!this.$('#at-board-options').hidden)this.boardMenu(false);
      for(const detail of this.el.querySelectorAll('details[open]:not(.at-recipe-box)'))if(!detail.contains(e.target)||e.target.closest('[data-at]'))detail.open=false;
    },{signal});
    const drag=e=>{
      if (!this.el.isConnected || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault(); e.stopPropagation();
      if(document.querySelector('dialog[open]')){e.dataTransfer.dropEffect='none';return;}
      e.dataTransfer.dropEffect='copy';
      this.$('.at-drop').hidden=e.type==='drop';
      if(e.type==='drop') this.importFiles(Array.from(e.dataTransfer.files));
    };
    for(const type of ['dragover','drop']) window.addEventListener(type,drag,{capture:true,signal});
    window.addEventListener('dragleave',e=>{
      if (!e.relatedTarget) this.$('.at-drop').hidden=true;
    },{signal});
    this.dialog.addEventListener('cancel',e=>{
      e.preventDefault();
      if(this.recycling)return;
      if(!this.viewer?.dismissMenu()&&!this.viewer?.leaveExpanded())this.close();
    });
    // A pointer captured for image zoom also delivers its final click to the stage.
    // Only close if the press AND release were on the same empty surface.
    let blank;
    this.dialog.addEventListener('pointerdown',e=>{
      blank=e.button===0 && (e.target===this.dialog || e.target.matches('.at-stage')) ?
        {target:e.target,x:e.clientX,y:e.clientY}:null;
      if (!this.pinned && e.target.closest('.at-pane') && this.dialog.classList.contains('at-slide'))this.showDrawer(false);
    },true);
    this.dialog.addEventListener('pointercancel',()=>blank=null);
    this.dialog.addEventListener('click',e=>{
      const start=blank;blank=null;
      if(!start||start.target!==e.target||Math.hypot(start.x-e.clientX,start.y-e.clientY)>5)return;
      if(e.target!==this.dialog){
        const r=e.target.getBoundingClientRect();
        if(e.clientX-r.left>=e.target.clientWidth||e.clientY-r.top>=e.target.clientHeight)return;
      }
      if(this.close())this.justDismissed={x:e.clientX,y:e.clientY,when:e.timeStamp};
    });
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if (e.isComposing || e.target.closest('input,textarea,select')) return;
      if(this.viewer?.key(e))return;
      if (['ArrowRight','ArrowLeft'].includes(e.key) && this.current?.length===1) {
        e.preventDefault(); this.step(e.key==='ArrowRight'?1:-1);
      }
    });
    const ctrl=e=>this.dialog.classList.toggle('at-ctrl',!!e.ctrlKey);
    for(const type of ['keydown','keyup'])window.addEventListener(type,ctrl,{capture:true,signal});
    window.addEventListener('blur',ctrl,{signal});
    this.dialog.addEventListener('pointermove',ctrl);
    this.dialog.addEventListener('wheel',e=>this.onWheel(e),{passive:false});
  }

  onWheel(e){
    const stage=e.target.closest('.at-stage');
    if(!stage||!e.deltaY)return;
    const video=!!stage.querySelector('video');
    if(video&&(e.ctrlKey||e.metaKey||e.altKey||this.current.length>1))return;
    const long=stage.classList.contains('at-long'),dual=this.current.length>1;
    const zoom=!!stage.querySelector('img')&&(e.ctrlKey||(!long&&!dual&&preferences.wheel==='zoom'));
    if(!e.ctrlKey&&(dual||e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)))return;
    const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?stage.clientHeight:1);
    const dir=Math.sign(delta),now=e.timeStamp;
    // Keep the burst across pane replacements so momentum cannot advance two images.
    let burst=this.wheelBurst;
    if(!burst||now-burst.time>190||burst.zoom!==zoom||burst.dir!==dir){
      burst=this.wheelBurst={dir,zoom,total:0,turned:false};
    }
    burst.time=now;
    if(!zoom&&long){
      const remaining=dir>0?stage.scrollHeight-stage.clientHeight-stage.scrollTop:stage.scrollTop;
      // Finish scrolling the long image. Only a fresh gesture at the edge may leave it.
      if(remaining>1&&!burst.turned){burst.scrolled=true;return}
    }
    e.preventDefault();
    if(stage.classList.contains('at-press')||burst.turned||burst.scrolled)return;
    burst.total+=Math.abs(delta);
    if(burst.total<(zoom?24:video&&e.deltaMode?1:40))return;
    if(zoom){
      burst.total=0;
      this.zoom(stage,-dir,e);
    }else if(this.found.length>1){
      burst.turned=true;
      this.step(dir,video);
    }
  }

  bindImage(stage,img){
    let press;
    const clear=()=>{
      press=null;
      stage.classList.remove('at-press','at-dragging');
    };
    stage.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||e.pointerType==='touch'||e.target!==img||!img.naturalWidth)return;
      press={id:e.pointerId,x:e.clientX,y:e.clientY,left:stage.scrollLeft,top:stage.scrollTop};
      stage.classList.add('at-press');
      stage.setPointerCapture(e.pointerId);
    };
    stage.onpointermove=e=>{
      if(e.pointerId!==press?.id)return;
      const dx=e.clientX-press.x,dy=e.clientY-press.y;
      if(!press.moved&&Math.hypot(dx,dy)<5)return;
      press.moved=true;
      stage.classList.add('at-dragging');
      stage.scrollLeft=press.left-dx;stage.scrollTop=press.top-dy;
    };
    stage.onpointercancel=stage.onlostpointercapture=e=>{if(e.pointerId===press?.id)clear()};
    stage.onpointerup=e=>{
      if(e.pointerId!==press?.id)return;
      const click=!press.moved&&e.button===0&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<5;
      clear();
      if(click&&document.elementFromPoint(e.clientX,e.clientY)===img)this.zoom(stage,e.ctrlKey?-1:1,e);
    };
  }

  async importFiles(files) {
    if(this.importing||!files.length)return;
    this.importing=true;
    const b=this.$('[data-at=import]'),space=this.space;
    b.disabled=true;
    try{
      const choice=await destination(this.names,space,this.destination);
      if(!choice)return;
      const errors=[];let ok=0,reused=0;
      for (const [i,file] of files.entries()){
        if(!this.el.isConnected)break;
        this.message(`正在导入 ${i+1} / ${files.length}`,true);
        try{const item=await upload(file,file.name,space,choice.name);if(item.duplicate)reused++;else ok++}
        catch(err){errors.push(file.name+' · '+err.message)}
      }
      if(ok||reused){
        useBoard(space,choice.name);rememberUI('last:'+space,choice.name);
        this.filter={...initFilter(),board:choice.name};await this.refresh();
      }
      this.message(`已导入 ${ok} 件`+(reused?'，同一目录已有 '+reused+' 件':'')+(errors.length?`，${errors.length} 件失败 · ${errors[0]}`:''));
    }finally{this.importing=false;b.disabled=false}
  }

  async update(x,fields){
    if(this.busy.has(x.url))throw Error('正在保存，请稍后再试');
    this.busy.add(x.url);
    try{
      const {item}=await api({op:'update',url:x.url,kind:x.kind,articleId:x.articleId,
        title:x.title.slice(0,300),version:x.version,...fields});
      Object.assign(x,item);
      delete x.words;
      this.rev=null;
      this.apply(false);
      if(this.dialog.open)this.syncDetail();
      return item;
    }finally{this.busy.delete(x.url)}
  }

  apply(reset=true){
    if(!this.data)return;
    clearTimeout(this.refreshTimer);this.refreshTimer=null;
    this.scan?.abort();
    if(reset)this.limit=BATCH;
    const f=this.filter;
    if(typeof state!=='undefined' && location.hash==='#media'){
      state.atelier={space:this.space,filters:{...f,near:null},limit:this.limit,y:0};
    }
    const overview=f.scope==='boards';
    this.$('.at-boards').hidden=!overview;
    this.$('.at-tools').hidden=overview;
    this.$('.at-dimensions').hidden=f.pixels!=='custom';
    this.$('.at-dates').hidden=f.time!=='custom';
    this.wall.hidden=overview;
    this.$(':scope > .at-empty').hidden=true;
    this.$('[data-at=more]').hidden=true;
    for(const el of this.el.querySelectorAll('[data-at-field]')){
      const val=f[el.dataset.atField];
      if(el.value!==val)el.value=val;
    }
    const board=this.$('[data-at=board-menu]'),label=this.boardLabel(f.board);
    board.title=label;
    board.setAttribute('aria-label',(this.ai?'创作分类，':'所在画板，')+label);
    board.innerHTML=boardIcon(f.board)+'<span>'+safe(label)+'</span>'+glyph('down',13);
    for(const b of this.el.querySelectorAll('[data-at=scope],[data-at=space],[data-at=color],.at-views button')){
      const {at,value}=b.dataset;
      const on=at==='scope'?value===f.scope:at==='color'?+value===f.color:at==='space'?value===this.space:at==='stacks'?this.stacks:at===layout;
      b.setAttribute('aria-pressed',String(on));
    }
    this.$('.at-tints summary').style.color=f.tint||colors[f.color]?.[1]||'';
    this.$('[data-at=reset]').hidden=!Object.keys(f).some(k=>k==='color'?f.color>=0:k==='scope'?f.scope&&f.scope!=='boards':!!f[k]);
    this.state.textContent='';
    if(overview){VideoCards.stop();this.boardCovers();return}
    if(this.$('.at-boards').childElementCount){this.unmountBoards();this.$('.at-boards').replaceChildren()}
    const words=f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const today=new Date();today.setHours(0,0,0,0);
    const start=f.time==='custom'?(f.from?+new Date(f.from+'T00:00:00'):0):
      f.time?+today-((Number(f.time)||1)-1)*86400000:f.scope==='recent'?+today-6*86400000:0;
    const end=f.time==='custom'&&f.until?+new Date(f.until+'T23:59:59.999'):Infinity;
    const ignored=this.ignored();
    this.pool=this.items.filter(x=>{
      if(!['liked','hidden'].includes(f.scope)&&x.effectiveBoards.length&&x.effectiveBoards.every(n=>ignored.has(n)))return false;
      if(!!x.hidden!==(f.scope==='hidden')||!matchesType(x,f.kind)||(f.format&&f.format!==extension(x))||
        (f.album&&!x.albums.includes(f.album))||(f.scope==='liked'&&!x.liked)||
        (f.scope==='inbox'&&!x.effectiveBoards.includes(inbox))||(f.scope==='duplicates'&&x.kind!=='image')||
        (f.board&&!x.effectiveBoards.includes(f.board))||(f.source&&x.platform!==f.source)||
        (x.taken||0)<start||(x.taken||0)>end)return false;
      if(!words.length)return true;
      if(!x.words){
        const r=byId(x.articleId);
        x.words=[x.title,x.articleId,x.path,x.reason,x.platform,x.author,x.caption,x.model,x.recipe,...(x.clips||[]).map(c=>c.title),...x.albums,...x.effectiveBoards,r?.title,r?.lib,...(r?.labels||[]),...(r?.tags||[])].join(' ').toLowerCase();
      }
      return words.every(word=>x.words.includes(word));
    });
    if(f.sort==='random')this.pool.forEach(x=>{x.random??=Math.random()});
    const seriesDates=new Map();
    const stamp=x=>f.sort==='modified'?x.modified||x.taken||0:x.taken||0;
    for(const x of this.pool)if(x.series)seriesDates.set(x.series,Math.max(stamp(x),seriesDates.get(x.series)||0));
    const date=x=>seriesDates.get(x.series)??stamp(x);
    this.pool.sort((a,b)=>f.sort==='random'?a.random-b.random:
      (date(b)-date(a))*(f.sort==='old'?-1:1)||naturalOrder.compare(a.series||a.title,b.series||b.title)||(a.rank||0)-(b.rank||0));
    this.progress='';this.groups=null;
    if(f.near||f.shape||f.pixels||f.tint||f.color>=0||f.scope==='duplicates'){
      this.scan=new AbortController();
      this.analyze(this.scan.signal).catch(e=>{if(!this.scan.signal.aborted)this.message(e.message)});
    }
    this.paint();
  }

  async analyze(signal) {
    const pool=this.pool, dup=this.filter.scope==='duplicates';
    const work=async (queue,label,fn)=>{
      let next=0,done=0;
      const report=()=>{
        if(signal.aborted) return;
        this.progress=`${label} ${done} / ${queue.length}`;
        if (!this.refreshTimer) this.refreshTimer=setTimeout(()=>{this.refreshTimer=null;this.paint();},180);
      };
      report();
      const run=async()=>{
        while(next<queue.length && !signal.aborted) {
          await fn(queue[next++]); done++; report();
          if(done%12===0) await new Promise(resolve=>setTimeout(resolve,25));
        }
      };
      await Promise.all([run(),run()]);
    };
    if (dup) {
      const groups=new Map();
      this.groups=groups;
      await work(pool,'核对图片',async x=>{
        let hash=x.hash;
        if (!hash) {
          try { hash=await digest(x,signal); } catch { return; }
          if(signal.aborted || !hash) return;
          x.hash=hash;
        }
        if (!groups.has(hash)) groups.set(hash,[]);
        groups.get(hash).push(x);
      });
    }
    if (signal.aborted) return;
    const f=this.filter;
    if(f.shape || f.pixels || f.tint || f.color>=0 || f.near){
      const queue=pool.filter(x=>{
        const s=samples.get(x.url);
        return (!s || ((!s.sig && s.w) && (f.near || f.tint || f.color>=0))) && (!dup || this.groups.get(x.hash)?.length>1);
      });
      await work(queue,'分析画面',x=>this.probe(x,signal));
    }
    if(signal.aborted) return;
    clearTimeout(this.refreshTimer); this.refreshTimer=null;
    const skipped=pool.filter(x=>dup ? !x.hash : !samples.get(x.url)?.w).length;
    this.progress=skipped ? `${skipped} 件无法分析` : '';
    this.paint();
  }

  probe(x,signal) {
    return new Promise(resolve=>{
      const video=x.kind==='video';
      const media=document.createElement(video?'video':'img');
      const finish=()=>{
        clearTimeout(timer); signal.removeEventListener('abort',finish);
        media.onload=media.onloadeddata=media.onerror=null;
        if(!signal.aborted && !samples.get(x.url)?.sig) samples.set(x.url,sample(media));
        media.removeAttribute('src');
        if(video) media.load();
        resolve();
      };
      const timer=setTimeout(finish,10000);
      signal.addEventListener('abort',finish,{once:true});
      media.onerror=finish;
      if(video) { media.preload='auto'; media.muted=true; media.onloadeddata=finish; }
      else { media.decoding='async'; media.onload=finish; }
      media.src=x.url;
    });
  }

  paint() {
    if (!this.el.isConnected) return;
    const f=this.filter;
    let chosen=this.pool;
    if (this.groups) {
      let group=0;
      chosen=[];
      for (const peers of this.groups.values()) {
        if(peers.length<2) continue;
        group++;
        for (const x of peers) { x.group=group; chosen.push(x); }
      }
    }
    if(f.shape||f.pixels||f.tint||f.color>=0)chosen=chosen.filter(x=>{
      const s=samples.get(x.url);
      if(!s?.w)return false;
      const channels=t=>[1,3,5].map(i=>parseInt(t.slice(i,i+2),16));
      if(f.tint&&!s.palette?.some(p=>Math.hypot(...channels(f.tint).map((v,i)=>v-channels(p.hex)[i]))<=82))return false;
      if(f.pixels==='custom'?(s.w<+f.width||s.h<+f.height):Math.max(s.w,s.h)<+f.pixels)return false;
      return (!f.shape||(f.shape==='long'?s.h/s.w>2.2:f.shape===orientation(s)))&&(f.color<0||s.palette?.some(p=>p.i===f.color));
    });
    if(f.near) {
      const ref=samples.get(f.near.url);
      chosen=chosen.map(x=>[x,distance(ref,samples.get(x.url))])
        .filter(([x,n])=>x!==f.near && Number.isFinite(n)).sort((a,b)=>a[1]-b[1]).slice(0,60).map(([x])=>x);
    }
    this.sets=new Map();
    if(!this.groups)for(const x of chosen)if(x.series){
      if(!this.sets.has(x.series))this.sets.set(x.series,[]);
      this.sets.get(x.series).push(x);
    }
    const totals=mediaCount(chosen);
    if(this.stacks&&!this.groups)chosen=chosen.filter(x=>!x.series||this.sets.get(x.series)[0]===x);
    this.found=chosen;
    if(this.count)this.count.textContent=totals;
    this.state.textContent=[
      f.near ? '与「'+f.near.title+'」相似 · 按构图和色彩排序' :
      f.scope==='duplicates' ? '按文件内容分组 · 仅核对 48 MiB 内的图片' :
      f.scope==='hidden' ? '隐藏只影响素材馆，原文件保留' : '',
      this.count ? '' : chosen.length+' 件', this.progress
    ].filter(Boolean).join('　');
    const visible=chosen.slice(0,this.limit);
    const keep=new Set(visible);
    for (const [x,card] of this.cards) if(!keep.has(x)) {
      this.preview.unobserve(card); this.unloadCard(card);
      this.cards.delete(x); card.remove();
    }
    visible.forEach((x,i)=>{
      let card=this.cards.get(x);
      if (!card) {
        card=this.createCard(x);
        this.cards.set(x,card);
        this.preview.observe(card);
      }
      const at=this.wall.children[i];
      if(card!==at) this.wall.insertBefore(card,at || null);
      this.caption(card,x);
    });
    this.position();
    this.pair();
    const more=this.$('[data-at=more]');
    more.hidden=chosen.length<=this.limit;
    more.textContent=`加载更多　${visible.length} / ${chosen.length}`;
    const empty=this.$(':scope > .at-empty');
    empty.hidden=!!visible.length;
    if(!visible.length) empty.innerHTML=this.progress && this.progress.includes('/') ?
      '正在查看画面…' : !this.items.length ? (this.ai?'将自己生成的图片、视频拖入这里。':'将图片或视频拖到这里，开始第一块画板。') :
      f.scope==='duplicates' ? '当前范围没有重复图片' : f.near ? '还没有可比较的画面' : '没有符合条件的素材';
  }

  createCard(x) {
    const card=document.createElement('article');
    card.className='at-card'; card.item=x;
    card.innerHTML=`<button data-at="open" class="at-preview"><span class="at-media"></span>
      <span class="at-stamp" hidden></span></button>
      <div class="at-caption"><button data-at="open"></button><span></span></div>
      <div class="at-float">${recycleButton(x)}${btn('attach','folder','收入画板')}${btn('pick','split','多选 · 对比 / 情绪板')}${btn('like','heart','收藏')}</div>`;
    return card;
  }
  caption(card,x) {
    const s=samples.get(x.url);
    const selected=this.picked.includes(x);
    const title=card.querySelector('.at-caption button');
    title.textContent=x.title;
    title.title=[x.title,x.path && fileName(x.path),dims(s)].filter(Boolean).join(' · ');
    card.querySelector('.at-preview').setAttribute('aria-label','查看 '+x.title);
    const stamp=card.querySelector('.at-stamp');
    const group=this.groups && x.group;
    const size=this.sets?.get(x.series)?.length;
    const long=s?.h/s?.w>2.2;
    card.classList.toggle('at-tall',!!long);
    const badge=group?'第 '+group+' 组':x.kind==='video'?(x.clips?.length?x.clips.length+' 个片段':''):size>1&&this.stacks?size+' 张':long?'长图':x.caption||x.recipe?'图文':'';
    stamp.hidden=!badge;stamp.textContent=badge;
    const info=card.querySelector('.at-caption span');
    info.textContent=dims(s) || (x.kind==='image' ? '图片' : '视频');
    card.classList.toggle('at-picked',selected);
    card.querySelector('[data-at=pick]').setAttribute('aria-pressed',String(selected));
    card.querySelector('[data-at=attach]').title='收入其他'+(this.ai?'分类':'画板');
    this.likeButton(card.querySelector('[data-at=like]'),x);
  }
  likeButton(b,x) {
    b.setAttribute('aria-pressed',String(!!x.liked));
    b.title=x.liked?'取消精品':'加入精品'; b.setAttribute('aria-label',b.title);
  }

  unloadCard(card) {
    const holder=card.querySelector('.at-media'), media=holder.firstElementChild;
    if(card.item.kind==='video'){VideoCards.unmount(holder);return}
    if(!media) return;
    media.onload=media.onerror=media.onloadeddata=media.onloadedmetadata=null;
    media.removeAttribute('src');
    if(media.tagName==='VIDEO') media.load();
    holder.replaceChildren();
    holder.classList.remove('at-loaded');
  }
  loadCard(card) {
    const x=card.item, video=x.kind==='video', holder=card.querySelector('.at-media');
    if(video) {
      VideoCards.mount(holder,x,meta=>{
        if(!holder.isConnected || !meta.width || !meta.height)return;
        const cached=samples.get(x.url);
        samples.set(x.url,{...cached,w:meta.width,h:meta.height});
        this.caption(card,x);this.position();
      });
      return;
    }
    const m=document.createElement('img');
    const ready=()=>{
      if(!card.isConnected) return;
      if(!samples.get(x.url)?.sig) {
        samples.set(x.url,sample(m));
        this.caption(card,x);
        this.position();
      }
      holder.classList.add('at-loaded');
    };
    m.alt='';m.decoding='async';m.onload=ready;
    m.onerror=()=>{holder.textContent='预览不可用';};
    holder.replaceChildren(m); m.src=x.url;
  }

  position() {
    if(this.frame || !this.el.isConnected) return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      const w=this.wall.clientWidth;
      if(!w) return;
      const gap=w<600?8:12;
      const columns=Math.max(w<275?1:2,Math.round((w+gap)/((this.size||245)+gap)));
      const width=(w-(columns-1)*gap)/columns;
      const heights=Array(columns).fill(0);
      const rowHeight=clamp(width*.8,125,245);
      let total=0;
      for (const [i,card] of Array.from(this.wall.children).entries()) {
        const s=samples.get(card.item.url);
        const column=layout!=='flow'?i%columns:heights.indexOf(Math.min(...heights));
        const h=layout==='grid'?width:layout==='rows'?rowHeight:width*clamp(s?.h/s?.w||.98,.36,2.12);
        const x=column*(width+gap), y=heights[column];
        card.style.width=width+'px';
        card.classList.toggle('at-tight',width<184);
        card.style.setProperty('--at-height',h+'px');
        card.style.transform=`translate(${x}px,${y}px)`;
        heights[column]+=h+gap;
        total=Math.max(total,heights[column]);
      }
      const target=Math.ceil(total)+'px';
      if(this.wall.style.height!==target) this.wall.style.height=target;
    });
  }

  pair() {
    const bar=this.$('.at-pair');
    bar.hidden=!this.picked.length;
    if(bar.hidden) return;
    if(this.picked.length>12)this.picked=this.picked.slice(0,12);
    bar.innerHTML=`<span>已选 ${this.picked.length} / 12</span>
      <button data-at="attach-picked">收入画板</button>
      <button data-at="mood" ${this.picked.some(x=>x.kind==='image')?'':'disabled'}>情绪板</button>
      <button data-at="compare" ${this.picked.length===2?'':'disabled'}>${glyph('split')}并排查看</button>
      ${standalone?'':'<button data-at="project-selected">选入项目</button>'}
      ${this.picked.every(removable)?'<button data-at="recycle-picked">'+glyph('recycle')+'删除</button>':''}
      ${btn('unpick','x','取消选择')}`;
  }
  pick(x) {
    if(this.dialog.open && !this.canLeave()) return;
    if(this.picked.includes(x)) this.picked=this.picked.filter(y=>y!==x);
    else if(this.picked.length===12) return this.message('一次最多选择 12 件素材');
    else this.picked.push(x);
    if(this.cards.has(x)) this.caption(this.cards.get(x),x);
    this.pair();
    if(this.dialog.open && this.picked.length===2) {
      this.open(this.picked);
    } else if(this.dialog.open) this.close(true);
  }

  async recycle(items){
    if(this.recycling||!items.length)return;
    if(!items.every(removable))return this.message('引用的文章配图受保护，可在详情中隐藏');
    if(items.some(x=>this.busy.has(x.url))||this.importing)return this.message('请等素材保存完成');
    const space=this.space;
    const entries=items.map(({url,path,modified,size,version,title})=>({url,path,modified,size,version,title}));
    const viewing=this.dialog.open, current=this.current?.[0];
    const position=this.found.indexOf(current);
    const following=viewing&&items.length===1&&position>=0?
      [...this.found.slice(position+1),...this.found.slice(0,position)]
        .find(item=>item.kind===current.kind):null;
    const dirty=viewing&&(this.formData()!==this.initial||this.viewer?.dirty());
    this.recycling=true;
    VideoCards.stop();
    const resume=this.viewer?.suspend();
    let moved=false;
    try{
      if(!await confirmRecycle(entries,this.ai,dirty)||!this.el.isConnected)return;
      this.message('正在移到回收站…',true);
      const result=await wall({op:'recycle',space,items:entries});
      moved=true;
      if(!this.el.isConnected)return;
      this.data.undo={...this.data.undo,[space]:result.token};
      this.rev=null;
      const updated=await this.refresh();
      if(!this.el.isConnected)return;
      if(viewing){
        if(updated&&following&&this.found.includes(following))this.open([following]);
        else this.close(true);
      }
      const text=(result.count===1?'已移到回收站':'已将 '+result.count+' 件素材移到回收站')+
        (result.problem?'。其余未移动，'+result.problem:'')+(updated?'':'。请刷新画板');
      this.message(text,false,true);
    }finally{
      this.recycling=false;
      if(!moved)resume?.();
    }
  }
  async restore(){
    const space=this.space,token=this.data?.undo?.[space];
    if(!token||this.recycling||this.importing||this.busy.size)return;
    this.recycling=true;
    try{
      const result=await wall({op:'restore',space,token});
      if(!this.el.isConnected)return;
      this.data.undo[space]=result.token;
      this.rev=null;
      const updated=await this.refresh();
      if(!this.el.isConnected)return;
      const counter=this.$('.at-position'),i=this.found.indexOf(this.current?.[0]);
      if(counter&&i>=0)counter.textContent=(i+1)+' / '+this.found.length;
      const text=result.count?'已将 '+result.count+' 件素材还原到原位置':'';
      this.message([text,result.problem,updated?'':'请刷新画板'].filter(Boolean).join('。'));
    }finally{this.recycling=false}
  }

  async action(b) {
    if(this.recycling)return;
    const {at,value}=b.dataset;
    const x=b.closest('.at-card')?.item || this.current?.[Number(b.closest('[data-which]')?.dataset.which || 0)];
    switch(at) {
      case 'recycle':await this.recycle([x]);break;
      case 'recycle-picked':await this.recycle(this.picked);break;
      case 'restore':await this.restore();break;
      case 'space':
        if(value===this.space||this.importing)break;
        this.$('.at-notice').hidden=true;
        this.space=value;rememberUI('space',value);this.filter=initFilter();this.picked=[];await this.refresh();break;
      case 'new-board':{
        const choice=await destination(this.names,this.space,'',true);
        if(choice){this.filter={...initFilter(),board:choice.name};await this.refresh()}
        break;
      }
      case 'ignore-board':this.setIgnore(value,true);break;
      case 'restore-boards':this.boardMenu(false);this.ignoreDialog();break;
      case 'board-menu':this.boardMenu(this.$('#at-board-options').hidden);break;
      case 'filter-board':
        this.boardMenu(false,true);
        if(this.filter.scope==='inbox')this.filter.scope='';
        this.filter.board=value;
        useBoard(this.space,value);this.getView();this.apply();break;
      case 'board':
        useBoard(this.space,value);
        this.filter={...initFilter(),board:value};this.getView();this.apply();break;
      case 'sync':
        if(await this.refresh())this.message('已重新读取本地目录');break;
      case 'reference':this.findByFile();break;
      case 'attach':if(!this.dialog.open||this.canLeave())await this.chooseBoard([x]);break;
      case 'attach-picked':
        await this.chooseBoard(this.picked);this.picked=[];this.paint();break;
      case 'set-cover':{
        const n=this.filter.board||x.effectiveBoards[0];
        if(n){rememberUI('cover:'+this.space+':'+n,x.url);this.message('已设为「'+n+'」封面')}
        break;
      }
      case 'mood':await mood(this.picked);break;
      case 'stacks':
        this.stacks=!this.stacks;this.saveView();this.apply();break;
      case 'crop':await this.crop(x);break;
      case 'series':
        if(this.canLeave()&&this.index.has(value))this.open([this.index.get(value)],x?.parentUrl===value?x.frameTime:null);
        break;
      case 'separate':
        if(!this.canLeave())return;
        await this.update(x,{split:!x.split});await this.refresh();this.open([x]);break;
      case 'reveal':await wall({op:'reveal',url:x.url});break;
      case 'copy-image':
        await copyImage(x.url);this.message('已复制原图，可粘贴到 AI 对话框');break;
      case 'copy':
        await navigator.clipboard.writeText(value==='caption'?x.caption:value==='recipe'?this.$('.at-recipe').value:value);
        this.message('已复制');break;
      case 'copy-ai':{
        if(x.kind==='video')return this.viewer?.copyPrompt('reverse');
        const text=[this.$('.at-recipe')?.value||x.caption,x.model?'模型：'+x.model:'',x.reason?'画面要求：'+x.reason:''].filter(Boolean).join('\n');
        await navigator.clipboard.writeText('请参考我附上的图片，保留我指定的视觉特征，重新创作一张图。'+(text?'\n'+text:'\n优先参考构图、色彩和光感。')+'\n新主题：');
        this.message('已复制创作说明，请另附参考图');break;
      }
      case 'pin':
        this.pinned=!this.pinned;
        this.dialog.classList.toggle('at-pinned',this.pinned);
        b.setAttribute('aria-pressed',this.pinned);b.textContent=this.pinned?'取消固定':'固定面板';
        if(!this.pinned&&!matchMedia('(hover:hover)').matches)this.showDrawer(false);
        break;
      case 'drawer':clearTimeout(this.drawerDelay);this.showDrawer(true);this.$('[data-at=pin]').focus({preventScroll:true});break;
      case 'together':
        this.follow=!this.follow;b.setAttribute('aria-pressed',this.follow);break;
      case 'original':this.zoom(b.closest('.at-pane').querySelector('.at-stage'),'native');break;
      case 'scope':
        this.filter={...initFilter(),scope:this.filter.scope===value?'':value};
        if(this.filter.scope==='duplicates')this.filter.kind='image';
        this.getView();this.apply();break;
      case 'color':
        this.filter.tint='';this.filter.color=this.filter.color===+value?-1:+value;this.apply();break;
      case 'reset':this.filter=initFilter();this.getView();this.apply();break;
      case 'flow': case 'rows': case 'grid':
        layout=at;this.saveView();this.apply(false);this.position();break;
      case 'more': this.limit+=BATCH; this.paint(); break;
      case 'import': this.$('[type=file]').click(); break;
      case 'like': await this.update(x,{liked:!x.liked}); break;
      case 'pick': this.pick(x); break;
      case 'unpick': this.picked=[]; this.paint(); break;
      case 'compare': this.open(this.picked); break;
      case 'open': this.open([x]); break;
      case 'close': this.close(); break;
      case 'prev': case 'next': this.step(at==='next'?1:-1); break;
      case 'in': case 'out': case 'fit':
        this.zoom(b.closest('.at-pane').querySelector('.at-stage'),{in:1,out:-1,fit:0}[at]); break;
      case 'hex':
        try { await navigator.clipboard.writeText(value); this.message('已复制 '+value); }
        catch { this.message(value); }
        break;
      case 'save': await this.saveDetails(x); break;
      case 'hidden':
        if(!this.canLeave()) break;
        if(await this.update(x,{hidden:!x.hidden})) {
          this.picked=this.picked.filter(y=>y!==x);
          this.close(true); this.pair();
          this.message(x.hidden?'已隐藏，可在「已隐藏」中恢复':'已恢复');
        }
        break;
      case 'near':
        if(!samples.get(x.url)?.sig) return this.message('暂无可分析的画面');
        if(!this.close()) break;
        this.filter={...initFilter(),near:x};this.getView();
        this.picked=[x]; this.apply();
        this.el.scrollIntoView({block:'start'});
        break;
      case 'project':
        if(!window.Projects?.add) return this.message('项目功能暂不可用');
        if(this.close()) await window.Projects.add({kind:x.kind,title:x.title,text:x.recipe||x.caption||x.reason||'',url:x.url,
          ...(x.articleId ? {articleId:x.articleId}:{}),...(x.path ? {path:x.path}:{})});
        break;
      case 'project-selected': {
        const chosen=this.picked.slice(0,12);
        if(!chosen.length||!window.Projects?.add)return this.message('项目功能暂不可用');
        await window.Projects.add(chosen.map(item=>({kind:item.kind,title:item.title,text:item.recipe||item.caption||item.reason||'',
          url:item.url,...(item.articleId?{articleId:item.articleId}:{}),...(item.path?{path:item.path}:{})})));
        break;
      }
      case 'article': {
        const r=byId(x.articleId);
        if(!r) return this.message('原文暂时不可用');
        if(!this.close()) break;
        if(typeof state!=='undefined' && state.atelier){
          state.atelier.y=scrollY;
          state.atelier.limit=this.limit;
        }
        if(typeof openRead==='function') openRead(r.id,[r],{mode:r.fullFile?'full':r.raw?'raw':'text'});
        else location.hash='read/'+r.id;
        break;
      }
    }
  }

  endViewer(){
    this.viewer?.dispose();
    this.viewer=null;
    for(const v of this.dialog.querySelectorAll('video')){
      v.onloadeddata=v.onerror=null;v.pause();v.removeAttribute('src');v.load();
    }
  }
  async saveFrame(x,blob,seconds){
    const space=x.space,chosen=await destination(this.names,space,this.filter.board||x.effectiveBoards[0]||this.destination);
    if(!chosen)return;
    const title=x.title.slice(0,45)+' · '+VideoViewer.clock(seconds,true).replaceAll(':','-');
    const item=await upload(blob,title+'.png',space,chosen.name,true);
    await api({...item,op:'update',parentUrl:x.url,frameTime:seconds});
    useBoard(space,chosen.name);rememberUI('last:'+space,chosen.name);
    await this.refresh();
    this.message('已保存到「'+chosen.name+'」，可从图片详情回到视频');
  }
  open(items,at=null) {
    VideoCards.stop();
    this.endViewer();
    if(!this.dialog.open){this.wheelBurst=null;this.playback={}}
    clearTimeout(this.hideDrawer);clearTimeout(this.drawerDelay);
    const single=items.length===1,x=items[0];
    this.current=[...items];
    const position=this.found.indexOf(x);
    this.dialog.classList.toggle('at-dual',!single);
    this.dialog.classList.toggle('at-pinned',single&&this.pinned);
    const ignoredBoards=this.ignored();
    const peers=x.series?this.items.filter(y=>!y.hidden&&y.series===x.series&&(this.filter.scope==='liked'||!y.effectiveBoards.length||!y.effectiveBoards.every(n=>ignoredBoards.has(n)))).sort((a,b)=>a.rank-b.rank):[];
    if(!single||x.kind!=='video')this.exitViewerFullscreen();
    // Keep the same fullscreen element while changing the video inside it.
    if(!this.dialog.firstElementChild)this.dialog.innerHTML='<div class="at-shell"></div>';
    this.dialog.firstElementChild.innerHTML=`
      <div class="at-top">
        ${single?`${btn('prev','prev','上一件')}<span class="at-position">${position<0?'同组素材':(position+1)+' / '+this.found.length}</span>${btn('next','next','下一件')}
        <strong>${safe(x.title)}</strong>${btn('like','heart','精品')}
        ${x.kind==='image'?`<button data-at="crop">${glyph('crop')}局部收藏</button><button data-at="copy-image">${glyph('copy')}复制图片</button>`:''}
        ${x.kind==='video'?VideoViewer.toolbar(x):''}${btn('pick','split','选择并排对比')}${standalone?'':'<button data-at="project">选入项目</button>'}${recycleButton(x)}`:
        `<span>并排查看</span><button data-at="together" aria-pressed="${!!this.follow}">同步滚动</button>`}
        ${btn('close','x','关闭','autofocus')}
      </div>
      <div class="at-body">
        ${items.map((item,i)=>this.pane(item,i,single)).join('')}
        ${single?this.editor(x):''}
      </div>
      ${single&&peers.length>1?`<div class="at-strip">${peers.map((y,i)=>`<button data-at="series" data-value="${safe(y.url)}" aria-pressed="${y===x}" title="同组第 ${i+1} 张"><img alt="第 ${i+1} 张" loading="lazy" src="${safe(y.url)}"></button>`).join('')}</div>`:''}
      <div class="at-feedback" role="status" hidden></div>`;
    const panes=this.dialog.querySelectorAll('.at-pane');
    for(const [i,pane] of panes.entries()){
      const item=items[i],m=pane.querySelector('img,video'),stage=m.parentElement;
      const ready=()=>{
        if(!pane.isConnected)return;
        const s=sample(m);if(s.w)samples.set(item.url,s);
        if(s.w&&s.h)m.style.setProperty('--aspect',s.w/s.h);
        if(item.kind==='video'&&single)return;
        stage.classList.toggle('at-long',item.kind==='image'&&s.h/s.w>2.2);
        if(s.h/s.w>2.2)stage.style.setProperty('--long-width',Math.round(Math.max(s.w,Math.min(s.w*2,820)))+'px');
        pane.querySelector('.at-dims').textContent=dims(s);
        pane.querySelector('.at-palette').innerHTML=(s.palette||[]).map(({hex})=>
          `<button data-at="hex" data-value="${hex}" style="--chip:${hex}" title="复制 ${hex}" aria-label="复制 ${hex}"></button>`).join('');
      };
      if(item.kind==='image'){
        m.onload=ready;
        this.bindImage(stage,m);
      }else{
        m.onloadeddata=ready;
        if(single)this.viewer=VideoViewer.mount({
          pane,dialog:this.dialog,video:m,x:item,root:this.data.roots[item.space],at,playback:this.playback,
          notify:message=>this.message(message),
          saveFrame:(blob,t)=>this.saveFrame(item,blob,t),mood,
          update:async fields=>{
            await this.update(item,fields);
            const card=this.cards.get(item);
            if(card&&Object.hasOwn(fields,'coverTime')){
              this.unloadCard(card);this.loadCard(card);
            }
          }
        });
      }
      if(!single)stage.onscroll=()=>{
        if(!this.follow||this.scrollLock)return;
        const target=panes[1-i].querySelector('.at-stage');
        this.scrollLock=true;
        target.scrollTop=stage.scrollTop/Math.max(1,stage.scrollHeight-stage.clientHeight)*(target.scrollHeight-target.clientHeight);
        requestAnimationFrame(()=>this.scrollLock=false);
      };
      if(!single||item.kind==='image')m.onerror=()=>{if(pane.isConnected)stage.textContent='原文件缺失或格式不受支持'};
      m.src=item.kind==='video'?VideoCards.playURL(item):item.url;
    }
    this.syncDetail();
    this.initial=this.formData();
    if(single){
      const drawer=this.$('.at-editor'),ear=this.$('.at-ear');
      this.showDrawer(this.pinned);
      const show=e=>{
        clearTimeout(this.hideDrawer);clearTimeout(this.drawerDelay);
        if(e.pointerType==='mouse')this.drawerDelay=setTimeout(()=>this.showDrawer(true),e.target===ear?110:0);
      };
      const hide=()=>{
        clearTimeout(this.drawerDelay);clearTimeout(this.hideDrawer);
        this.hideDrawer=setTimeout(()=>{
          if(!this.pinned&&!drawer.matches(':hover')&&!ear.matches(':hover')&&!drawer.querySelector('input:focus,textarea:focus,:focus-visible'))this.showDrawer(false);
        },700);
      };
      drawer.onpointerenter=ear.onpointerenter=show;
      drawer.onpointerleave=ear.onpointerleave=hide;
      drawer.onfocusout=hide;
    }
    if(!this.dialog.open)this.dialog.showModal();
    else this.$('[data-at=close]').focus({preventScroll:true});
    const selected=this.$('.at-strip [aria-pressed=true]');
    if(selected)selected.parentElement.scrollLeft=selected.offsetLeft-selected.parentElement.clientWidth/2;
  }
  pane(x,i,single) {
    const video=x.kind==='video';
    return `<div class="at-pane" data-which="${i}">
      <div class="at-stage" data-zoom="1" tabindex="0">
        ${video?'<video controls playsinline preload="metadata"></video>':`<img alt="${safe(x.title)}" draggable="false">`}
      </div>
      <div class="at-spec">
        <span class="at-dims">${dims(samples.get(x.url))}</span><div class="at-palette"></div>
        ${video?'':`<div class="at-zoom">${btn('out','minus','缩小')}<button data-at="fit" title="适应窗口">适应</button><button data-at="original" title="原始尺寸">1:1</button>${btn('in','plus','放大')}</div>`}
      </div>
      ${single?'':`<div class="at-line"><strong>${safe(x.title)}</strong>${btn('like','heart','收藏')}${!standalone&&x.articleId?btn('article','arrow','查看原文'):''}
        ${standalone?'':'<button data-at="project">选入项目</button>'}</div>`}
    </div>`;
  }
  showDrawer(open){
    clearTimeout(this.hideDrawer);
    this.dialog.classList.toggle('at-slide',open);
    const drawer=this.$('.at-editor');
    if(drawer)drawer.inert=!open&&!this.pinned;
    this.$('[data-at=drawer]')?.setAttribute('aria-expanded',open||this.pinned);
  }
  editor(x){
    const text=x.caption||'',codes=parameters([text,x.recipe].join('\n'));
    const hasSource=x.sourceUrl||x.author||(!standalone&&x.articleId);
    const aliases=this.names.filter(n=>n!==x.board&&n!==inbox);
    return `<button data-at="drawer" class="at-ear" aria-expanded="false">${text?'文案':this.ai?'参数':'详情'} ${glyph('prev',12)}</button>
      <aside class="at-editor">
      <div class="at-line"><strong>${safe(x.platform)}${x.author?' · '+safe(x.author):''}</strong>
        <button data-at="pin" aria-pressed="${this.pinned}">${this.pinned?'取消固定':'固定面板'}</button>
      </div>
      <input class="at-name" aria-label="素材标题" maxlength="300" value="${safe(x.title)}">
      ${codes.length?`<div class="at-codes">${codes.map(t=>`<button title="复制参数" data-at="copy" data-value="${safe(t)}">${safe(t)} ${glyph('copy',13)}</button>`).join('')}</div>`:''}
      ${text?`<div class="at-line"><strong>随图文案</strong><button data-at="copy" data-value="caption">复制全文</button></div><div class="at-writing">${safe(text)}</div>`:''}
      ${hasSource?`<div class="at-line">
        ${!standalone&&x.articleId?`<button class="at-source" data-at="article">查看原文 ${glyph('arrow',14)}</button>`:''}
        ${x.sourceUrl?`<a href="${safe(x.sourceUrl)}" target="_blank" rel="noreferrer">访问来源 ↗</a>`:''}</div>`:''}
      <div class="at-line at-detail-tools">
        <button data-at="attach">收入${this.ai?'分类':'画板'}</button>
        ${x.kind==='image'?'<button data-at="near">找相似</button>':''}
        <button data-at="set-cover">设为画板封面</button>
        ${x.series||x.split?`<button data-at="separate">${x.split?'恢复套图':'拆出此图'}</button>`:''}
        ${x.path||imported(x)||x.url.startsWith('/asset?')?'<button data-at="reveal">文件位置</button>':''}
        ${this.index.has(x.parentUrl)?`<button data-at="series" data-value="${safe(x.parentUrl)}">${x.frameTime!=null?'回到视频 · '+VideoViewer.clock(x.frameTime):'查看裁剪原图'}</button>`:''}
      </div>
      <details class="at-recipe-box" ${this.ai||x.recipe?'open':''}><summary>创作参数与提示词</summary>
        <input class="at-model" aria-label="生成模型" placeholder="模型 / 版本" maxlength="160" value="${safe(x.model)}">
        <textarea class="at-recipe" aria-label="提示词" maxlength="16000" placeholder="输入生成提示词、参数或工作流…">${safe(x.recipe)}</textarea>
        <div class="at-line"><button data-at="copy" data-value="recipe">复制提示词</button>
        <button data-at="copy-ai">复制给 AI 的说明</button></div>
      </details>
      <label class="at-reason">${this.ai?'创作记录':'喜欢原因'}
        <textarea rows="2" maxlength="1000" placeholder="记下值得复用的细节…">${safe(x.reason)}</textarea>
      </label>
      ${aliases.length?`<div class="at-album-title">同时展示在</div><div class="at-albums">${aliases.map(n=>{
        const id=this.data.ids[this.space][n];
        return `<label><input type="checkbox" value="${safe(id)}" ${x.boardIds?.includes(id)?'checked':''}><span>${safe(n)}</span></label>`
      }).join('')}</div>`:''}
      <div class="at-bottom"><button data-at="hidden">${x.hidden?'恢复显示':'隐藏素材'}</button><button data-at="save">保存</button></div>
    </aside>`;
  }
  syncDetail(){
    for(const b of this.dialog.querySelectorAll('[data-at=like]'))this.likeButton(b,this.current[+(b.closest('[data-which]')?.dataset.which||0)]);
    const pick=this.dialog.querySelector('[data-at=pick]');
    if(pick)pick.setAttribute('aria-pressed',String(this.picked.includes(this.current[0])));
  }
  formData(){
    if(!this.$('.at-editor'))return '';
    return JSON.stringify({title:this.$('.at-name').value.trim(),reason:this.$('.at-reason textarea').value.trim(),
      model:this.$('.at-model').value.trim(),recipe:this.$('.at-recipe').value.trim(),
      boardIds:[...this.dialog.querySelectorAll('.at-albums input:checked')].map(el=>el.value)});
  }
  async saveDetails(x){
    const form=this.formData(),fields=JSON.parse(form);
    if(!fields.title)return this.message('请填写素材标题');
    await this.update(x,{...fields,filed:!!fields.boardIds.length});
    this.initial=form;
    this.message('已保存');
    await this.refresh();
  }
  canLeave() { return (this.formData()===this.initial && !this.viewer?.dirty()) || confirm('要放弃尚未保存的修改吗？'); }
  exitViewerFullscreen(){
    this.dialog.classList.remove('vm-expanded');
    if(document.fullscreenElement && this.dialog.contains(document.fullscreenElement))document.exitFullscreen().catch(()=>{});
  }
  close(force=false) {
    if(!force && this.recycling)return false;
    if(!force && !this.canLeave()) return false;
    this.exitViewerFullscreen();
    this.endViewer();
    clearTimeout(this.drawerDelay);clearTimeout(this.hideDrawer);this.dialog.close(); this.dialog.replaceChildren(); this.current=null; return true;
  }
  step(n,videosOnly=false) {
    if(this.recycling)return;
    const list=videosOnly?this.found.filter(x=>x.kind==='video'):this.found;
    const i=list.indexOf(this.current[0]);
    if(!list.length||list.length===1&&i===0)return;
    if(!this.canLeave())return;
    this.open([list[i<0?(n>0?0:list.length-1):(i+n+list.length)%list.length]]);
  }
  zoom(stage,step,point) {
    const media=stage.querySelector('img');
    if(!media?.naturalWidth)return;
    const before=media.getBoundingClientRect(),box=stage.getBoundingClientRect();
    const inside=point&&point.clientX>=before.left&&point.clientX<before.right&&point.clientY>=before.top&&point.clientY<before.bottom;
    const x=inside?point.clientX:box.left+stage.clientWidth/2;
    const y=inside?point.clientY:box.top+stage.clientHeight/2;
    const u=(x-before.left)/before.width,v=(y-before.top)/before.height;
    const native=step==='native';
    // Measure the fitted box without zoom scrollbars, also after resizing or pinning.
    media.style.width=media.style.marginLeft=media.style.marginTop='';
    const fit=media.getBoundingClientRect().width;
    let z=1;
    if(native)z=media.naturalWidth/fit;
    else if(step){
      const old=stage.dataset.zoom==='native'?before.width/fit:Number(stage.dataset.zoom);
      const increment=old<.5||(old===.5&&step<0) ? .25 : .5;
      z=clamp(old+step*increment,Math.min(.25,old),Math.max(6,old));
    }
    stage.dataset.zoom=native?'native':String(z);
    if(native||z!==1)media.style.width=(native?media.naturalWidth:fit*z)+'px';
    const after=media.getBoundingClientRect();
    const left=x-box.left-u*after.width,top=y-box.top-v*after.height;
    // When one axis still fits, move within its unused space instead of scrolling.
    if(step&&z!==1){
      if(after.width<stage.clientWidth)media.style.marginLeft=clamp(left,0,stage.clientWidth-after.width)+'px';
      if(after.height<stage.clientHeight)media.style.marginTop=clamp(top,0,stage.clientHeight-after.height)+'px';
    }
    stage.scrollLeft=step?Math.max(0,-left):0;
    stage.scrollTop=step?Math.max(0,-top):0;
    stage.parentNode.querySelector('[data-at=fit]').textContent=native||z===1?'适应':Math.round(z*100)+'%';
  }
}

function render() {
  mounted?.dispose();
  const host=document.getElementById('app');
  if (!host) return;
  const revision=window.OTT_DATA?.rev;
  if (previousRevision!==revision) samples.clear();
  previousRevision=revision;
  const intro=host.querySelector('.intro');
  if(intro)intro.remove();
  mounted=new Gallery(host);
  mounted.$('.at-spaces').append(mounted.count);
  return mounted.init();
}

window.Atelier={render,collect,pictures,mood,preferences,togglePreference};
})();
