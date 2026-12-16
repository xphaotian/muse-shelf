'use strict';
// Private editions. The host owns the route, heading and catalogue; drafts live in this origin only.
window.Edition = (() => {
  const str = s => typeof s === 'string' ? s : '';
  const esc = s => str(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean = s => str(s).replace(/\r\n?/g, '\n').replace(/\0/g, '').trim();
  const two = n => String(n).padStart(2,'0');
  const short = (s,n=28) => s.length > n ? s.slice(0,n)+'…' : s;
  const labels = {article:'文章', excerpt:'选段', quote:'金句', image:'图片', video:'视频手记', talk:'谈话', docs:'文档', extract:'专题萃取', note:'随笔'};
  const styles = {river:'远山', moon:'月窗', leaf:'银杏', scroll:'竖笺'};
  const sizes = {'3:4':[1440,1920], '1:1':[1800,1800], '9:16':[1440,2560], '16:9':[2560,1440]};
  const faces = {song:'Yue,MoonSong,ShelfSerif,"Songti SC",SimSun,serif', sans:'ShelfSans,"Microsoft YaHei",sans-serif', kai:'KaiTi,"Kaiti SC",STKaiti,FangSong,ShelfSerif,serif'};
  // Paper, ink, metallic detail, muted pigment.
  const colors = {
    pine:['松烟','#143b36','#fcf4dc','#e7bd7b','#8eb9a5'],
    rice:['宣白','#f7f0df','#263f38','#a47539','#306558'],
    indigo:['靛青','#1d3248','#fff4db','#f3c78c','#89accc'],
    clay:['陶朱','#f3e1cc','#542e28','#ac533c','#98412e'],
    fog:['薄荷','#e2ede5','#153c38','#8b6635','#205950']
  };
  const sample = '沿着一行小字，\n走进一座远山。';
  const newPoster = () => ({text:sample,source:'',layout:'river',ratio:'3:4',face:'song',theme:'pine',scale:100,image:'',strength:68});
  const newBook = () => ({title:'',author:'',intro:'',sources:true,items:[]});
  let poster = newPoster(), book = newBook(), mode = 'poster', current = 0;
  let root, ready, db, saveTimer, revision = 0, saved = '', paintId = 0, actionId = 0;
  const find = sel => root?.querySelector(sel);
  const mounted = () => root?.isConnected;
  const valid = (obj,k,alt) => Object.hasOwn(obj,k) ? k : alt;
  const raster = s => /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/i.test(s);
  const textOf = k => labels[k] || '随笔';
  const titleOf = item => item.title.trim() || (item.kind === 'quote' ? short(clean(item.text).split('\n')[0],18) : '') || textOf(item.kind);
  const catalog = () => (typeof rows !== 'undefined' ? rows : window.OTT_DATA?.entries || []).filter(r=>!r.archived);
  const filesOf = r => (r?.images || r?.assetFiles || []).filter(f=>/\.(png|jpe?g|webp|gif|avif)$/i.test(f));
  const asset = f => '/asset?f='+encodeURIComponent(f);
  const safeTitle = s => clean(s).replace(/^(?:[a-z]:[\\/]|file:|https?:|\/|\\\\).*/i,'');
  function itemOf(i) {
    const kind = i?.kind==='clip' ? 'excerpt' : valid(labels,i?.kind,'note');
    return {kind,title:safeTitle(i?.title),text:str(i?.text),source:str(i?.source),articleId:str(i?.articleId),
      image:kind==='image' && raster(i?.image) ? i.image : ''};
  }
  function setStatus(msg) {
    saved = msg;
    const el = find('.ed-save');
    if (el) el.textContent = msg;
  }
  function notice(msg='') {
    const el = find('.ed-message');
    if (el) { el.textContent = msg; el.hidden = !msg; }
  }

  // One atomic snapshot keeps the two editors independent of the library's files and settings.
  const draftKey = 'muse-edition-v1';
  function openDraft() {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open(draftKey,1);
      req.onupgradeneeded = () => req.result.createObjectStore('drafts');
      req.onerror = req.onblocked = reject;
      req.onsuccess = () => {
        db = req.result;
        const get = db.transaction('drafts').objectStore('drafts').get('studio');
        get.onsuccess = () => resolve(get.result);
        get.onerror = reject;
      };
    });
  }

  // Only these human-readable fields reach either export. Do not serialize catalogue or project objects.
  function printed(s) {
    return clean(s)
      .replace(/!\[([^\]\n]*)\]\([^\n)]*\)/g,'$1')
      .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g,'$1')
      .replace(/(?:\b(?:https?|file|blob|data):[^\s<>"，。；、）】]+|(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|mnt|private|asset|cover|frame|atelier)[/?])[^\n<>"，。；、）】]+)/gi,'〔地址已省略〕');
  }
  function publication() {
    if (!book.items.length) throw Error('先加入一个章节，再预览或导出。');
    const items=book.items.map((i,k)=>{
      if (i.kind==='image' && !raster(i.image)) throw Error(`第 ${k+1} 章缺少图片，请重新选择或移除该章。`);
      if (!i.image && !clean(i.text)) throw Error(`第 ${k+1} 章还没有正文，请补充或移除该章。`);
      return {kind:i.kind,title:printed(titleOf(i)),text:printed(i.text),autoQuote:i.kind==='quote'&&!clean(i.title),
        source:book.sources ? printed(i.source) : '',image:i.kind==='image'?i.image:''};
    });
    const intro=printed(book.intro);
    if (intro) items.unshift({kind:'intro',title:'序言',text:intro,source:'',image:''});
    return {title:printed(book.title)||'私人选集',author:printed(book.author),items};
  }
  // Self-contained, script-free reading copy. Screen folios refer to sections; print numbers are physical pages.
  const readingCSS=`
    *{box-sizing:border-box}
    body{background:#eae7dd;color:#253e38;margin:0;font:18px/1.95 "Songti SC","Noto Serif CJK SC",SimSun,serif;overflow-wrap:anywhere}
    a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}
    h1,h2,p,figure{margin:0}h1,h2{font-weight:500;line-height:1.55;text-wrap:balance}
    h1{font-size:clamp(2em,6vw,3.3em);letter-spacing:.09em;margin:1em 0 .6em}
    h2{font-size:1.85em;margin:.58em 0 1em}
    main{width:min(94%,820px);margin:2em auto}
    header,nav,article{position:relative;background:#fffdf5;min-height:34em;padding:clamp(1.5em,8vw,5em);margin:0 0 1.4em;box-shadow:0 8px 28px #142d2710}
    header{background:#133e36;color:#fff0d6;min-height:42em;display:flex;flex-direction:column;justify-content:center;text-align:center;outline:1px solid #caa56d;outline-offset:-.9em}
    header:before{content:"";width:4.2em;height:4.2em;border:1px solid #caa56d;border-radius:50%;margin:0 auto;background:repeating-radial-gradient(ellipse at 9% 148%,transparent 0 8px,#caa56d 9px 9.8px,transparent 10px)}
    header div{letter-spacing:.2em}
    small,footer,aside{font:14px/1.8 system-ui,sans-serif;letter-spacing:.09em;color:#826333}
    header a{color:#e7bf85;margin-top:5em;font-size:.8em;letter-spacing:.25em}
    nav a{display:flex;gap:1em;align-items:baseline;border-bottom:1px solid #e6decb;padding:.72em 0}
    nav a span{flex:1}nav b{font:normal .9em Georgia,serif;color:#896738;min-width:1.6em}
    p{white-space:pre-wrap;margin:1.1em 0;text-align:justify;orphans:3;widows:3}
    blockquote{white-space:pre-wrap;margin:2em 0;font-size:1.4em;padding-left:1em;border-left:2px solid #bd9554}
    img{display:block;margin:auto;max-width:100%;max-height:82vh;object-fit:contain}
    aside{margin-top:3em;border-top:1px solid #e5dfd0;padding-top:1em;break-inside:avoid}
    footer{display:flex;justify-content:space-between;gap:1em;margin-top:4em}
    footer span{font:normal 1.05em Georgia,serif}
    @media(prefers-color-scheme:dark){@media screen{
      body{background:#122421;color:#ede7d8}nav,article{background:#1f3430}
      small,footer,aside,nav b{color:#ddbf8c}nav a,aside{border-color:#46524c}
    }}
    @media(max-width:540px){body{font-size:16px}main{margin:0 auto;width:100%}header{min-height:90vh}nav a{gap:.5em}blockquote{font-size:1.2em}}
    @page{size:A4;margin:22mm 21mm 23mm;@bottom-center{content:counter(page);font:10pt Georgia,serif;color:#786648}}
    @page:first{@bottom-center{content:none}}
    @media print{
      body{background:white;font-size:12pt;color:#162e29}
      main{width:auto;margin:0}header,nav,article{break-before:page;box-shadow:none;margin:0;min-height:auto;padding:0;background:white}
      header{break-before:auto;min-height:243mm;padding:15mm;color:#133e36}
      header a,footer,nav b:last-child{display:none}
      h2,small{break-after:avoid}figure,nav a{break-inside:avoid}
      img{max-height:177mm}p{text-align:left}
    }`;
  function html(b) {
    const contents=b.items.map((i,n)=>`<a href="#chapter-${n}"><b>${two(n+1)}</b><span>${esc(i.title)}</span><b>${two(n+3)}</b></a>`).join('');
    const chapters=b.items.map((i,n)=>{
      const body=i.kind==='quote' ? `<blockquote>${esc(i.text)}</blockquote>` :
        i.text.split(/\n\s*\n/).filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('');
      return `<article id="chapter-${n}"><small>${two(n+1)}　/　${i.kind==='intro'?'序言':textOf(i.kind)}</small>
      ${i.autoQuote?'':`<h2>${esc(i.title)}</h2>`}${i.image?`<figure><img src="${i.image}" alt="${esc(i.title)}"></figure>`:''}
      ${body}${i.source?`<aside>来源　${esc(i.source)}</aside>`:''}
      <footer><a href="#contents">返回目录</a><span>—　${two(n+3)}　—</span></footer></article>`;
    }).join('\n');
    return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(b.title)}</title><style>${readingCSS}</style></head>
