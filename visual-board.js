/* Standalone local image tools. The host owns navigation and all writes. */
(() => {
  'use strict';

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const number = i => String(i + 1).padStart(2, '0');
  const errorText = e => e?.message || (typeof e === 'string' && e) || '请稍后重试';
  const paths = {
    close: 'M6 6l12 12M6 18 18 6',
    crop: 'M7 3v14h14M3 7h14v14M20 4l-1 1M5 19l-1 1',
    mood: 'M3 4h8v16H3zM15 4h6v6h-6zM15 14h6v6h-6z',
    plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
    move: 'M12 3v18m-3-3 3 3 3-3M9 6l3-3 3 3M3 12h18M6 9l-3 3 3 3m12-6 3 3-3 3',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
    redo: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
    copy: 'M9 8h11v13H9zM5 16H3V3h11v2',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    save: 'M6 3h12v18l-6-4-6 4z',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
    image: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h.5',
    folder: 'M3 5h7l2 3h9v11H3z',
  };
  const icon = name => `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
  const btn = (key, label, glyph, cls = '') => `<button type="button" data-vb="${key}" class="${cls}">${glyph ? icon(glyph) : ''}${label}</button>`;
  const tool = (key, label, glyph) => `<button type="button" class="vb-icon" data-vb="${key}" aria-label="${label}" title="${label}">${icon(glyph)}</button>`;

  function localURL(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return '';
    if (/^data:image\/(?:png|jpe?g|gif|webp|bmp|avif|svg\+xml)[;,]/i.test(raw)) return raw;
    try {
      const u = new URL(raw, document.baseURI);
      if (['blob:', 'http:', 'https:'].includes(u.protocol) && u.origin === location.origin)
        return u.href;
    } catch { /* Show a recoverable error, never request an invalid URL. */ }
    return '';
  }

  function png(width, height, draw) {
    return new Promise((resolve, reject) => {
      if (width > 32767 || height > 32767 || width * height > 67108864)
        throw Error('选区过大，请缩小范围后重试。原图不会被缩放。');
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d');
      if (!ctx) throw Error('无法创建画布，请减小尺寸后重试。');
      draw(ctx);
      c.toBlob(blob => {
        c.width = c.height = 0;
        if (blob?.size) resolve(blob);
        else reject(Error('PNG 生成失败，请减小尺寸后重试。'));
      }, 'image/png');
    });
  }

  // A native modal can sit above the host viewer and below its destination picker.
  function modal(type, name, content) {
    const d = document.createElement('dialog');
    d.className = `vb-dialog vb-${type}`;
    d.setAttribute('aria-label', name);
    d.innerHTML = `<div class="vb-shell">
      <header class="vb-head"><h2>${icon(type === 'picker' ? 'image' : type)}${name}</h2>
        <span class="vb-meta"></span>${tool('close', '关闭' + name, 'close')}</header>
      ${content}
      <div class="vb-notice" role="status" aria-live="polite" aria-atomic="true"></div>
    </div>`;
    const $ = selector => d.querySelector(selector);
    const button = key => $(`[data-vb="${key}"]`);
    const status = $('.vb-notice');
    let timer;
    const ui = {
      d, $, button, busy: false,
      say(text = '', error = false) {
        clearTimeout(timer);
        status.classList.toggle('vb-error', error);
        status.textContent = text;
        if (!error && !ui.busy && text) timer = setTimeout(() => status.textContent = '', 3500);
      },
      async run(text, operation) {
        if (ui.busy || !d.open) return;
        ui.busy = true;
        d.setAttribute('aria-busy', 'true');
        const current = document.activeElement;
        const area = $('.vb-main');
        area.inert = true;
        button('close').disabled = true;
        ui.say(text);
        let result, failed = false;
        try { result = await operation(); }
        catch (e) { failed = true; result = errorText(e); }
        finally {
          ui.busy = false;
          area.inert = false;
          button('close').disabled = false;
          d.removeAttribute('aria-busy');
          if (d.open) {
            if (current?.isConnected) current.focus({preventScroll:true});
            ui.say(result, failed);
          }
        }
      },
    };
    button('close').onclick = () => d.close();
    d.addEventListener('cancel', e => { if (ui.busy) e.preventDefault(); });
    for (const type of ['click', 'keydown', 'keyup']) d.addEventListener(type, e => e.stopPropagation());
    d.addEventListener('close', () => {
      clearTimeout(timer);
      ui.cleanup?.();
      d.remove();
    }, {once: true});
    document.body.append(d);
    d.showModal();
    return ui;
  }

  function crop(item, onSave) {
    const fields = { x:'左', y:'上', width:'宽', height:'高' };
    const ui = modal('crop', '局部框选收藏', `
      <div class="vb-main">
        <div class="vb-bar">
          <div class="vb-group">
            ${btn('select', '框选', 'crop')}${btn('pan', '移动视图', 'move')}
          </div>
          <div class="vb-zoom">
            ${tool('out', '缩小', 'minus')}<output></output>${tool('in', '放大', 'plus')}
            ${btn('fit', '适宽')}${btn('original', '原大')}
          </div>
        </div>
        <div class="vb-viewport vb-desk" tabindex="0" aria-label="原图裁剪区，按回车建立选区">
          <div class="vb-mat">
            <div class="vb-stage" hidden>
              <img alt="" draggable="false">
              <div class="vb-selection" role="group" tabindex="0" hidden aria-label="选区，方向键移动，Shift 加方向键调整大小">
                ${['nw','ne','se','sw','n','e','s','w'].map(k => `<i data-edge="${k}"></i>`).join('')}
              </div>
            </div>
            <div class="vb-placeholder">正在读取原图…</div>
          </div>
        </div>
        <div class="vb-strip">
          <div class="vb-coords" role="group" aria-label="选区坐标和大小，单位为原图像素">
            ${Object.entries(fields).map(([key,label]) => `<label>${label}<input type="number" step="1"
              aria-label="选区${label}（像素）" data-px="${key}" placeholder="—" disabled></label>`).join('')}
            <small>px</small>
          </div>
          <div class="vb-row">${btn('center', '选中可见区域')}${btn('reset', '重选', 'redo')}</div>
        </div>
        <footer class="vb-foot">
          <p>拖动框选，靠近边缘自动滚动。方向键微移，Shift + 方向键调整大小。</p>
          ${btn('crop-save', '裁剪并收藏', 'save', 'vb-primary')}
        </footer>
      </div>`);
    const { d, $, button } = ui;
    const view = $('.vb-viewport'), stage = $('.vb-stage'), img = $('img');
    const box = $('.vb-selection'), save = button('crop-save');
    const inputs = [...d.querySelectorAll('[data-px]')];
    const title = String(item?.title || '未命名图片');
    let W = 0, H = 0, scale = 1, fit = true, pan = false;
    let rect = null, drag = null, frame = 0;
    $('.vb-meta').textContent = title;
    $('.vb-meta').title = title;
    save.disabled = true;
    button('reset').disabled = true;
    button('center').disabled = true;

    // The only selection state is a rectangle in natural, integer source pixels.
    function update(r) {
      rect = r;
      box.hidden = !r;
      stage.classList.toggle('vb-selected', !!r);
      save.disabled = !r || !!drag || typeof onSave !== 'function';
      button('reset').disabled = !r;
      if (r) {
        Object.assign(box.style, {
          left: r.x / W * 100 + '%', top: r.y / H * 100 + '%',
          width: r.width / W * 100 + '%', height: r.height / H * 100 + '%',
        });
        box.dataset.size = `${r.width} × ${r.height}`;
        box.setAttribute('aria-label', `选区 ${box.dataset.size} 像素，左 ${r.x}，上 ${r.y}`);
      }
      for (const input of inputs) {
        const key = input.dataset.px;
        input.disabled = !r;
        input.value = r ? r[key] : '';
        if (!r) continue;
        input.min = ['width','height'].includes(key) ? 1 : 0;
        input.max = { x: W - r.width, y: H - r.height, width: W - r.x, height: H - r.y }[key];
      }
    }

    function point(x, y) {
      const b = stage.getBoundingClientRect();
      return { x: clamp(Math.round((x - b.left) * W / b.width), 0, W),
               y: clamp(Math.round((y - b.top) * H / b.height), 0, H) };
    }

    function zoom(to) {
      if (!W || drag) return;
      const b = view.getBoundingClientRect();
      const mid = point(b.left + view.clientWidth / 2, b.top + view.clientHeight / 2);
      fit = to === 'fit';
      const fitScale = Math.min(1, Math.max(1, view.clientWidth - 36) / W);
      scale = fit ? fitScale : clamp(to, Math.min(fitScale, .05), 8);
      stage.style.width = W * scale + 'px';
      stage.style.height = H * scale + 'px';
      $('output').textContent = Math.round(scale * 1000) / 10 + '%';
      button('fit').setAttribute('aria-pressed', String(fit));
      button('original').setAttribute('aria-pressed', String(!fit && scale === 1));
      button('in').disabled = scale >= 8;
      button('out').disabled = scale <= Math.min(fitScale, .05);
      if (Number.isFinite(mid.x)) {
        const a = stage.getBoundingClientRect();
        view.scrollBy(a.left - b.left + mid.x * scale - view.clientWidth / 2,
                      a.top - b.top + mid.y * scale - view.clientHeight / 2);
      }
    }

    function setPan(value) {
      pan = value;
      stage.classList.toggle('vb-panning', pan);
      button('pan').setAttribute('aria-pressed', String(pan));
      button('select').setAttribute('aria-pressed', String(!pan));
    }

    function reset() {
      setPan(false);
      update(null);
      ui.say();
      view.focus({preventScroll:true});
    }

    function selectVisible() {
      if (!W) return;
      const b = view.getBoundingClientRect();
      const a = point(b.left, b.top), z = point(b.left + view.clientWidth, b.top + view.clientHeight);
      reset();
      update({x:a.x, y:a.y, width:z.x - a.x, height:z.y - a.y});
      box.focus({preventScroll:true});
    }

    function adjust(key, n) {
      const r = {...rect};
      const max = { x:W - r.width, y:H - r.height, width:W - r.x, height:H - r.y };
      r[key] = clamp(Math.round(n), key === 'x' || key === 'y' ? 0 : 1, max[key]);
      update(r);
    }
    for (const input of inputs) {
      input.onchange = () => {
        if (!rect) return;
        const key = input.dataset.px;
        adjust(key, Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : rect[key]);
        box.scrollIntoView({block:'nearest', inline:'nearest'});
      };
      input.onkeydown = e => { if (e.key === 'Enter') { input.blur(); box.focus({preventScroll:true}); } };
    }

    function follow() {
      const { x, y, first, edge, before } = drag;
      const p = point(x, y);
      if (edge === 'move') {
        update({...before, x:clamp(before.x + p.x - first.x, 0, W - before.width),
                           y:clamp(before.y + p.y - first.y, 0, H - before.height)});
      } else if (edge === 'new') {
        const width = Math.abs(first.x - p.x), height = Math.abs(first.y - p.y);
        update(width && height ? {x:Math.min(first.x, p.x), y:Math.min(first.y, p.y), width, height} : null);
      } else {
        const right = before.x + before.width, bottom = before.y + before.height;
        const dx = p.x - first.x, dy = p.y - first.y;
        const l = edge.includes('w') ? clamp(before.x + dx, 0, right - 1) : before.x;
        const t = edge.includes('n') ? clamp(before.y + dy, 0, bottom - 1) : before.y;
        const r = edge.includes('e') ? clamp(right + dx, l + 1, W) : right;
        const b = edge.includes('s') ? clamp(bottom + dy, t + 1, H) : bottom;
        update({x:l, y:t, width:r-l, height:b-t});
      }
    }

    // During a drag the pointer may stay still while the viewport moves underneath it.
    function autoscroll() {
      frame = 0;
      if (!drag || drag.edge === 'pan' || !d.open) return;
      const b = view.getBoundingClientRect();
      const speed = (pos, span) => clamp((pos < 28 ? pos - 28 : Math.max(0, pos - span + 28)) * .65, -32, 32);
      const x = view.scrollLeft, y = view.scrollTop;
      view.scrollBy(speed(drag.x - b.left, view.clientWidth), speed(drag.y - b.top, view.clientHeight));
      if (view.scrollLeft !== x || view.scrollTop !== y) {
        follow();
        frame = requestAnimationFrame(autoscroll);
      }
    }

    stage.onpointerdown = e => {
      if (drag || e.button !== 0 || !W || ui.busy) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      view.focus({preventScroll:true});
      const edge = pan ? 'pan' : e.target.dataset.edge || (box.contains(e.target) ? 'move' : 'new');
      drag = {id:e.pointerId, edge, first:point(e.clientX, e.clientY), before:rect,
              x:e.clientX, y:e.clientY};
      ui.say();
      save.disabled = true;
    };
    stage.onpointermove = e => {
      if (e.pointerId !== drag?.id) return;
      if (drag.edge === 'pan') view.scrollBy(drag.x - e.clientX, drag.y - e.clientY);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.edge !== 'pan') {
        follow();
        if (!frame) frame = requestAnimationFrame(autoscroll);
      }
    };
    function finish(cancel) {
      const {id, before, edge} = drag;
      drag = null;
      cancelAnimationFrame(frame);
      frame = 0;
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
      update(cancel || !rect ? before : rect);
      if (rect && edge !== 'pan') box.focus({preventScroll:true});
    }
    stage.onpointerup = e => {
      if (drag?.id !== e.pointerId) return;
      stage.onpointermove(e);
      finish(false);
    };
    stage.onpointercancel = stage.onlostpointercapture = e => {
      if (drag?.id === e.pointerId) finish(true);
    };

    view.onkeydown = e => {
      if (!W || e.isComposing || ui.busy) return;
      if (drag && e.key === 'Escape') { e.preventDefault(); finish(true); return; }
      if (drag) return;
      if (e.key === 'Enter' && !rect) { e.preventDefault(); selectVisible(); return; }
      if (e.key === 'Delete') { reset(); return; }
      if (!rect || pan || !e.key.startsWith('Arrow') || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const horizontal = ['ArrowRight','ArrowLeft'].includes(e.key);
      const key = e.shiftKey ? (horizontal ? 'width' : 'height') : (horizontal ? 'x' : 'y');
      const dir = ['ArrowRight','ArrowDown'].includes(e.key) ? 1 : -1;
      adjust(key, rect[key] + dir * (e.altKey ? 10 : 1));
      box.scrollIntoView({block:'nearest', inline:'nearest'});
    };
    button('select').onclick = () => setPan(false);
    button('pan').onclick = () => setPan(true);
    button('in').onclick = () => zoom(scale * 1.25);
    button('out').onclick = () => zoom(scale / 1.25);
    button('fit').onclick = () => zoom('fit');
    button('original').onclick = () => zoom(1);
    button('reset').onclick = reset;
    button('center').onclick = selectVisible;
    save.onclick = () => {
      if (!rect || drag) return;
      ui.run('正在裁剪…', async () => {
        const { x, y, width, height } = rect;
        const blob = await png(width, height, ctx => {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
        });
        if (!d.open) return;
        const result = await onSave(blob, { x, y, width, height });
        if (result !== false) d.close('saved');
      });
    };

    const observer = new ResizeObserver(() => {
      if (fit && W && d.open) zoom('fit');
    });
    ui.cleanup = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      img.removeAttribute('src');
    };
    setPan(false);
    img.onload = () => {
      if (!d.open) return;
      W = img.naturalWidth;
      H = img.naturalHeight;
      $('.vb-meta').textContent = `${title}  ·  ${W} × ${H} px`;
      $('.vb-placeholder').hidden = true;
      stage.hidden = false;
      button('center').disabled = false;
      zoom('fit');
      view.scrollTo(0, 0);
      observer.observe(view);
      if (typeof onSave !== 'function') ui.say('未连接收藏功能。', true);
    };
    img.onerror = () => { $('.vb-placeholder').textContent = '无法读取原图，请检查文件是否可用。'; };
    const src = localURL(item?.url);
    if (src) img.src = src;
    else $('.vb-placeholder').textContent = '请选择收藏馆内可访问的本地图片。';
    view.focus({preventScroll:true});
    return new Promise(resolve => d.addEventListener('close', () => {
      resolve({saved:d.returnValue === 'saved'});
    }, {once:true}));
  }

  const roles = {
    mood: '只参考氛围', color: '只参考配色', layout: '只参考排版',
    composition: '只参考构图', light: '只参考光影', material: '只参考材质',
    shape: '只参考造型', style: '参考整体风格',
  };
  const weights = { small:.58, medium:1, large:1.8 };

  // Split contiguous groups into balanced rectangles. Score cuts by the lost
  // image area and area imbalance. The same coordinates drive preview and PNG.
  function arrange(rows, ratio, grid) {
    const result = [];
    const short = Math.min(1, ratio);
    const gap = short * (rows.length > 12 ? .009 : .014), pad = short * .032;
    function split(from, to, x, y, w, h) {
      if (to - from === 1) {
        result.push({x,y,w,h});
        return;
      }
      const group = rows.slice(from, to);
      const total = group.reduce((n, r) => n + weights[r.size], 0);
      const target = grid ? 1 : Math.exp(group.reduce((n, r) =>
        n + Math.log(clamp(r.aspect, .55, 1.9)) * weights[r.size], 0) / total);
      const vertical = w / h >= target;
      const span = (vertical ? w : h) - gap;
      let best = Infinity, cut, length, sum = 0;
      for (let i = from; i < to - 1; i++) {
        sum += weights[rows[i].size];
        const fraction = sum / total;
        const score = Math.abs(.5 - fraction) +
          (grid ? 0 : (i === from || i === to - 2 ? -.045 : 0));
        if (score < best) {
          best = score;
          cut = i + 1;
          length = span * fraction;
        }
      }
      if (vertical) {
        split(from, cut, x, y, length, h);
        split(cut, to, x + length + gap, y, span - length, h);
      } else {
        split(from, cut, x, y, w, length);
        split(cut, to, x, y + length + gap, w, span - length);
      }
    }
    if (!rows.length) return result;
    if (grid) {
      const n = Math.min(rows.length, Math.max(1, Math.round(Math.sqrt(rows.length / ratio))));
      let start = 0, top = pad;
      const sums = Array.from({length:n}, (_, i) => {
        const end = Math.round((i + 1) * rows.length / n);
        const group = rows.slice(start, end);
        start = end;
        return group.reduce((v, r) => v + weights[r.size], 0);
      });
      const total = sums.reduce((a, b) => a + b);
      start = 0;
      sums.forEach((sum, i) => {
        const end = Math.round((i + 1) * rows.length / n);
        const height = (1 - 2 * pad - gap * (n - 1)) * sum / total;
        let left = pad;
        for (let j = start; j < end; j++) {
          const width = (ratio - 2 * pad - gap * (end - start - 1)) * weights[rows[j].size] / sum;
          result.push({x:left, y:top, w:width, h:height});
          left += width + gap;
        }
        top += height + gap;
        start = end;
      });
    } else split(0, rows.length, pad, pad, ratio - 2 * pad, 1 - 2 * pad);
    return result;
  }

  const papers = { ivory:'#f6f1e6', ink:'#1c2526', white:'#ffffff' };
  function drawBoard(ctx, rows, cells, ratio, paper, numbered) {
    const {width, height} = ctx.canvas;
    const unit = Math.min(width, height);
    ctx.fillStyle = papers[paper];
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    cells.forEach((cell, i) => {
      const row = rows[i], img = row.img;
      const x = Math.round(cell.x * width / ratio), y = Math.round(cell.y * height);
      const w = Math.round((cell.x + cell.w) * width / ratio) - x;
      const h = Math.round((cell.y + cell.h) * height) - y;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      if (row.state === 'ready') {
        const k = (row.full ? Math.min : Math.max)(w / img.naturalWidth, h / img.naturalHeight);
        const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
        ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
      } else {
        ctx.fillStyle = row.state === 'error' ? '#ad79693a' : '#8a92892d';
        ctx.fillRect(x, y, w, h);
      }
      if (numbered) {
        const s = Math.min(unit * .046, w * .42, h * .42);
        ctx.fillStyle = '#131d20ce';
        ctx.fillRect(x, y, s * 1.2, s * .84);
        ctx.font = '500 ' + s * .54 + 'px Georgia, serif';
        ctx.fillStyle = '#fff8eb';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(number(i), x + s * .6, y + s * .41);
      }
      ctx.restore();
    });
  }

  function download(blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '视觉情绪板.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  const maxPhotos = 36;
  const titleOf = item => String(item?.title || '未命名图片');
  const isImage = item => item?.url && !item.hidden && (!item.kind || item.kind === 'image');

  // Only load a source when requested. A cancelled picker never changes the board.
  async function pickImages(board, rows, source, add) {
    const ui = modal('picker', source ? '选择项目图片' : '从素材馆调入参考图', `
      <div class="vb-main">
        <label class="vb-search">${icon('search')}<input type="search" placeholder="搜索图片或画板" aria-label="搜索图片或画板"></label>
        <div class="vb-options" role="group" aria-label="可选图片">正在读取图片…</div>
        <footer class="vb-foot"><span></span>${btn('cancel','取消')}${btn('apply','加入情绪板','plus','vb-primary')}</footer>
      </div>`);
    const { d, $, button } = ui;
    const options = $('.vb-options'), query = $('input'), apply = button('apply');
    const selected = new Set(), used = new Set(rows.map(x => x.url));
    const choices = [], seen = new Set(), room = maxPhotos - rows.length;
    const tally = () => {
      $('.vb-foot span').textContent = `已选 ${selected.size} 张，可再选 ${room - selected.size} 张`;
      apply.disabled = !selected.size;
    };
    const close = () => { if (d.open) d.close(); };
    board.addEventListener('close', close, {once:true});
    ui.cleanup = () => board.removeEventListener('close', close);
    button('cancel').onclick = close;
    apply.onclick = () => {
      close();
      add([...selected]);
    };
    tally();
    query.focus();
    function show() {
      const term = query.value.trim().toLowerCase();
      const hits = choices.filter(x => (titleOf(x) + ' ' + (x.board || '')).toLowerCase().includes(term));
      options.replaceChildren();
      options.scrollTop = 0;
      if (!hits.length) {
        options.textContent = term ? '没有匹配的图片。' : '暂无可用的本地图片。';
        return;
      }
      let count = 0;
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'vb-more';
      more.textContent = '显示更多';
      function page() {
        const first = count;
        for (const item of hits.slice(first, first + 36)) {
          const option = document.createElement('button');
          option.type = 'button';
          option.className = 'vb-option';
          option.disabled = used.has(item.url);
          option.setAttribute('aria-pressed', selected.has(item));
          option.title = titleOf(item);
          option.innerHTML = '<img loading="lazy" alt=""><span></span><small></small>';
          const img = option.querySelector('img'), tag = option.querySelector('small');
          option.querySelector('span').textContent = titleOf(item);
          tag.textContent = option.disabled ? '已在板上' : item.board || '';
          img.onerror = () => {
            option.disabled = true;
            tag.textContent = '无法读取';
            option.setAttribute('aria-pressed', 'false');
            if (selected.delete(item)) tally();
          };
          img.src = item.url;
          option.onclick = () => {
            if (selected.has(item)) selected.delete(item);
            else if (selected.size < room) selected.add(item);
            else return ui.say(`一页最多放 ${maxPhotos} 张，请先取消其他选择。`, true);
            ui.say();
            option.setAttribute('aria-pressed', selected.has(item));
            tally();
          };
          options.append(option);
          count++;
        }
        if (count < hits.length) options.append(more);
        else more.remove();
        if (first) options.children[first]?.focus();
      }
      more.onclick = page;
      page();
    }
    try {
      if (!source && typeof window.Atelier?.pictures !== 'function') throw Error('素材馆暂不可用');
      const items = source || await window.Atelier.pictures();
      if (!d.open) return;
      for (const item of items || []) {
        if (!isImage(item)) continue;
        const url = localURL(item.url);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        choices.push({...item, url});
      }
      query.oninput = show;
      show();
    } catch (e) {
      options.textContent = '无法调入图片，' + errorText(e);
    }
  }

  // items are the images already chosen by the caller. An optional third array
  // supplies additional project candidates without fetching any project data.
  function mood(items, onSave, projectItems = items) {
    const project = Array.isArray(projectItems) ? projectItems.filter(isImage) : [];
    const ui = modal('mood', '视觉情绪板', `
      <div class="vb-main">
        <div class="vb-editor">
          <section class="vb-preview vb-desk" aria-label="情绪板预览">
            <div class="vb-config">
              <div class="vb-group">${btn('auto','自由拼贴')}${btn('grid','整齐分行')}</div>
              <select aria-label="画幅" data-field="ratio">
                <option value="1.3333333333333333">横版 4:3</option>
                <option value="1">方形 1:1</option>
                <option value="0.75">竖版 3:4</option>
                <option value="1.7777777777777777">宽屏 16:9</option>
              </select>
              <select aria-label="底色" data-field="paper">
                <option value="ivory">暖纸</option><option value="ink">墨青</option><option value="white">纯白</option>
              </select>
              <label><input type="checkbox" data-field="numbers" checked>图号</label>
            </div>
            <div class="vb-space">
              <div class="vb-page" hidden><canvas aria-label="拼贴预览"></canvas><div class="vb-targets"></div></div>
              <div class="vb-empty" hidden>${icon('image')}<strong>选几张图，开始拼贴</strong>
                ${btn('choose','从素材馆调入参考图','plus')}</div>
            </div>
            <p class="vb-hint">拖动图片调整顺序，点击图片定位到右侧设置。</p>
          </section>
          <section class="vb-side" aria-label="图片与参考说明">
            <div class="vb-add">${btn('library','调入参考图','plus')}${btn('project','项目图片','folder')}
              ${btn('local','本地图片','image')}
              <input type="file" multiple accept="image/*" hidden aria-label="选择本地图片"></div>
            <div class="vb-list" aria-label="图片顺序与参考用途"></div>
            <div class="vb-brief">
              <div class="vb-row"><h3>给 AI 的参考说明</h3>${tool('refresh','按图号重新生成说明','redo')}${btn('copy-prompt','复制说明','copy')}</div>
              <textarea aria-label="给 AI 的参考说明" rows="4" spellcheck="false" placeholder="添加图片后，可逐张指定参考用途。"></textarea>
              <p class="vb-edited" hidden>已保留手动编辑的说明，请核对图号和用途。</p>
            </div>
          </section>
        </div>
        <footer class="vb-foot">
          <div class="vb-quality"><select aria-label="PNG 长边像素" data-field="quality">
            <option value="2048">2K</option><option value="3072" selected>3K</option><option value="4096">4K</option>
          </select><span></span></div>
          ${btn('copy-image','复制图片','copy')}
          ${btn('download','导出 PNG','download')}
          ${btn('save-asset','另存 AI 资产库','save','vb-primary')}
        </footer>
      </div>`);
    const {d, $, button} = ui;
    const list = $('.vb-list'), prompt = $('textarea'), page = $('.vb-page');
    const canvas = $('canvas'), targets = $('.vb-targets'), space = $('.vb-space');
    const field = key => $(`[data-field="${key}"]`);
    const rows = [], owned = new Set();
    let grid = false, generated = '', dragged, frame = 0;

    function briefing(force = false) {
      if (prompt.value !== generated && !force && rows.length) {
        $('.vb-edited').hidden = false;
        return;
      }
      const lines = rows.map((row, i) => `图 ${number(i)} ${roles[row.role]}。`);
      const units = field('numbers').checked ? '按图号' : '按图片顺序';
      generated = rows.length ? [
        `请${units}参考以下视觉元素，完成原创设计。`,
        ...lines, '其他部分请独立设计，不照搬原图中的文字、标志或人物身份。',
      ].join('\n') : '';
      prompt.value = generated;
      $('.vb-edited').hidden = true;
    }

    const settings = () => {
      const ratio = +field('ratio').value, size = +field('quality').value;
      return {ratio, width:Math.round(size * Math.min(1, ratio)), height:Math.round(size / Math.max(1, ratio)),
              paper:field('paper').value, numbered:field('numbers').checked};
    };
    function draw() {
      frame = 0;
      if (!d.open) return;
      const {ratio, width, height, paper, numbered} = settings();
      const loaded = rows.filter(x => x.state === 'ready').length;
      const broken = rows.filter(x => x.state === 'error').length;
      const ready = rows.length > 0 && loaded === rows.length;
      $('.vb-meta').textContent = broken ? `${broken} 张读取失败，请移除或重试` :
        loaded < rows.length ? `加载中 ${loaded} / ${rows.length}` : `${loaded} 张图片`;
      $('.vb-quality span').textContent = `${width} × ${height} px`;
      for (const key of ['copy-image','download','save-asset']) button(key).disabled = !ready;
      button('save-asset').hidden = typeof onSave !== 'function';
      button('copy-prompt').disabled = button('refresh').disabled = !rows.length;
      page.hidden = !rows.length;
      $('.vb-empty').hidden = !!rows.length;
      $('.vb-hint').hidden = !rows.length;
      if (!rows.length) return;
      const h = Math.max(1, Math.floor(Math.min(space.clientHeight, space.clientWidth / ratio)));
      const w = Math.round(h * ratio);
      page.style.width = w + 'px';
      page.style.height = h + 'px';
      const resolution = Math.min(2, 1900 / Math.max(w, h));
      canvas.width = Math.round(w * resolution);
      canvas.height = Math.round(h * resolution);
      const cells = arrange(rows, ratio, grid);
      drawBoard(canvas.getContext('2d'), rows, cells, ratio, paper, numbered);
      cells.forEach(({x,y,w,h}, i) => Object.assign(targets.children[i].style, {
        left:x / ratio * 100 + '%', top:y * 100 + '%', width:w / ratio * 100 + '%', height:h * 100 + '%',
      }));
    }
    function scheduleDraw() {
      if (!frame && d.open) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(scheduleDraw);
    observer.observe(space);
    function layout(isGrid) {
      grid = isGrid;
      button('auto').setAttribute('aria-pressed', !grid);
      button('grid').setAttribute('aria-pressed', grid);
      scheduleDraw();
    }

    function focusRow(row, control = '.vb-thumb') {
      const card = row.card;
      const target = card.querySelector(control);
      (target?.disabled ? card.querySelector('.vb-thumb') : target).focus({preventScroll:true});
      card.scrollIntoView({block:'nearest', inline:'nearest'});
    }
    function rebuild() {
      list.replaceChildren(...rows.map(x => x.card));
      targets.replaceChildren(...rows.map(x => x.target));
      rows.forEach((row, i) => {
        const {card, target} = row;
        card.querySelector('.vb-index').textContent = number(i);
        card.querySelector('[data-vb=up]').disabled = !i;
        card.querySelector('[data-vb=down]').disabled = i === rows.length - 1;
        card.querySelector('[data-field=size]').disabled = rows.length === 1;
        card.setAttribute('aria-label', `图 ${number(i)} ${row.title}`);
        target.setAttribute('aria-label', `设置图 ${number(i)} ${row.title}`);
      });
      briefing();
      scheduleDraw();
    }
    function reorder(row, index, control) {
      const prev = rows.indexOf(row);
      if (prev < 0 || prev === index || index < 0 || index >= rows.length) return;
      rows.splice(prev, 1);
      rows.splice(index, 0, row);
      rebuild();
      focusRow(row, control);
    }
    function remove(row) {
      const i = rows.indexOf(row);
      rows.splice(i, 1);
      row.img.onload = row.img.onerror = null;
      row.img.removeAttribute('src');
      if (owned.delete(row.url)) URL.revokeObjectURL(row.url);
      rebuild();
      if (rows.length) focusRow(rows[Math.min(i, rows.length - 1)]);
      else button('library').focus();
    }

    function bindDrag(el, row) {
      el.draggable = true;
      el.ondragstart = e => {
        dragged = row;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', number(rows.indexOf(row)));
      };
      el.ondragover = e => {
        if (!dragged || dragged === row) return;
        e.preventDefault();
        el.classList.add('vb-drop');
      };
      el.ondragleave = () => el.classList.remove('vb-drop');
      el.ondragend = () => {
        dragged = null;
        for (const node of d.querySelectorAll('.vb-drop')) node.classList.remove('vb-drop');
      };
      el.ondrop = e => {
        if (!dragged) return;
        e.preventDefault();
        el.classList.remove('vb-drop');
        reorder(dragged, rows.indexOf(row));
        dragged = null;
      };
    }
    function makeRow(item, url) {
      const card = document.createElement('div'), target = document.createElement('button');
      const row = {url, card, target, title:titleOf(item), state:'loading', aspect:1,
        role:Object.hasOwn(roles, item.role) ? item.role : 'mood',
        size:'medium', full:item.fit === 'contain'};
      target.type = 'button';
      target.title = row.title;
      target.onclick = () => focusRow(row, '[data-field=role]');
      card.className = 'vb-card';
      card.setAttribute('role', 'group');
      card.innerHTML = `<button type="button" class="vb-thumb" title="拖动排序，点击切换完整显示">
          <img alt="" draggable="false"><span class="vb-index"></span>
        </button>
        <div class="vb-details">
          <div class="vb-row"><strong></strong>
            ${tool('up','上移','up')}${tool('down','下移','down')}${tool('remove','移除图片','close')}
          </div>
          <div class="vb-row">
            <select data-field="role" aria-label="参考用途">
              ${Object.entries(roles).map(([k,v]) => `<option value="${k}">${v}</option>`).join('')}
            </select>
            <select data-field="size" aria-label="图片大小">
              <option value="small">小图</option><option value="medium" selected>中图</option><option value="large">大图</option>
            </select>
            ${btn('full','完整')}
          </div>
        </div>`;
      const find = selector => card.querySelector(selector);
      const thumb = find('.vb-thumb'), full = find('[data-vb=full]');
      const role = find('[data-field=role]'), size = find('[data-field=size]');
      row.img = find('img');
      const syncFit = () => {
        full.setAttribute('aria-pressed', row.full);
        full.title = row.full ? '切换为铺满' : '显示完整图片';
        thumb.setAttribute('aria-label', '切换显示方式 ' + row.title);
      };
      function load() {
        row.state = 'loading';
        find('strong').textContent = row.title;
        find('strong').title = row.title;
        card.classList.remove('vb-broken');
        full.textContent = '完整';
        syncFit();
        if (url) row.img.src = url;
        else row.img.onerror();
        scheduleDraw();
      }
      row.img.onload = () => {
        row.state = 'ready';
        row.aspect = row.img.naturalWidth / row.img.naturalHeight;
        if (!item.fit && (row.aspect < .5 || row.aspect > 2)) row.full = true;
        syncFit();
        scheduleDraw();
      };
      row.img.onerror = () => {
        row.state = 'error';
        card.classList.add('vb-broken');
        find('strong').textContent = (url ? '读取失败 · ' : '仅限本地图片 · ') + row.title;
        full.textContent = '重试';
        full.title = '重新读取图片';
        thumb.setAttribute('aria-label', '重试 ' + row.title);
        scheduleDraw();
      };
      full.onclick = thumb.onclick = () => {
        if (row.state === 'error') return load();
        row.full = !row.full;
        syncFit();
        scheduleDraw();
      };
      find('[data-vb=up]').onclick = () => reorder(row, rows.indexOf(row) - 1, '[data-vb=up]');
      find('[data-vb=down]').onclick = () => reorder(row, rows.indexOf(row) + 1, '[data-vb=down]');
      find('[data-vb=remove]').onclick = () => remove(row);
      role.value = row.role;
      role.onchange = () => { row.role = role.value; briefing(); };
      size.onchange = () => { row.size = size.value; scheduleDraw(); };
      bindDrag(thumb, row);
      bindDrag(target, row);
      load();
      return row;
    }

    function add(incoming) {
      const existing = new Set(rows.map(row => row.url));
      let excess = false;
      for (const item of incoming) {
        if (!isImage(item)) continue;
        const url = localURL(item.url);
        if (url && existing.has(url)) continue;
        if (rows.length >= maxPhotos) { excess = true; break; }
        existing.add(url);
        rows.push(makeRow(item, url));
      }
      rebuild();
      if (excess) ui.say(`一页最多放 ${maxPhotos} 张，超出部分未加入。`, true);
    }

    function output() {
      if (!rows.length || rows.some(r => r.state !== 'ready')) throw Error('请等待图片加载完成，或移除无法读取的图片。');
      const {width, height, ratio, paper, numbered} = settings();
      const cells = arrange(rows, ratio, grid);
      return png(width, height, ctx => drawBoard(ctx, rows, cells, ratio, paper, numbered));
    }

    button('auto').onclick = () => layout(false);
    button('grid').onclick = () => layout(true);
    for (const key of ['ratio','numbers','quality','paper']) {
      field(key).onchange = () => {
        if (key === 'numbers') briefing();
        scheduleDraw();
      };
    }
    button('choose').onclick = button('library').onclick = () => pickImages(d, rows, null, add);
    button('project').hidden = !project.length;
    button('project').onclick = () => pickImages(d, rows, project, add);
    const files = $('input[type=file]');
    button('local').onclick = () => files.click();
    files.onchange = () => {
      const images = [...files.files].filter(f => f.type.startsWith('image/'));
      files.value = '';
      const room = maxPhotos - rows.length;
      add(images.slice(0, room).map(file => {
        const url = URL.createObjectURL(file);
        owned.add(url);
        return {url, title:file.name};
      }));
      if (!images.length) ui.say('请选择本地图片。', true);
      else if (images.length > room) ui.say(`仅加入 ${room} 张，一页最多放 ${maxPhotos} 张。`, true);
    };

    button('refresh').onclick = () => briefing(true);
    button('copy-prompt').onclick = async () => {
      try {
        await navigator.clipboard.writeText(prompt.value);
        ui.say('已复制参考说明。');
      } catch {
        prompt.focus();
        prompt.select();
        ui.say('说明已选中，请按 Ctrl+C 复制。', true);
      }
    };
    button('download').onclick = () => ui.run('正在生成 PNG…', async () => {
      download(await output());
      return '已生成高清 PNG。';
    });
    button('copy-image').onclick = () => ui.run('正在复制图片…', async () => {
      try {
        if (!navigator.clipboard?.write || !window.ClipboardItem) throw Error();
        // Start the clipboard write during the click's user activation.
        await navigator.clipboard.write([new ClipboardItem({'image/png':output()})]);
        return '已复制高清图片。';
      } catch { throw Error('无法写入剪贴板，请检查复制权限或导出 PNG。'); }
    });
    let saved = false;
    button('save-asset').onclick = () => ui.run('正在另存到 AI 资产库…', async () => {
      const blob = await output();
      const result = await onSave(blob, prompt.value);
      if (result === false) return '已取消另存。';
      saved = true;
      return '已另存到 AI 资产库。';
    });

    ui.cleanup = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.width = canvas.height = 0;
      for (const row of rows) {
        row.img.onload = row.img.onerror = null;
        row.img.removeAttribute('src');
      }
      owned.forEach(url => URL.revokeObjectURL(url));
    };
    layout(false);
    add(Array.isArray(items) ? items : []);
    return new Promise(resolve => d.addEventListener('close', () => resolve({saved}), {once:true}));
  }

  window.VisualBoard = {crop, mood};
})();
