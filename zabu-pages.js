'use strict';
// Local shelves and handoffs. Readable diary pages are data, never executable HTML.
window.ZabuPages=({draw,esc,q,button,footer,field,options,profile,home,more,dialog,hide,message,copy,send,guard})=>{
 const call=(op,d={})=>api('zabu-book',{op,...d});
 const prefs=(p=profile())=>({label:p.name,reader:p.user,style:p.style});
 let link=null;
 const setLink=v=>{seq++;link=v?.link?.room===room()&&v.link.expert==='zhabu'&&v.link.version===43?v.link:null;return v};
 const open=()=>call('open',prefs()).then(setLink);
 const pref=(p,shuffle=false)=>call('prefs',{...prefs(p),shuffle});
 const title=()=>profile().name+'的日记本';
 const room=()=>window.OTT_DATA?.roomKey||'local';
 const threadKey=to=>'z-thread-'+room()+'-'+to;
 const thread=to=>!profile().enabled?'':to==='workbuddy'?(link?.room===room()?link.title:''):to==='doubao'?setting(threadKey(to),''):'';
 const checkLink=async title=>{
  const id=link?.id;
  if(!id||thread('workbuddy')!==title)return false;
  const v=await call('checkLink',{title,id});
  if(!v.valid&&link?.id===id){link=null;refresh()}
  return !!v.valid&&link?.id===id;
 };
 const saveThread=(to,name)=>{
  if(name&&!ZabuCore.validTitle(name))throw Error('用 2～48 个中英文字或数字，可含空格、·、_ 和短横线。');
  localStorage.setItem('muse-'+threadKey(to),JSON.stringify(name));
 };
 const route=to=>thread(to)?'续聊「'+thread(to)+'」':to==='workbuddy'?'尚未连接专属对话':'豆包普通新任务 · 非扎布';
 const labels={workbuddy:'WorkBuddy',doubao:'豆包工作'};
 const statuses={off:'未开启',active:'已安排',pending:'预览待核对',pausePending:'本地已停 · 待暂停任务'};
 const months=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
 const stamp=id=>months[+id.slice(5,7)-1]+'月'+(+id.slice(8))+'日';
 const glyph='<svg viewBox="0 0 64 62" width="64" height="62" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M14 51V15q0-4 6-4l29-7v44l-29 7q-6 1-6-4zm0 0q0-4 6-5l29-7M21 11v35m23-5v12l-4-2-4 4V43M18 50l14-3"/><path fill="currentColor" stroke="none" d="M34 15q.8 7 6 6-5 .8-6 9-1-7-6-6 5-2 6-9Z"/></svg>';
 const tip=(id,txt)=>'<span class="z-hint"><button type="button" data-za="info" aria-label="说明" aria-describedby="'+id+'">?</button><span role="tooltip" id="'+id+'">'+esc(txt)+'</span></span>';
 let signal={},match=null,seq=0;
 const star=()=>signal.unread||match;
 function syncStar(){
  document.documentElement.toggleAttribute('data-z-unread',!!star()&&profile().enabled&&!privateMode());
 }
 async function poll(){
  const check=++seq;
  if(!window.OTT_DATA||!profile().enabled){signal={};link=null;match=null;return syncStar()}
  const data=await call('status');
  if(check!==seq)return;
  setLink(data);
  if(privateMode()){signal={};match=null;return syncStar()}
  signal=data;
  match=ZabuCore.connection(window.MINE?.likes,records,signal.ignored||[]);
  syncStar();
  if(dialog.open&&dialog.dataset.view==='schedule'&&data.schedule&&q('[data-schedule-status]')){
   const label=q('[data-schedule-status]');
   if(label.dataset.scheduleStatus!==data.schedule.status&&['active','off'].includes(data.schedule.status)){
    label.textContent=statuses[data.schedule.status]+' · 重新打开查看';
    const row=q('.z-pending');if(row)row.hidden=true;
   }
  }
 }
 const refresh=()=>poll().catch(()=>{});
 const signalButton=()=>privateMode()?'':signal.unread?button('journal','有一页新日记','star','z-new'):
  match?button('spark','三篇精品，同一个话题','star','z-new'):'';
 async function spark(){
  if(!match||privateMode())return home();
  const found=match,entries=found.ids.map(id=>records.get(id)).filter(Boolean);
  draw('spark','又见「'+found.name+'」',`<p>你在不同的库里，收藏过这三篇。</p>
   <div class="z-list">${entries.map((e,i)=>button('item:'+i,esc(e.title)+icon('next',16),'book')).join('')}</div>
   ${footer(button('ignore','这次略过'),button('discuss','放在一起看看','','z-solid'))}`,
    async a=>{
    if(a==='ignore'){await open();await call('ignore',{id:found.id});match=null;syncStar();return home()}
     if(a==='discuss')return send('这几篇放在一起，哪些看法互相支持，哪些地方值得再想想？',entries.map(e=>'《'+e.title+'》\n'+(e.desc||'').slice(0,340)).join('\n\n'),spark);
     const item=entries[Number(a.split(':')[1])];if(item){hide();openRead(item.id,entries)}
    },home,'','星火　 /　本地匹配');
 }
 async function journal(back=more,start=0){
  const ok=guard();await open();const v=await call('list',{start});if(!ok())return;
  signal.unread=v.unread;syncStar();
  const s=v.schedule, today=v.items.findIndex(e=>e.id===v.today);
  const here=()=>journal(back,start);
  const rows=v.items.map((e,i)=>`<button type="button" class="z-leaf" data-za="read:${i}">
    <time>${esc(e.id.slice(0,4))}　${stamp(e.id)}${e.seen?'':'<b aria-label="未读">✦</b>'}</time>
    <strong>${esc(e.title)}</strong><span>${esc(e.peek)}</span></button>`).join('');
  draw('journal',title(),`
    <div class="z-jhead"><span>我们一起读过的日子</span>${tip('z-jtip','像做梦一样，隔几天留一页。没聊天时，写写自己的小事。定时写作默认关闭，开启后由 WorkBuddy 代笔，会使用额度。')}
    ${button('schedule',s.status==='active'?'每 '+s.days+' 天':'写日记 · '+statuses[s.status],'clock')}</div>
    ${rows?'<div class="z-leaves">'+rows+'</div>':`<div class="z-sample">${glyph}<small>扉页　/　试读</small><blockquote>${esc(v.preview)}</blockquote></div>`}
    ${footer((today<0&&!start?button('import','收一页手稿'):'')+(start?button('prev','上一页'):''),
      (start+12<v.count?button('next','下一页'):'')+(start?'':today>=0?button('today','读今天这页','','z-solid'):
      button('once',rows?'再写一页':'写第一页','','z-solid')))}`,
    a=>{
     if(a==='schedule')return schedule(here);
     if(a==='prev'||a==='next')return journal(back,start+(a==='next'?12:-12));
     if(a==='once')return plan('once',v,here);
     if(a==='today')return pageOf(v.today,here);
     if(a==='import')return manual(here);
     if(a.startsWith('read:'))return pageOf(v.items[+a.split(':')[1]].id,here)
    },back,'','炉 边　 /　'+(v.count?v.count+' 页':'未落笔'));
 }
 async function pageOf(id,back,op='page',args={}){
  const ok=guard(),page=await call(op,{id,...args});if(!ok())return;
  refresh();
  const drawNote=n=>`<div class="z-note">${n.quote?'<q>'+esc(n.quote)+'</q>':''}<p>${esc(n.text)}</p>
   <small>${esc(n.day)}　${n.share?'允许扎布参考':'仅自己可见'}　<button data-za="remove:${esc(n.id)}">移除</button></small></div>`;
  let quote='';
  draw('entry',page.title,`
    <div class="z-hand" tabindex="0">${esc(page.text)}</div>
    <div class="z-notes">${page.notes.map(drawNote).join('')}</div>
    <div id="z-margin" hidden><form><blockquote id="z-selected"></blockquote>
     <textarea id="z-note" rows="2" maxlength="400" placeholder="给这一页写句话…" aria-label="页边批注" required></textarea>
     <label class="z-tick"><input type="checkbox" id="z-share">允许扎布在下次写日记或续聊时参考</label>
     ${footer(button('cancel','取消'),'<button type="submit" class="z-solid">留下批注</button>')}</form></div>
    <div id="z-turn">${footer(button('annotate','页边批注','go'),(page.older?button('older','前一篇','prev'):'')+(page.newer?button('newer','后一篇','next'):''))}</div>`,
    a=>{
     if(a==='older'||a==='newer')return pageOf(page[a],back);
     if(a==='annotate'){
      if(quote.length>700)throw Error('选一小段就好，最多 700 字。');
      q('#z-margin').hidden=false;q('#z-turn').hidden=true;
      q('#z-selected').textContent=quote||'整页批注';
      q('#z-note').focus();return;
     }
     if(a==='cancel'){q('#z-margin').hidden=true;q('#z-turn').hidden=false;quote='';return}
     if(a==='submit')return pageOf(id,back,'annotate',{quote,text:q('#z-note').value,share:q('#z-share').checked});
     if(a.startsWith('remove:')&&confirm('只移除这条批注？不改日记，也不能撤回已交给外部助手的内容。'))return pageOf(id,back,'removeNote',{note:a.split(':')[1]});
    },back,'',profile().name+'　 /　'+page.id);
  const hand=q('.z-hand');
  const pick=()=>{
   const s=getSelection();quote=s?.rangeCount&&hand.contains(s.getRangeAt(0).commonAncestorContainer)?s.toString().trim():'';
   q('[data-za=annotate]').lastChild.textContent=quote?'批注选段':'页边批注';
  };
  hand.onpointerup=hand.onkeyup=pick;
 }
 function manual(back){
  draw('import','收一页手稿',`<form>${field('leaf','标题','','',60)}
   <label>正文<textarea rows="7" id="z-ink" maxlength="5000" required placeholder="把外部助手写好的日记粘到这里…"></textarea></label>
   ${footer('<span>按本机日期保存，不覆盖旧页</span>','<button type="submit" class="z-solid">收进日记本</button>')}</form>`,
   async()=>{const v=await call('import',{title:q('#z-leaf').value,text:q('#z-ink').value});return pageOf(v.id,back)},back,'#z-leaf');
 }
 const command=v=>'"'+v.runner+'" -B -X utf8 "'+v.script+'" --room "'+v.room+'"';
 const requestFor=(mode,v)=>{
  const s=v.schedule,id=v.room.split(/[\\/]/).pop(),who=profile().name;
  const task='扎布日记-'+id;
  const key=mode==='once'?v.once.revision:s.revision;
  const bridge='使用 muse-zabu 的日记约定。书房工具（参数按字面传入）：'+command(v)+'。';
  const confirm='在 WorkBuddy 核对真实任务状态成功后，才用上述工具执行 confirm '+key+'。不能确认就告诉我，不要模拟成功。';
  if(mode==='pause')return '请暂停本机定时任务「'+task+'」，不要删除旧日记。'+bridge+confirm;
  const body='请给「'+who+'的日记本」写一页。'+bridge+'本轮口令 '+key+'。先执行 dream '+key+'；due 为 false 就结束。只参考返回内容，无新交流也写自己的趣事，不推断用户。按约定从 UTF-8 标准输入提交 JSON 给 publish '+key+'，确认 saved，不覆盖。';
  return mode==='once'?body:'请在 WorkBuddy 创建或更新唯一的本地定时任务「'+task+'」，从下一个 '+s.at+' 开始，每 '+s.days+' 天一次，按本地时间。不要使用云端、开完全访问或额外推送。若不能按此间隔运行，请说明，不要改成每天。\n每次的任务内容如下：\n'+body+'\n以上为周期内容。只在这次设置时：'+confirm;
 };
 async function plan(mode,v,back){
  if(mode==='pause'&&!confirm('立即停止接收定时日记？还需到 WorkBuddy 暂停任务，避免继续消耗额度。'))return;
  const ok=guard(),response=await call('plan',{mode,days:v.schedule.days,at:v.schedule.at});if(!ok())return;
  setupRequest(mode==='once'?'写一页日记':mode==='auto'?'安排写日记':'暂停写日记',requestFor(mode,response),back,'workbuddy',false,mode==='once'?'此授权仅限今天写一页，不会开启定时。':mode==='pause'?'本地已停。请让 WorkBuddy 暂停对应任务。':'这里只是预览。需在 WorkBuddy 确认新安排，原计划才会替换。');
 }
 async function schedule(back){
  const ok=guard(),v=await open();if(!ok())return;
  const s=v.schedule,pending=['pending','pausePending'].includes(s.status);
  draw('schedule','写日记',`
   <div class="z-jhead"><span data-schedule-status="${s.status}">${statuses[s.status]}</span>${tip('z-clocktip','每隔几天，扎布会写一页随记。即使没有新交流，也有属于自己的琐事可写。')}</div>
   <form><div class="z-pair"><label>每隔几天<input type="number" id="z-days" min="1" max="365" value="${s.days}" required></label>
    <label>本地时间<input type="time" id="z-hour" value="${s.at}" required></label></div>
   <small>由 WorkBuddy 在本机运行，可能消耗额度。电脑和客户端需在线。只用管家设定、近期日记片段和你允许参考的批注或记忆笺，不读整库或其他对话。</small>
   ${s.status==='pending'&&v.current.status==='active'?'<small>原安排仍生效：每 '+v.current.days+' 天，'+v.current.at+'。</small>':''}
   ${pending?`<div class="z-pending">${s.status==='pending'?button('cancelPlan','撤回预览'):''}${button('review','再看交接内容')}${button('verified','我已在客户端核对')}</div>`:''}
   ${s.status==='pausePending'?'':footer(v.current.status==='active'?button('pause','暂停写作'):'<span>确认后才开启</span>',
     '<button class="z-solid" type="submit">'+(s.status==='active'?'调整安排…':'交给 WorkBuddy…')+'</button>')}</form>`,
   async a=>{
    const again=()=>schedule(back);
    if(a==='cancelPlan'){
     if(!confirm('撤回这份本地预览？若已提交给 WorkBuddy，还需核对客户端中的任务。'))return;
     await call('discard',{revision:s.revision});return again()
    }
    if(a==='review')return setupRequest('核对安排',requestFor(s.status==='pending'?'auto':'pause',v),again,'workbuddy',false);
    if(a==='verified'){
     if(!confirm('已在 WorkBuddy 确认同名任务'+(s.status==='pending'?'按指定周期启用':'已暂停')+'？这只更新收藏馆的记录。'))return;
     await call('verify',{revision:s.revision});return again()
    }
    if(a==='pause')return plan('pause',v,again);
    if(a==='submit'&&s.status!=='pausePending'){
     const days=q('#z-days').valueAsNumber,at=q('#z-hour').value;
     if(s.status==='active'&&s.days===days&&s.at===at)return message('已经是这个安排了。');
     if(s.status==='pending'&&s.days===days&&s.at===at)return setupRequest('核对安排',requestFor('auto',v),again,'workbuddy',false);
     return plan('auto',{schedule:{days,at}},again)
    }
   },back,'',title()+'　 /　安排');
  if(s.status==='pausePending')q('form').querySelectorAll('input').forEach(i=>i.disabled=true);
 }
 function setupRequest(label,body,back,to,fresh,extra=''){
  let locked=false;
  const text=ZabuCore.task(null,body),expectedThread=thread(to);
  const canSend=desktop&&!!expectedThread;
  draw('handoff',label,`<p>${esc(extra)}</p><textarea rows="7" id="z-order" readonly aria-label="专用交接内容">${esc(text)}</textarea>
   <small>含本机路径，仅用于本次日记委托。${canSend?'发送将替换剪贴板并可能使用额度。':'请只交给可信的专属对话。'}</small>
   ${footer('<span>'+esc(route(to))+'</span>',button('copy','复制')+(canSend?button('send','交给 '+labels[to],'','z-solid'):''))}`,
   async(a,b,e)=>{
    if(a==='copy')return copy(q('#z-order'));
    if(a!=='send'||!canSend||!e.isTrusted||locked)return;
    const ok=guard();locked=true;b.disabled=true;
    message('正在交给 '+labels[to]+'，请暂时不要操作键鼠。');
    const result=await BookLaunch.sendZabu(to,text,{setup:true,expectedThread}).catch(()=>'unknown');
    if(!ok())return;
    locked=!ZabuCore.retryable(result);b.disabled=locked;
    message(ZabuCore.receipt(result,to,true));
   },back,'',profile().name+'　 /　专用交接');
 }
 const desktop=desktopHost&&navigator.userAgent.includes('MuseChamber/3');
 const proof=async name=>{
  message('去 WorkBuddy 核对标题与专家，不发送消息。请暂时别操作键鼠。');
  const status=await BookLaunch.verify(name).catch(()=>'idle');
  if(status!=='matched')throw Error(status==='unknown'?'核对超时，没有发送消息。请检查客户端。':ZabuCore.receipt(status,'workbuddy'));
  return status
 };
 async function newExpert(back){
  const ok=guard(),v=await api('zabu-expert');if(!ok())return;
  if(!v.text)throw Error('缺少建专家用的公用设定，请检查安装目录。');
  draw('expert','先请一位藏书人来',`<p>只需一次。把建专家词交给 WorkBuddy 的「创建专家」。看到「我的专家」里有「藏书人｜扎布」后，再回来点下一步。</p>
   <details><summary>查看建专家词 · 仅公共设定</summary>
    <textarea rows="6" id="z-order" readonly aria-label="建专家词">${esc(v.text)}</textarea></details>
   <small>如果已有这位专家，不用再建。此处不包含人物卡或你的资料。</small>
   ${footer(button('copy','复制建专家词'),button('next','已有专家，下一步','','z-solid'))}`,
    a=>a==='copy'?copy(q('#z-order')):a==='next'?back():null,back,'','首次使用　 /　私人专家');
 }
 async function bind(back=more,to='workbuddy',draftTitle='',afterSave=null){
  const fromBook=!dialog.open,ok=guard(),v=await open();
  if(fromBook?(dialog.open||!document.querySelector('#book-sheet[open]')):!ok())return;
  const name=profile().name;
  const current=thread(to),again=()=>bind(back,to,draftTitle,afterSave);
  const finish=()=>afterSave?afterSave():hide();
  if(to==='doubao'){
   draw('bind','豆包工作',`<form><p>仅续聊普通对话，不验证扎布身份。请手动打开对话并展开侧栏。</p>
    ${field('thread','完整标题',current||name+' · 我的书房','',48)}
    ${footer(current?button('clear','解除绑定'):'<span></span>','<button type="submit" class="z-solid">保存标题</button>')}</form>`,
    a=>{const t=q('#z-thread').value.trim();if(!t&&a!=='clear')throw Error('请填入对话标题。');saveThread(to,a==='clear'?'':t);return finish()},back);
   return
  }
  const old=setting(threadKey('workbuddy'),'');
  const suggested=draftTitle||current||(ZabuCore.validTitle(old)?old:'扎布 · 我的书房');
  const link=v.link;
  const optionsBlock=`<details class="z-about"><summary>更多连接方式</summary>
    <p>切换书房、换对话或想带上更新的记忆，可用同一张人物卡重新接入。旧对话不会被删除。</p>
    <div class="z-list">${current?button('join','重新接入 · 更新人物卡','star'):''}
    ${button('doubao','豆包工作 · 普通对话','next')}
    ${current?button('clear','解除本馆绑定'):''}</div></details>`;
  draw('bind',current?current:'认识'+name,`<p class="z-hearth">${current?'WorkBuddy　·　藏书人':'一间书房，一位藏书人。'}</p>
   <p>${current?'本馆已保存接入回执。每次发送时再核对侧栏、标题和输入栏里的专家标记。':'到 WorkBuddy 的「我的专家」召唤「藏书人｜扎布」，再用启动词和他打个招呼。'}</p>
   ${!current&&old?'<small>已保留上次的标题，确认是专家对话后才会启用。</small>':''}
   ${footer(!current?button('expert','还没有专家？'):desktop?button('test','检查连接'):'<span>浏览器仅可复制</span>',current?button('done','知道了','','z-solid'):button('join','生成启动词','','z-solid'))}
   ${optionsBlock}`,async a=>{
    if(a==='expert')return newExpert(again);
    if(a==='done')return finish();
    if(a==='doubao')return bind(again,'doubao','',afterSave);
    if(a==='clear'){
     if(!confirm('只解除这间书房的绑定？不会删除 WorkBuddy 的对话、人物卡或日记。'))return;
     const result=await call('unlink',{id:link.id});setLink(result);
     saveThread('workbuddy','');toast('本馆已解除绑定');return finish()
    }
    if(a==='test'){await proof(current);message('已找到专属对话和「藏书人」标记，未发送消息。');return}
    if(a==='join')return light(suggested,again,finish,false)
   },back,'','书房管家　 /　专属对话');
 }
 async function light(title,back,finish,include){
  const ok=guard(),ticket=await call('light',{include});if(!ok())return;
  const intro=ZabuCore.intro(ticket);
  draw('light','点亮书房',`<p>在 WorkBuddy 召唤「藏书人｜扎布」。用启动词替换示例，发送一次。把对话改成下方标题并置顶。</p>
   <details class="z-about"><summary>查看启动词 · 只带这一张人物卡</summary>
    <textarea id="z-order" aria-label="启动词" rows="6" readonly>${esc(intro)}</textarea></details>
   ${privateMode()?'':'<label class="z-tick"><input type="checkbox" id="z-carry" '+(include?'checked':'')+'>附上我的称呼、确认的记忆笺和授权批注</label>'}
   <small>${include?'已选择私人资料，发送前请展开检查。':'不带阅读记录、个人称呼、记忆或文件路径。'} 启动词 2 小时内有效，新生成的会替换旧的。</small>
   ${footer('<span>第一步 · 只在专家对话使用</span>',button('copy','复制启动词','','z-solid'))}
   <form>${field('thread','专属对话完整标题',title,'',48)}
    ${field('reply','专家回执','','粘贴回复的最后一行',80)}
    ${footer('<span>不会自动发送原问题</span>','<button type="submit" class="z-solid">'+(desktop?'核对并连接':'确认回执')+'</button>')}</form>`,
    async a=>{
     if(a==='copy')return copy(q('#z-order'));
     if(a!=='submit')return;
     const t=q('#z-thread').value.trim(),answer=q('#z-reply').value.trim();
     if(!ZabuCore.validTitle(t))throw Error('请核对完整标题。');
     if(!answer||!answer.endsWith('-'+ticket.code))throw Error('请粘贴专家本次回复的最后一行，而不是启动词里的数字。');
     if(desktop)await proof(t);
     const result=await call('connect',{id:ticket.id,title:t,answer});
     setLink(result);save('zabuLater',true);toast('已接上「'+t+'」');return finish()
    },back,'','书房管家　 /　首次接入与恢复');
  const box=q('#z-carry');
  if(box)box.onchange=()=>{
   const t=q('#z-thread').value.trim()||title;
   if(!confirm('将重新生成启动词，先前的回执会失效。继续吗？')){box.checked=!box.checked;return}
   box.disabled=true;
   light(t,back,finish,box.checked).catch(err=>{box.disabled=false;box.checked=!box.checked;message(err.message,true)})
  };
 }
 async function memory(back=more,editing=null){
  const ok=guard();await open();const v=await call('memory');if(!ok())return;
  const row=(m,i)=>`<div class="z-note"><p>${esc(m.text)}</p><small>${m.shelved?'已收起':m.until?'阶段偏好 · 至 '+esc(m.until):'长期'}${m.diary&&!m.shelved?' · 日记可用':''}
    ${button((m.shelved?'restore:':'edit:')+i,m.shelved?'恢复':'修改')}　${button('forget:'+i,'忘掉')}</small></div>`;
  draw('memory','记忆笺',`
   <p>只有你确认的事才写在这里。日记里的猜想不算。</p>
   <form><textarea rows="2" id="z-fact" aria-label="请记住" maxlength="400" placeholder="比如：看书时，我喜欢先读一个例子。" required>${esc(editing?.text||'')}</textarea>
    <div class="z-inline-note"><label class="z-tick"><input type="checkbox" id="z-temp" ${editing?.until?'checked':''}>只记 15 天</label><label class="z-tick"><input type="checkbox" id="z-include" ${editing?.diary?'checked':''}>日记也可用</label><button class="z-solid" type="submit">${editing?.id?'更新':'记住'}</button></div></form>
   <small>日常提问不会自动附上这些笺。可在「专属对话」重新接入时勾选。发送成功才计次，不保存对话原文。${v.period===7?'最近聊得多，每 7 天整理一次。':'每 15 天整理一次，频繁使用时缩短到 7 天。'}只收起重复或过期的笺。</small>
   <div class="z-notes">${v.items.map(row).join('')}</div>`,
   async a=>{
    if(a==='submit'){
     await call('keep',{id:editing?.id,text:q('#z-fact').value,temporary:q('#z-temp').checked,diary:q('#z-include').checked});return memory(back)
    }
    const [op,i]=a.split(':'),m=v.items[+i];if(!m)return;
    if(op==='edit')return memory(back,m);
    if(op==='forget'&&!confirm('从本地记忆笺移除？不会撤回已发给外部客户端的内容。'))return;
    await call(op,{id:m.id});return memory(back)
   },back,editing?'#z-fact':'','书房管家　 /　只记下你愿意留下的');
 }
 return {journal,schedule,memory,bind,thread,checkLink,route,spark,refresh,signalButton,pref,
  recordTurn:request=>open().then(()=>call('turn',{request})).catch(()=>{})};
};
