/* Offline Markdown editor. Keep the source string authoritative, including
   front matter, comments, unknown HTML, fences, image paths and whitespace. */
(() => {
'use strict';
if (!window.OTT_DATA || !window.marked || !app) return;
const brush = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14c-3-1-5 1-5 4 0 1-1 2-2 2 6 2 10-1 9-4zM9 14l9-11c2-2 5 1 3 3l-10 10"/></svg>';
const extensions = /<span style="(?:color|background-color|font-size):|<div data-archive-columns="[23]">/;
const stylePattern = /^(?:(?:color|background-color):#[a-fA-F0-9]{6}|font-size:(?:1[02468]|2[0248]|3[26]|40)px)$/;
const styleTag = /<span style="([^"\n]*)">/g;
const baseMarkdown = markdown;

// Existing reader strips raw HTML. Only the exact editor formatting tokens
// survive here. Never pass arbitrary HTML, URLs or CSS through the preview.
function richMarkdown(raw, r) {
  if (!extensions.test(raw)) return baseMarkdown(raw, r);
  const renderer = new marked.Renderer();
  renderer.html = ({text}) => {
    const tag = text.trim();
    if (/^<br\s*\/?>$/i.test(tag)) return '<br>';
    if (/^<(?:\/?div|\/span|div data-archive-columns="[23]")>$/.test(tag)) return tag;
    const style = tag.match(/^<span style="([^"]*)">$/)?.[1];
    return stylePattern.test(style) ? '<span style="' + style + '">' : '';
  };
  renderer.link = ({href, tokens}) => {
    const label = renderer.parser.parseInline(tokens);
    return /^https?:\/\//i.test(href)
      ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(href) + '">' + label + '</a>' : label;
  };
  renderer.image = ({href, text}) => {
    let name = href.split('/').pop();
    try { name = decodeURIComponent(name); } catch {}
    const file = r.assets?.[href] || r.images.find(f => f.split('/').pop() === name);
    return typeof file === 'string'
      ? '<img loading="lazy" src="' + esc(urlFor(file)) + '" alt="' + esc(text) + '">' : '';
  };
  const source = normal(raw).replace(/^([一二三四五六七八九十]+、[^\n]{3,40})$/gm,'## $1')
    .replace(/^> 原文链接：<https?:\/\/[^\n]+\n+/, '');
  return marked.parse(source, {renderer, gfm:true, async:false});
}
markdown = richMarkdown;

// The private temporary reader removes all style attributes. Transport only
// the approved values through its existing sanitizer, leaving media/math intact.
if (typeof Blocks !== 'undefined') {
  const render = Blocks.render;
  Blocks.render = (box, r, mode) => {
    if (mode !== 'raw' || !extensions.test(r.raw)) return render(box, r, mode);
    const raw = r.raw.replace(styleTag, (tag, style) => stylePattern.test(style)
      ? '<span data-d-align="mde-' + encodeURIComponent(style) + '">' : tag);
    render(box, {...r, raw}, mode);
    for (const el of box.querySelectorAll('span[data-d-align^="mde-"]')) {
      const style = el.dataset.dAlign.slice(4).replace('%3A', ':').replace('%23','#');
      if (stylePattern.test(style)) el.setAttribute('style', style);
      el.removeAttribute('data-d-align');
    }
    for (const el of box.querySelectorAll('code')) {
      if (el.textContent.includes('data-d-align="mde-'))
        el.textContent = el.textContent.replace(/data-d-align="mde-([^"]+)"/g, (_,s) => 'style="'+s.replace('%3A', ':').replace('%23','#')+'"');
    }
  };
}

