"""Isolated tests for the Markdown / personal sidecar contract."""
import json
import os
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import quotes_store as quotes
from quotes_store import QuoteConflict, QuoteStore


SAMPLE = """# 测试摘录

> 批注：不要重写这里。

## 标签词表
| 标签 | 覆盖范围 |
|---|---|
| #蓝色 | 测试甲 |
| #橙色 | 测试乙 |

## 字段说明
| 字段 | 说明 |
|---|---|
| 编号 | 例如 JJ_999 |

## 总表
| 编号 | 日期 | 标签 | 金句 | 语境/原句 | 来源 |
|:---|---|---|---|---|---:|
| JJ_005 | 2001-01-01 | #蓝色、#橙色 | 山谷响起笛声。 | — |  |
|JJ_009|2000-04-03|#橙色|木船停在岸边。|一段话|绘本|
"""
ANCHOR = dict(article='TEST_017', mode='read', exact='潮声落在窗沿。', before='前段',
              after='后段', heading='小节', path='temporary/note.md')


class QuotesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = self.root / '摘录'
        self.personal = self.root / '本机'
        self.formal = self.folder / '金句库.md'
        self.pending = self.folder / '金句待整理.md'
        self.meta = self.personal / '金句定位.json'
        self.store = QuoteStore(self.folder, self.personal)

    def seed(self, text=SAMPLE):
        self.folder.mkdir(exist_ok=True)
        self.formal.write_bytes(text.encode('utf-8'))

    def files(self):
        return {p.relative_to(self.root): p.read_bytes()
                for p in self.root.rglob('*') if p.is_file()}

    def update(self, op='save', **kwargs):
        rev = self.store.snapshot()['revision']
        return self.store.update(dict(op=op, revision=rev, **kwargs))

    def test_reads_and_invalid_operations_never_create_files(self):
        snap = self.store.snapshot()
        self.assertEqual(snap['items'], [])
        self.assertEqual(snap['tags'], ['#认知判断', '#商业交易', '#权力结构', '#人性关系',
                                        '#成长行动', '#表达传播', '#人生心境'])
        self.assertEqual(self.store.snapshot(snap['revision']),
                         dict(unchanged=True, revision=snap['revision']))
        with self.assertRaises(QuoteConflict):
            self.store.update({'op': 'save', 'text': '无版本'})
        for bad in (dict(op='unknown'), dict(op='remove'), dict(id='JJ_111'),
                    dict(text=' “ ” '), dict(text='—'), dict(text='？。'),
                    dict(tags=['#未登记']), dict(tags='#人性关系'),
                    dict(tags=snap['tags'][:3]), dict(tags=['#成长行动'] * 2),
                    dict(anchor={'article': 'TEST'}), dict(force='true')):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.update(**{'text': '小树', **bad})
        self.assertEqual(list(self.root.iterdir()), [])

    def test_controlled_vocabulary_dates_and_byte_preservation(self):
        suffix = '\n## 备注\n\n| 样例 | 字段 |\n|--|--|\n| x | y |'
        self.seed('\ufeff' + (SAMPLE + suffix).replace('\n', '\r\n'))
        raw = self.formal.read_bytes()
        snap = self.store.snapshot()
        self.assertEqual(snap['tags'], ['#蓝色', '#橙色'])
        self.assertEqual([i['id'] for i in snap['items']], ['JJ_005', 'JJ_009'])
        self.assertEqual(snap['items'][0], dict(id='JJ_005', text='山谷响起笛声。',
                         tags=['#蓝色', '#橙色'], date='2001-01-01', context='', source='',
                         pending=False, anchor=None))
        with self.assertRaises(ValueError):
            self.update(text='无关', tags=['#成长行动'])
        saved = self.update(text='  “甲|乙\r\n丙  丁” ', tags=['#橙色', '#蓝色'],
                            context='左|右\n末', source='—', anchor=ANCHOR)
        self.assertEqual(saved['savedId'], 'JJ_010')
        row = f'| JJ_010 | {date.today().isoformat()} | #橙色、#蓝色 | 甲｜乙 丙  丁 | 左｜右 末 | — |\r\n'
        self.assertEqual(self.formal.read_bytes().replace(row.encode(), b''), raw)
        self.assertTrue(self.formal.read_bytes().endswith(suffix.replace('\n', '\r\n').encode()))
        self.assertFalse(self.pending.exists())
        self.assertNotIn(ANCHOR['path'], self.formal.read_text('utf-8'))
        item = self.update(id='JJ_009', text='夏天的影子')['items'][-1]
        self.assertEqual((item['date'], item['source']), ('2000-04-03', '绘本'))
        self.assertIn('| JJ_005 | 2001-01-01 |', self.formal.read_text('utf-8'))

    def test_quick_save_edit_promote_keep_anchor_and_never_demote(self):
        draft = self.update(text=ANCHOR['exact'], tags=[], anchor=ANCHOR, source='短文')
        self.assertFalse(self.formal.exists())
        self.assertEqual(draft['savedId'], 'P_001')
        self.assertTrue(draft['items'][0]['pending'])
        self.assertIn(ANCHOR['exact'], self.pending.read_text('utf-8'))
        self.assertNotIn(ANCHOR['path'], self.pending.read_text('utf-8'))
        edit = self.update(id='P_001', context='海岸观察')
        self.assertEqual(edit['items'][0]['anchor'], ANCHOR)
        self.assertEqual(edit['savedId'], 'P_001')
        final = self.update(id='P_001', tags=['#表达传播'])
        self.assertEqual(final['savedId'], 'JJ_001')
        self.assertEqual(len(final['items']), 1)
        self.assertEqual(final['items'][0], {**edit['items'][0], 'pending': False,
                                             'tags': ['#表达传播'], 'id': 'JJ_001'})
        self.assertNotIn('P_001', self.pending.read_text('utf-8'))
        self.assertNotIn(ANCHOR['path'], self.formal.read_text('utf-8'))
        self.assertEqual(QuoteStore(self.folder, self.personal).snapshot()['items'], final['items'])
        before = self.files()
        with self.assertRaises(ValueError):
            self.update(id='JJ_001', tags=[])
        self.assertEqual(before, self.files())
        self.assertIsNone(self.update(id='JJ_001', anchor=None)['items'][0]['anchor'])

    def test_pending_never_writes_formal_and_mixed_same_day_order(self):
        self.seed()
        before = self.formal.read_bytes()
        self.update(text='青色邮筒')
        self.assertEqual(before, self.formal.read_bytes())
        self.update(text='秋分以后', tags=['#橙色'])
        self.update(text='松鼠采果')
        items = self.update(id='P_001', source='手记')['items']
        self.assertEqual([i['id'] for i in items[:3]], ['P_002', 'JJ_010', 'P_001'])
        self.assertEqual([i['pending'] for i in items[:3]], [True, False, True])

    def test_exact_priority_containment_near_and_force(self):
        first = self.update(text='ＡＢＣ，星光入梦！', tags=['#人生心境'])
        before = self.files()
        for short in ('星光', 'ABC星光入梦的晚上', 'ABC星光入画'):
            result = self.update(text=short)
            self.assertEqual(result['similarId'], first['savedId'])
            self.assertEqual(result['revision'], first['revision'])
        self.assertEqual(self.files(), before)
        other = self.update(text='星光入梦', force=True)
        before = self.files()
        self.assertEqual(self.update(text='「A B C 星光入梦」', force=True)['duplicateId'],
                         first['savedId'])
        self.assertEqual(self.update(text='星光，入 梦')['duplicateId'], other['savedId'])
        self.assertEqual(self.update(id=other['savedId'], text='ABC星光入梦')['duplicateId'],
                         first['savedId'])
        self.assertEqual(before, self.files())

    def agent_append(self):
        self.seed()
        draft = self.update(text=ANCHOR['exact'], context='潮汐记录', source='虚构游记',
                            tags=[], anchor=ANCHOR)
        with self.formal.open('ab') as output:
            output.write('| JJ_011 | 2005-03-01 | #橙色 | 潮声 落在窗沿！ | — | — |\n'.encode())
        return draft

    def test_agent_append_while_pending_still_present_and_delete_once(self):
        draft = self.agent_append()
        before = self.files()
        with self.assertRaises(QuoteConflict):
            self.store.update(dict(op='save', id=draft['savedId'], tags=['#蓝色'],
                                   revision=draft['revision']))
        new = self.store.snapshot(draft['revision'])
        self.assertEqual([i['id'] for i in new['items']], ['JJ_011', 'JJ_005', 'JJ_009'])
        item = new['items'][0]
        self.assertEqual((item['anchor'], item['source'], item['context']),
                         (ANCHOR, '虚构游记', '潮汐记录'))
        self.assertFalse(item['pending'])
        self.assertEqual(self.update(text=ANCHOR['exact'])['duplicateId'], 'JJ_011')
        self.assertEqual(self.files(), before)
        after = self.update('remove', id='JJ_011')
        self.assertEqual([i['id'] for i in after['items']], ['JJ_005', 'JJ_009'])
        self.assertNotIn('P_001', self.pending.read_text('utf-8'))
        backup = self.trash()
        self.assertEqual(backup['item'], item)
        self.assertEqual(backup['pendingRows'][0]['id'], 'P_001')
        recovered = self.update(**backup['save'])
        self.assertEqual(recovered['savedId'], 'JJ_012')
        self.assertEqual(recovered['items'][0]['anchor'], ANCHOR)
        self.assertEqual(recovered['items'][0]['context'], '潮汐记录')
        self.assertEqual(self.update(text='热茶')['savedId'], 'P_002')

    def test_agent_already_cleared_queue_before_read(self):
        self.agent_append()
        self.pending.unlink()
        self.store = QuoteStore(self.folder, self.personal)
        item = self.store.snapshot()['items'][0]
        self.assertEqual(item['anchor'], ANCHOR)
        self.assertEqual(item['context'], '潮汐记录')
        saved = self.update(id='JJ_011', text='听海的一天')
        self.assertEqual(saved['items'][0]['anchor'], ANCHOR)
        self.assertIn('潮汐记录 | 虚构游记', self.formal.read_text('utf-8'))
        self.assertFalse(self.pending.exists())

    def test_agent_promotion_then_edit_does_not_resurrect_a_draft(self):
        self.agent_append()
        self.update(text='银白的风筝')
        after = self.update(id='JJ_011', text='夜晚听潮')
        self.assertEqual([i['id'] for i in after['items']], ['P_002', 'JJ_011', 'JJ_005', 'JJ_009'])
        self.assertEqual(after['items'][1]['anchor'], ANCHOR)
        self.assertNotIn('P_001', self.pending.read_text('utf-8'))
        self.assertEqual(self.trash()['item']['id'], 'P_001')

    def test_agent_appends_after_blank_line_and_empties_queue(self):
        self.seed()
        draft = self.update(text=ANCHOR['exact'], anchor=ANCHOR)
        self.pending.write_bytes(b'')
        self.seed(SAMPLE + '\n| JJ_032 | 2006-07-11 | #橙色 、 #蓝色 | 潮声落在窗沿 | — | — |')
        files = self.files()
        current = self.store.snapshot(draft['revision'])
        self.assertEqual(current['items'][0]['anchor'], ANCHOR)
        self.assertEqual(current['items'][0]['tags'], ['#橙色', '#蓝色'])
        self.assertEqual(self.update(text=ANCHOR['exact'])['duplicateId'], 'JJ_032')
        self.assertEqual(self.files(), files)
        self.assertEqual(self.update(text='粉笔', tags=['#橙色'])['savedId'], 'JJ_033')
        self.assertEqual(self.pending.read_bytes(), b'')
        self.assertEqual(self.update(text='放飞纸鹤')['savedId'], 'P_002')
        self.assertIn('P_002', self.pending.read_text('utf-8'))

    def test_agent_similar_sentence_cannot_absorb_a_draft(self):
        self.seed()
        self.update(text=ANCHOR['exact'], anchor=ANCHOR)
        self.seed(SAMPLE + '| JJ_010 | 2010-01-01 | #蓝色 | 潮声落在窗沿，雪花融化 | — | — |\n')
        before = self.files()
        items = self.store.snapshot()['items']
        self.assertEqual([i['id'] for i in items[:2]], ['P_001', 'JJ_010'])
        self.assertIsNone(items[1]['anchor'])
        self.assertEqual(self.update(id='P_001', tags=['#蓝色'])['similarId'], 'JJ_010')
        self.assertEqual(self.files(), before)
        result = self.update(id='P_001', tags=['#蓝色'], force=True)
        self.assertEqual(result['savedId'], 'JJ_011')
        self.assertEqual(result['items'][0]['anchor'], ANCHOR)

    def trash(self):
        records = list((self.personal / '金句回收站').glob('*.json'))
        self.assertEqual(len(records), 1)
        return json.loads(records[0].read_bytes())

    def test_delete_high_water_and_pending_recovery(self):
        self.seed(SAMPLE.rstrip().replace('JJ_009', 'JJ_999'))
        self.update('remove', id='JJ_999')
        self.store = QuoteStore(self.folder, self.personal)
        saved = self.update(text='古城', tags=['#蓝色'])
        self.assertEqual(saved['savedId'], 'JJ_1000')
        self.assertEqual(self.trash()['item']['source'], '绘本')
        self.assertEqual(self.store.snapshot()['items'], saved['items'])
        self.update(text='走进夜色', anchor=ANCHOR)
        self.update('remove', id='P_001')
        self.assertEqual(self.update(text='小小的水滴')['savedId'], 'P_002')
        self.assertEqual(len(list((self.personal / '金句回收站').glob('*.json'))), 2)

    def test_external_same_size_edits_and_vocabulary_changes(self):
        self.seed()
        snap = self.store.snapshot()
        mtime = self.formal.stat().st_mtime_ns
        self.seed(SAMPLE.replace('蓝色', '深绿'))
        os.utime(self.formal, ns=(mtime, mtime))
        fresh = self.store.snapshot(snap['revision'])
        self.assertEqual(fresh['tags'], ['#深绿', '#橙色'])
        with self.assertRaises(QuoteConflict):
            self.store.update(dict(revision=snap['revision'], op='remove', id='JJ_009'))
        self.assertEqual(self.formal.read_bytes(), SAMPLE.replace('蓝色', '深绿').encode())
        self.assertFalse(self.personal.exists())
        new = self.update(text='点亮星星', tags=['#深绿'], anchor=ANCHOR)
        self.meta.write_bytes(self.meta.read_bytes().replace(b'TEST_017', b'TEST_033'))
        self.assertEqual(self.store.snapshot(new['revision'])['items'][0]['anchor']['article'],
                         'TEST_033')
        with self.assertRaises(QuoteConflict):
            self.store.update(dict(revision=new['revision'], op='save', text='新发现'))

    def test_refuse_to_overwrite_invalid_existing_data(self):
        for bad in ('', '私人笔记', SAMPLE.replace('JJ_005', 'JJ_009'),
                    SAMPLE.replace('木船', '多余|单元格')):
            with self.subTest(bad=bad[:12]):
                self.seed(bad)
                before = self.files()
                with self.assertRaises(ValueError):
                    self.store.snapshot()
                self.assertEqual(self.files(), before)
        self.seed()
        self.update(text='夏至', tags=['#蓝色'])
        self.meta.write_bytes(b'{')
        before = self.files()
        with self.assertRaises(ValueError):
            self.store.snapshot()
        self.assertEqual(before, self.files())

    def test_two_writers_with_same_revision_only_one_succeeds(self):
        rev = self.store.snapshot()['revision']

        def attempt(text):
            try:
                store = QuoteStore(self.folder, self.personal)
                return store.update(dict(op='save', revision=rev, text=text))['savedId']
            except QuoteConflict:
                return 'stale'

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcome = list(pool.map(attempt, ['绿色小树', '橙色花朵']))
        self.assertCountEqual(outcome, ['P_001', 'stale'])
        self.assertEqual(len(self.store.snapshot()['items']), 1)

    def test_file_lock_blocks_competing_writes_and_releases(self):
        self.seed()
        with quotes._writer(self.personal), self.assertRaises(QuoteConflict):
            self.update(text='冬日明信片', tags=['#蓝色'])
        self.assertEqual(self.formal.read_bytes(), SAMPLE.encode('utf-8'))
        self.assertEqual(self.update(text='冬日明信片', tags=['#蓝色'])['savedId'], 'JJ_010')

    def test_guard_detects_agent_writing_during_promotion(self):
        self.seed()
        self.update(text=ANCHOR['exact'], anchor=ANCHOR)
        meta, draft = self.meta.read_bytes(), self.pending.read_bytes()
        external = SAMPLE + '| JJ_010 | 2010-01-01 | #蓝色 | 新访客 | — | — |\n'
        original = quotes._atomic

        def interrupt(path, content, guard):
            if path == self.formal:
                self.seed(external)
            original(path, content, guard)

        with patch.object(quotes, '_atomic', interrupt), self.assertRaises(QuoteConflict):
            self.update(id='P_001', tags=['#蓝色'])
        self.assertEqual(self.formal.read_bytes(), external.encode())
        self.assertEqual(self.pending.read_bytes(), draft)
        self.assertEqual(self.meta.read_bytes(), meta)
        self.assertEqual(self.update(id='P_001', tags=['#蓝色'])['savedId'], 'JJ_011')

    def test_replace_failure_rolls_back_promotion_and_removal(self):
        self.update(text=ANCHOR['exact'], anchor=ANCHOR)
        before = self.files()
        replace = os.replace

        def refuse_queue_write(src, dst):
            if Path(dst) == self.pending:
                raise PermissionError('simulated sharing violation')
            return replace(src, dst)

        with patch.object(os, 'replace', refuse_queue_write):
            with self.assertRaises(PermissionError):
                self.update(id='P_001', tags=['#认知判断'])
            self.assertEqual(before, self.files())
            with self.assertRaises(PermissionError):
                self.update(op='remove', id='P_001')
            self.assertEqual(before, self.files())
        self.assertEqual(self.update(id='P_001', tags=['#认知判断'])['savedId'], 'JJ_001')


if __name__ == '__main__':
    unittest.main()
