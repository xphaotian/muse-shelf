import {$,el,message,run} from './study.js';

const cite=q=>[q.source,q.anchor.heading].filter(Boolean).join(' · ');
const material=q=>[cite(q),q.anchor.exact||q.text,q.context?'我的想法：'+q.context:''].filter(Boolean).join('\n');
const day=q=>q.anchor.stamp?new Date(q.anchor.stamp).toLocaleString('zh-CN'):q.date;
const prompt={
 explain:'这段话怎么理解？能举个例子吗？',
 chapter:'这个判断在什么条件下成立，有没有反例？',
 distill:'帮我把这些摘录蒸馏成自己的行动指南。',
 extract:'请对这些摘录做一次专题萃取，比较它们的共识、分歧和边界。',
 draw:'这段内容适合怎么画？给我一份图解草案。'
};

function exportBook(title,items){
 const safe=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const sections=items.map(q=>'<section><small>'+safe(q.anchor.heading)+'　·　'+safe(q.date)+'</small><blockquote>'+safe(q.text)+'</blockquote>'+(q.context?'<p>'+safe(q.context)+'</p>':'')+'</section>');
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+safe(title)+' · 重读本</title><style>body{background:#f7f3e9;color:#2c3430;max-width:36em;margin:8vh auto;padding:0 6%;font:19px/1.93 "Source Han Serif SC",serif}header{margin-bottom:3em}h1{font-size:1.9em;font-weight:400}small{color:#865f2a;font:14px sans-serif}section{border-top:1px solid #86633338;padding:1.5em 0;break-inside:avoid;overflow-wrap:anywhere}blockquote{margin:.45em 0;white-space:pre-wrap}p{border-left:2px solid #bb954e;padding-left:1em;color:#56625c;font:.89em/1.8 sans-serif}@media print{body{background:white}}</style><header><small>私 人 重 读 本　/　'+items.length+' 条摘录</small><h1>'+safe(title)+'</h1></header>'+sections.join('')+'</html>';
 const a=el('a');a.download=title.replace(/[\\/:*?"<>|]/g,'_').slice(0,72)+' · 重读本.html';
 a.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
function handoff(ui,body,draft){
 const choices=el('select'),pick=el('select'),source=el('div'),dest=el('select'),preview=el('textarea');
 const status=el('p'),bar=el('div'),topic=el('input'),details=el('details');
 choices.ariaLabel='任务';pick.ariaLabel='材料范围';dest.ariaLabel='发送到';
 const all=ui.host.getQuotes().filter(q=>q.anchor?.mode==='book');
 const groups=new Map();
 for(const q of all){
  const key=q.anchor.article;
  if(!groups.has(key))groups.set(key,{title:q.anchor.bookTitle,quotes:[]});
  groups.get(key).quotes.push(q);
 }
 const own=ui.quotes();
 if(draft)pick.add(new Option('当前选段','selection'));
 if(own.length)pick.add(new Option('本书摘录 · '+own.length,'notes'));
 if(ui.actions.chapter)pick.add(new Option(ui.type==='pdf'?'当前页文字':'当前章 / 所在段落','chapter'));
 if(groups.size>1)pick.add(new Option('多本书的摘录','multi'));
 if(!pick.length){body.append(el('p','当前页面没有可用文字。请先选中正文或收录摘录。'));return}
 for(const [id,label] of Object.entries({explain:'解释概念',chapter:'深入分析',distill:'蒸馏摘录',draw:'画画吧 · 图解',extract:'专题萃取'})){
  if(id!=='extract'||groups.size>1)choices.add(new Option(label,id));
 }
 const steward=ui.host.steward;
 dest.add(new Option('WorkBuddy','workbuddy'));dest.add(new Option(steward?'豆包工作 · 普通':'豆包工作','doubao'));
 if(steward)dest.add(new Option('只复制','copy'));
 if(steward?.to)dest.value=steward.to;
 else if(!ui.privateMode&&ui.read('handoff','workbuddy')==='doubao')dest.value='doubao';
 const question=el('input');
 question.value=ui.question||'';ui.question='';question.placeholder='写下自己的问题，可替换默认提问';question.maxLength=500;question.ariaLabel='我的问题';question.hidden=!steward;
 topic.placeholder='想围绕什么问题萃取？';topic.maxLength=260;
 const boxes=[];
 details.append(el('summary','选择来源书籍'));
 for(const [key,g] of groups){
  const row=el('label'),box=el('input');box.type='checkbox';box.checked=key==='BK_'+ui.key;
  row.append(box,document.createTextNode(g.title+' · '+g.quotes.length));details.append(row);boxes.push({box,g});
 }
 preview.rows=11;preview.ariaLabel='发送预览';preview.spellcheck=false;
 const hint=el('small',ui.host.sendTask?'只发预览文字，会替换剪贴板。发送时请勿切换窗口。':'只生成下方文字，可编辑后复制到 AI 客户端。不会自动发送。');
 const result=el('p'),copy=el('button','复制',()=>ui.copy(preview.value));
 result.setAttribute('role','status');
 let ticket=0,busy=false,attempted=false,expectedThread='',reconnect=false;
 const send=el('button','发送到 WorkBuddy',async e=>{
  if(!e.isTrusted||busy||attempted||send.disabled)return;
  if(steward&&dest.value==='workbuddy'&&(!expectedThread||reconnect)){
   busy=true;validate();
   try{
    await steward.connect(()=>{reconnect=false;result.textContent='';validate()});
   }catch(err){result.textContent=err.message||'专属对话暂不可用。'}
   finally{busy=false;validate()}
   return;
  }
  if(!ui.host.sendTask||dest.value==='copy')return;
  const name=dest.selectedOptions[0].text;
  busy=true;send.disabled=true;copy.disabled=true;
  for(const c of body.querySelectorAll('input,select,textarea'))c.disabled=true;
  result.textContent='正在交接给 '+name+' · 请勿操作鼠标键盘…';
  const state=await ui.host.sendTask(dest.value,preview.value.trim(),expectedThread,!!steward).catch(()=>'unknown');
  if(!ui.privateMode&&state==='submitted')ui.store('handoff',dest.value);
  result.textContent=ui.host.receipt(state,dest.value);
  attempted=!['idle','missing','busy','unbound','occupied','expert'].includes(state);
  reconnect=['unbound','expert'].includes(state);
  busy=false;copy.disabled=false;
  for(const c of body.querySelectorAll('input,select,textarea'))c.disabled=attempted&&c!==preview;
  validate();
 });
 send.className='solid';bar.className='actions';bar.append(copy,send);
 source.className='actions';source.append(pick,choices,dest);
 body.append(source,details,topic,question,preview,status,hint,result,bar);
 function validate(){
  const len=preview.value.trim().length,multi=pick.value==='multi';
  const valid=ui.host.validTask(preview.value.trim());
  const few=multi&&boxes.filter(x=>x.box.checked).length<2;
  status.textContent=few?'请至少选两本书。':!len?'当前没有可用材料。':len+' 字 · '+(len>18000?'超过一键交接上限，请减少材料或复制':!valid?'请保留首行【我的问题】和问题正文':ui.host.sendTask?'仅点击发送才会使用对方额度':'桌面版支持一键发送；本窗口可复制');
  send.textContent='发送到 '+dest.selectedOptions[0].text;
  const thread=expectedThread=steward?.thread(dest.value)||'';
  const first=steward&&dest.value==='workbuddy'&&(!thread||reconnect);
  if(ui.host.sendTask)hint.textContent=first?'接上专属对话后再提问，保留本次书摘。':(thread?'续聊「'+thread+'」':'新建普通任务')+' · 只发预览文字。会替换剪贴板，发送时请勿切换窗口。';
  if(first)send.textContent=reconnect?'重新连接':'接上专属对话';
  send.hidden=(!ui.host.sendTask&&!first)||dest.value==='copy';
  if(dest.value==='copy')status.textContent=few?'请至少选两本书。':len+' 字 · 仅复制，不会自动发送';
  hint.hidden=dest.value==='copy';
  send.disabled=busy||attempted||!len||len>18000||!valid||few;
  copy.disabled=busy||!len||few;
 }
 async function build(){
  const turn=++ticket,multi=pick.value==='multi';
  details.hidden=topic.hidden=!multi;
  if(!attempted)result.textContent='';
  preview.value='';validate();
  let content='';
  if(multi)content=boxes.filter(x=>x.box.checked).flatMap(x=>x.g.quotes).map(material).join('\n\n');
  else if(pick.value==='notes')content=own.map(material).join('\n\n');
  else if(pick.value==='selection')content=material(draft);
  else{
   const part=(await ui.actions.chapter())?.trim();
   if(part)content='《'+ui.title+'》 · '+ui.pos.label+'\n'+part.slice(0,10500)+(part.length>10500?'\n（仅前 10500 字）':'');
  }
  if(turn!==ticket)return;
  const ask=question.value.trim()||prompt[choices.value];
  preview.value=content?ui.host.taskText(ask+(multi&&topic.value?'\n主题：'+topic.value:''),content):'';
  validate();
 }
 pick.onchange=run(()=>{choices.value=({selection:'explain',notes:'distill',chapter:'chapter',multi:'extract'})[pick.value];return build()});
 choices.onchange=run(()=>{if(choices.value==='extract')pick.value='multi';return build()});
 dest.onchange=()=>{reconnect=false;if(!attempted)result.textContent='';validate()};preview.oninput=validate;
 details.onchange=topic.oninput=question.oninput=run(build);
 pick.onchange();
}
export function notebook(ui){
 const modal=$('#drawer'),body=$('#drawer-body'),side=$('#quotes');
 $('#dismiss').onclick=()=>modal.close();
 ui.dialog=(title,draw,kind='')=>{
  modal.className=kind;$('#drawer h2').textContent=title;body.replaceChildren();
  draw(body);if(!modal.open)modal.showModal();body.scrollTop=0;
 };
 ui.assist=draft=>ui.dialog(ui.host.steward?.label||'交给 AI',b=>handoff(ui,b,draft),'ai');
 ui.copy=async text=>{
  try{await navigator.clipboard.writeText(text);message('已复制');if(modal.open)modal.close()}
  catch{ui.dialog('请手动复制',b=>{const t=el('textarea');t.value=text;t.rows=8;b.append(t);requestAnimationFrame(()=>t.select())})}
 };
 ui.save=async(draft,old)=>{
  const res=await ui.host.saveBook(draft,old);
  if(!res)return false;
  if(modal.open)modal.close();
  ui.paint();
  if(res.undo&&!res.duplicate)ui.reveal();
  if(res.duplicate)message('已经收录过这句话','查看',()=>ui.host.showQuote(res.item));
  else if(res.undo)message('已摘下 · 待整理','撤销',async()=>{await res.undo();ui.paint();message('已撤销收录')});
  else message('想法已更新');
  return true;
 };
 ui.thought=draft=>ui.dialog('写下想法',b=>{
  const input=el('textarea'),error=el('p');
  input.rows=5;input.placeholder='这句话让我想到…';input.maxLength=6000;input.value=draft.context;
  const save=el('button',draft.id?'更新想法':'收为金句',async()=>{
   save.disabled=true;
   try{await ui.save({...draft,context:input.value.trim()},draft.id?draft:null)}
   catch(e){error.textContent=e.message}
   finally{save.disabled=false}
  });
  save.className='solid';
  b.append(el('blockquote',draft.text),el('small',cite(draft)),input,error,save);requestAnimationFrame(()=>input.focus());
 });
 ui.more=d=>ui.dialog('摘录',b=>{
  const a=d.anchor;
  b.append(el('blockquote',d.text),el('small',cite(d)),
    el('button','带出处复制',()=>ui.copy(d.text+'\n—— '+cite(d))),
    el('button','加入项目',()=>{modal.close();return ui.host.toProject({kind:'clip',articleId:a.article,ref:a.part+':'+a.start,source:cite(d),text:a.exact,title:a.bookTitle,mode:'book'})}),
    el('button',ui.host.steward?.label||'交给 AI',()=>ui.assist(d)));
 });
 function reread(){
  const quotes=ui.quotes();
  ui.dialog('我的重读本',b=>{
   const bar=el('div');bar.className='actions';
   bar.append(el('button','导出 HTML',()=>exportBook(ui.title,quotes)),el('button',ui.host.steward?.label||'交给 AI',()=>ui.assist()));
   b.append(el('h1',ui.title),el('small',[ui.author,quotes.length+' 条摘录'].filter(Boolean).join('　/　')),bar);
   let last=null;
   for(const q of quotes){
    const a=q.anchor;
    if(a.heading!==last)b.append(el('h3',a.heading));
    last=a.heading;
    const row=el('section'),context=el('p',[a.before,a.exact,a.after].join(''));
    context.hidden=true;
    const details=el('button','附近原文',e=>{context.hidden=!context.hidden;details.textContent=context.hidden?'附近原文':'收起'});
    row.append(el('blockquote',q.text));if(q.context)row.append(el('em',q.context));
    row.append(context,details,el('button','回原书 ↗',()=>{modal.close();ui.fold();return ui.explore(()=>ui.locate(a))}));
    b.append(row);
   }
  },'reread');
 }
 ui.showQuotes=()=>{
  const list=ui.quotes();side.replaceChildren();
  if(!list.length){side.append(el('p',ui.host.free?.fresh?'还没有建馆，书签与阅读进度照常可用。建馆后可以收录金句。':'选中书里的文字，就能收为金句，或写一句想法。'));return}
  const row=el('div');row.className='actions';
  row.append(el('button','重读 · '+list.length,reread),el('button',ui.host.steward?.label||'交给 AI',()=>ui.assist()));
  side.append(row);
  for(const q of list){
   const b=el('button',null,()=>{ui.fold();return ui.explore(()=>ui.locate(q.anchor))});
   b.className='excerpt';b.append(el('small',q.anchor.heading),document.createTextNode(q.text));b.title=day(q);
   if(q.context)b.append(el('em',q.context));
   side.append(b);
  }
 };
}
