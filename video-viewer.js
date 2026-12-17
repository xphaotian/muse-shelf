/* The viewer never sends media to an AI service. All three handoffs are plain text. */
(() => {
'use strict';
const paths={
  frame:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M7 8h10v8H7z',
  cut:'M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm0 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM8.5 8.5 21 20M8.5 15.5 21 4',
  prompt:'M7 7V4h13v13h-3M4 7h13v13H4zM7 11h7m-7 4h4',
  play:'M7 4v16l13-8z',pause:'M8 5v14m8-14v14',loop:'M17 2l3 3-3 3M4 12V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3m13-4v3a4 4 0 0 1-4 4H4',
  sound:'M11 4 6 9H3v6h3l5 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mute:'M11 4 6 9H3v6h3l5 5zM16 9l6 6m0-6-6 6',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  shrink:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  close:'M6 6l12 12M18 6 6 18', plus:'M5 12h14M12 5v14',
  save:'M5 4h14v17l-7-5-7 5z', download:'M12 3v12m5-5-5 5-5-5M4 15v5h16v-5',
  folder:'M3 6h7l2 3h9v11H3z', check:'M4 12l5 5L20 6'
};
const icon=name=>`<svg viewBox="0 0 24 24" height="17" width="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const btn=(k,g,label,text='')=>`<button type="button" data-vm="${k}" title="${label}" aria-label="${label}">${g?icon(g):''}${text}</button>`;
const two=n=>String(n).padStart(2,'0');
const ms=n=>Math.round(n*1000)/1000;
function clock(t,precise=false){
  const n=Math.max(0,Math.round((Number(t)||0)*1000)),s=Math.floor(n/1000),h=Math.floor(s/3600);
  return (h?h+':':'')+two(Math.floor(s/60)%60)+':'+two(s%60)+(precise?'.'+String(n%1000).padStart(3,'0'):'');
}
function parseTime(raw){
  const a=raw.trim().replaceAll('：',':').split(':');
  if(a.length>3||!a.every((part,i)=>(i===a.length-1?/^\d+(?:\.\d{1,3})?$/:/^\d+$/).test(part)&&(!i||Number(part)<60)))return NaN;
  return ms(a.reduce((n,k)=>n*60+Number(k),0));
}
const toolbar=x=>btn('frame','frame','当前画面','截帧')+
  btn('clips','cut','收藏或导出片段','片段 <span class="vm-count"></span>')+
  btn('prompts','prompt','复制给 AI 的提示词','交给 AI');

const tasks={
  storyboard:[
    '把这段视频做成一张可复用的分镜参考板。',
    '先通看指定范围。按镜头变化和动作节点选择有代表性的画面，优先保留建立场景、动作转折、运镜起止和收尾。默认选 9 帧，镜头少时可减少，不要用重复画面凑数。',
    '如果你可以处理视频文件，请提取原始帧，按时间顺序排成一张可独立使用的 PNG 联系表。默认三列，保留各帧比例，不拉伸或裁掉主体。每帧标出原视频时间码与一句镜头意图，给出成品文件。无法输出图时，给出时间码、构图、动作、景别组成的分镜表。'
  ],
  analysis:[
    '以摄影指导的角度分析这段视频，帮我理解它哪里值得借鉴。',
    '按镜头拆解，用原视频起止时间码标注主体与动作、构图与景别、镜头运动、光线色彩、节奏和转场。用简洁的中文解释每个关键选择怎样影响观感。',
    '最后列出三条可以用手机或 AI 视频复现的做法，给出各自适用的场景。无法确认的机型、焦距、帧率不要猜成事实。'
  ],
  reverse:[
    '提炼这段视频可复用的画面语言，反推适合 AI 视频生成的提示词。',
    '先区分画面中可观察的内容与推测。按镜头列出时间码、主体、环境、动作节奏、视角、景别、相机运动、用光、色调、材质，以及首尾帧的关系。',
    '给出可以直接使用的中英文视频提示词、替换主体的通用模板和避免项。标明跨镜头要保持一致的特征，不虚构原作者使用的模型、种子或生成参数。'
  ]
};
function promptFor(task,x,range,duration,root){
  const file=x.path?.split(/[/\\]/).pop() || x.title;
  const lines=[
    tasks[task][0], '',
    '视频文件　'+file,
    root?'本机文件　'+root.replace(/\\/g,'/').replace(/\/$/,'')+'/'+x.path:'',
    range?'选段　'+clock(range.start,true)+' — '+clock(range.end,true)+(range.title?'　'+range.title:''):
      '范围　全片'+(duration?'（'+clock(duration,true)+'）':''),
    '请只处理此范围，时间码以原视频开头为零点。若附件已按选段裁好，请加上起点偏移，不要二次裁剪。',
    '先确认能读取画面。如果拿不到视频，请让我上传视频或关键帧，停止分析，不根据文件名猜测内容。保留原文件，输出另存。',
    '',...tasks[task].slice(1)
  ];
  return lines.filter(s=>s!=='').join('\n');
}
async function request(data,signal){
  const r=await fetch('/video-tools',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d||d.error)throw Error(d?.error||'视频处理未完成');
  return d;
}
function capture(video){
  if(!video.videoWidth || video.readyState<2 || video.seeking)throw Error('请等画面就绪后重试');
  const c=document.createElement('canvas');
  c.width=video.videoWidth;c.height=video.videoHeight;
  c.getContext('2d').drawImage(video,0,0);
  return new Promise((resolve,reject)=>c.toBlob(b=>{
    c.width=c.height=0;
    b?resolve(b):reject(Error('无法复制画面，请检查视频大小'));
  },'image/png'));
}

function mount({pane,dialog,video,x,root,at,notify:announce,update,saveFrame,mood,playback={}}){
  const life=new AbortController(),listen=(node,type,fn)=>node.addEventListener(type,fn,{signal:life.signal});
  const shell=dialog.querySelector('.at-shell');
  const find=q=>shell.querySelector(q),button=k=>find('[data-vm="'+k+'"]');
  const stage=video.parentElement;
  let duration=0, range=null, changed=false, previewEnd=null, timer=0, menuButton=null, exporting=false;
  let disposed=false, info=null;
  let ready=false, wantsPlay=at==null&&!document.hidden, playAttempt=0;
  const notify=message=>{if(!disposed)announce(message)};
  video.controls=false;
  video.volume=playback.volume??video.volume;
  video.muted=playback.muted??video.muted;
  video.preload='auto';
  pane.classList.add('vm-pane');
  const spec=pane.querySelector('.at-spec');
  spec.className='vm-controls';
  spec.innerHTML=`
    <div class="vm-bar">
      ${btn('play','play','播放')}
      <span class="vm-clock"><span data-now>00:00</span><span data-duration> / 00:00</span></span>
      <div class="vm-track">
        <span class="vm-progress"></span><span class="vm-chosen" hidden></span>
        <input type="range" min="0" max="1" step="0.001" value="0" aria-label="播放进度" data-vm-seek>
      </div>
      <div class="vm-sound">${btn('mute','sound','静音')}<input type="range" min="0" max="1" step="0.01" value="1" aria-label="音量"></div>
      <select aria-label="播放速度" title="播放速度">${[0.5,0.75,1,1.25,1.5,2].map(n=>`<option value="${n}" ${n===1?'selected':''}>${n}×</option>`).join('')}</select>
      ${btn('loop','loop','循环播放') }${btn('full','expand','全屏')}
    </div>
    <section class="vm-clips" aria-label="片段收藏" hidden>
      <div class="vm-range">
        <div class="vm-time"><button data-vm="in" title="将当前位置设为起点 · I">起点</button><input aria-label="片段起点" spellcheck="false"></div>
        <span class="vm-dash">—</span>
        <div class="vm-time"><button data-vm="out" title="将当前位置设为终点 · O">终点</button><input aria-label="片段终点" spellcheck="false"></div>
        <input class="vm-name" placeholder="给这个片段起个名字" aria-label="片段名称" maxlength="100">
        ${btn('preview','play','预览选段','预览') }${btn('save','save','收藏片段','收藏片段') }
        ${btn('export','download','导出 MP4','导出 MP4') }${btn('close-clips','close','收起片段')}
      </div>
      <div class="vm-notes"><span class="vm-tip"></span><span class="vm-result" hidden><span></span>${btn('exports','folder','打开导出目录','打开目录')}</span></div>
      <div class="vm-saved"></div>
    </section>`;
  const menu=document.createElement('div');
  menu.className='vm-menu';menu.hidden=true;
  shell.append(menu);
  const seek=find('[data-vm-seek]'),volume=find('.vm-sound input'),tray=find('.vm-clips');
  const begin=find('[aria-label="片段起点"]'),finish=find('[aria-label="片段终点"]'),name=find('.vm-name');
  const saved=find('.vm-saved'),tip=find('.vm-tip'),selection=find('.vm-chosen');
  function title(k,g,text){
    const b=button(k);b.title=text;b.setAttribute('aria-label',text);b.innerHTML=icon(g);
  }
  function time(){
    const n=video.currentTime;
    seek.value=n;seek.setAttribute('aria-valuetext',clock(n,true));
    find('[data-now]').textContent=clock(n);
    find('.vm-track').style.setProperty('--vm-p',(duration?n/duration*100:0)+'%');
  }
  function setDuration(t){
    if(!Number.isFinite(t)||!t)return;
    duration=t;
    find('[data-duration]').textContent=' / '+clock(t);
    seek.max=t;
    time();
  }
  function syncLoop(){
    const loop=playback.loop??true;
    video.loop=loop&&previewEnd==null;
    button('loop').setAttribute('aria-pressed',String(loop));
  }
  function stopPreview(){
    previewEnd=null;
    clearTimeout(timer);timer=0;
    button('preview').setAttribute('aria-pressed','false');
    syncLoop();
  }
  function pause(){
    wantsPlay=false;
    ++playAttempt;
    video.pause();
    stopPreview();
  }
  function cancelPreview(){
    if(previewEnd!=null)pause();
  }
  function watch(){
    clearTimeout(timer);
    if(previewEnd==null || video.paused || video.seeking || disposed)return;
    if(video.currentTime>=previewEnd-.01){
      const end=previewEnd;
      pause();video.currentTime=end;
    }else timer=setTimeout(watch,Math.min(100,Math.max(12,(previewEnd-video.currentTime)*1000/video.playbackRate)));
  }
  async function play(){
    if(disposed||document.hidden)return;
    wantsPlay=true;
    if(!ready)return;
    const attempt=++playAttempt;
    const current=()=>!disposed&&attempt===playAttempt&&!document.hidden;
    try{
      try{await video.play()}
      catch(e){
        if(!current())return;
        if(e.name!=='NotAllowedError'||video.muted||!video.volume)throw e;
        video.muted=true;syncVolume();
        await video.play();
        if(current())notify('浏览器限制了有声播放，已静音。点击扬声器可开启声音');
      }
    }catch(e){
      if(!current()||video.error)return;
      pause();
      if(e.name==='NotAllowedError')notify('浏览器阻止了播放，点击播放键可重试');
      else if(e.name!=='AbortError')throw e;
    }
    if(current())watch();
  }
  async function toggle(){
    if(!video.paused)return pause();
    if(video.error)throw Error('本机无法解码该视频，请在文件位置打开原片');
    return play();
  }
  function syncVolume(){
    playback.volume=video.volume;
    playback.muted=video.muted;
    const quiet=video.muted||!video.volume;
    title('mute',quiet?'mute':'sound',quiet?'取消静音':'静音');
    volume.value=quiet?0:video.volume;
  }
  function loadMetadata(){
    setDuration(video.duration);
    if(!video.videoWidth)return;
    video.style.setProperty('--aspect',video.videoWidth/video.videoHeight);
    if(at!=null){video.currentTime=Math.max(0,Math.min(at,duration));time()}
  }
  listen(video,'loadedmetadata',loadMetadata);
  listen(video,'durationchange',()=>setDuration(video.duration));
  listen(video,'timeupdate',time);
  listen(video,'seeked',watch);
  listen(video,'volumechange',syncVolume);
  listen(video,'play',()=>{if(!video.paused){title('play','pause','暂停');watch()}});
  listen(video,'pause',()=>{if(video.paused){title('play','play','播放');stopPreview()}});
  listen(video,'ended',()=>{if(video.ended)wantsPlay=false});
  listen(video,'click',()=>toggle().catch(report));
  // A browser may accept an HEVC container but decode only the audio.
  let preparing=false, retried=false;
  const notice=document.createElement('div');
  notice.className='vm-error';notice.hidden=true;stage.append(notice);
  function playable(on){
    video.hidden=!on;notice.hidden=on;
    for(const k of ['play','frame','preview'])button(k).disabled=!on;
  }
  async function recover(confirm=false){
    if(disposed||preparing)return;
    ready=false;
    if(previewEnd!=null)wantsPlay=false;
    ++playAttempt;
    video.pause();
    stopPreview();
    playable(false);
    if(info?.duration)setDuration(info.duration);
    notice.textContent='正在本机准备兼容画面…';
    preparing=true;
    try{
      if(retried)throw Error('此视频无法在窗口内播放');
      const copy=await request({op:'playback',url:x.url,confirm},life.signal);
      if(disposed)return;
      if(copy.confirm){
        notice.textContent='这段视频较长，兼容播放需要在本机另存缓存。';
        notice.insertAdjacentHTML('beforeend',btn('prepare','play','准备兼容播放','准备兼容播放')+'<button data-at="reveal">查看文件位置</button>');
        return;
      }
      VideoCards.usePlayback(x,copy.playback);
      retried=true;video.src=copy.playback;
    }catch(e){
      if(disposed)return;
      notice.textContent=e.message;
      notice.insertAdjacentHTML('beforeend','<button data-at="reveal">查看文件位置</button>');
    }finally{preparing=false}
  }
  listen(video,'error',()=>recover());
  function loadPicture(){
    if(ready)return;
    if(!video.videoWidth){recover();return}
    ready=true;
    playable(true);
    if(retried)notify('已启用本地兼容播放');
    if(wantsPlay)play().catch(report);
  }
  listen(video,'loadeddata',loadPicture);
  listen(seek,'input',()=>{cancelPreview();video.currentTime=+seek.value;time()});
  listen(volume,'input',()=>{video.volume=+volume.value;video.muted=false;syncVolume()});
  listen(find('.vm-bar select'),'change',e=>video.playbackRate=+e.target.value);
  function syncFullscreen(){
    const full=document.fullscreenElement===shell||dialog.classList.contains('vm-expanded');
    title('full',full?'shrink':'expand',full?'退出全屏':'全屏');
    button('full').setAttribute('aria-pressed',String(full));
    position();
  }
  listen(document,'fullscreenchange',syncFullscreen);
  function readRange(){
    const start=parseTime(begin.value),end=parseTime(finish.value);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>ms(duration))
      throw Error('请检查起止时间，可输入秒数或 分:秒.毫秒，终点须晚于起点且在片内');
    return {start,end:Math.min(duration,end),title:name.value.trim()};
  }
  function describe(){
    selection.hidden=true;
    if(tray.hidden)return;
    try{
      const r=readRange();
      selection.hidden=false;
      selection.style.left=r.start/duration*100+'%';
      selection.style.width=(r.end-r.start)/duration*100+'%';
      tip.textContent='已选 '+clock(r.end-r.start,true)+'　·　点起点、终点取当前时间，也可输入秒数';
      tip.classList.remove('vm-invalid');
    }catch(e){tip.textContent=e.message;tip.classList.add('vm-invalid')}
  }
  function setRange(clip){
    range={...clip};
    begin.value=clock(clip.start,true);finish.value=clock(clip.end,true);name.value=clip.title||'';
    changed=false;describe();
  }
  function renderSaved(){
    const clips=x.clips||[];
    find('.vm-count').textContent=clips.length||'';
    button('clips').setAttribute('aria-expanded',String(!tray.hidden));
    saved.replaceChildren();
    clips.forEach((c,i)=>{
      const row=document.createElement('span');
      const name=c.title||'片段 '+(i+1);
      row.innerHTML=btn('load','play','播放收藏的片段','<span></span>')+btn('remove','close','移除片段');
      const b=row.firstElementChild;
      b.querySelector('span').textContent=name+'　'+clock(c.start,true)+' – '+clock(c.end,true);
      b.title=b.textContent;
      row.dataset.i=i;saved.append(row);
    });
  }
  function showClips(open){
    if(open && !duration)throw Error('请稍等视频时长加载完成');
    tray.hidden=!open;
    button('clips').setAttribute('aria-expanded',String(open));
    if(open&&!range){
      const start=ms(Math.min(video.currentTime,Math.max(0,duration-.2)));
      setRange({start,end:Math.min(duration,start+8),title:''});
    }else describe();
    if(!open)cancelPreview();
  }
  for(const field of [begin,finish,name]){
    listen(field,'input',()=>{changed=true;cancelPreview();describe()});
    if(field!==name)listen(field,'change',()=>{
      const v=parseTime(field.value);
      if(v>=0&&v<=ms(duration)){
        field.value=clock(v,true);
        pause();
        if(!video.error)video.currentTime=Math.min(v,duration);
      }
    });
  }
  function mark(start){
    if(tray.hidden)showClips(true);
    pause();
    const field=start?begin:finish;
    field.value=clock(video.currentTime,true);
    changed=true;describe();
  }
  async function preview(){
    if(document.hidden)return;
    const clip=readRange();
    if(video.error)throw Error('请使用本地播放器预览此格式');
    video.currentTime=clip.start;
    previewEnd=clip.end;
    syncLoop();
    button('preview').setAttribute('aria-pressed','true');
    await play();
  }
  async function saveClip(){
    const next=readRange();
    const list=(x.clips||[]).filter(c=>c.start!==ms(next.start)||c.end!==ms(next.end));
    if(!next.title)next.title='片段 '+(list.length+1);
    await update({clips:[...list,next]});
    if(disposed)return;
    setRange(next);renderSaved();notify('已收藏片段，只记录时间位置');
  }
  async function exportClip(){
    if(exporting)return;
    const clip=readRange();
    const stem=(x.title.slice(0,32)+' · '+(clip.title||clock(clip.start,true))).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,74).trim().replace(/[. ]+$/,'');
    const b=button('export'),result=find('.vm-result');
    exporting=true;b.disabled=true;b.textContent='正在导出…';result.hidden=true;
    try{
      const d=await request({op:'export',url:x.url,start:clip.start,end:clip.end,name:stem});
      if(disposed)return;
      result.hidden=false;
      result.querySelector('span').textContent='已导出 '+d.name;
      result.title=d.path;
    }finally{
      exporting=false;b.disabled=false;b.innerHTML=icon('download')+'导出 MP4';
    }
  }
  function dismissMenu(){
    if(menu.hidden)return false;
    const restore=menu.contains(document.activeElement);
    menu.hidden=true;
    menuButton?.setAttribute('aria-expanded','false');
    if(restore)menuButton?.focus({preventScroll:true});
    menuButton=null;
    return true;
  }
  function position(){
    if(!menuButton)return;
    const rect=menuButton.getBoundingClientRect(),outer=shell.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(rect.left-outer.left-12,shell.clientWidth-menu.offsetWidth-8))+'px';
    menu.style.top=rect.bottom-outer.top+6+'px';
  }
  function popup(kind){
    const b=button(kind);
    if(menuButton===b)return dismissMenu();
    dismissMenu();
    pause();
    menuButton=b;b.setAttribute('aria-expanded','true');
    if(kind==='frame'){
      const source=x.coverTime!=null?'手选画面':({sidecar:'同目录封面',embedded:'视频内嵌',auto:'自动抽帧'}[info?.source]||'自动选择');
      menu.innerHTML=`<span class="vm-hint">当前画面　${clock(video.currentTime,true)}</span>
        ${btn('copy','prompt','复制当前帧','复制当前帧')}
        ${btn('save-frame','folder','保存当前帧','保存到'+(x.space==='ai'?'创作分类':'画板'))}
        ${btn('mood','frame','将当前帧加入情绪板','加入情绪板')}
        <div class="vm-divider"></div>
        <span class="vm-hint">视频封面　·　${source}</span>
        ${btn('poster','save','设为视频封面','设为视频封面')}
        ${x.coverTime!=null?btn('auto',null,'恢复自动封面','恢复自动封面'):''}`;
    }else{
      let rangeText='全片';
      if(!tray.hidden){
        try{const c=readRange();rangeText=clock(c.start,true)+' – '+clock(c.end,true)}
        catch{rangeText='请先调整片段范围'}
      }
      menu.innerHTML=`<span class="vm-hint">复制提示词　·　${rangeText}</span>
        ${btn('storyboard','frame','分镜参考板','制作分镜参考板')}
        ${btn('analysis','cut','镜头分析','分析镜头与运镜')}
        ${btn('reverse','prompt','反推视频提示词','反推视频提示词')}
        <div class="vm-divider"></div>
        <label><input type="checkbox" class="vm-local">附本机路径，交给本地 Agent</label>`;
    }
    menu.hidden=false;position();
  }
  async function copyPrompt(task,local=false){
    const clip=tray.hidden?null:readRange();
    await navigator.clipboard.writeText(promptFor(task,x,clip,duration,local?root:null));
    notify(local?'提示词和本机路径已复制，可交给本地 Agent':'提示词已复制，请同时给 AI 附上视频');
  }
  async function refreshInfo(){
    const key=x.coverTime;
    const details=await VideoCards.info(x);
    if(disposed||key!==x.coverTime)return;
    info=details;
    if(!duration||video.error)setDuration(info?.duration);
  }
  async function process(action,b){
    if(['frame','prompts'].includes(action))return popup(action);
    const local=!!menu.querySelector('.vm-local:checked');
    dismissMenu();
    if(Object.hasOwn(tasks,action))return copyPrompt(action,local);
    switch(action){
      case 'prepare':return recover(true);
      case 'play':return toggle();
      case 'mute':
        if(video.muted||!video.volume){if(!video.volume)video.volume=.7;video.muted=false}
        else video.muted=true;
        syncVolume();
        break;
      case 'loop':
        playback.loop=!(playback.loop??true);syncLoop();break;
      case 'full':
        if(document.fullscreenElement===shell)await document.exitFullscreen();
        else if(dialog.classList.contains('vm-expanded')){
          dialog.classList.remove('vm-expanded');syncFullscreen();
        }else{
          try{await shell.requestFullscreen()}
          catch{
            if(disposed)return;
            dialog.classList.add('vm-expanded');syncFullscreen();
            notify('浏览器未允许全屏，已铺满当前窗口');
          }
        }
        break;
      case 'poster':case 'auto':{
        if(action==='poster'&&(video.readyState<2||video.seeking))throw Error('请等画面就绪后重试');
        await update({coverTime:action==='auto'?null:ms(video.currentTime)});
        if(!disposed)refreshInfo().catch(()=>{});
        notify(action==='auto'?'已恢复自动封面':'已设为视频封面，原视频保持不变');
        break;
      }
      case 'copy':
        if(!navigator.clipboard?.write||!window.ClipboardItem)throw Error('当前环境无法复制图片，可选择保存到画板');
        await navigator.clipboard.write([new ClipboardItem({'image/png':capture(video)})]);
        notify('当前帧已复制，可以直接粘贴');break;
      case 'save-frame':{
        const t=ms(video.currentTime),blob=await capture(video);
        if(!disposed)await saveFrame(blob,t);
        if(!disposed)button('frame').focus({preventScroll:true});
        break;
      }
      case 'mood':{
        const t=clock(video.currentTime,true),blob=await capture(video);
        if(disposed)return;
        const url=URL.createObjectURL(blob);
        try{await mood([{kind:'image',title:x.title+' · '+t,url}])}finally{URL.revokeObjectURL(url)}
        break;
      }
      case 'clips':showClips(tray.hidden);break;
      case 'close-clips':showClips(false);break;
      case 'in':case 'out':mark(action==='in');break;
      case 'preview':
        if(previewEnd!=null){pause();break}
        await preview();break;
      case 'save':await saveClip();break;
      case 'export':await exportClip();break;
      case 'exports':await request({op:'reveal-exports'});break;
      case 'load':{
        if(changed&&!confirm('要放弃未收藏的选段，播放已存片段吗？'))break;
        setRange(x.clips[+b.parentElement.dataset.i]);
        await preview();break;
      }
      case 'remove':{
        const i=+b.parentElement.dataset.i;
        if(!confirm('移除这条片段标记？原视频和已导出的文件都会保留。'))return;
        await update({clips:x.clips.filter((_,index)=>index!==i)});
        if(!disposed)renderSaved();
        break;
      }
    }
  }
  function report(e){
    if(!disposed)notify(e.name==='NotAllowedError'?'操作未获允许，请检查窗口或剪贴板权限':e.message||'请稍后重试');
  }
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest('.at-editor'))return false;
    const k=e.key.toLowerCase();
    if(k==='escape'&&!menu.hidden){e.preventDefault();dismissMenu();return true}
    if(k===' '||k==='i'||k==='o'){
      e.preventDefault();
      if(!e.repeat)process(k===' '?'play':k==='i'?'in':'out').catch(report);
      return true;
    }
    return false;
  }
  listen(dialog,'click',e=>{
    const b=e.target.closest('[data-vm]');
    if(b&&!b.disabled)process(b.dataset.vm,b).catch(report);
  });
  listen(dialog,'pointerdown',e=>{
    if(!menu.hidden&&!menu.contains(e.target)&&!menuButton?.contains(e.target))dismissMenu();
  });
  listen(window,'resize',position);
  listen(find('.at-top'),'scroll',position);
  listen(document,'visibilitychange',()=>{if(document.hidden)pause()});
  listen(window,'pagehide',pause);
  syncVolume();stopPreview();syncFullscreen();
  renderSaved();refreshInfo().catch(()=>{});
  if(video.error)recover();
  else{
    if(video.readyState>=1)loadMetadata();
    if(video.readyState>=2)loadPicture();
  }
  return {
    key,dismissMenu,copyPrompt,dirty:()=>changed,
    leaveExpanded(){
      if(!dialog.classList.contains('vm-expanded'))return false;
      dialog.classList.remove('vm-expanded');syncFullscreen();return true;
    },
    suspend(){
      const resume=ready?!video.paused:wantsPlay;
      pause();
      return ()=>{if(resume&&!disposed)play().catch(report)};
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      life.abort();
      clearTimeout(timer);
      video.pause();
      menu.remove();
    }
  };
}
window.VideoViewer={toolbar,mount,clock};
})();