<body><main><header><h1>${esc(b.title)}</h1><div>${esc(b.author)}</div><a href="#contents">读 这 本 书 ↓</a></header>
<nav id="contents"><small>CONTENTS</small><h2>目录</h2>${contents}<footer>${esc(b.title)}<span>—　02　—</span></footer></nav>
${chapters}</main></body></html>`;
  }
  function md(b) {
    // Untrusted Markdown is literal text. Only the generated local data images are active.
    const literal = s => s.replace(/\\/g,'\\\\').replace(/[&<>]/g,c=>esc(c))
      .replace(/[\x60*_{}\[\]()#+!|~$]/g,'\\$&').replace(/^(\s*)([-=]|\d+[.)])/gm,'$1\\$2');
    const head = s => literal(s).replace(/\s+/g,' ');
    const sections = b.items.map((i,n)=>{
      const paras = i.text.split('\n').map(l=>(i.kind==='quote'?'> ':'')+literal(l)).join('  \n');
      return [`## ${two(n+1)}　${i.autoQuote?'金句':head(i.title)}`,
        i.image && `![${head(i.title)}](${i.image})`,paras,
        i.source && `来源　${head(i.source)}`].filter(Boolean).join('\n\n');
    });
    const toc=b.items.map((i,n)=>`${n+1}. ${head(i.title)}`).join('\n');
    return ['# '+head(b.title),head(b.author),'## 目录',toc,...sections].filter(Boolean).join('\n\n')+'\n';
  }
  function exportBook(format) {
    const b=publication();
    if (format==='preview') {
      const d=dialog('阅读校样','<iframe sandbox title="离线选集预览"></iframe>','proof');
      // Keep fragment navigation inside the proof, even when the app uses hash routing.
      const url=URL.createObjectURL(new Blob([html(b)],{type:'text/html;charset=utf-8'}));
      d.querySelector('iframe').src=url;
      const release=()=>{ URL.revokeObjectURL(url); observer.disconnect(); };
      const observer=new MutationObserver(()=>{ if(!d.isConnected) release(); });
      observer.observe(root.parentNode,{childList:true,subtree:true});
      d.addEventListener('close',release,{once:true});
    } else {
      const markup=format==='html';
      download(b.title,format,new Blob([markup?html(b):md(b)],{type:(markup?'text/html':'text/markdown')+';charset=utf-8'}));
    }
  }
  async function restore() {
    try {
      let snapshot;
      try { snapshot = await openDraft(); }
      catch { db = null; snapshot = JSON.parse(localStorage.getItem(draftKey) || 'null'); }
      if (snapshot?.book && Array.isArray(snapshot.book.items)) {
        const b = snapshot.book;
        book = {title:str(b.title),author:str(b.author),intro:str(b.intro),sources:b.sources!==false,items:b.items.map(itemOf)};
      }
      const p = snapshot?.poster;
      if (p) poster = {text:str(p.text),source:str(p.source),layout:valid(styles,p.layout,'river'),
        ratio:valid(sizes,p.ratio,'3:4'),theme:valid(colors,p.theme,'pine'),face:valid(faces,p.face,'song'),
        scale:Math.min(135,Math.max(65,+p.scale||100)),strength:Math.min(100,Math.max(10,+p.strength||68)),
        image:raster(p.image)?p.image:''};
      if (snapshot?.mode === 'book') mode='book';
      setStatus(snapshot ? '已恢复本机草稿' : '草稿仅存本机');
    } catch { setStatus('草稿不可用，请及时导出'); }
  }
  function flush() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = 0;
    const key = revision, data = {poster,book,mode};
    const done = ok => { if (key===revision) setStatus(ok ? '草稿已存本机' : '草稿未保存，请及时导出'); };
    try {
      if (!db) { localStorage.setItem(draftKey,JSON.stringify(data)); done(true); return; }
      const tx = db.transaction('drafts','readwrite');
      tx.oncomplete = () => done(true);
      tx.onabort = () => done(false);
      tx.objectStore('drafts').put(data,'studio');
    } catch { done(false); }
  }
  function change(now=false) {
    revision++;
    clearTimeout(saveTimer);
    setStatus('正在保存…');
    saveTimer = setTimeout(flush,450);
    if (now) flush();
  }
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) flush(); });

  function download(name,ext,blob) {
    if (!blob?.size) throw Error('文件生成失败，请重试。');
    const file = short(clean(name).replace(/[<>:"/\\|?*\x00-\x1F]/g,'_'),72).replace(/[. ]+$/,'') || '私人选集';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file+'.'+ext;
    a.rel = 'noopener';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }

  // No remote requests, redirects, executable image formats, original metadata or file names.
  function localURL(raw) {
    if (!str(raw).trim()) return '';
    if (/^data:image\/(?:png|jpeg|webp|gif|avif);base64,[a-z0-9+/]+=*$/i.test(raw)) return raw;
    try {
      const u = new URL(raw,location.href);
      if (u.origin===location.origin && ['http:','https:','blob:'].includes(u.protocol) && !u.username && !u.password) return u.href;
    } catch {}
    return '';
  }
  const limit = 32 * 1024 * 1024;
  async function pictureBlob(input) {
    let blob = input;
    if (!(input instanceof Blob)) {
      const url = localURL(input);
      if (!url) throw Error('仅可使用本机图片，请从电脑重新选择。');
      const response = await fetch(url,{redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
      if (!response.ok || Number(response.headers.get('content-length'))>limit) throw Error('图片不可用或超过 32 MB。');
      blob = await response.blob();
    }
    if (blob.size>limit) throw Error('请选择不超过 32 MB 的图片。');
    // Some bundled servers label AVIF and WebP as generic binary files.
    const bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());
    const head=String.fromCharCode(...bytes);
    let type;
    if (head.startsWith('\x89PNG\r\n\x1a\n')) type='png';
    else if (head.startsWith('\xff\xd8\xff')) type='jpeg';
    else if (/^RIFF....WEBP/s.test(head)) type='webp';
    else if (/^GIF8[79]a/.test(head)) type='gif';
    else if (/^....ftypavi[fs]/s.test(head)) type='avif';
    else if (head.startsWith('BM')) type='bmp';
    if (!type) throw Error('请选择 JPG、PNG、WebP、GIF、BMP 或 AVIF 图片。');
    return blob.slice(0,blob.size,'image/'+type);
  }
  async function photo(input) {
    const pic = await createImageBitmap(await pictureBlob(input));
    try {
      if (pic.width*pic.height>48000000) throw Error('图片尺寸过大，请缩小后再试。');
      const k = Math.min(1,2560/Math.max(pic.width,pic.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1,Math.round(pic.width*k));
      c.height = Math.max(1,Math.round(pic.height*k));
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(pic,0,0,c.width,c.height);
      const data = c.toDataURL('image/webp',.94);
      if (!raster(data)) throw Error('图片处理失败。');
      return data;
    } finally { pic.close(); }
  }

  // Poster engraving and type are painted directly at download resolution.
  const circle = (c,x,y,r) => { c.beginPath(); c.arc(x,y,r,0,Math.PI*2); };
  function line(c,x,y,X,Y,width=1) {
    c.beginPath(); c.moveTo(x,y); c.lineTo(X,Y); c.lineWidth=width; c.stroke();
  }
  function seed(n) {
    return () => { n = Math.imul(1664525,n)+1013904223 | 0; return (n>>>0)/4294967296; };
  }
  let grain;
  function paper(c,w,h) {
    if (!grain) {
      grain = document.createElement('canvas');
      grain.width=grain.height=180;
      const g=grain.getContext('2d'), random=seed(73);
      for (let j=0;j<16000;j++) {
        g.fillStyle=random()>.49?'#ffffff0b':'#00000009';
        g.fillRect(random()*180,random()*180,1.3,1.3);
      }
    }
    c.fillStyle=c.createPattern(grain,'repeat');
    c.fillRect(0,0,w,h);
  }
  function cover(c,img,x,y,w,h) {
    const z = Math.max(w/img.width,h/img.height);
    c.drawImage(img,(img.width-w/z)/2,(img.height-h/z)/2,w/z,h/z,x,y,w,h);
  }
  function hills(c,w,h,gold,pigment) {
    const random=seed(95);
    c.save();
    c.fillStyle=gold;
    circle(c,w*.74,h*.34,Math.min(h*.164,w*.076)); c.fill();
    for (let i=0;i<5;i++) {
      c.beginPath(); c.moveTo(0,h);
      let jitter=0;
      for (let x=0;x<=w+3;x+=2) {
        const t=x/w;
        jitter=jitter*.955+(random()-.5)*h*.022;
        const y=h*(.46+i*.123+.135*Math.sin(6*t+i*1.82)+.076*Math.cos(10*t-i*2.13)+.026*Math.sin(32*t+i))+jitter;
        c.lineTo(x,y);
      }
      c.lineTo(w,h); c.closePath();
      const wash=c.createLinearGradient(0,h*(.22+i*.12),0,h*(.85+i*.08));
      wash.addColorStop(0,pigment); wash.addColorStop(1,pigment+'12');
      c.fillStyle=wash; c.globalAlpha=.34+i*.115; c.fill();
      c.strokeStyle=gold; c.lineWidth=1; c.globalAlpha=.33; c.stroke();
    }
    c.restore();
  }
  function ginkgo(c,x,y,r,gold) {
    c.save(); c.translate(x,y); c.scale(r,r); c.rotate(-.44);
    c.strokeStyle=gold; c.lineWidth=.006;
    c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(-.05,.2,-.17,.43); c.stroke();
    const random=seed(50);
    const tip = a => {
      const d = 1-.19*Math.exp(-Math.abs(a)*13)+.024*Math.sin(18*a)+.012*random();
      return [d*Math.sin(a),-d*Math.cos(a)];
    };
    for(let i=0;i<90;i++){
      const a=(i/89-.5)*2.54, [tx,ty]=tip(a);
      c.beginPath(); c.moveTo(0,0);
      c.bezierCurveTo(tx*.12,-.25,tx*.72,ty*.75-.05,tx,ty);
      c.globalAlpha=.31+.58*random(); c.lineWidth=i%6===0?.006:.0032; c.stroke();
    }
    c.globalAlpha=1; c.lineWidth=.007; c.beginPath();
    for(let i=0;i<=180;i++) c.lineTo(...tip((i/180-.5)*2.54));
    c.stroke(); c.restore();
  }

  const segmenter = typeof Intl.Segmenter==='function' && new Intl.Segmenter('zh',{granularity:'grapheme'});
  const glyphs = s => segmenter ? Array.from(segmenter.segment(s),p=>p.segment) : Array.from(s);
  // Keep punctuation off the wrong side of a line, and preserve deliberate breaks.
  function wrap(c,text,max,vertical) {
    const result=[];
    for(const para of text.split('\n')) {
      let row='', width=0;
      for (const unit of para.match(/[A-Za-z0-9'’-]+|[^A-Za-z0-9'’-]+/gu)||[]) {
        const group = !vertical && /^[A-Za-z0-9]/.test(unit) && c.measureText(unit).width<=max ? [unit] : glyphs(unit);
        for (const s of group) {
          const advance = vertical ? 1 : c.measureText(s).width;
          if (row && width+advance>max+.01) {
            let carry='';
            if (/^[，。？！、：；…》〉）】”’.,!?:;)％%]/.test(s) || /[《〈（【“‘(]$/.test(row)) {
              const arr=glyphs(row);
              if (arr.length>1) { carry=arr.pop(); row=arr.join(''); }
            }
            result.push(row.trimEnd());
            row=carry;
            width=vertical ? Number(!!carry) : c.measureText(carry).width;
          }
          if (row || s.trim()) { row+=s; width+=advance; }
        }
      }
      result.push(row.trimEnd());
    }
    return result;
  }
  function typeset(c,text,family,box,initial,min,vertical=false) {
    const [,,width,height] = box;
    for (let size=initial;size>=min;size-=2) {
      const font=`400 ${size}px ${family}`;
      c.font=font;
      const step=size*1.55, pitch=size*1.17;
      const lines=wrap(c,text,vertical ? Math.floor(height/pitch) : width,vertical);
      const span = (lines.length-1)*step+size;
      if (span<=(vertical?width:height) && lines.every(s=>vertical ? glyphs(s).length*pitch<=height : c.measureText(s).width<=width+1))
        return {font,size,step,pitch,lines,span};
    }
    throw Error('文字超出画幅，请减少字数、空行或换一种版式。');
  }
  const verticalMarks = {'，':'︐','。':'︒','、':'︑','：':'︓','；':'︔','！':'︕','？':'︖','…':'︙','—':'︱','“':'﹁','”':'﹂','（':'︵','）':'︶','《':'︽','》':'︾'};
  function lettering(c,layout,x,y,alignment,ink,vertical=false) {
    c.font=layout.font; c.textAlign=alignment; c.textBaseline='middle'; c.fillStyle=ink;
    layout.lines.forEach((s,i)=>{
      if (vertical) glyphs(s).forEach((v,j)=>c.fillText(verticalMarks[v]||v,x-i*layout.step,y+j*layout.pitch));
      else c.fillText(s,x,y+i*layout.step);
    });
  }
  function drawPoster(canvas,p,img) {
    const [w,h]=sizes[p.ratio], unit=Math.min(w,h), wide=w>h;
    canvas.width=w; canvas.height=h;
    const c=canvas.getContext('2d',{alpha:false}), [,bg,ink,gold,pigment]=colors[p.theme];
    const text=clean(p.text), source=clean(p.source), face=faces[p.face];
    const vertical=p.layout==='scroll', moon=p.layout==='moon', leaf=p.layout==='leaf';
    c.fillStyle=bg; c.fillRect(0,0,w,h);
    if (img && !moon) {
      cover(c,img,0,0,w,h);
      const veil=c.createLinearGradient(0,0,0,h);
      const opacity=p.strength/100;
      veil.addColorStop(0,bg+twoHex(opacity)); veil.addColorStop(.64,bg+twoHex(opacity*.94));
      veil.addColorStop(1,bg+twoHex(opacity*.37));
      c.fillStyle=veil; c.fillRect(0,0,w,h);
    }
    c.strokeStyle=gold; c.fillStyle=gold;
    let box=[.102*w,.16*h,.796*w,.53*h], center=false, initial=unit*.074;
    if (moon) {
      const radius=wide?h*.31:Math.min(w*.247,h*.192);
      const x=wide?w*.265:w*.5, y=wide?h*.5:h*.09+radius;
      circle(c,x,y,radius+unit*.013); c.lineWidth=1.6; c.stroke();
      c.save(); circle(c,x,y,radius); c.clip();
      c.translate(x-radius,y-radius);
      const d=radius*2;
      if (img) {
        cover(c,img,0,0,d,d); c.fillStyle=bg; c.globalAlpha=(p.strength-10)/180; c.fillRect(0,0,d,d);
      } else {
        const sky=c.createLinearGradient(0,0,0,d);
        sky.addColorStop(0,gold+'85'); sky.addColorStop(1,bg);
        c.fillStyle=sky; c.fillRect(0,0,d,d); hills(c,d,d,gold,pigment);
      }
      c.restore();
      const top=y+radius+h*.052;
      box=wide?[w*.51,h*.14,w*.42,h*.72]:[.095*w,top,.81*w,.92*h-top];
      center=true; initial=unit*.061;
    } else if (leaf) {
      const gap=unit*.048;
      c.lineWidth=1.8; c.strokeRect(gap,gap,w-2*gap,h-2*gap);
      c.lineWidth=.8; c.strokeRect(gap+10,gap+10,w-2*gap-20,h-2*gap-20);
      ginkgo(c,wide?w*.245:w*.24,wide?h*.59:h*.27,wide?h*.284:unit*.145,gold);
      box=wide?[.45*w,.15*h,.44*w,.7*h]:[.137*w,.34*h,.726*w,.51*h];
      initial=unit*.066;
    } else if (vertical) {
      c.lineWidth=2;
      line(c,w*.91,h*.083,w*.91,h*.92,2);
      circle(c,w*.91,h*.074,unit*.004); c.fill();
      if (!img) {
        c.save(); c.globalAlpha=.49; c.translate(0,h*.77); hills(c,w,h*.23,gold,pigment); c.restore();
      }
      box=[.105*w,.10*h,.74*w,.713*h];
    } else {
      if (!img) {
        c.save(); c.translate(0,h*.679); hills(c,w,h*.321,gold,pigment); c.restore();
      }
      c.font=`${unit*.16}px Georgia,serif`;
      c.fillText('“',box[0]-unit*.009,h*.12+unit*.1);
      line(c,box[0]+unit*.097,h*.12+unit*.011,box[0]+unit*.23,h*.12+unit*.011,1.5);
      box[1]=h*.12+unit*.092;
      box[3]=h*.704-box[1];
    }
    paper(c,w,h);
    if (!text) throw Error('写下一句话，再导出海报。');
    if (text.length>1000 || source.length>240) throw Error('请精简文字。金句最多 1000 字，署名最多 240 字。');
    const [x,y,bw,bh]=box;
    const sign=source && typeset(c,source,faces.song,[0,0,vertical?bw*.28:bw-unit*.065,vertical?bh*.84:bh*.34],Math.round(unit*.029),22,vertical);
    const extra = sign ? sign.span+unit*(center?.057:.065) : 0;
    const type=typeset(c,text,face,[x,y,bw-(vertical?extra:0),bh-(vertical?0:extra)],Math.round(initial*p.scale/100),32,vertical);
    const used=type.span+extra;
    if (vertical) {
      const right=x+bw-Math.min(bw*.21,(bw-used)*.42);
      lettering(c,type,right-type.size*.5,y+type.size*.6,'center',ink,true);
      if (sign) {
        const sx=right-type.span-unit*.065-sign.size*.5;
        const sy=y+bh-Math.max(...sign.lines.map(s=>glyphs(s).length))*sign.pitch;
        line(c,sx,sy-unit*.066,sx,sy-unit*.011,2);
        lettering(c,sign,sx,sy+sign.size*.55,'center',ink,true);
      }
    } else {
      const top=y+(bh-used)*.46, tx=center?x+bw/2:x;
      lettering(c,type,tx,top+type.size*.51,center?'center':'left',ink);
      if (sign) {
        const sy=top+used-sign.span+sign.size*.54;
        if(center) line(c,tx-unit*.026,sy-sign.size*.53-unit*.029,tx+unit*.026,sy-sign.size*.53-unit*.029,2);
        else line(c,tx,sy,tx+unit*.043,sy,2);
        lettering(c,sign,center?tx:tx+unit*.065,sy,center?'center':'left',ink);
      }
    }
  }
  const twoHex = opacity => Math.round(opacity*255).toString(16).padStart(2,'0');
  let background;
  function paint() {
    const id=++paintId, canvas=find('canvas'), btn=find('[data-ed="png"]');
    if (!canvas) return;
    btn.disabled=true;
    requestAnimationFrame(async()=>{
      if(id!==paintId || !canvas.isConnected) return;
      try {
        const p={...poster};
        const jobs=[faces[p.face],faces.song].map(f=>document.fonts.load('400 64px '+f).catch(()=>{}));
        if (p.image && background?.src!==p.image) {
          background=new Image(); background.src=p.image;
        } else if(!p.image) background=null;
        if (background) jobs.push(background.decode());
        await Promise.all(jobs);
        if(id!==paintId || !canvas.isConnected) return;
        drawPoster(canvas,p,background);
        canvas.setAttribute('aria-label',clean(p.text)+' '+clean(p.source));
        find('.ed-warn').textContent='';
        btn.disabled=false;
      } catch (err) {
        if (id===paintId && canvas.isConnected) find('.ed-warn').textContent=err instanceof DOMException?'无法绘制背景，请重新选择。':err.message;
      }
    });
  }

  // Everything in the editor, including the picker, is scoped to the mounted section.
  const button = (key,label,attrs='',cls='') => `<button type="button" data-ed="${key}" class="${cls}" ${attrs}>${label}</button>`;
  const active = value => `aria-pressed="${!!value}"`;
  const hint = s => `<span class="ed-hint">${s}</span>`;
  function field(key,label,value,placeholder='',lines=0) {
    const attrs=`data-ed-field="${key}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"`;
    return `<label class="ed-field"><span>${label}</span>${lines ?
      `<textarea ${attrs} rows="${lines}">${esc(value)}</textarea>` :
      `<input ${attrs} value="${esc(value)}">`}</label>`;
  }
  const choices=(key,options)=>Object.entries(options).map(([val,name])=>button('choose',name,
    `data-ed-key="${key}" data-ed-value="${val}" ${active(poster[key]===val)}`)).join('');
  const range=(key,label,min,max)=>`<label class="ed-range">${label}<input type="range" data-ed-field="${key}" min="${min}" max="${max}" value="${poster[key]}"><output>${poster[key]}%</output></label>`;
  function posterUI() {
    const swatches=Object.entries(colors).map(([key,[name,bg,ink,gold]])=>button('choose',
      `<i style="--paper:${bg};--letter:${ink};--foil:${gold}">文</i><span>${name}</span>`,
      `data-ed-key="theme" data-ed-value="${key}" ${active(key===poster.theme)}`)).join('');
    return `<div class="ed-layout ed-poster">
      <div class="ed-controls">
        <div class="ed-row"><h2>摘一句</h2>${button('quotes','从金句库选取 ↗','','ed-link')}</div>
        ${field('text','海报文字',poster.text,'输入文字，回车可指定分行',4)}
        ${field('source','署名或出处',poster.source,'可不填')}
        <div class="ed-rule"></div>
        <div class="ed-set"><span>版式</span><div>${choices('layout',styles)}</div></div>
        <div class="ed-set"><span>画幅</span><div>${choices('ratio',Object.fromEntries(Object.keys(sizes).map(r=>[r,r])))}</div></div>
        <div class="ed-set"><span>字体</span><div>${choices('face',{song:'宋体',sans:'黑体',kai:'楷体'})}</div></div>
        ${range('scale','字号',65,135)}
        <div class="ed-swatches">${swatches}</div>
        <div class="ed-rule"></div>
        <div class="ed-row ed-bg"><span>底图</span>${button('pick','素材库')}${button('local','本地图片')}${poster.image?button('remove-bg','移除'):''}</div>
        ${poster.image?range('strength','蒙版',10,100):''}
      </div>
      <div class="ed-stage">
        <div class="ed-print"><canvas width="${sizes[poster.ratio][0]}" height="${sizes[poster.ratio][1]}" role="img" aria-label="海报预览"></canvas></div>
        <div class="ed-caption"><span class="ed-dimensions"></span>　·　PNG</div>
        <p class="ed-warn" role="alert"></p>
      </div></div>`;
  }
  function ordinal(n) {
    return `<span class="ed-no">${two(n+1)}</span>`;
  }
  function chapterList() {
    return book.items.map((item,n)=>{
      const attr=`data-ed-index="${n}"`;
      return `<div class="ed-entry" ${current===n?'data-ed-active':''}>
        ${button('edit',`${ordinal(n)}<span>${esc(titleOf(item))}</span><small>${textOf(item.kind)}</small>`,`${attr} ${active(current===n)}`)}
        ${button('up','↑',`${attr} aria-label="上移第 ${n+1} 章" ${n===0?'disabled':''}`)}
        ${button('down','↓',`${attr} aria-label="下移第 ${n+1} 章" ${n===book.items.length-1?'disabled':''}`)}
      </div>`;
    }).join('') || hint('从馆藏选入一篇文章，或写下第一章。');
  }
  function chapterUI() {
    const item=book.items[current];
    if (!item) return `<div class="ed-jacket"><div><i></i><h2>${esc(clean(book.title)||'私人选集')}</h2><p>${esc(book.author)}</p></div></div>`;
    const image=item.kind==='image';
    const selector=image ? '图片' : `<select aria-label="章节类型" data-ed-field="kind">${Object.entries(labels).filter(([k])=>k!=='image').map(([k,label])=>
      `<option value="${k}" ${k===item.kind?'selected':''}>${label}</option>`).join('')}</select>`;
    return `<div class="ed-sheet">
      <div class="ed-row"><h2>${ordinal(current)} ${selector}</h2>
        <div class="ed-inline">${!image?button('cut','截取选段'):''}${!image && item.articleId ? button('original','重选原文'):''}
        ${button('delete','移除本章','','ed-link')}</div>
      </div>
      ${field('title','章节标题',item.title,'留空时自动命名')}
      ${image?`<div class="ed-figure">${item.image?`<img alt="选集插图" src="${item.image}">`:hint('尚未嵌入图片，请重新选择。')}
        <div class="ed-inline">${button('replace','从素材库替换')}${button('replace-file','从本地替换')}</div></div>`:''}
      ${field('text',image?'图注':'正文',item.text,image?'记下关于这幅图的文字':'可以编辑正文或粘贴自己的文字',image?3:12)}
      ${field('source','来源',item.source,'作者、书名或原作标题（可选）')}
      <div class="ed-row">${hint(`<span class="ed-count">${clean(item.text).length}</span> 字`)}
        ${!image?button('to-poster','选中文字制作海报 ↗','','ed-link'):''}</div>
    </div>`;
  }
  function bookUI() {
    return `<div class="ed-layout ed-book">
      <div class="ed-controls">
        <div class="ed-meta">${field('title','书名',book.title,'私人选集')}${field('author','署名',book.author,'编者姓名')}</div>
        ${field('intro','序言',book.intro,'写在第一章之前…',3)}
        <div class="ed-rule"></div>
        <div class="ed-row"><h2>篇目 <small>${book.items.length}</small></h2>
          <label class="ed-check"><input type="checkbox" data-ed-field="sources" ${book.sources?'checked':''}>导出来源</label></div>
        <div class="ed-add">${button('catalog','馆藏文章')}${button('quotes','金句')}${button('pick','素材库')}${button('local','本地图片')}${button('write','＋ 写一章')}</div>
        <div class="ed-chapters">${chapterList()}</div>
        <p class="ed-help">图片会嵌入文件，网址与常见本地路径会省略。分享前请校对正文与署名。</p>
        <p class="ed-help">用浏览器打开离线 HTML，选择「打印 → 另存为 PDF」。</p>
      </div>
      <div class="ed-editor">${chapterUI()}</div>
    </div>`;
  }
  function draw() {
    if (!mounted()) return;
    paintId++;
    const isPoster=mode==='poster';
    const tools=isPoster ? button('png','导出 PNG','disabled','ed-main') :
      button('preview','预览')+button('md','Markdown')+button('html','导出离线 HTML','','ed-main');
    root.innerHTML=`<div class="ed-top">
      <div class="ed-tabs">${button('poster','金句海报',active(isPoster))}${button('book','私人选集',active(!isPoster))}</div>
      <div class="ed-inline ed-exports">${tools}</div>
    </div><div class="ed-message" role="status" hidden></div>
      ${isPoster?posterUI():bookUI()}
      <div class="ed-foot"><span class="ed-save" role="status">${esc(saved)}</span>${button('reset','清空当前草稿','','ed-link')}</div>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" hidden>
      <dialog class="ed-dialog" aria-labelledby="ed-dialog-title"></dialog>`;
    if (isPoster) refreshPoster();
    else background=null;
  }
  function refreshPoster() {
    const dims=sizes[poster.ratio];
    find('.ed-dimensions').textContent=dims.join(' × ')+' px';
    find('.ed-print').style.setProperty('--ed-aspect',dims[0]/dims[1]);
    paint();
  }
  function selectChapter(n,focus=false) {
    current=n;
    find('.ed-chapters').innerHTML=chapterList();
    find('.ed-editor').innerHTML=chapterUI();
    const selected=find('[data-ed-active]');
    if (selected) {
      const list=find('.ed-chapters');
      const top=selected.offsetTop-list.scrollTop;
      if (top<0 || top+selected.offsetHeight>list.clientHeight) list.scrollTop=selected.offsetTop-list.clientHeight*.35;
    }
    if (focus && window.innerWidth<800) find('.ed-editor').scrollIntoView({block:'nearest'});
  }
  function add(items) {
    current=book.items.length;
    book.items.push(...items.map(itemOf));
    draw(); selectChapter(current,true); change(true);
  }
  function dialog(title,contents,style='') {
    const d=find('.ed-dialog');
    d.className='ed-dialog '+(style?'ed-'+style:'');
    d.innerHTML=`<div class="ed-row"><h2 id="ed-dialog-title">${esc(title)}</h2>${button('close','×','aria-label="关闭"')}</div>
      <div class="ed-modal-body">${contents}</div><p class="ed-warn" role="alert"></p>`;
    d.onclick=e=>{ if (e.target.closest('[data-ed="close"]')) d.close(); };
    d.onclose=()=>{ if(!d.open) d.replaceChildren(); };
    if (!d.open) d.showModal();
    return d;
  }
  function failure(err) {
    const msg=err instanceof TypeError || err instanceof DOMException ? '读取失败，请检查素材是否可用，或从本地重新选择。' : err.message;
    const warning=find('dialog[open] .ed-warn');
    if (warning) warning.textContent=msg;
    else notice(msg);
  }

  async function readArticle(r) {
    if (r.fullFile && !window.OTT_FULL?.[r.id] && typeof loadFull==='function') await loadFull();
    const full=window.OTT_FULL?.[r.id] || r.full;
    const text=[full,r.raw,r.text,r.transcript,r.htmlText,r.recapText,r.note,r.digest,r.summary].map(clean).find(Boolean);
    return {kind:'article',articleId:str(r.id),title:r.title,source:[r.lib,r.title].filter(Boolean).join(' · '),
      text: (text||'').replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*\n/,'').trim(), excerptOnly:!!(r.fullFile && !full)};
  }
  function paragraphs(item,replace=false,original=false) {
    const lines=clean(item.text).split(/\n+/).map(clean).filter(Boolean);
    if (!lines.length) throw Error('没有可选的正文，请先填写内容。');
    const whole=replace?'替换为原文':item.excerptOnly?'加入可用正文':'加入全文';
    const full=(!replace||original)?button('full',whole):'';
    const d=dialog(item.title||'选择段落',`
      <p class="ed-help">${item.excerptOnly?'原文文件不可用，以下为条目中的文字。':'可按原文顺序选取多段，合并为一章。'}</p>
      <div class="ed-results"></div>
      <div class="ed-row ed-end">${full}${button('excerpt',replace?'仅保留所选段落':'加入选段','disabled','ed-main')}</div>`);
    const list=d.querySelector('.ed-results'), choose=d.querySelector('[data-ed="excerpt"]');
    let n=0;
    function more() {
      list.querySelector('button')?.remove();
      const part=lines.slice(n,n+100);
      list.insertAdjacentHTML('beforeend',part.map((s,k)=>`<label><input type="checkbox" value="${k+n}"><span>${esc(s)}</span></label>`).join(''));
      n+=part.length;
      if (n<lines.length) list.insertAdjacentHTML('beforeend',button('next-lines','继续加载段落'));
    }
    more();
    list.onclick=e=>{if(e.target.closest('[data-ed="next-lines"]')) more();};
    const selected=()=>Array.from(list.querySelectorAll('input:checked'),el=>lines[+el.value]);
    list.onchange=()=>{
      const count=selected().length;
      choose.disabled=!count;
      choose.textContent=`${replace?'仅保留所选':'加入选段'}（${count}）`;
    };
    function commit(whole) {
      const entry=whole ? {...item,kind:'article'} : {...item,kind:'excerpt',text:selected().join('\n\n')};
      if (replace) {
        if (!confirm('替换当前章节正文？其他章节不受影响。')) return;
        book.items[current]={...book.items[current],text:entry.text,kind:entry.kind};
        draw(); change(true);
      } else add([entry]);
    }
    choose.onclick=()=>commit(false);
    const all=d.querySelector('[data-ed="full"]');
    if (all) all.onclick=()=>commit(true);
  }
  async function sources(which) {
    const isPic=which==='pick' || which==='replace', isQuote=which==='quotes';
    const multi=isQuote && mode==='book';
    const heading=isPic?'选择图片':isQuote?'金句库':'选取馆藏文章';
    const d=dialog(heading,`<input type="search" placeholder="${isPic?'搜索图片':isQuote?'搜索金句、标签或来源':'搜索标题、分类或正文'}" aria-label="搜索${heading}">
      <div class="ed-results">正在读取…</div><div class="ed-row ed-end"></div>`,isPic?'photos':'');
    const search=d.querySelector('input'),list=d.querySelector('.ed-results'),end=d.querySelector('.ed-end');
    const live=()=>list.isConnected && d.open;
    let pool;
    if (isQuote) {
      const r=await fetch('/quotes',{cache:'no-store',redirect:'error'});
      if (!r.ok) throw Error('无法读取金句库，请稍后重试。');
      const data=await r.json();
      pool=(Array.isArray(data)?data:data.items||[]).filter(q=>clean(q.text));
    } else if (isPic) {
      if (typeof window.Atelier?.pictures==='function') pool=await window.Atelier.pictures();
      else pool=catalog().flatMap(r=>filesOf(r).map((f,n)=>({title:r.title+' · '+two(n+1),url:asset(f)})));
      pool=(pool||[]).filter(p=>localURL(p?.url));
    } else pool=catalog();
    if (!live()) return;
    const checked=new Set(), chunk=isPic?12:40;
    let matches=[],start=0;
    const option=entry=>{
      const title=str(entry.title)||'未命名';
      if (isPic) return `<img alt="" loading="lazy"><span>${esc(short(title))}</span>`;
      return `<span>${esc(isQuote?short(entry.text,128):title)}<small>${esc(isQuote?entry.source:entry.lib)}</small></span>`;
    };
    function footer() {
      end.innerHTML=`<div class="ed-inline">${button('prev-results','上一页',start?'':'disabled')}
        ${hint(matches.length ? (start+1)+'–'+Math.min(start+chunk,matches.length)+' / '+matches.length:'0')}
        ${button('next-results','下一页',start+chunk<matches.length?'':'disabled')}</div>`+
        (multi?button('add-quotes',`加入选集（${checked.size}）`,checked.size?'':'disabled','ed-main'):'');
    }
    async function thumbnails() {
      const queue=[...list.querySelectorAll('img')];
      async function next() {
        while (queue.length && live()) {
          const img=queue.shift();
          if (!img.isConnected) return;
          const {url}=matches[+img.closest('button').dataset.edResult];
          try {
            const blob=await pictureBlob(url);
            if (!live() || !img.isConnected) return;
            const src=URL.createObjectURL(blob);
            img.onload=img.onerror=()=>URL.revokeObjectURL(src);
            img.loading='eager'; img.src=src;
          } catch { img.alt='图片不可用'; }
        }
      }
      await Promise.all([next(),next(),next()]);
    }
    function show() {
      list.innerHTML=matches.slice(start,start+chunk).map((entry,k)=>
        multi ? `<label><input type="checkbox" value="${start+k}" ${checked.has(entry)?'checked':''}>${option(entry)}</label>` :
          button('result',option(entry),`data-ed-result="${start+k}"`)).join('') ||
          hint(pool.length?'没有匹配的内容。':isPic?'暂无图片，可以从本地选择。':isQuote?'还没有金句。':'暂无可用文章。');
      list.scrollTop=0;
      footer();
      if (isPic) thumbnails().catch(()=>{});
    }
    function filter() {
      start=0;
      const q=search.value.trim().toLowerCase();
      matches=q ? pool.filter(r=>[r.title,r.lib,r.source,r.text,r.tags?.join(' '),r.words,r.index,r.raw].some(s=>str(s).toLowerCase().includes(q))) : pool;
      show();
    }
    search.oninput=filter;
    filter();
    list.onchange=e=>{
      const entry=matches[+e.target.value];
      if (e.target.checked) checked.add(entry); else checked.delete(entry);
      footer();
    };
    end.onclick=e=>{
      const key=e.target.closest('button')?.dataset.ed;
      if (key==='add-quotes') add([...checked].map(q=>({kind:'quote',text:q.text,source:q.source})));
      if (key==='prev-results' || key==='next-results') {start+=key==='prev-results'?-chunk:chunk; show();}
    };
    list.onclick=async e=>{
      const btn=e.target.closest('button');
      if (!btn) return;
      const entry=matches[+btn.dataset.edResult];
      btn.disabled=true;
      try {
        if (isPic) {
          const data=await photo(entry.url);
          if (live()) applyPhoto(data,which==='replace',entry.title);
        } else if (isQuote) {
          poster.text=entry.text; poster.source=str(entry.source); draw(); change(true);
        } else {
          const article=await readArticle(entry);
          if (live()) paragraphs(article);
        }
      } catch (err) { if(live()) failure(err); }
      finally {btn.disabled=false;}
    };
  }
  function applyPhoto(data,replace,title='') {
    if (mode==='poster') {poster.image=data; draw(); change(true);}
    else if (replace) {book.items[current].image=data; draw(); change(true);}
    else add([{kind:'image',title:safeTitle(title)||'插图',image:data}]);
  }
  async function localPhoto(input) {
    const file=input.files[0], replace=input.dataset.edReplace==='yes';
    if (!file) return;
    input.value='';
    const target=book.items[current];
    notice('正在处理图片…');
    try {
      const data=await photo(file);
      if (!input.isConnected) return;
      if (replace && target!==book.items[current]) { notice('章节已切换，请重新选择图片。'); return; }
      applyPhoto(data,replace);
    } catch (e) { if(input.isConnected) failure(e); }
  }
  function input(e) {
    const key=e.target.dataset.edField;
    if (!key) return;
    const value=e.target.value;
    notice();
    if (mode==='poster') {
      if (e.target.type==='range') {
        poster[key]=+value;
        e.target.nextElementSibling.textContent=value+'%';
      } else poster[key]=value;
      paint();
    } else if (e.target.closest('.ed-sheet')) {
      const item=book.items[current];
      item[key]=value;
      if (key==='kind') selectChapter(current);
      else {
        find('.ed-count').textContent=clean(item.text).length;
        find('[data-ed-active] button span:nth-child(2)').textContent=titleOf(item);
      }
    } else {
      book[key]=key==='sources'?e.target.checked:value;
      if (!book.items.length && (key==='title'||key==='author')) find('.ed-editor').innerHTML=chapterUI();
    }
    change();
  }
  async function clicked(btn) {
    const {ed:key,edKey:field,edValue:value,edIndex:index}=btn.dataset;
    const item=book.items[current], n=Number(index);
    notice();
    switch (key) {
      case 'poster': case 'book':
        if (mode!==key) { mode=key; draw(); change(); }
        break;
      case 'choose':
        poster[field]=value;
        for(const el of root.querySelectorAll(`[data-ed-key="${field}"]`)) el.setAttribute('aria-pressed',el===btn);
        refreshPoster(); change(); break;
      case 'quotes': case 'pick': case 'catalog': case 'replace':
        await sources(key); break;
      case 'local': case 'replace-file': {
        const file=find('input[type=file]');
        file.dataset.edReplace=key==='replace-file'?'yes':'no'; file.click(); break;
      }
      case 'remove-bg': poster.image=''; draw(); change(true); break;
      case 'png': {
        const blob=await new Promise(resolve=>find('canvas').toBlob(resolve,'image/png'));
        download('金句海报','png',blob); break;
      }
      case 'write': add([{kind:'note'}]); find('.ed-sheet input').focus(); break;
      case 'edit': selectChapter(n,true); break;
      case 'up': case 'down': {
        const next=n+(key==='up'?-1:1);
        if (!book.items[next]) break;
        book.items.splice(next,0,book.items.splice(n,1)[0]);
        selectChapter(next); change(true); break;
      }
      case 'delete':
        if (confirm('从选集移除本章？馆藏和原文件会保留。')) {
          book.items.splice(current,1);
          selectChapter(Math.max(0,Math.min(current,book.items.length-1)));
          change(true);
        }
        break;
      case 'cut': paragraphs(item,true); break;
      case 'original': {
        const record=catalog().find(r=>r.id===item.articleId);
        if (!record) throw Error('馆藏中没有找到原文，仍可编辑当前正文。');
        const article=await readArticle(record);
        if (btn.isConnected && book.items[current]===item) paragraphs(article,true,true);
        break;
      }
      case 'to-poster': {
        const el=find('.ed-sheet textarea'), selection=clean(el.value.slice(el.selectionStart,el.selectionEnd));
        const text=selection||clean(item.text);
        if (!text || text.length>1000) throw Error('请在正文里选取不超过 1000 字的文字。');
        await launchPoster({text,source:item.source||item.title}); break;
      }
      case 'html': case 'md': case 'preview': exportBook(key); break;
      case 'reset':
        if (confirm('清空当前'+(mode==='book'?'选集':'海报')+'的本机草稿？此操作无法撤销。')) {
          if (mode==='book') {book=newBook(); current=0;}
          else poster={...newPoster(),text:''};
          draw(); change(true);
        }
        break;
    }
  }

  async function render() {
    const host=document.getElementById('app');
    if (!host) return;
    if (!mounted()) {
      root=document.createElement('section');
      root.id='ed-studio';
      root.setAttribute('aria-label','私人出版编辑器');
      host.append(root);
      root.addEventListener('input',input);
      root.addEventListener('change',e=>{ if(e.target.type==='file') localPhoto(e.target); });
      root.addEventListener('click',e=>{
        const btn=e.target.closest('[data-ed]');
        if (!btn || btn.closest('dialog')) return;
        clicked(btn).catch(failure);
      });
    }
    const target=root;
    ready ||= restore();
    await ready;
    if (target===root && mounted() && !find('.ed-top')) draw();
  }
  async function enter() {
    const id=++actionId;
    if (location.hash!=='#edition') {
      location.hash='#edition';
      // Let the application's popstate/hashchange handler mount its own intro first.
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if (location.hash!=='#edition' || id!==actionId) return false;
    await render();
    return id===actionId && mounted() && location.hash==='#edition';
  }
  async function launchPoster(options={}) {
    if (!await enter()) return;
    const text=str(options.text), source=str(options.source);
    if (clean(text)) poster={...poster,text,source};
    mode='poster';
    draw(); change(true);
    window.scrollTo(0,0);
  }
  async function projectItem(raw) {
    const item=itemOf(raw);
    if (item.kind==='image') {
      const url=localURL(raw.url) || (raw.path?asset(raw.path):'');
      item.image=url ? await photo(url).catch(()=>'') : '';
    } else if (item.kind==='article' && item.articleId) {
      const r=catalog().find(row=>row.id===item.articleId);
      if (r) {
        if (!item.title) item.title=str(r.title);
        // An article preview supplied by Projects may only be the catalogue description.
        const preview=clean(item.text);
        if (!preview || preview===clean(r.desc)) item.text=(await readArticle(r)).text || preview;
        if (!item.source) item.source=[r.lib,r.title].filter(Boolean).join(' · ');
      }
    }
    if (item.kind==='quote' && !item.source && item.title && item.title!=='金句') {
      item.source=item.title; item.title='';
    }
    return item;
  }
  async function launchBook(options={}) {
    if (!await enter()) return;
    mode='book'; draw(); window.scrollTo(0,0);
    const items=Array.isArray(options.items)?options.items:[];
    if (!items.length && !clean(options.title)) { change(); return; }
    const existing=book.items.length || clean(book.title+book.author+book.intro);
    const id=actionId;
    const d=dialog('从项目开始',existing?
      `<p>本机已有选集草稿「${esc(clean(book.title)||'私人选集')}」。要如何加入这份资料？</p>
      <div class="ed-inline ed-end">${button('new-project','替换草稿')}${button('append','追加到现有选集','','ed-main')}</div>`:'');
    async function importItems(append) {
      const body=d.querySelector('.ed-modal-body'), imported=[];
      for (const raw of items) {
        if (!d.open || !d.isConnected || actionId!==id) return;
        body.textContent=`正在整理　${imported.length+1} / ${items.length}`;
        imported.push(await projectItem(raw||{}));
      }
      if (!d.open || !d.isConnected || actionId!==id) return;
      if (!append) book={...newBook(),title:safeTitle(options.title)};
      add(imported);
      if (imported.some(i=>i.kind==='image'?!i.image:!clean(i.text))) notice('部分章节缺少正文或本机图片，请补充后导出。');
    }
    if (!existing) { await importItems(false); return; }
    d.querySelector('[data-ed="append"]').onclick=()=>importItems(true).catch(failure);
    d.querySelector('[data-ed="new-project"]').onclick=()=>{
      if (confirm('替换当前选集草稿？尚未导出的内容将丢失。')) importItems(false).catch(failure);
    };
  }
  return {render,poster:launchPoster,book:launchBook};
})();
