"""Fictional notebooks only. No client, schedule, HTTP, or user library required."""
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from zabu_journal import Journal, HERE
import zabu_character as cast


class JournalTests(unittest.TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name).resolve()
        self.now=datetime(2026, 12, 16, 22)
        self.j=Journal.for_library(self.root/'个人数据',self.root/'馆一')
        self.j.now=lambda:self.now

    def local(self, op, **args):
        return self.j.handle(dict(op=op,**args))

    def agent(self, op, revision='', **args):
        return self.j.handle(dict(op=op,revision=revision,**args),external=True)

    def plan(self, mode='auto', **args):
        return self.local('plan',mode=mode,**args)['schedule']['revision']

    def publish(self, rev, text='风把火柴盒吹到炉子下面了。', **kw):
        return self.agent('publish',rev,date=self.now.date().isoformat(),title='一阵风',text=text,**kw)

    def test_no_creation_on_poll_no_unrequested_reads_or_writes(self):
        self.assertEqual(self.local('status')['count'],0)
        self.assertFalse(self.j.root.exists())
        with self.assertRaises(ValueError): self.agent('context')
        with self.assertRaises(ValueError): self.agent('import')
        with self.assertRaises(ValueError): self.local('publish')
        self.assertFalse(self.j.state.exists())
        data=self.local('open',label='炉火',reader='阿好')
        self.assertEqual(data['schedule'],dict(status='off',days=2,at='22:00',revision=''))
        self.assertEqual(data['period'],15)
        p=self.agent('context')['character']
        self.assertEqual(p['称呼'],'炉火')
        self.assertEqual(p['读者称呼'],'阿好')
        self.assertEqual(self.local('open')['preview'],data['preview'])
        self.assertEqual(Journal(self.j.root).handle({'op':'context'},external=True)['character'],p)
        self.local('prefs',style='deep',label='小火')
        self.assertEqual(self.agent('context')['character']['小习惯'],p['小习惯'])
        self.local('prefs',shuffle=True)
        self.assertNotEqual(self.agent('context')['character']['小习惯'],p['小习惯'])
        self.assertFalse(Journal.for_library(self.root/'个人数据',self.root/'馆二').state.exists())
        self.assertFalse((self.root/'馆一').exists())

    def test_cards_independent_single_and_stable(self):
        self.assertEqual(len({p[0] for p in cast.PORTRAITS}),8)
        for portrait in cast.PORTRAITS:
            with self.subTest(card=portrait[0]),patch.object(cast,'choice',side_effect=[portrait,'一粒米']):
                soul=cast.draw()
                cast.validate(soul)
                self.assertEqual(len(set(soul['path'])),4)
                self.assertEqual(soul['card']['往事'],portrait[2])
                self.assertNotIn(portrait[1],json.dumps(soul['card'],ensure_ascii=False))
        self.local('open')
        card=self.agent('context')['character']
        with patch.object(cast,'draw',side_effect=AssertionError('must not redraw')):
            self.local('prefs',label='小灯',shuffle=True)
            again=self.local('light')['character']
            self.assertEqual(card['口吻'],again['口吻'])
            self.assertNotEqual(card['小习惯'],again['小习惯'])
            self.assertEqual(card['往事'],again['往事'])
            self.assertEqual(again['称呼'],'小灯')
            self.assertEqual(sum(p[2]==again['往事'] for p in cast.PORTRAITS),1)
            self.assertNotIn('path',again)

    def test_old_seed_retained_and_corrupt_card_not_replaced(self):
        self.local('open',reader='读者')
        s=json.loads(self.j.state.read_bytes())
        del s['soul']
        s['seed']=11
        self.j.state.write_text(json.dumps(s),'utf8')
        self.assertIsNone(self.local('status')['link'])
        self.assertNotIn('soul',json.loads(self.j.state.read_bytes()))
        self.local('open')
        s=json.loads(self.j.state.read_bytes())
        self.assertEqual((s['seed'],s['reader']),(11,'读者'))
        s['soul']['cursor']=999
        original=json.dumps(s)
        self.j.state.write_text(original,'utf8')
        with self.assertRaises(ValueError): self.local('light')
        self.assertEqual(self.j.state.read_text('utf8'),original)

    def test_challenge_expiry_replay_and_revoke(self):
        self.assertFalse(self.local('checkLink',id='',title='旧标题')['valid'])
        self.assertFalse(self.j.root.exists())
        self.local('open',reader='不外发姓名')
        self.local('keep',text='某条私人偏好')
        title='扎布 · 我的书房'
        with patch('zabu_journal.secrets.randbelow',return_value=79):
            ticket=self.local('light')
        self.assertEqual(ticket['code'],'000079')
        for k in ['不外发姓名','某条私人偏好','松烟',str(self.root),'confirmed','margins','script','path']:
            self.assertNotIn(k,json.dumps(ticket,ensure_ascii=False))
        def link(t,reply=None,name=title):
            return self.local('connect',title=name,id=t['id'],answer=reply or '松烟-'+t['code'])['link']
        for bad in ['000079','松烟-79','另一个-000079']:
            with self.assertRaises(ValueError):link(ticket,bad)
        for bad in [' ','–','---','错误/标题',' 书房','前\n后']:
            with self.assertRaises(ValueError):link(ticket,name=bad)
        with self.assertRaises(ValueError):self.agent('light')
        with self.assertRaises(ValueError):self.agent('connect')
        new=self.local('light',include=True)
        self.assertEqual(new['confirmed'],['某条私人偏好'])
        self.assertEqual(new['character']['读者称呼'],'不外发姓名')
        with self.assertRaises(ValueError):link(ticket)
        self.now+=timedelta(hours=2)
        with self.assertRaises(ValueError):link(new)
        valid=self.local('light')
        saved=link(valid)
        with self.assertRaises(ValueError):link(valid)
        self.assertEqual(saved,self.local('status')['link'])
        self.assertTrue(self.local('checkLink',id=saved['id'],title=title)['valid'])
        self.assertFalse(self.local('checkLink',id=saved['id'],title='其他标题')['valid'])
        with self.assertRaises(ValueError):self.local('unlink',id='stale')
        replacement=self.local('light')
        self.assertEqual(self.local('open')['link'],saved)
        self.local('unlink',id=saved['id'])
        with self.assertRaises(ValueError):link(replacement)
        self.assertFalse(self.local('checkLink',id=saved['id'],title=title)['valid'])
        self.assertEqual(self.local('light')['character'],ticket['character'])

    def test_stale_and_copied_links(self):
        self.local('open')
        m=self.local('keep',text='临时')['items'][0]
        t=self.local('light',include=True)
        self.local('forget',id=m['id'])
        with self.assertRaises(ValueError):
            self.local('connect',id=t['id'],title='二号',answer='松烟-'+t['code'])
        t=self.local('light')
        link=self.local('connect',id=t['id'],title='二号',answer='松烟-'+t['code'])['link']
        other=Journal.for_library(self.root/'个人数据',self.root/'馆二')
        other.root.mkdir()
        other.state.write_bytes(self.j.state.read_bytes())
        self.assertIsNone(other.handle(dict(op='status'))['link'])
        self.assertFalse(other.handle(dict(op='checkLink',**link))['valid'])
        s=json.loads(self.j.state.read_bytes())
        del s['soul']
        self.j.state.write_text(json.dumps(s),'utf8')
        with self.assertRaises(ValueError):self.local('checkLink',**link)

    def test_only_written_approved_story_advances_once(self):
        self.local('open',reader='不外发的称呼')
        rev=self.plan()
        self.agent('confirm',rev)
        def peek():return self.agent('dream',rev)
        original=peek()
        self.assertTrue(original['ownDay'])
        self.assertNotIn('读者称呼',original['character'])
        next_beat=original['nextBeat']
        self.assertTrue(next_beat)
        self.assertNotIn(next_beat,str(self.local('light')))
        with self.assertRaises(ValueError):self.publish(rev,beat=next_beat)
        with self.assertRaises(ValueError):self.publish(rev,'乱序',beat='乱序')
        self.assertEqual(peek()['nextBeat'],next_beat)
        self.publish(rev,'今晚只想晾被子。')
        self.now+=timedelta(days=2)
        history=[]
        for i in range(4):
            v=peek()
            self.assertEqual(v['character']['已发生的炉边小事'],history[-3:])
            if i==0:self.assertEqual(v['nextBeat'],next_beat)
            history.append(v['nextBeat'])
            self.publish(rev,history[-1]+'。',beat=history[-1])
            with self.assertRaises(ValueError):self.publish(rev,'又一次'+history[-1],beat=history[-1])
            self.now+=timedelta(days=2)
        self.assertEqual(peek()['nextBeat'],'')
        self.assertEqual(peek()['character']['已发生的炉边小事'],history[-3:])
        self.publish(rev,'开一扇窗。')

    def test_proposal_does_not_enable_or_break_earlier_plan(self):
        key=self.plan()
        with self.assertRaises(ValueError): self.agent('dream',key)
        self.assertEqual(self.agent('confirm',key)['status'],'active')
        self.assertTrue(self.agent('dream',key)['ownDay'])
        nextkey=self.plan(days=5,at='19:00')
        self.assertEqual(self.local('open')['current']['days'],2)
        self.assertTrue(self.agent('dream',key)['due'])
        with self.assertRaises(ValueError): self.agent('dream',nextkey)
        self.local('discard',revision=nextkey)
        with self.assertRaises(ValueError): self.agent('confirm',nextkey)
        self.assertTrue(self.agent('dream',key)['due'])
        new=self.plan(days=3)
        self.local('verify',revision=new)
        with self.assertRaises(ValueError): self.publish(key)
        self.publish(new)
        self.now+=timedelta(days=2)
        self.assertEqual(self.agent('dream',new),{'due':False})
        self.now+=timedelta(days=1)
        self.assertTrue(self.agent('dream',new)['due'])
        stop=self.plan('pause')
        with self.assertRaises(ValueError): self.publish(new,'新的一天。')
        self.assertEqual(self.agent('confirm',stop)['status'],'off')
        with self.assertRaises(ValueError): self.publish(stop,'新的一天。')
        self.assertEqual(self.local('list')['count'],1)

    def test_two_day_rhythm_and_no_duplicate_days(self):
        key=self.plan()
        self.agent('confirm',key)
        self.publish(key)
        self.assertEqual(self.local('status')['unread'],'2026-12-16')
        self.assertEqual(self.local('page',id='2026-12-16')['title'],'一阵风')
        self.assertIsNone(self.local('status')['unread'])
        with self.assertRaises(ValueError): self.publish(key)
        self.now+=timedelta(days=1)
        self.assertFalse(self.agent('dream',key)['due'])
        self.now+=timedelta(days=1)
        self.assertTrue(self.agent('dream',key)['ownDay'])
        with self.assertRaises(ValueError): self.publish(key)
        self.publish(key,'火柴盒找到了，扫帚又不见了。')
        self.assertEqual(self.local('page',id='2026-12-18')['older'],'2026-12-16')

    def test_once_expires_rejects_report_and_malformed_input(self):
        rev=self.local('plan',mode='once')['once']['revision']
        self.now+=timedelta(days=1)
        with self.assertRaises(ValueError): self.publish(rev)
        rev=self.local('plan',mode='once')['once']['revision']
        for body in ['## 话题速览：\n- 一段话','**关键信息与偏好**：','x'*5001,('一样的故事'*6+'\n')*2]:
            with self.assertRaises(ValueError): self.publish(rev,body)
        with self.assertRaises(ValueError): self.publish(rev,used=['未经同意'])
        self.publish(rev)
        self.assertEqual(self.local('status')['schedule']['status'],'off')
        with self.assertRaises(ValueError): self.agent('dream',rev)
        with self.assertRaises(ValueError): self.local('plan',mode='once')
        for n in [True,0,-9,366,1.1]:
            with self.assertRaises(ValueError): self.plan(days=n)
        with self.assertRaises(ValueError): self.plan(at='23:60')
        with self.assertRaises(ValueError): self.local('page',id='../书房.json')

    def test_private_margins_not_given_to_client_and_authorized_items_consumed(self):
        self.local('keep',text='只谈诗。')
        self.local('keep',text='喜欢折纸。',diary=True)
        day=self.local('import',title='手稿',text='一朵白云。')['id']
        self.local('annotate',id=day,text='不要发给扎布。')
        with self.assertRaises(ValueError): self.local('annotate',id=day,quote='黑',text='伪引文')
        page=self.local('annotate',id=day,quote='白云',text='像一只羊。',share=True)
        context=self.agent('context')
        self.assertEqual(context['margins'],[dict(quote='白云',note='像一只羊。')])
        self.assertEqual(len(context['confirmed']),2)
        rev=self.plan()
        self.agent('confirm',rev)
        self.now+=timedelta(days=2)
        inputs=self.agent('dream',rev)
        self.assertFalse(inputs['ownDay'])
        self.assertEqual({e['note'] for e in inputs['approved']},{'喜欢折纸。','像一只羊。'})
        self.local('removeNote',id=day,note=page['notes'][1]['id'])
        with self.assertRaises(ValueError): self.publish(rev,used=[e['id'] for e in inputs['approved']])
        self.publish(rev,used=[e['id'] for e in self.agent('dream',rev)['approved']])
        self.now+=timedelta(days=2)
        self.assertTrue(self.agent('dream',rev)['ownDay'])
        self.assertEqual(self.local('page',id=day)['notes'][0]['text'],'不要发给扎布。')

    def test_tidy_only_on_new_turn_honors_expiry_and_can_restore(self):
        self.local('keep',text='喝茶。',temporary=True)
        self.local('keep',text='不吃辣。')
        self.local('keep',text='不吃辣')
        self.now+=timedelta(days=16)
        self.assertEqual(self.agent('context')['confirmed'],['不吃辣。','不吃辣'])
        self.assertFalse(any(i['shelved'] for i in self.local('memory')['items']))
        result=self.local('turn',request='a'*32)
        self.assertEqual(result['period'],15)
        self.assertEqual(self.agent('context')['confirmed'],['不吃辣'])
        items=self.local('memory')['items']
        self.assertEqual(len(items),3)
        self.local('restore',id=items[-1]['id'])
        self.assertIn('喝茶。',self.agent('context')['confirmed'])
        self.local('forget',id=items[-1]['id'])
        self.assertNotIn('喝茶。',self.agent('context')['confirmed'])
        for _ in range(15): self.local('turn',request='a'*32)
        self.assertEqual(self.local('open')['period'],15)
        for n in range(11): self.local('turn',request=f'{n:032x}')
        self.assertEqual(self.local('open')['period'],7)

    def test_seven_day_high_use_trigger(self):
        self.local('keep',text='一朵花')
        self.local('keep',text='一朵花。')
        for n in range(1,8):
            self.now+=timedelta(days=1)
            self.local('turn',request=f'{n:032x}')
        self.assertEqual(self.local('open')['period'],7)
        self.assertEqual(self.agent('context')['confirmed'],['一朵花。'])
        self.now+=timedelta(days=9)
        self.assertEqual(self.local('open')['period'],15)

    def test_expired_duplicate_does_not_retire_a_permanent_note(self):
        self.local('keep',text='喜欢石榴。')
        self.local('keep',text='喜欢石榴',temporary=True)
        self.now+=timedelta(days=15)
        self.local('turn',request='b'*32)
        self.assertEqual(self.agent('context')['confirmed'],['喜欢石榴。'])

    def test_compact_context_brings_edited_preferences_back(self):
        first=self.local('keep',text='旧偏好')['items'][0]['id']
        for n in range(11):
            self.local('keep',text=f'笺 {n}')
        self.assertNotIn('旧偏好',self.agent('context')['confirmed'])
        self.local('keep',id=first,text='新的偏好')
        self.assertEqual(len(self.agent('context')['confirmed']),8)
        self.assertEqual(self.agent('context')['confirmed'][-1],'新的偏好')

    def test_corrupt_state_not_overwritten(self):
        self.local('open')
        self.j.state.write_text('{"bad":1}','utf8')
        with self.assertRaises(ValueError): self.local('open')
        self.assertEqual(self.j.state.read_text('utf8'),'{"bad":1}')

    def test_concurrent_save_no_overwrite(self):
        self.local('open')
        def send(v):
            try: return self.local('import',title='稿件',text=str(v))['saved']
            except ValueError: return False
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(send,range(8))),1)
        self.assertEqual(self.local('list')['count'],1)

    def test_actual_cli_utf8_using_isolated_room(self):
        self.j.now=datetime.now
        v=self.local('plan',mode='once')
        k=v['once']['revision']
        def run(op, data=None):
            args=[v['runner'] if Path(v['runner']).is_file() else sys.executable,'-B','-X','utf8',
                  str(HERE/'zabu_journal.py'),'--room',v['room'],op,k]
            r=subprocess.run(args,input=json.dumps(data,ensure_ascii=False).encode(),capture_output=True,timeout=10)
            self.assertEqual(r.returncode,0,r.stderr.decode())
            return json.loads(r.stdout)
        self.assertIn('小习惯',run('context')['character'])
        date=run('dream')['date']
        result=run('publish',dict(date=date,title='折船',text='折了一只小纸船。',used=[]))
        self.assertTrue(result['saved'])
        self.assertEqual(self.local('page',id=date)['text'],'折了一只小纸船。')


if __name__=='__main__':
    unittest.main()
