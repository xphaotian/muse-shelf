"""Isolated search contract tests. Run with python -B tests/test_muse_index.py."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import muse_index as mi
from quotes_store import QuoteStore


class SearchTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name).resolve()
        self.state = self.root / '本机'
        self.talk = self.root / '访谈'
        self.docs = self.root / '文章'
        self.cat = SimpleNamespace(rev='c1', entries={}, sources={}, frames={})
        self.archive = SimpleNamespace(rev='a1', state={'batches': {}})
        self.quotes = QuoteStore(self.root / '金句', self.state)
        self.index = mi.MuseIndex(self.state)

    def write(self, path, text, encoding='utf-8'):
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(text.encode(encoding))
        return path

    def call(self, op, **args):
        result = self.index.handle(dict(op=op, **args), self.cat, self.quotes, self.archive)
        json.dumps(result, ensure_ascii=False).encode()
        return result

    def search(self, q, scope='all', **args):
        return self.call('search', scope=scope, q=q, **args)['items']

    def add(self, path, kind='docs', **args):
        return self.call('add', path=str(path), kind=kind, **args)['sources'][-1]

    def test_narrative_and_role_markers(self):
        f = self.write(self.talk/'摘记.md', '# 初春\n### 用户原文\n一份访谈\n### 整理版\n小桥旁边有一家花店。\n## 新的一天\n孤帆远影\n### 最终确认\n试试露营')
        self.add(self.talk,'talk')
        self.assertEqual(self.search('一份访谈')[0]['role'],'用户原话')
        h = self.search('小桥花店距离几步路',broaden=True)[0]
        self.assertTrue(h['approximate'])
        self.assertEqual(h['line'],5)
        self.assertEqual(h['role'],'整理')
        self.assertEqual(self.search('孤帆远影')[0]['role'],'对谈')
        self.assertEqual(self.search('试试露营')[0]['role'],'结论')
        self.assertEqual(self.call('read',id=h['id'])['absolute'],str(f))

    def test_no_writes_on_empty_read_and_invalid_input(self):
        self.assertEqual(self.call('sources'), {'sources': []})
        self.assertEqual(self.search('例句'), [])
        self.assertEqual(self.search('   '), [])
        for op, args in [
            ('read', {'id': '../别处.md'}), ('remove', {'id': 'no'}),
            ('list', {'kind': 'other'}), ('list', {'kind': 'docs', 'offset': -1}),
            ('search', {'q': '关键词', 'limit': True}), ('search', {'q': 'x' * 500}),
            ('search', {'q': '词', 'scope': '../目录'}), ('other', {})
        ]:
            with self.subTest(op=op, args=args), self.assertRaises(ValueError):
                self.call(op, **args)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_scopes_persistence_removal_and_opaque_ids(self):
        original = self.write(self.talk / '记录.md', '# 有光\nUser: 江面帆影划过')
        other = self.write(self.docs / '清晨' / '记录.txt', '江面帆影划过。\n')
        first = self.add(self.talk, 'talk', name='提问集')
        second = self.add(self.docs)
        self.assertEqual(first['count'], 1)
        self.assertEqual(len(self.search('帆影')), 2)
        talk = self.call('list', kind='talk', source=first['id'])['items'][0]
        self.assertEqual(talk['source'], '提问集')
        self.assertEqual(talk['sourceId'], first['id'])
        self.assertEqual(talk['title'], '有光')
        self.assertNotIn('记录', talk['id'])
        self.assertEqual(self.search('帆影', first['id'])[0]['id'], talk['id'])
        self.assertEqual(self.search('帆影', 'docs')[0]['path'], '清晨/记录.txt')
        self.assertEqual(self.call('list', kind='talk', source=second['id'])['total'], 0)
        self.assertNotIn('帆影'.encode(), self.index.config.read_bytes())
        self.index = mi.MuseIndex(self.state)
        self.assertEqual(self.call('read', id=talk['id'])['title'], '有光')
        self.assertEqual(self.call('remove', id=first['id'])['sources'], [second])
        with self.assertRaises(ValueError):
            self.call('read', id=talk['id'])
        self.assertEqual(self.search('帆影', 'talk'), [])
        self.index = mi.MuseIndex(self.state)
        self.assertEqual(self.call('sources')['sources'], [second])
        self.assertEqual(original.read_bytes(), '# 有光\nUser: 江面帆影划过'.encode())
        self.assertEqual(other.read_bytes(), '江面帆影划过。\n'.encode())

    def test_chat_anchors_original_bytes_and_legacy_encoding(self):
        body = ('# 练习\r\n## 一、用户原话\r\n要去哪里\r\n**ChatGPT:** 过石桥\r\n'
                '~~~\r\nUser: 代码示例\r\n~~~\r\n### 整理版\r\n白云深处\r\n'
                '【纠偏】别走小路\r\n[09:15] User: 走大道\r\nAssistant: 收到')
        self.write(self.talk / '稿.MD', body, 'utf-8-sig')
        self.write(self.talk / '旧版.txt', '我：红雨伞\nAI：小红帽', 'gb18030')
        self.write(self.talk / '导出.markdown', 'You said:\n落日\nChatGPT said:\n余辉', 'utf-16')
        self.assertEqual(self.add(self.talk, 'talk')['count'], 3)
        for keyword, role, line in [
            ('石桥', 'AI', 4), ('白云深处', '整理', 9), ('小路', '纠偏', 10),
            ('大道', '用户原话', 11), ('收到', 'AI', 12), ('红雨伞', '用户原话', 1),
            ('余辉', 'AI', 4), ('要去哪里', '用户原话', 3)
        ]:
            with self.subTest(keyword=keyword):
                hit = self.search(keyword, 'talk')[0]
                self.assertEqual((hit['role'], hit['line']), (role, line))
                read = self.call('read', id=hit['id'])
                self.assertIn(hit['match'], read['text'].splitlines()[line - 1])
                self.assertIn(hit['match'], hit['fragment'])
        self.assertEqual(read['text'], body)
        self.assertEqual([s['line'] for s in read['sections']], [1, 2, 4, 8, 10, 11, 12])
        read['sections'][0]['role'] = '被修改'
        self.assertNotEqual(self.call('read', id=hit['id'])['sections'][0]['role'], '被修改')

    def test_concepts_typo_literal_ranking_and_stable_pagination(self):
        self.write(self.docs / '甲.md', '尝试留白，讨论插图尺寸。\n反向思考有助于决策')
        self.write(self.docs / '乙.md', '空白配图，画面调研\nＡＢＣ caseFold')
        self.write(self.docs / '丙.md', '只谈负空间')
        self.add(self.docs)
        for query in ('空白配图', '空白 配图', '插图 留白', '留白与插图'):
            hits = self.search(query)
            self.assertEqual({r['path'] for r in hits}, {'甲.md', '乙.md'})
            for hit in hits:
                self.assertIn(hit['match'], (self.docs / hit['path']).read_text(encoding='utf-8'))
        self.assertEqual(self.search('空白配图')[0]['path'], '乙.md')
        self.assertEqual(self.search('反向思烤')[0]['match'], '反向思考')
        self.assertEqual(self.search('反向考思')[0]['match'], '反向思考')
        self.assertEqual(self.search('abc CASEFOLD')[0]['match'], 'ＡＢＣ caseFold')
        self.assertEqual(self.search('负空间 苹果'), [])
        res = self.call('search', q='空白', limit=1)
        self.assertEqual((len(res['items']), res['total']), (1, 3))
        with patch.object(mi, '_PAGE', 2):
            page = self.call('list', kind='docs')
            more = self.call('list', kind='docs', offset=2)
            self.assertEqual(page['total'], 3)
            self.assertEqual(len({r['id'] for r in page['items'] + more['items']}), 3)

    def test_incremental_change_deletion_and_no_query_retokenization(self):
        path = self.write(self.docs / '常读.md', '寒江独钓')
        removed = self.write(self.docs / '长篇.md', '舟行千里')
        self.write(self.docs / '保留.md', '原封保留')
        self.add(self.docs)
        old = self.search('寒江', 'docs')[0]['id']
        with patch.object(mi, '_load', wraps=mi._load) as load, \
                patch.object(mi._Pool, '_chars', wraps=mi._Pool._chars) as tokenize:
            self.call('refresh')
            self.search('独钓', 'docs')
            self.call('read', id=old)
            self.assertEqual((load.call_count, tokenize.call_count), (0, 0))
            self.write(path, '春水初生，很温暖')
            removed.unlink()
            with self.assertRaises(ValueError):
                self.call('read', id=old)
            self.call('refresh')
            self.assertEqual(load.call_count, 1)
            self.assertEqual(self.search('春水', 'docs')[0]['id'], old)
            self.assertEqual(self.search('寒江', 'docs') + self.search('舟行', 'docs'), [])
            self.assertEqual(self.call('sources')['sources'][0]['count'], 2)

    def test_boundaries_and_file_caps(self):
        self.write(self.docs / '正常.md', '# 普通文本\n短文')
        for name in ('.login.txt', '密码记录.md', 'api_key.txt', 'node_modules/test.md',
                     '.git/info.txt', 'secrets.md', 'private/data.md', '普通.json',
                     '不收录.log', '深/再深/最深/笔记.txt'):
            self.write(self.docs / name, '不予索引')
        self.write(self.docs / '过大.md', '长' * 100)
        self.write(self.docs / '夹杂二进制.txt', '不予索引\0\0')
        self.write(self.docs / '其他.md', 'password=DO_NOT_LOG')
        for bad in (self.docs.anchor, self.root, self.state, self.docs / 'private',
                    self.docs / '..' / '文章', '..', 'relative', r'\\host\share',
                    'C:/file:stream', self.docs / '正常.md'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.add(bad)
        with patch.object(mi, '_MAX_DEPTH', 2), patch.object(mi, '_MAX_FILE', 64):
            source = self.add(self.docs)
            self.assertTrue(source['issue'])
            self.assertEqual(source['count'], 1)
            self.assertEqual(self.search('不予索引'), [])
        for duplicate in (self.docs, self.docs / '深'):
            with self.assertRaises(ValueError):
                self.add(duplicate, 'talk')

    def test_node_limit_counts_unrelated_files(self):
        for i in range(12):
            self.write(self.docs / f'{i}.log', '普通日志')
        with patch.object(mi, '_MAX_NODES', 4):
            self.assertIn('扫描上限', self.add(self.docs)['issue'])

    def test_filename_only_match_and_total_after_stale_hit(self):
        path = self.write(self.docs / '窗口笔记.txt', '\r\n正文第一句\r\n正文第二句')
        self.add(self.docs)
        hit = self.search('窗口笔记')[0]
        self.assertEqual((hit['line'], hit['match']), (2, '正文第一句'))
        self.assertIn(hit['match'], self.call('read', id=hit['id'])['text'])
        path.unlink()
        self.assertEqual(self.call('search', q='窗口笔记'), dict(items=[], total=0))

    def test_link_root_parent_leaf_and_replacement(self):
        target = self.write(self.root / '别处' / '笔记.md', '越界文字')
        path = self.write(self.docs / '子目录' / '笔记.md', '原始内容')
        link = self.root / '快捷'
        try:
            link.symlink_to(self.docs, target_is_directory=True)
        except OSError as err:
            self.skipTest(str(err))
        for bad in (link, link / '子目录'):
            with self.assertRaises(ValueError):
                self.add(bad)
        (self.docs / '外链').symlink_to(target.parent, target_is_directory=True)
        (self.docs / '链接.md').symlink_to(target)
        os.link(target, self.docs / '硬链接.md')
        self.assertEqual(self.add(self.docs)['count'], 1)
        key = self.search('原始内容')[0]['id']
        path.unlink()
        path.symlink_to(target)
        with self.assertRaises(ValueError):
            self.call('read', id=key)
        self.assertEqual(self.search('原始内容'), [])
        self.assertEqual(self.call('refresh')['sources'][0]['count'], 0)
        self.assertEqual(self.search('越界文字'), [])
        self.assertEqual(target.read_bytes(), '越界文字'.encode())

    def test_sentence_fallback_requires_both_concepts_and_prefers_full_sentence(self):
        q = '如何安排插图周围的留白才更清楚'
        self.write(self.talk / '对谈.md', '# 讨论\n我：空白让配图的轮廓更清晰。')
        self.write(self.talk / '无关.md', 'AI：如何调整空白')
        self.write(self.talk / '绘图.md', '聊插画配图')
        self.add(self.talk, 'talk')
        found = self.search(q)
        self.assertEqual(len(found), 1)
        hit = found[0]
        self.assertEqual((hit['path'], hit['line'], hit['role']), ('对谈.md', 2, '用户原话'))
        self.assertIn(hit['match'], self.call('read', id=hit['id'])['text'])
        self.write(self.talk / '命中.md', 'User: ' + q)
        self.call('refresh')
        self.assertEqual([h['match'] for h in self.search(q)], [q])
        self.assertEqual(self.search('留白怎样配合金色线条'), [])

    def test_isolated_reader_modes_full_card_and_batch_anchors(self):
        full = self.write(self.root / '馆藏' / '全本.md', '# 正文\n\n未改写全文，留在原处。')
        self.cat.sources['X_001'] = (full, 'full')
        for i in range(1, 7):
            key = f'X_{i:03d}'
            self.cat.entries[key] = dict(
                id=key, lib='微信', title='练习' + key, raw='# 条目\n旧版条目',
                note='复述的停顿处', archived=True, digest='摘录内容',
                card={'difference': '独特差异是先合上书，再定位疑问。' if i < 6 else ''})
        self.cat.entries['X_001'].update(htmlText='首行\n图解提纲')
        self.cat.entries['VOICE_1'] = dict(title='录音', lib='声音',
                                           transcript='第一句\n原始逐字稿', recapKey='voice')
        self.cat.frames['voice'] = '<title></title><script>不可见脚本</script><p>录音旧版</p>'
        batch = 'a' * 32
        self.archive.state['batches'][batch] = dict(
            status='completed', task=dict(batchId=batch, topic='复述与应用'),
            body='# 复述与应用\n\n交叉验证的练习顺序。')
        self.archive.state['batches']['b'] = dict(status='pending', body='交叉验证')
        differences = self.search('独特差异')
        self.assertEqual(len(differences), 5)
        for hit in differences:
            self.assertEqual((hit['mode'], hit['field'], hit['match'], hit['line']),
                             ('note', 'card.difference', '独特差异', 1))
            self.assertIn(hit['match'], self.cat.entries[hit['id']]['card']['difference'])
        hit = self.search('交叉验证')[0]
        self.assertEqual((hit['id'], hit['kind'], hit['line'], hit['match']),
                         (batch, 'extract', 3, '交叉验证'))
        self.assertIn(hit['match'], self.archive.state['batches'][batch]['body'].splitlines()[2])
        hit = self.search('未改写全文')[0]
        self.assertEqual((hit['id'], hit['mode'], hit['line'], hit['match']),
                         ('X_001', 'full', 3, '未改写全文'))
        self.assertIn(hit['match'], full.read_text(encoding='utf-8').splitlines()[2])
        for query, mode in [('图解提纲', 'recap'), ('原始逐字稿', 'text'),
                            ('旧版条目', 'raw'), ('录音旧版', 'recap'),
                            ('摘录内容', 'digest'), ('复述的停顿处', 'note')]:
            with self.subTest(query=query):
                self.assertEqual(self.search(query, 'catalog')[0]['mode'], mode)
        self.assertEqual(self.search('不可见脚本'), [])
        self.assertEqual(self.search('原始逐字稿', 'catalog', lib='微信'), [])
        self.assertEqual(self.search('原始逐字稿', 'catalog', lib='声音')[0]['id'], 'VOICE_1')
        self.assertEqual(self.search('交叉验证', 'catalog'), [])
        with patch.object(mi, '_load', side_effect=AssertionError('unexpected reread')):
            self.cat.rev = 'c2'
            self.search('未改写全文')
        self.write(full, '版本已更新')
        self.cat.rev = 'c3'
        self.assertEqual(self.search('未改写全文'), [])
        self.assertEqual(self.search('版本已更新')[0]['mode'], 'full')

    def test_quotes_revisions_and_archive_views(self):
        snapshot = self.quotes.update(dict(op='save', revision=self.quotes.snapshot()['revision'],
                                           text='小船驶向远方。', context='小镇的长夏', source='读书会'))
        key = snapshot['items'][0]['id']
        with patch.object(self.quotes, 'snapshot', wraps=self.quotes.snapshot) as get:
            self.assertEqual(self.search('驶向远方', 'quotes')[0]['id'], key)
            self.assertEqual(self.search('小镇的长夏')[0]['field'], 'context')
            self.assertEqual(self.search('读书会')[0]['kind'], 'quote')
            self.assertEqual(get.call_count, 1)
        self.quotes.update(dict(op='remove', id=key, revision=snapshot['revision']))
        self.assertEqual(self.search('驶向远方'), [])
        self.archive = SimpleNamespace(view=lambda: dict(batches=[
            dict(batchId='A', status='completed', body='延伸讨论', topic='案例')]))
        self.assertEqual(self.search('延伸讨论', 'extract')[0]['id'], 'A')

    def test_no_disk_activity_on_repeat_catalog_query_and_concurrent_calls(self):
        self.cat.entries['X_1'] = dict(id='X_1', title='讲座', raw='晚间问答')
        self.search('晚间问答', 'catalog')
        with patch.object(mi, '_article', side_effect=AssertionError('unexpected rebuild')), \
                patch.object(mi, '_load', side_effect=AssertionError('unexpected file read')):
            self.assertEqual(self.search('晚间', 'catalog')[0]['mode'], 'raw')
        self.write(self.docs / 'A.md', '晚间问答')
        self.add(self.docs)

        def worker(i):
            if i % 3 == 0:
                return self.call('refresh')['sources'][0]['count']
            return len(self.search('晚间问答'))

        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(worker, range(15))), [1, 2, 2] * 5)


if __name__ == '__main__':
    unittest.main()