// The shared edition has no /shelf registry. A file selected explicitly by
// the user stays in the browser, never in the search sources or HTTP adapter.
// File handles distinguish equal basenames. Backups live in this site's IDB.
async function temporaryFile(handle) {
  if (!/\.(md|markdown)$/i.test(handle.name) || /^蒸馏\.md$/i.test(handle.name))
    throw new Error('请选择普通 Markdown 文件，蒸馏请从馆藏打开');
  const db = await new Promise((resolve,reject) => {
    const req = indexedDB.open('muse-md-editor',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files',{keyPath:'id'}).createIndex('name','name');
      req.result.createObjectStore('history');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  function store(name, update, fn) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(name,update?'readwrite':'readonly');
      const req = fn(tx.objectStore(name));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  const id = await navigator.locks.request('mde-picker', async () => {
    const matches = await store('files',false, s => s.index('name').getAll(handle.name));
    for (const file of matches) if (await file.handle.isSameEntry(handle)) return file.id;
    return store('files',true, s => s.add({id:crypto.randomUUID(),name:handle.name,handle}));
  });
  async function hash(bytes) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(digest, n => n.toString(16).padStart(2,'0')).join('');
  }
  async function read() {
    const file = await handle.getFile();
    if (file.size > 4194304) throw new Error('文档超过 4 MiB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const raw = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(raw) || /<!-- distilled:/.test(raw))
      throw new Error('此文件无法安全编辑，请从馆藏打开');
    const text = raw.replace(/\r\n?/g,'\n');
    return {bytes,raw,text,revision:await hash(bytes)};
  }
  function verify(actual,expected) {
    if (actual !== expected) throw Object.assign(new Error('文件已在别处更新，请先比较版本。'),{conflict:true});
  }
  async function perform(op, extra) {
    let disk = await read();
    let versions = await store('history',false,s=>s.get(id)) || [];
    if (op !== 'open') {
      verify(disk.revision,extra.revision);
      let bytes;
      if (op === 'rollback') {
        const item = versions.find(v=>v.id === extra.backupId);
        if (!item || await hash(item.bytes) !== item.revision) throw new Error('备份校验失败');
        bytes = item.bytes;
      } else {
        const text = extra.text;
        if (!text.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]|<!-- distilled:/.test(text))
          throw new Error('请检查空文档、控制字符或蒸馏标记');
        const bom = disk.bytes[0]===239 && disk.bytes[1]===187 && disk.bytes[2]===191;
        const endings = disk.raw.match(/\r\n?|\n/g) || [];
        const lines = text.split('\n');
        if (new Set(endings).size > 1 && lines.length !== endings.length+1)
          throw new Error('此临时文件混用了多种换行格式，请先下载副本，原文件未改动');
        const newline = endings[0] || '\n';
        const value = lines.map((line,i) => i===lines.length-1 ? line : line+(endings[i] || newline)).join('');
        bytes = new TextEncoder().encode((bom?'\ufeff':'')+value);
        if (bytes.length > 4194304) throw new Error('文档超过 4 MiB，未保存');
      }
      const revision = await hash(bytes);
      if (revision !== disk.revision) {
        versions.unshift({id:crypto.randomUUID(),time:new Date().toISOString(),revision:disk.revision,bytes:disk.bytes});
        versions = versions.slice(0,10);
        await store('history',true,s=>s.put(versions,id));
        const stream = await handle.createWritable();
        try {
          await stream.write(bytes);
          verify((await read()).revision,extra.revision);
          await stream.close();
        } catch (e) { await stream.abort().catch(()=>{}); throw e; }
        disk = await read();
        verify(disk.revision,revision);
      }
    }
    return {text:disk.text,revision:disk.revision,document:id,backups:versions.map(({bytes,...item})=>item)};
  }
  return {kind:'entry',record:{title:handle.name,temp:true,images:[]},close:()=>db.close(),
    run:(op,extra)=>navigator.locks.request('mde-file-'+id,()=>perform(op,extra))};
}

if (typeof Muse === 'undefined' && window.showOpenFilePicker && navigator.locks) {
  new MutationObserver(() => {
    const list = more.querySelector('.menu-list');
    if (!list || list.querySelector('.mde-open-file')) return;
    const button = document.createElement('button');
    button.className = 'mde-open-file';
    button.textContent = '打开临时 Markdown…';
    button.onclick = async e => {
      e.stopPropagation();
      if (pending || active) return;
      closeMore();
      pending = true;
      let target;
      try {
        const [file] = await showOpenFilePicker({multiple:false,excludeAcceptAllOption:true,
          types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown']}}]});
        if (await file.requestPermission({mode:'readwrite'}) !== 'granted') throw new Error('未获得此文件的读写权限');
        target = await temporaryFile(file);
        const {createEditor}=await import('./md-rich.js');
        editor(target,await target.run('open'),createEditor);
      } catch (e) {
        target?.close();
        if (e.name !== 'AbortError') toast('无法打开 Markdown · '+e.message);
      } finally {pending = false;}
    };
    list.prepend(button);
  }).observe(more,{childList:true});
}

async function request(target, op, extra = {}) {
  if (target.run) return target.run(op, extra);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch('/md-editor', {method:'POST', signal:controller.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op, id:target.id, kind:target.kind, ...extra})});
    const result = await response.json();
    if (!response.ok || !result.ok) throw Object.assign(new Error(result.error || '编辑服务不可用'), {conflict:!!result.conflict});
    return result;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('保存服务响应超时，请检查连接');
    if (e instanceof TypeError || e instanceof SyntaxError) throw new Error('无法连接编辑服务，请检查本地服务后重试');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function targetFor(r) {
  if (!r) return null;
  const kind = ({raw:'entry', literal:'entry', full:'full', note:'note'})[current];
  if (!kind) return null;
  const path = r.local?.[kind] || (kind === 'note' && r.hasNote ? '蒸馏.md' : '');
  return /\.(?:md|markdown)$/i.test(path) ? {id:r.id, kind} : null;
}

let active = null, pending = false, lastFull = '', fullTicket = 0;
function publish(target, data) {
  const r = records.get(target.id);
  if (!r || target.run) return;
  const old = {...r}, oldModes = modes;
  if (target.kind === 'full') {
    (window.OTT_FULL ||= {})[r.id] = data.text;
  } else {
    if (target.kind === 'note') r.note = data.text.trim();
    else r.raw = data.text;
    Object.assign(r, data.attachments || {});
    Object.assign(r, rowFor(r));
    if (r.temp && readId===r.id) window.FreeRead?.logArticle(r);
    if (data.collectionWarning) toast('已保存正文，收藏索引更新失败，请重新收藏');
  }
  textCache.clear();
  if (readId !== r.id || !current) return;
  updateReader(old, oldModes);
  syncTitle(r);
}
function syncTitle(r) {
  const heading = app.querySelector('.sheet > h1');
  if (heading && heading.textContent !== r.title) {
    heading.textContent = r.title;
    document.title = r.title + ' · 灵感收藏馆';
  }
}
async function synchronize(target, data) {
  if (target.run) return;
  if (target.kind === 'full') fullTicket++;
  publish(target, data);
  if (!records.get(target.id)?.temp) {
    // Ask the host for the actual refreshed rows (title, labels, staleness,
    // attachments, search fields), even if its periodic watch is busy.
    const from = OTT_DATA.rev;
    const x = await api('changes?from=' + encodeURIComponent(from));
    if (from === OTT_DATA.rev && (x.rev !== from || x.archiveRev !== OTT_DATA.archiveRev)) {
      applySnapshot(x);
      if (x.entries) await loadFull();
    }
    if (target.kind === 'full') publish(target, data);
    const r = records.get(readId);
    if (r) syncTitle(r);
  }
}
function mount() {
  const r = records.get(readId), target = targetFor(r);
  const start = app.querySelector('.article-text > button.mde-start');
  if (start && !start.onclick) {
    start.insertAdjacentHTML('afterbegin', brush);
    start.onclick = e => { e.stopPropagation(); openEditor(); };
  }
  for (const aa of app.querySelectorAll('.read-side > button.type, .utilities > button.type')) {
    let button = aa.nextElementSibling;
    if (!button?.matches('.mde-brush')) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'mde-brush';
      button.title = '编辑正文';
      button.setAttribute('aria-label', button.title);
      button.innerHTML = brush;
      button.onclick = e => { e.stopPropagation(); openEditor(); };
      aa.after(button);
    }
    button.hidden = !target;
  }
  // The private full.js is a generated cache and can predate a save. Reconcile
  // the live source once per reader/revision without ever writing that cache.
  if (!r || !current || !/\.(md|markdown)$/i.test(r.local?.full || '')) {
    lastFull = '';
    return;
  }
  const key = r.id + ':' + OTT_DATA.rev;
  if (key === lastFull) return;
  lastFull = key;
  const ticket = ++fullTicket, full = {id:r.id, kind:'full'};
  request(full, 'open').then(data => {
    if (ticket === fullTicket && readId === r.id && lastFull === key && data.text !== window.OTT_FULL?.[r.id])
      publish(full, data);
  }).catch(() => {}); // A missing source leaves the cached reading view usable.
}
const observer = new MutationObserver(mount);
observer.observe(app, {childList:true, subtree:true});
if (current && extensions.test(modes[current] || '')) changeMode(current);
mount();

const headings=['正文','一级标题','二级标题','三级标题','四级标题','五级标题','六级标题'];
const sizes=[12,14,16,18,20,22,24,28,32,36,40];
const glyph = d=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
const down=glyph('M7 10l5 5 5-5');
const tools=[
  ['undo','撤销 · Ctrl Z',glyph('M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2')],
  ['redo','重做 · Ctrl Y',glyph('M15 5l5 5-5 5m5-5H10a6 6 0 0 0-6 6v2')],null,
  ['heading','段落样式','<span>正文</span>'+down],['size','文字大小','<span>字号</span>'+down],null,
  ['bold','加粗 · Ctrl B','<b>B</b>'],['italic','斜体 · Ctrl I','<i>I</i>'],['strike','删除线','<s>S</s>'],
  ['color','文字颜色','<span>A</span>'],['highlight','高亮',glyph('m5 14 8-10 7 6-8 10-7-6ZM5 14l-2 4 3 2 4-2m-3-7 7 6')],null,
  ['bullet','无序列表',icon('list')],['number','有序列表',glyph('M3 5l1-1v5m-1 0h2M3 15c0-2 3-2 3 0 0 1-3 3-3 4h3M10 6h11M10 12h11M10 18h11')],
  ['task','任务列表',glyph('M20 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M8 11l4 4 9-10')],
  ['quote','引用',glyph('M4 14h6V7H4v7q0 4 5 5m5-5h6V7h-6v7q0 4 5 5')],null,
  ['link','链接 · Ctrl K',glyph('M9 15l6-6M10 7l3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3')],
  ['columns','分栏',glyph('M3 4h18v16H3zM12 4v16')],['table','表格',glyph('M3 4h18v16H3zM3 10h18M3 15h18M12 10v10')],
  ['code','行内代码',glyph('m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16')],
  ['fence','代码块',glyph('M3 3h18v18H3zM10 9l-3 3 3 3m4-6 3 3-3 3')],['rule','分隔线',glyph('M3 12h18')]
];
const popups=['heading','size','color','highlight','link','history'];
function toolbar() {
  return tools.map(tool=>{
    if (!tool) return '<span class="mde-sep"></span>';
    const [key,label,body]=tool;
    const popup=popups.includes(key)?' aria-expanded="false" aria-haspopup="dialog"':'';
    return '<button type="button" data-action="'+key+'" title="'+label+'" aria-label="'+label+'"'+popup+'>'+body+'</button>';
  }).join('');
}
function template() {
  return `<div class="mde-head">
    <span class="mde-emblem">${brush}</span>
    <div class="mde-name"><strong></strong><span></span></div>
    <span class="mde-state" role="status"></span>
    <button data-action="history" title="查看本地备份" aria-haspopup="dialog" aria-expanded="false">${icon('clock',16)}历史</button>
    <button data-action="save" title="立即保存 · Ctrl S">保存</button>
    <button data-action="close" class="mde-done">完成</button>
  </div>
  <div class="mde-tools" role="toolbar" aria-label="正文格式">${toolbar()}</div>
  <div class="mde-options" role="dialog" hidden></div>
  <div class="mde-alert" role="alert" hidden></div>
  <div class="mde-grid">
    <div class="mde-page"></div>
    <section class="mde-disk" hidden><div class="mde-caption">磁盘最新版本 · 只读</div><div class="mde-plain"></div></section>
  </div>
  <div class="mde-foot">
    <span class="mde-count"></span>
    <button data-action="download" title="另存当前草稿为 Markdown">${glyph('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}下载副本</button>
  </div>`;
}

function drafts(documentId) {
  const prefix = 'muse:md-editor:v1:'+documentId+':';
  const key = prefix+crypto.randomUUID();
  let storage;
  try { storage = privateMode() ? sessionStorage : localStorage; } catch {}
  function drop(item = key) {
    try { storage.removeItem(item); } catch {}
  }
  return {
    write(text, revision) {
      try { storage.setItem(key, JSON.stringify({text, revision, time:Date.now()})); return true; }
      catch { return false; }
    },
    drop,
    list() {
      const items = [];
      try {
        for (const k of Object.keys(storage)) {
          if (!k.startsWith(prefix) || k === key) continue;
          const raw = storage.getItem(k);
          try {
            const item = JSON.parse(raw);
            if (typeof item?.text === 'string' && typeof item.revision === 'string')
              items.push({...item, key:k, raw});
          } catch {}
        }
      } catch {}
      return items.sort((a,b) => b.time-a.time);
    },
    removeUnchanged(item) {
      try { if (storage.getItem(item.key) === item.raw) drop(item.key); } catch {}
    }
  };
}

async function openEditor() {
  const target = targetFor(records.get(readId));
  if (!target || active || pending) return;
  pending = true;
  try {
    const [data,{createEditor}]=await Promise.all([request(target,'open'),import('./md-rich.js')]);
    if (readId !== target.id || targetFor(records.get(readId))?.kind !== target.kind) return;
    editor(target,data,createEditor);
  } catch (e) { toast(e.message); }
  finally { pending = false; }
}

function editor(target,data,createEditor) {
  const dialog = document.createElement('dialog');
  dialog.id = 'md-editor';
  dialog.setAttribute('aria-label','编辑正文');
  dialog.innerHTML = template();
  const find = selector => dialog.querySelector(selector);
  const host=find('.mde-page'), diskView=find('.mde-disk'), bar=find('.mde-options');
  const status = find('.mde-state'), notice = find('.mde-alert'), history = find('[data-action=history]');
  const draft = drafts(data.document);
  let buffer = data, conflict = false, error = '', latest = null, busy = null, savedDraft = false;
  let timer, closing = false, restoring = false, loadedDraft, compareTicket = 0;
  let syncWarning = false;
  const dirty = () => edit.value !== buffer.text;
  const r = target.record || records.get(target.id);
  if (typeof prefs!=='undefined') {
    dialog.dataset.readFace=prefs.face;
    dialog.style.setProperty('--mde-size',Math.max(15,Math.min(30,Number(prefs.size)||19))+'px');
    dialog.style.setProperty('--mde-half',Math.max(240,Math.min(435,(Number(prefs.width)||680)/2))+'px');
  }
  find('.mde-name strong').textContent = r.title;
  const label = target.kind === 'note' ? '蒸馏' : target.kind === 'entry' && r.local?.full ? '条目' : '原文';
  find('.mde-name span').textContent = (r.temp ? '临时阅读' : r.id)+' · '+label;
  const edit=createEditor(host,buffer.text,r,changed,reflect);
  function reflect() {
    const ctx=edit.context;
    for (const key of ['bold','italic','strike','code','bullet','number','task','quote','fence','link']) {
      const button=find('[data-action="'+key+'"]');
      button.setAttribute('aria-pressed',String(!!ctx[key]));
    }
    find('[data-action=heading] span').textContent=headings[ctx.heading];
    find('[data-action=size] span').textContent=ctx.size?.slice(0,-2) || '字号';
    for (const key of ['color','highlight']) {
      const button=find('[data-action="'+key+'"]');
      button.style.setProperty('--last-ink',ctx[key] || '');
      button.setAttribute('aria-pressed',String(!!ctx[key]));
    }
  }
  function describe(text, state) {
    status.textContent = text;
    status.dataset.state = state;
  }
  function controls() {
    edit.controls(dialog); reflect();
    history.disabled = !buffer.backups.length || !!busy || dirty() || restoring;
    history.title = dirty() ? '保存后可回滚' : buffer.backups.length ? '查看最近 10 次保存前的备份' : '还没有历史备份';
    find('.mde-count').textContent = edit.count.toLocaleString()+' 字';
    find('[data-action=save]').disabled = !!busy || restoring || conflict;
  }
  function buttons(message, choices) {
    notice.replaceChildren();
    const label = document.createElement('span');
    label.textContent = message;
    notice.append(label);
    for (const [label, callback] of choices) {
      const button = document.createElement('button');
      button.textContent = label; button.onclick = callback;
      notice.append(button);
    }
    notice.hidden = false;
  }
  function hideNotice() { notice.hidden = true; notice.replaceChildren(); }
  function protect() {
    if (!dirty() && !busy) { draft.drop(); savedDraft = false; }
    else savedDraft = draft.write(edit.value,buffer.revision);
  }
  function changed() {
    clearTimeout(timer);
    protect(); controls();
    if (busy || latest) return;
    if (conflict) return failure();
    if (!dirty()) {
      error = ''; loadedDraft = null; hideNotice(); describe('已保存','ok'); return;
    }
    if (error) return failure();
    if (loadedDraft) return;
    hideNotice();
    describe(savedDraft ? '等待保存…' : '草稿仅在本页','dirty');
    timer = setTimeout(() => flush(), 950);
  }
  function failure() {
    if (latest) return;
    describe(conflict ? '版本冲突' : '保存失败','error');
    const choices = [];
    if (conflict) choices.push(['对比磁盘版', compare]);
    else choices.push(['重试', () => flush()]);
    if (savedDraft) choices.push(['保留草稿并关闭', () => dispose(true)]);
    choices.push(['下载副本', download]);
    if (!savedDraft) choices.push(['放弃修改', () => {if (confirm('确定放弃尚未保存的修改？')) dispose(false);}]);
    buttons(error + (savedDraft ? ' 草稿已留在本机。' : ' 请先下载副本。'), choices);
  }
  async function compare() {
    const ticket = ++compareTicket;
    let disk;
    try { disk = await request(target,'open'); }
    catch (e) { error = e.message; failure(); return; }
    if (ticket !== compareTicket || !dialog.open) return;
    latest = disk;
    const plain=find('.mde-plain');
    plain.innerHTML=richMarkdown(disk.text,r);
    if (!plain.textContent.trim()) plain.textContent='该版本没有可预览的正文';
    diskView.hidden=false;
    find('.mde-grid').classList.add('mde-comparing');
    edit.focus();
    buttons('当前草稿仍可编辑，核对磁盘版后再保存。', [
      ['保存合并稿', () => {
        if (!confirm('使用当前草稿保存？会先备份磁盘上的版本。')) return;
        buffer = disk; endCompare(); protect(); controls();
        if (dirty()) flush();
        else {publish(target,disk); describe('已载入磁盘版','ok');}
      }],
      ['采用磁盘版', () => {
        if (!confirm('放弃本次草稿并载入磁盘最新内容？')) return;
        edit.reset(disk.text); buffer=disk; endCompare();
        draft.drop(); if (loadedDraft) draft.removeUnchanged(loadedDraft);
        loadedDraft = null;
        publish(target,disk); describe('已载入磁盘版','ok'); controls();
      }],
      ['取消', () => { endCompare(); conflict = true; error = '版本冲突'; failure(); }]
    ]);
  }
  function endCompare() {
    compareTicket++; error = ''; conflict = false; latest = null;
    diskView.hidden=true;
    find('.mde-plain').replaceChildren();
    find('.mde-grid').classList.remove('mde-comparing');
    hideNotice();
  }
  async function commit(backupId) {
    do {
      const text = edit.value;
      describe(backupId ? '正在回滚…' : '正在保存…','saving');
      let result;
      try {
        result = await request(target, backupId ? 'rollback' : 'save',
          {revision:buffer.revision, ...(backupId ? {backupId} : {text})});
      } catch (e) {
        error = e.message; conflict = !!e.conflict;
        protect(); failure(); return false;
      }
      buffer = result;
      if (backupId || edit.value === text) {
        if (backupId || edit.value!==result.text) edit.reset(result.text);
        draft.drop();
        if (loadedDraft) draft.removeUnchanged(loadedDraft);
        loadedDraft = null;
      } else protect();
      try { await synchronize(target,result); syncWarning = false; }
      catch { syncWarning = true; }
      backupId = null;
    } while (dirty() && !edit.composing);
    if (dirty()) return false;
    draft.drop();
    describe(syncWarning ? '已保存 · 请刷新阅读页' : '已自动保存','ok');
    controls();
    return true;
  }
  async function flush(backupId = null) {
    clearTimeout(timer);
    if (busy) return busy;
    if (edit.composing || conflict) return false;
    if (!dirty() && !backupId) {
      if (!error) describe('已保存','ok');
      return true;
    }
    error = '';
    hideNotice();
    // A pending autosave must not dismiss the link field or colour picker.
    if (backupId) dismiss();
    restoring = !!backupId;
    edit.readOnly = restoring || closing;
    busy = commit(backupId);
    controls();
    try { return await busy; }
    finally {
      busy = null; restoring = false; edit.readOnly = closing;
      controls();
    }
  }
  function dispose(keep) {
    clearTimeout(timer);
    if (!keep) draft.drop();
    if (keep && loadedDraft && savedDraft) draft.removeUnchanged(loadedDraft);
    window.removeEventListener('beforeunload', beforeUnload);
    document.removeEventListener('visibilitychange', background);
    resize.disconnect(); edit.destroy();
    dialog.close(); dialog.remove(); target.close?.(); active = null;
    if (syncWarning) toast('已写入文件，请刷新阅读页以更新显示');
  }
  async function finish() {
    if (closing || edit.composing) return;
    if (latest) { endCompare(); conflict = true; error = '版本冲突'; return failure(); }
    if (error && dirty()) return failure();
    if (error && !dirty() && !busy) return dispose(false);
    closing = true; edit.readOnly = true;
    try {
      if (await flush() && !dirty()) dispose(false);
    } finally { closing = false; edit.readOnly = restoring; }
  }
  function beforeUnload(e) {
    if (dirty() || busy || edit.composing) {
      protect(); e.preventDefault(); e.returnValue = true;
    }
  }
  function background() {
    if (document.hidden && dirty() && !error && !loadedDraft && !edit.composing) flush();
  }
  function download() {
    const a = document.createElement('a');
    a.download = r.title.replace(/[\\/:*?"<>|]/g,'_')+'-'+target.kind+'.md';
    a.href = URL.createObjectURL(new Blob([edit.value], {type:'text/markdown;charset=utf-8'}));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),30000);
  }
  function dismiss(refocus=false) {
    if (bar.hidden) return;
    const previous=find('[data-action="'+bar.dataset.for+'"]');
    previous?.setAttribute('aria-expanded','false');
    bar.hidden=true; bar.replaceChildren(); delete bar.dataset.for;
    if (refocus) edit.focus();
  }
  function place() {
    if (bar.hidden) return;
    const anchor=find('[data-action="'+bar.dataset.for+'"]');
    const rect=anchor.getBoundingClientRect(), box=dialog.getBoundingClientRect();
    if (rect.right<box.left || rect.left>box.right) return dismiss();
    let left=rect.left+rect.width/2-box.left-bar.offsetWidth/2;
    const top=rect.bottom-box.top+7;
    // Keep a selected phrase near the top of the page visible behind the palette.
    const sel=window.getSelection();
    if (['color','highlight'].includes(bar.dataset.for) && sel?.rangeCount && !sel.isCollapsed && host.contains(sel.anchorNode)) {
      const selection=sel.getRangeAt(0).getBoundingClientRect();
      if (selection.top<box.top+top+bar.offsetHeight && selection.bottom>box.top+top &&
          selection.right>box.left+left && selection.left<box.left+left+bar.offsetWidth) {
        const right=selection.right-box.left+12, before=selection.left-box.left-bar.offsetWidth-12;
        if (right+bar.offsetWidth+8<dialog.clientWidth && (before<8 || right-left<left-before)) left=right;
        else if (before>=8) left=before;
      }
    }
    bar.style.left=Math.max(8,Math.min(dialog.clientWidth-bar.offsetWidth-8,left))+'px';
    bar.style.top=top+'px';
    bar.style.maxHeight=Math.max(65,dialog.clientHeight-top-10)+'px';
  }
  function options(action) {
    const same=bar.dataset.for===action;
    dismiss();
    if (same) return edit.focus();
    const trigger=find('[data-action="'+action+'"]');
    const keyboard=trigger.matches(':focus-visible');
    const selected=edit.context[action];
    trigger.setAttribute('aria-expanded','true');
    bar.dataset.for=action;
    bar.setAttribute('aria-label',trigger.title);
    bar.hidden=false;
    const apply=value=>{dismiss();edit.format(action,value);};
    function choice(label,value,body,active=false) {
      const button=document.createElement('button');
      button.type='button';
      button.title=label;button.setAttribute('aria-label',label);
      if (active) button.setAttribute('aria-pressed','true');
      button.textContent=body;
      button.onmousedown=e=>e.preventDefault();
      button.onclick=()=>apply(value);
      bar.append(button);
      return button;
    }
    if (action==='history') {
      bar.innerHTML='<label>保存前的备份<select aria-label="备份时间"></select></label><button>回滚</button>';
      const select=bar.querySelector('select');
      for (const item of buffer.backups) {
        const label=new Date(item.time).toLocaleString('zh-CN',{hour12:false})+' · '+item.revision.slice(0,6);
        select.add(new Option(label,item.id));
      }
      bar.querySelector('button').onclick=()=>{
        if (dirty() || busy) return;
        if (confirm('恢复到选定的备份？当前版本也会先备份。')) flush(select.value);
      };
    } else if (action==='link') {
      bar.innerHTML='<input type="url" placeholder="https://" aria-label="链接网址"><button>应用</button>';
      const input=bar.querySelector('input');
      input.value=selected;
      const insert=()=>{
        try {
          const url=new URL(input.value.trim());
          if (!/^https?:$/.test(url.protocol)) throw new Error();
          apply(url.href.replaceAll('(','%28').replaceAll(')','%29'));
        } catch {input.setCustomValidity('请输入有效的 http 或 https 网址');input.reportValidity();}
      };
      input.oninput=()=>input.setCustomValidity('');
      bar.querySelector('button').onclick=insert;
      if (selected) choice('移除链接','','移除');
      input.onkeydown=e=>{if (e.key==='Enter' && !e.isComposing) {e.preventDefault();insert();}};
    } else if (action==='heading') {
      headings.forEach((text,i)=>choice(text,i,text,i===selected));
    } else if (action==='size') {
      choice('默认字号','','默认',!selected);
      sizes.forEach(n=>choice(n+' px',n,n,selected===n+'px'));
    } else {
      const light=action==='highlight';
      const colors=light
        ? ['#f7d989','#abddc2','#aed6f9','#f5b5af','#d7bcf4','#f7eac5','#d4eddd','#d5e8f7','#fad8ce','#e9d9f7']
        : ['#cb644b','#c58c2d','#3da081','#549adf','#ac80d1','#ed9e88','#efc780','#78c4ac','#99c7ea','#d0acec'];
      for (const color of colors) {
        const s=choice(color,color,'',selected===color);
        s.className='mde-swatch';s.style.setProperty('--swatch',color);
      }
      const footer=document.createElement('div');
      footer.className='mde-colortail';
      const clear=choice(light?'清除高亮':'清除颜色','',light?'清除高亮':'清除颜色');
      const custom=document.createElement('input');
      custom.type='color';custom.value=selected||colors[0];
      custom.title='自定义颜色';custom.setAttribute('aria-label',custom.title);
      custom.onchange=()=>apply(custom.value);
      footer.append(clear,custom);bar.append(footer);
    }
    place();
    if (action==='link') {const input=bar.querySelector('input');input.focus();input.select();}
    else if (keyboard) (bar.querySelector('[aria-pressed=true]')||bar.querySelector('button,select'))?.focus({preventScroll:true});
  }
  function command(action) {
    if (action==='close') return finish();
    if (action==='download') return download();
    if (closing || restoring || edit.composing) return;
    if (action==='save') return flush();
    if (popups.includes(action)) return options(action);
    dismiss();
    edit.format(action);
  }
  function offerDraft() {
    const items = draft.list().filter(item => item.text !== buffer.text);
    if (!items.length) return;
    const item = items[0];
    const stale = item.revision !== buffer.revision;
    buttons('发现本机草稿 · '+new Date(item.time).toLocaleString()+(stale ? ' · 磁盘内容已变化' : ''), [
      ['恢复草稿', () => {
        if (dirty() || busy) return;
        hideNotice(); loadedDraft = item;
        edit.reset(item.text);
        conflict = stale;
        // Recovery alone never overwrites the current document.
        error = stale ? '请核对磁盘最新版本。' : '';
        protect(); controls(); edit.focus();
        if (stale) { failure(); compare(); }
        else {
          describe('已恢复草稿','dirty');
          buttons('已恢复草稿，确认后再保存。', [['确认保存', () => flush()],['保留草稿并关闭', () => dispose(true)]]);
        }
      }],
      ['忽略', hideNotice],
      ['删除这份草稿', () => {
        if (confirm('仅删除选中的本机草稿？')) { draft.removeUnchanged(item); hideNotice(); offerDraft(); }
      }]
    ]);
  }

  dialog.addEventListener('pointerdown', e=>{
    if (!bar.hidden && !bar.contains(e.target) && !e.target.closest('[data-action="'+bar.dataset.for+'"]')) dismiss();
  });
  dialog.addEventListener('mousedown',e=>{
    if (e.target.closest('.mde-tools button') || e.target.closest('.mde-head button')) e.preventDefault();
  });
  dialog.addEventListener('click', e=>{
    e.stopPropagation();
    const button=e.target.closest('button[data-action]');
    if (button) command(button.dataset.action);
  });
  // Handle Escape before the editor interprets it as "select parent block".
  dialog.addEventListener('keydown',e=>{
    if (e.key!=='Escape' || e.isComposing || edit.composing) return;
    e.preventDefault(); e.stopPropagation();
    if (bar.hidden) finish();
    else dismiss(true);
  },true);
  dialog.addEventListener('keydown', e=>{
    e.stopPropagation();
    if (e.defaultPrevented || e.isComposing || edit.composing) return;
    if (!bar.hidden && bar.contains(e.target) && e.target.matches('button') && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const buttons=[...bar.querySelectorAll('button')];
      const width=bar.querySelector('.mde-swatch')?5:bar.dataset.for==='size'?3:1;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-width,ArrowDown:width}[e.key];
      buttons[(buttons.indexOf(e.target)+step+buttons.length)%buttons.length]?.focus();
      return;
    }
    if (!e.ctrlKey && !e.metaKey) return;
    const key=e.key.toLowerCase();
    if (key==='s' || key==='k' && host.contains(e.target)) {e.preventDefault();command(key==='s'?'save':'link');}
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();if (!bar.hidden) dismiss(true);else finish();});
  find('.mde-tools').addEventListener('scroll',place);
  const resize=new ResizeObserver(place);
  resize.observe(dialog);
  window.addEventListener('beforeunload',beforeUnload);
  document.addEventListener('visibilitychange',background);
  document.body.append(dialog); dialog.showModal(); active=dialog;
  edit.focus();describe('已同步','ok');controls();offerDraft();
}
})();
