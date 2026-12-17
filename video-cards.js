(() => {
  'use strict';

  const EMPTY = Object.freeze({
    poster: '', duration: 0, width: 0, height: 0, time: null, source: 'none', exportable: false
  });
  const POSTER_LIMIT = 2;
  const CACHE_LIMIT = 96;
  const FAILURE_TTL = 30_000;
  const HOVER_DELAY = 500;
  const cache = new Map();
  const compatible = new Map();
  const playbackKey = x => JSON.stringify([x.url, x.modified, x.size]);
  function usePlayback(item, path) {
    if (!/^\/video-play\/[a-f0-9]{64}\.mp4$/.test(path)) return;
    compatible.set(playbackKey(item),path);
    if(compatible.size>96)compatible.delete(compatible.keys().next().value);
  }
  const playURL = item => compatible.get(playbackKey(item)) || item.url;
  const requests = new Map();
  const queue = new Set();
  const mounts = new WeakMap();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mouseHover = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  let running = 0;
  let preview;

  const positive = value => Number.isFinite(value) && value > 0 ? value : 0;
  const seconds = value => Number.isFinite(value) && value >= 0 ? value : null;

  function webURL(value, base = location.href) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const url = new URL(value, base);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function sidecarURL(item) {
    const base = new URL(webURL(item.url) || location.href);
    const file = base.pathname === '/asset' && base.searchParams.get('f');
    if (file && /^[^:/\\?#]+\.[^./\\?#]+$/.test(item.sidecar)) {
      base.searchParams.set('f', file.replace(/[^/\\]*$/, () => item.sidecar));
      return base.href;
    }
    return webURL(item.sidecar, base);
  }

  async function withTimeout(parent, ms, work) {
    parent.throwIfAborted();
    const limit = new AbortController();
    const abort = () => limit.abort();
    parent.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, ms);
    try {
      return await work(limit.signal);
    } catch {
      parent.throwIfAborted();
      return null;
    } finally {
      clearTimeout(timer);
      parent.removeEventListener('abort', abort);
    }
  }

  async function serverPoster(item, signal) {
    return await withTimeout(signal, 5500, async requestSignal => {
      const response = await fetch('/video-tools', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: requestSignal,
        body: JSON.stringify({ op: 'poster', url: item.url, time: item.coverTime, sidecar: item.sidecar })
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || data.error) return null;
      if(data.playback)usePlayback(item,data.playback);
      return {
        poster: webURL(data.poster) ? data.poster : '',
        width: positive(data.width), height: positive(data.height), duration: positive(data.duration),
        time: seconds(data.time),
        source: ['manual', 'sidecar', 'embedded', 'auto'].includes(data.source) ? data.source : 'none',
        exportable: data.exportable === true
      };
    }) || EMPTY;
  }

  function waitForMedia(media, events, ready, signal, start) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      function finish(error) {
        for (const event of events) media.removeEventListener(event, check);
        media.removeEventListener('error', fail);
        signal.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve();
      }
      const check = () => { if (ready()) finish(); };
      const fail = () => finish(new Error('Media unavailable'));
      const abort = () => finish(signal.reason);
      for (const event of events) media.addEventListener(event, check);
      media.addEventListener('error', fail, { once: true });
      signal.addEventListener('abort', abort, { once: true });
      try {
        start();
        if (media.error) fail();
        else check();
      } catch (error) {
        finish(error);
      }
    });
  }

  async function imageSize(url, signal) {
    if (!url) return null;
    return withTimeout(signal, 3500, async imageSignal => {
      const image = new Image();
      try {
        await waitForMedia(image, ['load'], () => image.complete && image.naturalWidth > 0,
          imageSignal, () => { image.src = url; });
        return { width: image.naturalWidth, height: image.naturalHeight };
      } finally {
        image.removeAttribute('src');
      }
    });
  }

  function makeVideo(preload) {
    const video = document.createElement('video');
    video.preload = preload;
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    return video;
  }

  function releaseVideo(video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function candidateTimes(url, duration) {
    if (!duration) return [0];
    let hash = 2166136261;
    for (const character of url) hash = Math.imul(hash ^ character.codePointAt(0), 16777619);
    const fraction = (hash >>> 0) / 2 ** 32;
    const first = .12 + fraction * .74;
    // Spread later attempts across the clip if the first frame is dark.
    return [first, .08 + ((fraction + .5) % 1) * .84, .02, .92]
      .map(part => part * duration);
  }

  function captureFrame(video, allowBlack = false) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return '';
    try {
      canvas.width = canvas.height = 40;
      context.drawImage(video, 0, 0, 40, 40);
      const pixels = context.getImageData(0, 0, 40, 40).data;
      let visible = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 16) visible++;
      }
      if (!allowBlack && visible < 4) return '';
      const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .8);
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  function frameAt(video, time, signal, allowBlack = false) {
    return withTimeout(signal, 1350, async seekSignal => {
      await waitForMedia(video, ['seeked', 'loadeddata'], () => !video.seeking && video.readyState >= 2,
        seekSignal, () => {
          if (video.seeking || video.readyState < 2 || Math.abs(video.currentTime - time) > .001) {
            video.currentTime = time;
          }
        });
      const poster = captureFrame(video,allowBlack);
      return poster ? { poster, time: video.currentTime } : null;
    });
  }

  async function browserPoster(item, metadata, signal) {
    let result = { ...EMPTY, width: metadata.width, height: metadata.height, duration: metadata.duration };
    const sidecar = sidecarURL(item);
    const manualTime = seconds(item.coverTime);
    let cover = manualTime === null ? await imageSize(sidecar, signal) : null;
    const withCover = () => ({
      ...result, poster: sidecar, width: result.width || cover.width, height: result.height || cover.height,
      source: 'sidecar'
    });
    if (cover && result.width && result.height && result.duration) return withCover();

    const videoURL = webURL(item.url);
    if (!videoURL) return cover ? withCover() : result;
    const video = makeVideo('metadata');
    try {
      const playable = await withTimeout(signal, 3500, async metadataSignal => {
        await waitForMedia(video, ['loadedmetadata'], () => video.readyState >= 1,
          metadataSignal, () => { video.src = videoURL; });
        return video.videoWidth > 0 && video.videoHeight > 0;
      });
      if (playable) result = {
        ...result, width: video.videoWidth, height: video.videoHeight,
        duration: positive(video.duration) || result.duration
      };
      if (manualTime !== null) {
        if (playable) {
          const end = Math.max(0, result.duration - Math.min(.04, result.duration / 4));
          const time = result.duration ? Math.min(manualTime, end) : manualTime;
          const frame = await frameAt(video, time, signal, true);
          if (frame) return { ...result, ...frame, source: 'manual' };
        }
        cover = await imageSize(sidecar, signal);
      }
      if (cover) return withCover();
      if (!playable || video.error) return result;
      for (const time of candidateTimes(item.url, result.duration)) {
        const frame = await frameAt(video, time, signal);
        if (frame) return { ...result, ...frame, source: 'auto' };
        if (video.error) break;
      }
      return result;
    } finally {
      releaseVideo(video);
    }
  }

  async function resolvePoster(item, signal) {
    const metadata = await serverPoster(item, signal);
    if (seconds(item.coverTime)!==null && metadata.source!=='manual') {
      const manual = await browserPoster(item,metadata,signal);
      if (manual.source==='manual'||!metadata.poster) return manual;
    }
    if (metadata.source==='sidecar' && !metadata.duration)
      return browserPoster(item,metadata,signal);
    const size = await imageSize(metadata.poster, signal);
    if (size) return {
      ...metadata, width: metadata.width || size.width, height: metadata.height || size.height
    };
    return browserPoster(item, metadata, signal);
  }

  async function run(job) {
    let result = EMPTY;
    try {
      result = Object.freeze(await resolvePoster(job.item, job.controller.signal));
    } catch {
      // Cancellation and unsupported media both settle callers without a poster.
    } finally {
      if (requests.get(job.key) === job) requests.delete(job.key);
      if (!job.controller.signal.aborted) {
        cache.set(job.key, { result, expires: result.poster ? Infinity : Date.now() + FAILURE_TTL });
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
      }
      for (const deliver of job.listeners) deliver(result);
      running--;
      drain();
    }
  }

  function drain() {
    while (running < POSTER_LIMIT && queue.size) {
      const job = queue.values().next().value;
      queue.delete(job);
      running++;
      void run(job);
    }
  }

  function requestInfo(item, signal) {
    if (!webURL(item?.url) || signal?.aborted) return Promise.resolve(EMPTY);
    const copy = {
      url: item.url, modified: item.modified ?? null, size: item.size ?? null,
      coverTime: item.coverTime ?? null, sidecar: typeof item.sidecar === 'string' ? item.sidecar : '',
      sidecarModified: item.sidecarModified ?? null
    };
    const key = JSON.stringify(copy);
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      if (cached.expires > Date.now()) {
        cache.set(key, cached);
        return Promise.resolve(cached.result);
      }
    }
    let job = requests.get(key);
    if (!job) {
      job = { key, item: copy, controller: new AbortController(), listeners: new Set() };
      requests.set(key, job);
      queue.add(job);
    }
    const promise = new Promise(resolve => {
      function deliver(result) {
        job.listeners.delete(deliver);
        signal?.removeEventListener('abort', cancel);
        resolve(result);
      }
      function cancel() {
        deliver(EMPTY);
        if (!job.listeners.size) {
          requests.delete(key);
          queue.delete(job);
          job.controller.abort();
        }
      }
      job.listeners.add(deliver);
      signal?.addEventListener('abort', cancel, { once: true });
    });
    drain();
    return promise;
  }

  function durationLabel(duration) {
    if (!duration) return '';
    const whole = Math.floor(duration);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole / 60) % 60;
    const secs = String(whole % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
  }

  function stop() {
    if (!preview) return;
    const { state, timer, video, listeners } = preview;
    preview = undefined;
    clearTimeout(timer);
    listeners?.abort();
    state.layer.classList.remove('vc-playing');
    if (video) {
      releaseVideo(video);
      video.remove();
    }
  }

  function startPreview(pending) {
    const { state } = pending;
    if (preview !== pending || !state.holder.isConnected || !state.holder.matches(':hover') ||
        document.hidden || reducedMotion.matches || !mouseHover.matches) {
      if (preview === pending) stop();
      return;
    }
    const url = new URL(webURL(playURL(state.source)));
    if (state.result?.time > 0) url.hash = `t=${state.result.time}`;
    const video = pending.video = makeVideo('none');
    const listeners = pending.listeners = new AbortController();
    const signal = listeners.signal;
    video.className = 'vc-preview';
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('playing', () => {
      clearTimeout(pending.timer);
      state.layer.classList.add('vc-playing');
    }, { once: true, signal });
    const finish = () => { if (preview === pending) stop(); };
    for (const event of ['error', 'ended']) video.addEventListener(event, finish, { once: true, signal });
    state.layer.append(video);
    pending.timer = setTimeout(finish, 8000);
    video.src = url.href;
    video.play().catch(finish);
  }

  function bindPreview(state) {
    const { holder, life } = state;
    const options = { signal: life.signal };
    holder.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || event.buttons || reducedMotion.matches ||
          !mouseHover.matches || document.hidden || !webURL(state.url)) return;
      stop();
      const pending = preview = { state };
      pending.timer = setTimeout(() => startPreview(pending), HOVER_DELAY);
    }, options);
    function leave() { if (preview?.state === state) stop(); }
    for (const event of ['pointerleave', 'pointerdown', 'pointercancel']) holder.addEventListener(event, leave, options);
  }

  function showPoster(state, result) {
    if (state.life.signal.aborted) return;
    state.result = result;
    if (state.duration) state.duration.textContent = durationLabel(result.duration);
    if (!result.poster) {
      state.layer.classList.add('vc-unavailable');
    } else {
      const image = document.createElement('img');
      image.alt = '';
      image.decoding = 'async';
      image.draggable = false;
      image.className = 'vc-poster';
      state.image = image;
      const signal = state.life.signal;
      image.addEventListener('load', () => state.layer.classList.add('vc-ready'), { once: true, signal });
      image.addEventListener('error', () => {
        image.remove();
        state.layer.classList.add('vc-unavailable');
      }, { once: true, signal });
      state.layer.prepend(image);
      image.src = result.poster;
    }
    state.onReady?.(result);
  }

  const boardVisibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      boardVisibility.unobserve(target);
      const state = mounts.get(target);
      if (state?.board) loadPoster(state);
    }
  }, { rootMargin: '240px 0px' });

  const removalObserver = new MutationObserver(records => {
    for (const { removedNodes } of records) {
      for (const node of removedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE || node.isConnected) continue;
        if (mounts.has(node)) unmount(node);
        for (const holder of node.querySelectorAll('.vc-holder')) unmount(holder);
      }
    }
  });
  removalObserver.observe(document.documentElement, { childList: true, subtree: true });

  function loadPoster(state) {
    const item = state.item;
    if (!item) return;
    state.item = null;
    requestInfo(item, state.life.signal).then(result => showPoster(state, result));
  }

  function unmount(holder) {
    const state = mounts.get(holder);
    if (!state) return;
    if (preview?.state === state) stop();
    state.life.abort();
    if (state.board) boardVisibility.unobserve(holder);
    state.image?.removeAttribute('src');
    state.layer.remove();
    holder.classList.remove('vc-holder');
    mounts.delete(holder);
  }

  function mount(holder, item, onReady, options = {}) {
    unmount(holder);
    const layer = document.createElement('span');
    const board = options.board === true;
    layer.className = 'vc-layer';
    layer.innerHTML = '<span class="vc-fallback">预览不可用</span>';
    if (!board) layer.insertAdjacentHTML('beforeend',
      '<span class="vc-badge"><i aria-hidden="true"></i><span class="vc-duration"></span></span>');
    const state = {
      holder, layer, board, item: { ...item }, source:{url:item.url,modified:item.modified,size:item.size}, url: item?.url, onReady,
      life: new AbortController(), duration: layer.querySelector('.vc-duration')
    };
    mounts.set(holder, state);
    holder.classList.add('vc-holder');
    holder.replaceChildren(layer);
    if (board) boardVisibility.observe(holder);
    else {
      bindPreview(state);
      loadPoster(state);
    }
  }

  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) stop(); });
  mouseHover.addEventListener('change', () => { if (!mouseHover.matches) stop(); });
  window.VideoCards = { mount, unmount, stop, playURL, usePlayback, info: item => requestInfo(item) };
})();
