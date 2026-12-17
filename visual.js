/* Desktop chrome is optional. The same page works in an ordinary local browser. */
window.checkpoint = () => document.querySelectorAll('video').forEach(v => v.pause());
(() => {
  const find = q => document.querySelector(q);
  if (location.protocol === 'file:') {
    find('#app').textContent = '请双击「灵感素材馆.exe」启动。';
    return;
  }
  const settings = find('#visual-settings'), more = find('#visual-more'), pop = find('#visual-pop');
  const tone = () => document.documentElement.dataset.tone;
  function setTone(t) {
    document.documentElement.dataset.tone = t;
    window.chrome?.webview?.postMessage('tone:' + t);
    try { localStorage.setItem('at31:tone', t); } catch {}
  }
  try { setTone(localStorage.getItem('at31:tone') === 'light' ? 'light' : 'dark'); } catch {}
  function sync() {
    find('[data-option=tone] small').textContent = tone() === 'dark' ? '深色' : '浅色';
    find('[data-option=wheel] small').textContent = Atelier.preferences.wheel === 'zoom' ? '缩放图片' : '上下翻图';
    find('[data-option=showEmpty]').setAttribute('aria-checked', Atelier.preferences.showEmpty);
  }
  function toggle(open) {
    pop.hidden = !open;
    more.setAttribute('aria-expanded', String(open));
    if (open) sync();
  }
  Atelier.render();
  find('.at-actions').append(settings);
  settings.hidden = false;
  more.onclick = () => toggle(pop.hidden);
  pop.onclick = e => {
    const opt = e.target.closest('button')?.dataset.option;
    if (!opt) return;
    if (opt === 'tone') setTone(tone() === 'dark' ? 'light' : 'dark');
    else Atelier.togglePreference(opt);
    sync();
  };
  find('#visual-path').onclick = async e => {
    const b = e.currentTarget, root = find('.at-spaces .count').title;
    if (!root) return;
    try { await navigator.clipboard.writeText(root); b.textContent = '目录已复制'; }
    catch { b.textContent = root; }
    setTimeout(() => b.textContent = '复制素材目录', 2200);
  };
  document.addEventListener('pointerdown', e => {
    if (!settings.contains(e.target)) toggle(false);
  });
  document.addEventListener('keydown', e => {
    if (e.isComposing || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && !pop.hidden) { toggle(false); more.focus(); }
    if (e.key === '/' && !e.target.closest('input,select,textarea')) {
      e.preventDefault();
      find('.at-search input').focus();
    }
  });
})();
