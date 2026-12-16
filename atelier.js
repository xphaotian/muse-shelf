/* Native gallery for #media. The catalogue is read-only; saved fields are an overlay. */
(() => {
'use strict';
const LIMIT = 17 * 1024 * 1024, BATCH = 48;
const IMAGE = /\.(?:jpe?g|gif|png|webp|avif|bmp|svg)$/i;
const VIDEO = /\.(?:mp4|mov|m4v|webm|ogv)$/i;
const ACCEPT = '.png,.jpg,.jpeg,.webp,.avif,.gif,.bmp';
const colors = [
  ['红','#bd5850'], ['橙','#d98b4e'], ['黄','#e3c06d'], ['绿','#66956d'],
  ['青','#53a3a3'], ['蓝','#6485ba'], ['紫','#9670ae'], ['粉','#d592b1'],
  ['白','#f8f6ed'], ['灰','#979e9c'], ['黑','#222628']
];
const icons = {
  flow:'M3 3h7v11H3zM3 18h7v3H3zM14 3h7v5h-7zM14 12h7v9h-7z',
  rows:'M3 3h11v7H3zM18 3h3v7h-3zM3 14h5v7H3zM12 14h9v7h-9z',
  plus:'M12 5v14M5 12h14', minus:'M5 12h14', x:'M6 6l12 12M18 6 6 18',
  heart:'M12 21 3.8 13C-2 6 7 0 12 6c5-6 14 0 8.2 7Z',
  search:'M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  split:'M3 4h7v16H3zM14 4h7v16h-7z', arrow:'M5 19 19 5M5 5h14v14',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3z',
  prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', tick:'M4 12l5 5L20 6',
  similar:'M13 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0M23 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
  down:'M6 9l6 6 6-6', play:'M7 4l12 8-12 8Z'
};
const glyph = (name, size=17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const safe = s => String(s ?? '').replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const asset = f => '/asset?f=' + encodeURIComponent(f);
const byId = id => typeof records !== 'undefined' ? records.get(id) : window.OTT_DATA?.entries?.find(r=>r.id===id);
const articles = () => typeof active === 'function' ? active() : (window.OTT_DATA?.entries || []).filter(r=>!r.archived);
const fileName = f => f.split(/[/\\]/).pop();
const imported = item => item.url.startsWith('/atelier/');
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

function sourceItems(saved) {
  const map = new Map();
  for (const r of articles()) {
    for (const path of r.assetFiles || [...(r.images || []), ...(r.videos || [])]) {
      const kind = IMAGE.test(path) ? 'image' : VIDEO.test(path) ? 'video' : '';
      if (!kind) continue;
      const url = asset(path);
      if (map.has(url)) continue;
      map.set(url,{url,kind,path,articleId:r.id,title:r.title || fileName(path),albums:[],reason:'',version:0});
    }
  }
  for (const s of saved) {
    const cur = map.get(s.url);
    map.set(s.url,{...cur,...s,articleId:s.articleId || cur?.articleId});
  }
  return [...map.values()].sort((a,b)=>(b.updated||0)-(a.updated||0));
}

async function pictures() {
  let saved;
  try { saved=(await api({op:'list'})).items; } catch { saved=[]; }
  return sourceItems(saved).filter(x=>!x.hidden && x.kind==='image')
    .sort((a,b)=>Number(!!b.liked)-Number(!!a.liked)).map(({title,url})=>({title,url}));
}

function notify(message) {
  if (mounted?.dialog.open) mounted.message(message);
  else if (typeof toast === 'function') toast(message);
  else if (mounted) mounted.message(message);
}

async function upload(blob,title,articleId) {
  if (!blob.size || blob.size>LIMIT) throw Error('单张图片需在 17 MiB 以内');
  if (blob.type && !/^image\/(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(blob.type)) throw Error('不支持这种图片格式');
  const src=URL.createObjectURL(blob);
  const img=new Image();
  try {
    img.src=src;
    await img.decode();
    if (!img.naturalWidth) throw Error();
  } catch { throw Error('无法读取图片'); }
  finally { URL.revokeObjectURL(src); }
  const base64=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(Error('文件读取失败'));
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
  return api({op:'import',base64,title:title.slice(0,300),articleId});
}

// Accept either img.src (absolute) or getAttribute("src") (relative).
// Non-local images are copied only on an explicit action with browser CORS permission.
async function collect(url,articleId) {
  try {
    const u=new URL(url,document.baseURI);
    const r=byId(articleId);
    const title=(r?.title || '文章配图').slice(0,300);
    let res;
    if (u.origin===location.origin && /^https?:$/.test(u.protocol) && !r?.temp) {
      const f=u.searchParams.get('f');
      const target = u.pathname==='/asset' && f ? asset(f) : u.pathname;
      res=await api({op:'collect',url:target,articleId,title,kind:'image'});
    } else {
      if (!/^(blob:|data:|https?:)$/.test(u.protocol)) throw Error('不支持这种图片地址');
      const response=await fetch(u.href,{credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>null);
      if (!response?.ok) throw Error('图片无法读取，请保存后拖入素材馆');
      if (Number(response.headers.get('Content-Length'))>LIMIT) throw Error('单张图片需在 17 MiB 以内');
      res=await upload(await response.blob(),title,articleId);
    }
    mounted?.receive(res.item);
    notify('已收藏到素材馆');
    return res.item;
  } catch (e) { notify(e.message); return null; }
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
const select = (field,title,choices) => `<label class="at-select"><select data-at-field="${field}" aria-label="${title}">${choices.map(([v,t])=>`<option value="${safe(v)}">${safe(t)}</option>`).join('')}</select>${glyph('down',13)}</label>`;
const extension = x => (x.path || x.url).split('.').at(-1).toLowerCase().replace(/^jpeg$/,'jpg');
const initFilter = () => ({q:'',scope:'',kind:'',format:'',shape:'',album:'',color:-1,near:null});
const html = () => `
  <div class="at-head">
    <div class="at-tabs" role="group" aria-label="素材范围">
      <button data-at="scope" data-value="">全部</button>
      <button data-at="scope" data-value="liked">${glyph('heart',15)}已收藏</button>
      <button data-at="scope" data-value="local">已导入</button>
      ${select('album','专辑',[['','所有专辑']])}
    </div>
    <div class="at-actions">
      <label class="at-search">${glyph('search')}<input data-at-field="q" type="search" placeholder="搜索素材、原文或喜欢原因" aria-label="搜索素材" autocomplete="off"></label>
      <button class="at-import" data-at="import" title="可直接拖入 JPG、PNG、WebP、GIF、AVIF、BMP，每张最多 17 MiB">${glyph('plus')}导入图片</button>
      <input type="file" hidden multiple accept="${ACCEPT}" aria-label="选择要导入的图片">
    </div>
  </div>
  <div class="at-tools">
    ${select('kind','素材类型',[['','全部类型'],['image','图片'],['video','视频']])}
    ${select('format','文件格式',[['','所有格式']])}
    ${select('shape','横竖比例',[['','所有比例'],['wide','横版'],['tall','竖版'],['square','方形']])}
    <div class="at-colors" role="group" aria-label="按颜色筛选">
      ${colors.map(([name,hex],i)=>`<button data-at="color" data-value="${i}" style="--chip:${hex}" title="${name}色" aria-label="${name}色"></button>`).join('')}
    </div>
    <div class="at-aux">
      <button data-at="scope" data-value="duplicates" title="按文件内容查找相同图片">重复图片</button>
      <button data-at="scope" data-value="hidden">已隐藏</button>
      <div class="at-views">
        ${btn('flow','flow','瀑布流')}${btn('rows','rows','等高排列')}
      </div>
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
  <div class="at-drop" hidden><strong>松开以收藏图片</strong><span>支持多张图片 · 每张最多 17 MiB</span></div>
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
    this.count=host.querySelector('.intro .count');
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
    this.bind();
  }

  dispose() {
    this.life.abort(); this.scan?.abort();
    this.preview.disconnect(); this.resize.disconnect(); this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.delay); clearTimeout(this.refreshTimer); clearTimeout(this.noteTimer);
    this.dialog.close();
    this.el.remove();
    if(mounted===this) mounted=null;
  }

  async init() {
    this.state.textContent='正在整理素材…';
    let saved=[];
    try { saved=(await api({op:'list'})).items; }
    catch (e) { this.message('未能读取个人收藏，'+e.message,true); }
    if(!this.el.isConnected) return;
    const pending=this.items;
    this.items=sourceItems(saved);
    this.index=new Map(this.items.map(x=>[x.url,x]));
    for (const item of pending) this.merge(item);
    this.updateAlbums();
    this.apply();
  }

  merge(item) {
    let old=this.index.get(item.url);
    if (!old) {
      old={}; this.items.unshift(old); this.index.set(item.url,old);
    } else if(old.version>item.version) return;
    Object.assign(old,item);
    delete old.words;
  }
  receive(item) {
    if (!this.el.isConnected) return;
    this.merge(item); this.updateAlbums(); this.apply(false);
    if (this.current?.includes(this.index.get(item.url))) this.syncDetail();
  }
  updateAlbums() {
    this.albums=[...new Set(this.items.flatMap(x=>x.albums))].sort((a,b)=>a.localeCompare(b,'zh'));
    const el=this.$('[data-at-field=album]');
    el.replaceChildren(new Option('所有专辑',''),...this.albums.map(name=>new Option(name,name)));
    if (!this.albums.includes(this.filter.album)) this.filter.album='';
    el.value=this.filter.album;
    const formats=[...new Set(this.items.map(extension))].filter(k=>/^[a-z0-9]{2,5}$/.test(k)).sort();
    const format=this.$('[data-at-field=format]');
    format.replaceChildren(new Option('所有格式',''),...formats.map(k=>new Option(k.toUpperCase(),k)));
    if (!formats.includes(this.filter.format)) this.filter.format='';
    format.value=this.filter.format;
  }
  message(text,stay=false) {
    const box=this.dialog.open ? this.$('.at-feedback') : this.$('.at-notice');
    if (!box) return;
    clearTimeout(this.noteTimer);
    box.hidden=false; box.textContent=text;
    if (!stay) this.noteTimer=setTimeout(()=>box.hidden=true,4200);
  }

  bind() {
    const {signal}=this.life;
    this.el.addEventListener('click',e=>{
      const b=e.target.closest('[data-at]');
      if (!b || b.disabled) return;
      this.action(b).catch(err=>this.message(err.message));
    });
    this.el.addEventListener('input',e=>{
      if(e.target.dataset.atField!=='q') return;
      this.filter.q=e.target.value;
      clearTimeout(this.delay);
      this.delay=setTimeout(()=>this.apply(),150);
    });
    this.el.addEventListener('change',e=>{
      const k=e.target.dataset.atField;
      if (e.target.type==='file') {
        this.importFiles(Array.from(e.target.files)); e.target.value='';
      } else if (k && k!=='q') {
        this.filter[k]=e.target.value;
        if (k==='kind' && this.filter.scope==='duplicates') this.filter.scope='';
        this.apply();
      }
    });
    const drag=e=>{
      if (!this.el.isConnected || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault(); e.stopPropagation();
      if(this.dialog.open) {e.dataTransfer.dropEffect='none'; return;}
      e.dataTransfer.dropEffect='copy';
      this.$('.at-drop').hidden=e.type==='drop';
      if(e.type==='drop') this.importFiles(Array.from(e.dataTransfer.files));
    };
    for(const type of ['dragover','drop']) window.addEventListener(type,drag,{capture:true,signal});
    window.addEventListener('dragleave',e=>{
      if (!e.relatedTarget) this.$('.at-drop').hidden=true;
    },{signal});
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.close();});
    this.dialog.addEventListener('click',e=>{if(e.target===this.dialog)this.close();});
    this.dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if (e.isComposing || e.target.closest('input,textarea,select,video')) return;
      if (['ArrowRight','ArrowLeft'].includes(e.key) && this.current.length===1) {
        e.preventDefault(); this.step(e.key==='ArrowRight'?1:-1);
      }
    });
    this.dialog.addEventListener('wheel',e=>{
      const stage=e.target.closest('.at-stage');
      if (!stage?.querySelector('img') || e.ctrlKey || !e.deltaY) return;
      if (stage.dataset.zoom!=='1' && !e.shiftKey) return;
      e.preventDefault(); this.zoom(stage,e.deltaY>0?-1:1);
    },{passive:false});
  }

  async importFiles(files) {
    if (this.importing) return this.message('正在导入，请稍候');
    if (!files.length) return;
    this.importing=true;
    const button=this.$('[data-at=import]');
    button.disabled=true;
    let ok=0, duplicates=0;
    const errors=[];
    try {
      for (const [i,file] of files.entries()) {
        if (!this.el.isConnected) break;
        this.message(`正在导入 ${i+1} / ${files.length}`,true);
        try {
          const result=await upload(file,file.name);
          this.merge(result.item);
          ok++; if(result.duplicate) duplicates++;
        } catch(e) { errors.push(file.name+' · '+e.message); }
      }
      if(ok) {
        this.filter={...initFilter(),scope:'local'};
        this.updateAlbums(); this.items.sort((a,b)=>(b.updated||0)-(a.updated||0));
        this.apply();
      }
      this.message(`已导入 ${ok-duplicates} 张`+(duplicates ? `，合并 ${duplicates} 张重复图片` : '')+
        (errors.length ? `。${errors.length} 张未导入 · ${errors[0]}` : ''));
    } finally { this.importing=false; button.disabled=false; }
  }

  async update(x,fields) {
    if(this.busy.has(x.url)) return this.message('正在保存，请稍后再试');
    this.busy.add(x.url);
    try {
      const {item}=await api({op:'update',url:x.url,articleId:x.articleId,kind:x.kind,
        title:x.title.slice(0,300),version:x.version,...fields});
      this.receive(item);
      return item;
    } finally { this.busy.delete(x.url); }
  }

  apply(reset=true) {
    clearTimeout(this.refreshTimer); this.refreshTimer=null;
    this.scan?.abort();
    if(reset) this.limit=BATCH;
    const f=this.filter;
    for(const el of this.el.querySelectorAll('[data-at-field]')) {
      const val=f[el.dataset.atField];
      if(el.value!==val) el.value=val;
    }
    for(const b of this.el.querySelectorAll('[data-at=scope],[data-at=color],.at-views button')) {
      const {at,value}=b.dataset;
      const on=at==='scope' ? value===f.scope : at==='color' ? +value===f.color : at===layout;
      b.setAttribute('aria-pressed',String(on));
    }
    this.$('[data-at=reset]').hidden=!(f.q || f.scope || f.kind || f.format || f.album || f.shape || f.color>=0 || f.near);
    const words=f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    this.pool=this.items.filter(x=>{
      if (!!x.hidden!==(f.scope==='hidden') || (f.kind && f.kind!==x.kind) || (f.format && f.format!==extension(x)) ||
        (f.album && !x.albums.includes(f.album)) || (f.scope==='liked' && !x.liked) ||
        (f.scope==='local' && !imported(x)) || (f.scope==='duplicates' && x.kind!=='image')) return false;
      if (!words.length) return true;
      if (!x.words) {
        const r=byId(x.articleId);
        x.words=[x.title,x.articleId,x.path,x.reason,...x.albums,r?.title,r?.lib,...(r?.labels||[]),...(r?.tags||[])].join(' ').toLowerCase();
      }
      return words.every(word=>x.words.includes(word));
    });
    this.progress='';
    this.groups=null;
    if(f.near || f.shape || f.color>=0 || f.scope==='duplicates') {
      this.scan=new AbortController();
      this.analyze(this.scan.signal).catch(e=>{if(!this.scan.signal.aborted)this.message(e.message);});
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
    if(f.shape || f.color>=0 || f.near){
      const queue=pool.filter(x=>{
        const s=samples.get(x.url);
        return (!s || ((!s.sig && s.w) && (f.near || f.color>=0))) && (!dup || this.groups.get(x.hash)?.length>1);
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
    if(f.shape || f.color>=0) chosen=chosen.filter(x=>{
      const s=samples.get(x.url);
      return (!f.shape || f.shape===orientation(s)) && (f.color<0 || s?.palette?.some(p=>p.i===f.color));
    });
    if(f.near) {
      const ref=samples.get(f.near.url);
      chosen=chosen.map(x=>[x,distance(ref,samples.get(x.url))])
        .filter(([x,n])=>x!==f.near && Number.isFinite(n)).sort((a,b)=>a[1]-b[1]).slice(0,60).map(([x])=>x);
    }
    this.found=chosen;
    if(this.count) this.count.textContent=chosen.length+' 件';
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
    const empty=this.$('.at-empty');
    empty.hidden=!!visible.length;
    if(!visible.length) empty.innerHTML=this.progress && this.progress.includes('/') ?
      '正在查看画面…' : !this.items.length ? '把图片拖到这里，或在原文中收藏一张。' :
      f.scope==='duplicates' ? '当前范围没有重复图片' : f.near ? '还没有可比较的画面' : '没有符合条件的素材';
  }

  createCard(x) {
    const card=document.createElement('article');
    card.className='at-card'; card.item=x;
    card.innerHTML=`<button data-at="open" class="at-preview"><span class="at-media"></span>
      <span class="at-stamp" hidden></span></button>
      <div class="at-caption"><button data-at="open"></button><span></span></div>
      <div class="at-float">${btn('pick','split','选入并排对比')}${btn('like','heart','收藏')}</div>`;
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
    stamp.hidden=!group && x.kind!=='video';
    stamp.innerHTML=group ? '第 '+group+' 组' : glyph('play',13)+' 视频';
    const info=card.querySelector('.at-caption span');
    info.textContent=dims(s) || (x.kind==='image' ? '图片' : '视频');
    card.classList.toggle('at-picked',selected);
    card.querySelector('[data-at=pick]').setAttribute('aria-pressed',String(selected));
    this.likeButton(card.querySelector('[data-at=like]'),x);
  }
  likeButton(b,x) {
    b.setAttribute('aria-pressed',String(!!x.liked));
    b.title=x.liked?'取消收藏':'收藏'; b.setAttribute('aria-label',b.title);
  }

  unloadCard(card) {
    const holder=card.querySelector('.at-media'), media=holder.firstElementChild;
    if(!media) return;
    media.onload=media.onerror=media.onloadeddata=media.onloadedmetadata=null;
    media.removeAttribute('src');
    if(media.tagName==='VIDEO') media.load();
    holder.replaceChildren();
    holder.classList.remove('at-loaded');
  }
  loadCard(card) {
    const x=card.item, video=x.kind==='video', holder=card.querySelector('.at-media');
    const m=document.createElement(video?'video':'img');
    const ready=()=>{
      if(!card.isConnected) return;
      if(!samples.get(x.url)?.sig) {
        samples.set(x.url,sample(m));
        this.caption(card,x);
        this.position();
      }
      holder.classList.add('at-loaded');
    };
    if(video) {
      m.preload='metadata'; m.muted=true; m.playsInline=true;
      m.onloadedmetadata=()=>{
        if(!samples.get(x.url)?.w) {
          samples.set(x.url,{w:m.videoWidth,h:m.videoHeight});
          this.caption(card,x); this.position();
        }
      };
      m.onloadeddata=ready;
    } else { m.alt=''; m.decoding='async'; m.onload=ready; }
    m.onerror=()=>{holder.textContent='预览不可用';};
    holder.replaceChildren(m); m.src=x.url+(video?'#t=0.1':'');
  }

  position() {
    if(this.frame || !this.el.isConnected) return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      const w=this.wall.clientWidth;
      if(!w) return;
      const gap=w<600?11:20;
      const columns=clamp(Math.floor((w+gap)/235),w<275?1:2,5);
      const width=(w-(columns-1)*gap)/columns;
      const heights=Array(columns).fill(0);
      const rowHeight=clamp(width*.8,125,245);
      let total=0;
      for (const [i,card] of Array.from(this.wall.children).entries()) {
        const s=samples.get(card.item.url);
        const column=layout==='rows' ? i%columns : heights.indexOf(Math.min(...heights));
        const h=layout==='rows' ? rowHeight : width*clamp(s?.h/s?.w || .85,.49,1.85);
        const x=column*(width+gap), y=heights[column];
        card.style.width=width+'px';
        card.style.setProperty('--at-height',h+'px');
        card.style.transform=`translate(${x}px,${y}px)`;
        heights[column]+=h+34+gap;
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
    bar.innerHTML=`<span>已选 ${this.picked.length} / 12 · 超过部分不会加入</span>
      <button data-at="compare" ${this.picked.length===2?'':'disabled'}>${glyph('split')}并排查看</button>
      <button data-at="project-selected">选入项目</button>
      ${btn('unpick','x','取消选择')}`;
  }
  pick(x) {
    if(this.dialog.open && !this.canLeave()) return;
    if(this.picked.includes(x)) this.picked=this.picked.filter(y=>y!==x);
    else if(this.picked.length===12) return this.message('一次最多将 12 件素材加入项目');
    else this.picked.push(x);
    if(this.cards.has(x)) this.caption(this.cards.get(x),x);
    this.pair();
    if(this.dialog.open && this.picked.length===2) {
      this.open(this.picked);
    } else if(this.dialog.open) this.close(true);
  }

  async action(b) {
    const {at,value}=b.dataset;
    const x=b.closest('.at-card')?.item || this.current?.[Number(b.closest('[data-which]')?.dataset.which || 0)];
    switch(at) {
      case 'scope':
        this.filter.scope=this.filter.scope===value ? '' : value;
        if(this.filter.scope==='duplicates') this.filter.kind='image';
        else if(this.groups) this.filter.kind='';
        this.filter.near=null; this.apply(); break;
      case 'color':
        this.filter.color=this.filter.color===+value ? -1 : +value; this.apply(); break;
      case 'reset': this.filter=initFilter(); this.apply(); break;
      case 'flow': case 'rows':
        layout=at;
        try {localStorage.setItem('muse-atelier-view',layout);} catch {}
        for(const v of this.el.querySelectorAll('.at-views button')) v.setAttribute('aria-pressed',String(v===b));
        this.position(); break;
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
      case 'add-album': this.addAlbum(); break;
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
        this.filter={...initFilter(),near:x};
        this.picked=[x]; this.apply();
        this.el.scrollIntoView({block:'start'});
        break;
      case 'project':
        if(!window.Projects?.add) return this.message('项目功能暂不可用');
        if(this.close()) await window.Projects.add({kind:x.kind,title:x.title,text:x.reason || '',url:x.url,
          ...(x.articleId ? {articleId:x.articleId}:{}),...(x.path ? {path:x.path}:{})});
        break;
      case 'project-selected': {
        const chosen=this.picked.slice(0,12);
        if(!chosen.length||!window.Projects?.add)return this.message('项目功能暂不可用');
        await window.Projects.add(chosen.map(item=>({kind:item.kind,title:item.title,text:item.reason||'',
          url:item.url,...(item.articleId?{articleId:item.articleId}:{}),...(item.path?{path:item.path}:{})})));
        break;
      }
      case 'article': {
        const r=byId(x.articleId);
        if(!r) return this.message('原文暂时不可用');
        if(!this.close()) break;
        if(typeof openRead==='function') openRead(r.id,[r],{mode:r.fullFile?'full':r.raw?'raw':'text'});
        else location.hash='read/'+r.id;
        break;
      }
    }
  }

  open(items) {
    const single=items.length===1, x=items[0];
    this.current=[...items];
    const position=this.found.indexOf(x);
    this.dialog.classList.toggle('at-dual',!single);
    this.dialog.innerHTML=`<div class="at-shell">
      <div class="at-top">
        ${single ? `${btn('prev','prev','上一件')}<span>${position<0?'素材':(position+1)+' / '+this.found.length}</span>${btn('next','next','下一件')}` : '<span>并排查看</span>'}
        ${btn('close','x','关闭','autofocus')}
      </div>
      <div class="at-body">
        ${items.map((item,i)=>this.pane(item,i,single)).join('')}
        ${single ? this.editor(x):''}
      </div>
      <div class="at-feedback" role="status" hidden></div>
    </div>`;
    const panes=this.dialog.querySelectorAll('.at-pane');
    for(const [i,pane] of panes.entries()) {
      const item=items[i], m=pane.querySelector('img,video');
      const ready=()=>{
        if (!pane.isConnected) return;
        const s=sample(m);
        if(s.w) samples.set(item.url,s);
        pane.querySelector('.at-dims').textContent=dims(s);
        pane.querySelector('.at-palette').innerHTML=(s.palette||[]).map(({hex})=>
          `<button data-at="hex" data-value="${hex}" style="--chip:${hex}" title="复制 ${hex}" aria-label="复制 ${hex}"></button>`).join('');
      };
      if(item.kind==='image') {
        m.onload=ready;
        m.ondblclick=()=>this.zoom(m.parentElement,m.parentElement.dataset.zoom==='1'?2:0);
      } else m.onloadeddata=ready;
      m.onerror=()=>{
        if(pane.isConnected) pane.querySelector('.at-stage').textContent='原文件缺失或格式不受支持';
      };
      m.src=item.url;
    }
    this.syncDetail();
    this.initial=this.formData();
    if(!this.dialog.open) this.dialog.showModal();
    else this.$('[data-at=close]').focus({preventScroll:true});
  }
  pane(x,i,single) {
    const video=x.kind==='video';
    return `<div class="at-pane" data-which="${i}">
      <div class="at-stage" data-zoom="1" tabindex="0">
        ${video?'<video controls playsinline preload="metadata"></video>':`<img alt="${safe(x.title)}" draggable="false">`}
      </div>
      <div class="at-spec">
        <span class="at-dims">${dims(samples.get(x.url))}</span><div class="at-palette"></div>
        ${video?'':`<div class="at-zoom">${btn('out','minus','缩小')}<button data-at="fit" title="还原">100%</button>${btn('in','plus','放大')}</div>`}
      </div>
      ${single?'':`<div class="at-line"><strong>${safe(x.title)}</strong>${btn('like','heart','收藏')}${x.articleId?btn('article','arrow','查看原文'):''}
        <button data-at="project">${glyph('folder')}选入项目</button></div>`}
    </div>`;
  }
  editor(x) {
    const r=byId(x.articleId);
    const names=[...new Set([...x.albums,...this.albums])];
    return `<section class="at-editor">
      <div class="at-line"><strong>${x.kind==='image'?'图片':'视频'}</strong>${btn('like','heart','收藏')}</div>
      <input class="at-name" aria-label="素材标题" maxlength="300" value="${safe(x.title)}">
      ${x.articleId?`<button class="at-source" data-at="article" title="${safe(r?.title || x.articleId)}"><span>查看原文 · ${safe(r?.title || x.articleId)}</span> ${glyph('arrow',14)}</button>`:'<span class="at-source">本地导入</span>'}
      ${x.path?`<div class="at-file" title="${safe(x.path)}">${safe(fileName(x.path))}</div>`:''}
      <div class="at-line at-detail-tools">
        <button data-at="pick">${glyph('split')}并排</button>
        <button data-at="near">${glyph('similar')}找相似</button>
        <button data-at="project">${glyph('folder')}选入项目</button>
      </div>
      <label class="at-reason">喜欢原因
        <textarea rows="3" maxlength="1000" placeholder="比如配色、光影或留白…">${safe(x.reason)}</textarea>
      </label>
      <div class="at-album-title">收藏到专辑</div>
      <div class="at-albums">${names.map(name=>this.albumTag(name,x.albums.includes(name))).join('')}</div>
      <div class="at-new"><input aria-label="新专辑名" placeholder="新建专辑" maxlength="60">${btn('add-album','plus','加入专辑')}</div>
      <div class="at-bottom"><button data-at="hidden">${x.hidden?'恢复显示':'隐藏素材'}</button>
        <button data-at="save">保存</button></div>
    </section>`;
  }
  albumTag(name,selected) {
    return `<label><input type="checkbox" value="${safe(name)}" ${selected?'checked':''}><span>${safe(name)}</span></label>`;
  }
  addAlbum() {
    const input=this.$('.at-new input'), name=input.value.trim();
    if (!name) return input.focus();
    const list=this.$('.at-albums');
    const found=[...list.querySelectorAll('input')].find(el=>el.value===name);
    if (found) found.checked=true;
    else list.insertAdjacentHTML('beforeend',this.albumTag(name,true));
    input.value='';
    list.scrollTop=list.scrollHeight;
  }
  syncDetail() {
    for(const b of this.dialog.querySelectorAll('[data-at=like]')) {
      this.likeButton(b,this.current[+(b.closest('[data-which]')?.dataset.which || 0)]);
    }
    const input=this.$('.at-new input');
    if(input) input.onkeydown=e=>{
      if(e.key==='Enter' && !e.isComposing){e.preventDefault();this.addAlbum();}
    };
    const pick=this.dialog.querySelector('[data-at=pick]');
    if(pick) pick.setAttribute('aria-pressed',String(this.picked.includes(this.current[0])));
  }
  formData() {
    if(!this.$('.at-editor')) return '';
    return JSON.stringify({title:this.$('.at-name').value.trim(),reason:this.$('.at-reason textarea').value.trim(),
      albums:[...this.dialog.querySelectorAll('.at-albums input:checked')].map(el=>el.value),
      pending:this.$('.at-new input').value.trim()});
  }
  async saveDetails(x) {
    if(this.$('.at-new input').value.trim()) this.addAlbum();
    const form=this.formData();
    const {title,reason,albums}=JSON.parse(form);
    if(!title) return this.message('请填写素材标题');
    const fields={title,reason,albums};
    if ((reason && reason!==x.reason) || albums.some(name=>!x.albums.includes(name))) fields.liked=true;
    const saved=await this.update(x,fields);
    if (saved && this.current?.[0]===x) {
      this.initial=form;
      this.message('已保存');
    }
  }
  canLeave() { return this.formData()===this.initial || confirm('要放弃尚未保存的修改吗？'); }
  close(force=false) {
    if(!force && !this.canLeave()) return false;
    this.dialog.close(); this.dialog.replaceChildren(); this.current=null; return true;
  }
  step(n) {
    if(!this.found.length || !this.canLeave()) return;
    const i=this.found.indexOf(this.current[0]);
    this.open([this.found[(i+n+this.found.length)%this.found.length]]);
  }
  zoom(stage,step) {
    const media=stage.querySelector('img');
    if(!media) return;
    const old=Number(stage.dataset.zoom);
    const z=step ? clamp(old+step*.5,1,6):1;
    const x=(stage.scrollLeft+stage.clientWidth/2)/old;
    const y=(stage.scrollTop+stage.clientHeight/2)/old;
    stage.dataset.zoom=String(z);
    media.style.width=media.style.height=(z*100)+'%';
    stage.scrollLeft=x*z-stage.clientWidth/2;
    stage.scrollTop=y*z-stage.clientHeight/2;
    stage.parentNode.querySelector('[data-at=fit]').textContent=Math.round(z*100)+'%';
  }
}

function render() {
  mounted?.dispose();
  const host=document.getElementById('app');
  if (!host) return;
  const revision=window.OTT_DATA?.rev;
  if (previousRevision!==revision) samples.clear();
  previousRevision=revision;
  mounted=new Gallery(host);
  return mounted.init();
}

window.Atelier={render,collect,pictures};
})();
