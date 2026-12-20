const test=require('node:test'),assert=require('node:assert/strict');
const z=require('../zabu-core.js');
test('local routing never interprets arbitrary material as a write',()=>{
 assert.deepEqual(z.intent('带我去书房'),{go:'study'});
 assert.deepEqual(z.intent('打开素材馆'),{go:'media'});
 assert.deepEqual(z.intent('帮我找设计灵感'),{action:'search',query:'设计灵感'});
 assert.equal(z.intent('整理资料').action,'files');
 assert.equal(z.intent('把我的文档全部移到桌面').action,'ask');
 assert.equal(z.intent('改名').action,'settings');
 assert.equal(z.intent('怎么收藏金句？').action,'help');
});
test('small explicit context, without local identity or destination path',()=>{
 assert.deepEqual(z.profile(),z.defaults);
 const p=z.profile({name:'小灯',user:'测试用户',style:'warm',rel:'虚拟私密路径',to:'copy'});
 const text=z.task(p,'例子？','一朵花。');
 assert.equal(text,'【我的问题】\n例子？\n\n【阅读材料】\n一朵花。');
 assert.ok(!text.includes(p.user)&&!text.includes(p.rel));
 assert.ok(z.valid(text));
 assert.equal(z.task(null,' 嗯？ '),'【我的问题】\n嗯？');
 for(const q of ['',z.task(p,'','只有材料'),z.task(p,'1'.repeat(18000)),z.task(p,'\x01')])assert.equal(z.valid(q),false);
 assert.ok(!z.task(p,'例子？','').includes('一朵花。'));
 assert.equal(z.profile({name:'<>"',to:'url',style:'__proto__'}).name,'扎布');
});
test('public draft removes common identifying strings',()=>{
 const privateValues=['Z:\\example\\真实姓名\\文稿.md','me@example.test','13812340000','https://example.invalid/private','ITEM_123','《我的书》','token: hidden','密码：模拟内容','书名.epub','\\\\server\\share\\path'];
 for(const secret of privateValues)assert.ok(!z.scrub('测试，'+secret+'，无法打开').includes(secret),secret);
 assert.equal(z.scrub('按下翻页后卡住了。'),'按下翻页后卡住了。');
});

test('seasons, local intent, and strict per-client titles',()=>{
 assert.deepEqual(Array.from({length:12},(_,month)=>z.season('auto',month)),
  ['winter','winter','spring','spring','spring','summer','summer','summer','autumn','autumn','autumn','winter']);
 assert.equal(z.season('summer',1),'summer');
 assert.equal(z.profile({season:'x'}).season,'auto');
 assert.equal(z.intent('翻翻扎布的日记本').action,'journal');
 assert.deepEqual(z.intent('请记住：我喜欢安静'),{action:'remember',text:'我喜欢安静'});
 assert.ok(z.validTitle('扎布 · 我的书房'));
 for(const value of ['','---','前缀 ','\n混淆','A','ABC/12','a'.repeat(49)])assert.ok(!z.validTitle(value));
});
test('a spark needs live favorites from more than one library',()=>{
 const recs=new Map(['A','B','C','D','E'].map(id=>[id,{id,lib:id==='A'?'诗':'词',labels:['春天','春天'],archived:id==='E'}]));
 const likes={A:[],B:[],C:[],D:[],E:[]};
 const hit=z.connection(likes,recs);
 assert.deepEqual(hit.ids,['D','C','A']);
 assert.equal(z.connection(likes,recs,[hit.id]),null);
 assert.equal(z.connection({B:[],C:[],D:[]},recs),null);
 recs.get('A').temp=true;
 assert.equal(z.connection(likes,recs),null);
});

test('one-off introduction, exact client binding and fallbacks are separate from reading',()=>{
 const who='小灯',command='不应外发的路径';
 const ticket={character:{称呼:who,往事:'灯下折过纸船'},code:'000017',runner:command,room:'隐私',id:'本机凭据'};
 const first=z.intro(ticket);
 assert.ok(first.startsWith('【书房接入·4.3】\n炉号：000017'));
 assert.ok(first.includes('纸船')&&first.includes(who));
 for(const needle of [command,'松烟','隐私','本机凭据','【阅读材料】','确认的记忆','授权批注'])assert.ok(!first.includes(needle));
 assert.throws(()=>z.intro({...ticket,code:'000017X'}));
 assert.throws(()=>z.intro({code:'000017'}));
 assert.match(z.intro({...ticket,confirmed:['偏好'],margins:[]}),/偏好/);
 const ordinary=z.task({name:who,rel:command},'再讲讲','晴天。');
 assert.equal(ordinary,'【我的问题】\n再讲讲\n\n【阅读材料】\n晴天。');
});
test('specific receipts distinguish stopping before submission from an uncertain result',()=>{
 const result=s=>z.receipt(s,'workbuddy');
 assert.match(result('unbound'),/标题/);
 assert.match(result('matched'),/未发送/);
 assert.match(result('expert'),/未发送.*藏书人/);
 assert.equal(z.retryable('expert'),true);
 assert.match(result('occupied'),/未发送.*草稿/);
 assert.match(result('draft'),/还没发送/);
 assert.match(result('missing'),/桌面版/);
 assert.match(result('idle'),/登录/);
 assert.match(result('submitted'),/已交给 WorkBuddy/);
 for(const state of ['unknown','other'])assert.match(result(state),/避免重复/);
 assert.match(z.receipt('submitted','doubao'),/豆包工作/);
 assert.match(z.receipt('submitted','workbuddy',true),/核对结果/);
});
