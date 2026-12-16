"""Local, read-only text search for Muse. Only selected roots are persisted.

Keep one MuseIndex per server. External files are snapshotted on add, refresh
and first use after restart. Catalogue, quotes and accepted extractions follow
their own revisions. No imports of app modules or reads at import time.
"""
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from hashlib import sha256
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import threading
import uuid


_MAX_SOURCES = 12
_MAX_NODES = 12000                  # includes unrelated files and directories
_MAX_DEPTH = 10
_MAX_FILES = 2000
_MAX_SECTIONS = 8192
_MAX_FILE = 2 * 1024 * 1024
_MAX_SOURCE = 24 * 1024 * 1024
_MAX_TOTAL = 64 * 1024 * 1024
_PAGE = 60
_EXTENSIONS = {'.md', '.markdown', '.txt'}
_EXTERNAL = ('talk', 'docs')
_LOCK = threading.RLock()
_SKIP_DIRS = {
    'node_modules', 'vendor', '__pycache__', 'venv', 'env', 'target', 'dist',
    'build', 'cache', 'tmp-cache', '$recycle.bin', 'system volume information',
    'windows', 'program files', 'program files (x86)', 'programdata',
    '个人数据', '回收站', '金句回收站', '备份', 'backup', 'backups',
}
_PRIVATE = re.compile(
    r'密码|口令|密钥|秘钥|私钥|私密|私人|隐私|凭据|凭证|机密|保密|身份证|银行卡|助记词|'
    r'令牌|验证码|访问密匙|账号密码|账户密码|'
    r'password|passwd|secret|credential|private|confidential|api[-_ ]?key|'
    r'access[-_ ]?key|token|cookie|id[_-](?:rsa|ed25519)|wallet|'
    r'(?:^|[._ -])(?:key[s]?|pwd|auth|login|session[s]?|env|ssh|seed)(?:[._ -]|$)', re.I)
_CREDENTIAL = re.compile(
    r'-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|'
    r'^[ \t]*(?:api[_-]?key|(?:access|refresh)[_-]?token|password|passwd|client[_-]?secret|'
    r'密钥|密码|口令)[ \t]*[:=：][ \t]*\S{4,}', re.I | re.M)
_CONTROL = re.compile(r'[\x00-\x08\x0b\x0e-\x1f\ud800-\udfff]')
_NEWLINE = re.compile(r'\r\n?|\n')


def _check(ok, message):
    if not ok:
        raise ValueError(message)


def _string(value, maximum, label, *, empty=False):
    _check(isinstance(value, str) and len(value) <= maximum
           and not _CONTROL.search(value), label + '格式有误')
    value = value.strip()
    _check(empty or value, '请填写' + label)
    return value


def _number(data, name, default, low=0):
    value = data.get(name, default)
    _check(type(value) is int and value >= low, '分页参数有误')
    return value


def _excluded(name):
    return (name.startswith(('.', '~', '$')) or name.endswith((' ', '.'))
            or name.casefold() in _SKIP_DIRS or _PRIVATE.search(name)
            or _CONTROL.search(name) or ':' in name or '\\' in name)


def _unsafe(info):
    # Junctions, cloud placeholders and other reparse points are not plain files.
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, 'st_file_attributes', 0)
                                             & (0x400 | 0x02 | 0x04))


def _local(path):
    _check(path.is_absolute() and '..' not in path.parts and len(path.parts) > 1
           and not str(path).startswith(('\\\\', '//'))
           and all(':' not in n and not n.endswith((' ', '.')) for n in path.parts[1:]),
           '请选择本机的绝对目录，不支持共享路径或上级跳转')
    if os.name == 'nt':
        import ctypes
        _check(ctypes.windll.kernel32.GetDriveTypeW(path.anchor) in (2, 3, 6),
               '请选择本机磁盘上的目录')


def _plain(path, *, directory=False):
    """Check every component, not just the leaf (including the selected root)."""
    _local(path)
    current = Path(path.anchor)
    for part in path.parts[1:]:
        current /= part
        info = current.lstat()
        _check(not _unsafe(info), '不支持隐藏、系统或链接路径')
    if directory:
        _check(stat.S_ISDIR(info.st_mode), '请选择文件夹')
    else:
        _check(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, '仅支持普通文件')
    return info


def _root(raw, state):
    value = _string(raw, 2048, '目录')
    _check(not value.startswith(('\\\\', '//')) and not re.search(r'[\r\n\t]', value),
           '请选择本机目录')
    root = Path(value)
    _local(root)
    _check(not any(_excluded(n) for n in root.parts[1:]), '不支持隐私或系统目录')
    _check(root not in (Path.home(), Path.home().parent, Path(tempfile.gettempdir()))
           and not (root.is_relative_to(state) or state.is_relative_to(root)),
           '请选范围更小且不含个人数据的目录')
    return root


def _stamp(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def _load(path, expected, limit):
    """Check identity before reading, bound the read, discard concurrent writes."""
    _check(expected[2] <= limit and _stamp(_plain(path)) == expected, '文件已变化')
    flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NOFOLLOW', 0)
    flags |= getattr(os, 'O_NONBLOCK', 0)
    with os.fdopen(os.open(path, flags), 'rb') as stream:
        actual = os.fstat(stream.fileno())
        _check(stat.S_ISREG(actual.st_mode) and actual.st_nlink == 1
               and _stamp(actual)[:4] == expected[:4], '文件已替换')
        raw = stream.read(expected[2] + 1)
    _check(len(raw) == expected[2] and _stamp(_plain(path)) == expected, '文件写入中')
    if raw.startswith((b'\xff\xfe', b'\xfe\xff')):
        text = raw.decode('utf-16')
    else:
        try:
            text = raw.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = raw.decode('gb18030')
    _check(not _CONTROL.search(text) and not _CREDENTIAL.search(text), '非公开文本')
    return text


# Markdown exports, plain speaker labels and copy/pasted chat transcripts.
_ROLES = {
    '用户原话': ('用户原话', '用户原文', '我的原文', '用户问题', '用户原始表达', '我的原话', '用户提问', '用户输入', '我问', '我的问题', '我说',
             '用户', '原话', '本人', '提问', '问题', '人类', '问', '我', '你说', '您说',
             'user', 'human', 'you said', 'you', 'prompt', 'question'),
    '整理': ('用户表达优化', '我的想法整理', '我的反馈', '用户判断整理', '提问整理', '整理后的内容', '整理后的原话', '整理版', '整理稿', '整理内容', '整理后', '整理',
           'ai 整理', 'ai整理', '整理总结', '对话总结',
           '总结', '小结', '摘要', '归纳', '梳理', '复盘', 'summary', 'notes'),
    'AI': ('助手原文', 'AI 回复原文', '助手回答', 'ai 回复', 'ai 回答', 'ai回答', 'ai回复', '助手回复', '助手', '回答', '答',
           'chatgpt said', 'chatgpt 说', 'chatgpt', 'gpt', 'ai', 'assistant', 'bot',
           'claude', 'gemini', 'deepseek', '豆包', '通义千问', 'kimi', '模型', 'answer'),
    '结论': ('最终确认', '最终结论', '讨论结论', '确认结论', '共同结论', '达成共识'),
    '纠偏': ('用户纠偏', '用户进一步校准', '我的纠偏', '纠偏记录', '纠偏', '纠正', '勘误', '修正', '修订',
           '更正', '纠错', '反馈', 'correction', 'feedback'),
}
_ROLE_NAMES = {alias: role for role, names in _ROLES.items() for alias in names}
_SPEAKER = re.compile(
    r'^(?:[-+>]\s*)?(?:\[?\d[\d/ :T.\-]{2,28}\]?\s+)?'
    r'(?:(?:第?\d+|[一二三四五六七八九十]+)[.、)）\s]+\s*)?'
    r'[\s*_\x60【\[「“]*(?P<name>' +
    '|'.join(map(re.escape, sorted(_ROLE_NAMES, key=len, reverse=True))) +
    r')(?P<end>[\s*_\x60】\]」”]*)(?P<sep>[:：|｜—-]?)', re.I)
_HEADER = re.compile(r'^#{1,6}\s*(.+?)\s*#*\s*$')
_FENCE = re.compile(r'^(\x60{3,}|~{3,})')


def _sections(text, kind, fallback):
    title = fallback
    sections = []
    fence = ''
    role = '对谈' if kind == 'talk' else '正文'
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()[:240]
        if not line:
            continue
        mark = _FENCE.match(line)
        if mark:
            if not fence:
                fence = mark[1]
            elif mark[1].startswith(fence):
                fence = ''
            continue
        if fence:
            continue
        heading = _HEADER.match(line)
        label = (heading[1] if heading else line).strip()
        speaker = _SPEAKER.match(label) if kind == 'talk' else None
        if speaker and (speaker['sep'] or speaker.end() == len(label)
                        or re.search(r'[】\]」”]', speaker['end'])
                        or (heading and speaker['end'])):
            role = _ROLE_NAMES[speaker['name'].lower()]
            caption = label.strip('*_ ')[:90] if heading else role
        elif heading:
            if kind == 'talk' and line.startswith(('# ', '## ')):
                role = '对谈'
            caption = label[:120]
            if line.startswith('#') and not line.startswith('##') and title == fallback:
                title = caption
        else:
            continue
        _check(len(sections) < _MAX_SECTIONS, '分节数量超过上限')
        sections.append(dict(line=number, role=role, title=caption))
    if not sections:
        sections.append(dict(line=1, role=role, title=title))
    return title, sections


# Width and case normalization must preserve character offsets for exact anchors.
_WIDTH = str.maketrans({i: i - 0xFEE0 for i in range(0xFF01, 0xFF5F)} | {0x3000: 32})
_WIDE = re.compile('[\u3000\uff01-\uff5e]')


def _fold(text):
    if _WIDE.search(text):
        text = text.translate(_WIDTH)
    folded = text.replace('İ', 'i').lower()
    return text if folded == text else folded


@dataclass
class _Part:
    mode: str
    field: str
    text: str
    folded: str = field(init=False)

    def __post_init__(self):
        self.folded = _fold(self.text)


@dataclass
class _Doc:
    id: str
    title: str
    path: str
    source: str
    kind: str
    date: str
    parts: list
    source_id: str = ''
    stamp: tuple = ()
    sections: list = field(default_factory=list)

    def info(self):
        return dict(id=self.id, title=self.title, path=self.path, source=self.source,
                    sourceId=self.source_id, kind=self.kind, date=self.date)


def _doc(key, title, path, source, kind, day, fields, *, meta='', **extra):
    parts = [_Part(mode, name, value) for mode, name, value in fields
             if isinstance(value, str) and value.strip()]
    default = parts[0].mode if parts else ''
    parts.append(_Part(default, 'title', title))
    if meta:
        parts.append(_Part(default, 'metadata', meta))
    return _Doc(key, title, str(path or ''), source, kind, str(day or ''), parts, **extra)


# A deliberately small vocabulary. Compound scenarios are ANDs of concepts,
# never a flat OR, so an article about a restaurant alone cannot match both.
_FAMILIES = [
    '面馆 面店 面摊 面条店 拉面馆 餐馆 餐厅 饭馆 饭店 餐饮 小餐馆 小吃店 快餐店',
    '股票 股市 炒股 金融 股价 证券 股票市场 股权投资 投资 理财',
    '客户 顾客 用户 消费者 客人',
    '复购 回购 回头客 再次购买',
    '收入 营收 营业额 销售额',
    '盈利 赢利 利润 赚钱',
    '工作 职场 上班',
    '学习 读书 阅读',
    '焦虑 担心 忧虑',
    '沟通 交流 对谈 对话 聊天',
    '纠偏 纠正 修正 勘误 更正',
    '人工智能 大模型 生成式ai ai',
    '验证需求 需求验证 付费意愿 愿意付钱 愿意付费 先收钱 先卖 最小可行产品 mvp',
    '启动 恢复 重启 初始化 开机',
    '消耗 浪费 开销 成本 花费',
    '留白 空白 负空间',
    '上下文 对话历史 历史对话 前文',
    '入门 初学者 新手 小白',
    '讲解 讲清楚 解释 说明',
    '开头 开场 前五秒 起手',
    '干扰 打扰 分心',
    '简洁 极简 简约 简单',
    '商业模式 盈利模式 生意模式',
    '审美 美感 设计感 质感',
    '副业 第二收入 兼职',
    '配图 插图 插画',
    '受众 观众 读者',
    '理解 听懂 看懂 弄懂',
    '放松 轻松 舒适 舒服',
]
_ALIASES = {word: tuple(family.split()) for family in _FAMILIES for word in family.split()}
_CONCEPT = re.compile('|'.join(map(re.escape, sorted(_ALIASES, key=len, reverse=True))))
_WORD = re.compile(r'[\w]+', re.UNICODE)


def _terms(query):
    tokens = []
    for word in _WORD.findall(_fold(query)):
        found = _CONCEPT.findall(word)
        if len(found) > 1 and not _CONCEPT.sub('', word).strip('的和与及或跟聊在里谈论关于'):
            tokens.extend(found)
        else:
            tokens.append(word)
    terms = list(dict.fromkeys(tokens))
    _check(len(terms) <= 12, '一次最多搜索 12 个关键词')
    return [_Term(t) for t in terms]


def _concepts(phrase):
    """Fallback for narrative questions. Require at least two distinct families."""
    if len(phrase) < 7:
        return []
    concepts = {}
    for word in _CONCEPT.findall(phrase):
        concepts.setdefault(_ALIASES[word], word)
    if not 2 <= len(concepts) <= 12:
        return []
    return [_Term(word) for word in concepts.values()]


class _Term:
    def __init__(self, word, *, fuzzy=False):
        self.word = word
        self.aliases = tuple(w for w in _ALIASES.get(word, ()) if w != word)
        self.typo = None
        # One edit or adjacent swap. No user regex, unbounded gap or backtracking.
        if fuzzy and 4 <= len(word) <= 24 and word.isalpha():
            mid = len(word) // 2
            self.left, self.right = word[:mid], word[mid:]
            self.swap = self.left[:-1] + self.right[0] + self.left[-1] + self.right[1:]
            variants = []
            for i in range(len(word)):
                left, right = word[:i], word[i + 1:]
                variants.append(left + (r'\w?' if len(word) > 4 else r'\w') + right)
                if i:
                    variants.append(left + r'\w' + word[i:])
                    variants.append(left[:-1] + word[i] + word[i - 1] + right)
            self.typo = re.compile('|'.join(variants))

    def candidates(self, postings):
        # AND characters within a word. For edit distance one, track documents
        # that miss at most one required character as a second bit mask.
        exact, near = -1, 0
        for ch in self.word:
            mask = postings.get(ch, 0)
            near, exact = (near & mask) | exact, exact & mask
        result = near if self.typo else exact
        for alt in self.aliases:
            mask = -1
            for ch in alt:
                mask &= postings.get(ch, 0)
            result |= mask
        return result

    def find(self, part):
        text = part.folded
        start = text.find(self.word)
        if start != -1:
            return 100, start, start + len(self.word)
        best = None
        for alt in self.aliases:
            pos = text.find(alt)
            if pos >= 0 and (best is None or pos < best[1]):
                best = 64, pos, pos + len(alt)
        if best:
            return best
        if self.typo:
            # Any one-edit match keeps one literal half, except a middle swap.
            if self.left not in text and self.right not in text and self.swap not in text:
                return
            match = self.typo.search(text)
            if match:
                return 42, match.start(), match.end()


class _Pool:
    """Compact inverted character postings. Reuse slots on delete, verify substrings."""
    def __init__(self):
        self.rows = {}
        self.postings = {}
        self.slots = {}
        self.keys = {}
        self.free = []
        self.version = None

    def sync(self, rows):
        for key, old in self.rows.items():
            if rows.get(key) is old:
                continue
            slot = self.keys.pop(key)
            self.free.append(slot)
            del self.slots[slot]
            mask = ~(1 << slot)
            for ch in self._chars(old):
                bits = self.postings[ch] & mask
                if bits:
                    self.postings[ch] = bits
                else:
                    del self.postings[ch]
        for key, doc in rows.items():
            if key in self.keys:
                continue
            slot = self.free.pop() if self.free else len(self.slots)
            self.keys[key] = slot
            self.slots[slot] = doc
            mask = 1 << slot
            for ch in self._chars(doc):
                self.postings[ch] = self.postings.get(ch, 0) | mask
        self.rows = rows

    @staticmethod
    def _chars(doc):
        chars = set()
        for part in doc.parts:
            chars.update(part.folded)
        return chars

    def candidates(self, terms):
        mask = -1
        for term in terms:
            mask &= term.candidates(self.postings)
            if not mask:
                return
        while mask:
            bit = mask & -mask
            yield self.slots[bit.bit_length() - 1]
            mask ^= bit


def _score(doc, terms, phrase):
    hits = []
    for term in terms:
        best = None
        for index, part in enumerate(doc.parts):
            found = term.find(part)
            if found is None:
                continue
            quality, start, end = found
            if part.field == 'title':
                quality += 14
            elif part.field == 'metadata':
                quality -= 22
            hit = (quality, -index, start, end)
            if best is None or hit[:2] > best[:2]:
                best = hit
        if not best:
            return
        hits.append(best)
    score = sum(h[0] for h in hits)
    # Jump into the actual passage, not a tag matching a second keyword.
    real = [h for h in hits if doc.parts[-h[1]].field not in ('title', 'metadata')]
    selected = real or hits
    _, index, start, end = max(selected, key=lambda h: (h[0], -h[2]))
    part = doc.parts[-index]
    if len(terms) > 1:
        at = part.folded.find(phrase)
        if at >= 0:
            score += 32
            start, end = at, at + len(phrase)
        elif all(h[1] == index for h in hits):
            lo = min(h[2] for h in hits)
            hi = max(h[3] for h in hits)
            score += 18 if hi - lo <= 96 else 6
            if hi - lo <= 32 and not _NEWLINE.search(part.text[lo:hi]):
                start, end = lo, hi
    if not real:
        # Prefer an occurrence in the reader even for a title-only query.
        needle = part.folded[start:end]
        for other in doc.parts:
            if other.field in ('metadata', 'title'):
                break
            at = other.folded.find(needle)
            if at >= 0:
                part, start, end = other, at, at + len(needle)
                break
    return score, part, start, end


def _memory_matches(pools, phrase, scope, lib):
    """Optional local recall: rare adjacent words and matched concepts in a passage.

    Use a bounded shortlist from the existing postings, then inspect the actual text.
    Keep scores separate from exact results and always expose the matching passage.
    """
    if not 4 <= len(phrase) <= 160:
        return []
    words = list(dict.fromkeys(_CONCEPT.findall(phrase)))
    fragments = []
    for token in re.findall('[一-龥]+|[a-z0-9_]{3,}', phrase):
        if token[0].isascii():
            fragments.append(token)
        else:
            fragments.extend(token[i:i+2] for i in range(len(token)-1)
                             if not set(token[i:i+2]).intersection('了的在有一我你他是个和也这那就过说怎么着讲把'))
    terms = [_Term(w) for w in dict.fromkeys(words + fragments)][:48]
    found = []
    for pool in pools:
        candidates = Counter()
        def wanted(doc):
            return ((not doc.source_id or scope in ('all',doc.kind,doc.source_id))
                    and (not lib or doc.source == lib))
        ranked = []
        for term in terms:
            mask = term.candidates(pool.postings)
            n = mask.bit_count()
            if n:
                ranked.append((n, term, mask))
        ranked.sort(key=lambda r: r[0])
        for n, term, mask in ranked[:24]:
            while mask:
                bit = mask & -mask
                slot = bit.bit_length()-1
                if wanted(pool.slots[slot]):
                    candidates[slot] += (2 if term.aliases else 1) / n**0.35
                mask ^= bit
        for slot, _ in candidates.most_common(60):
            doc = pool.slots[slot]
            best = None
            for part in doc.parts:
                if part.field == 'metadata':
                    continue
                points = []
                for n, term, _ in ranked[:24]:
                    m = term.find(part)
                    if m:
                        quality,start,end = m
                        points.append((start,end,quality/n**0.3))
                if len(points) < 2:
                    continue
                points.sort()
                for i,(lo,end,_) in enumerate(points):
                    window = [p for p in points[i:] if p[0]-lo <= 150]
                    if len(window)<2 or max(x[1] for x in window)-lo<4:
                        continue
                    weight = sum(x[2] for x in window)
                    if best is None or weight>best[0]:
                        best=(weight,part,lo,end)
            if best:
                found.append((doc,best))
    return found


def _result(doc, score):
    _, part, start, end = score
    field_name = part.field
    if doc.source_id and field_name in ('title', 'metadata'):
        # A filename hit may have no counterpart in the file. Provide an actual
        # opening-line anchor while retaining the matched field for the caller.
        part = doc.parts[0]
        start = re.search(r'\S', part.text).start()
        end = start + len(_NEWLINE.split(part.text[start:start + 36], 1)[0].rstrip())
    text = part.text
    match = text[start:end]
    line = 1 + sum(1 for _ in _NEWLINE.finditer(text, 0, start))
    fragment = text[max(0, start - 48):end + 82].strip()
    row = dict(**doc.info(), match=match, fragment=fragment, line=line,
               mode=part.mode, field=field_name)
    if doc.sections:
        row['role'] = next((s['role'] for s in reversed(doc.sections) if s['line'] <= line),
                           '对谈' if doc.kind == 'talk' else '正文')
    return row


def _external_id(source, relative):
    key = source['id'] + '\n' + os.path.normcase(relative)
    return 'f_' + sha256(key.encode()).hexdigest()[:32]


def _scan(source, previous, budget):
    """Bound traversal itself, even if a directory contains no supported files."""
    root = Path(source['path'])
    rows = {}
    queue = [(root, 0)]
    issues = Counter()
    nodes = size = 0
    while queue:
        folder, depth = queue.pop()
        try:
            _plain(folder, directory=True)
            with os.scandir(folder) as entries:
                for entry in entries:
                    nodes += 1
                    if nodes > _MAX_NODES or len(rows) >= _MAX_FILES or size >= budget:
                        issues['已达扫描上限，请选择更小的目录'] += 1
                        queue.clear()
                        break
                    if _excluded(entry.name):
                        continue
                    path = folder / entry.name
                    try:
                        info = path.lstat()
                        if _unsafe(info):
                            continue
                        if stat.S_ISDIR(info.st_mode):
                            if depth < _MAX_DEPTH:
                                queue.append((path, depth + 1))
                            else:
                                issues['子目录过深'] += 1
                            continue
                        if (path.suffix.lower() not in _EXTENSIONS
                                or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1):
                            continue
                        if info.st_size > _MAX_FILE:
                            issues['超过单文件上限'] += 1
                            continue
                        if size + info.st_size > budget:
                            issues['已达容量上限'] += 1
                            continue
                        size += info.st_size  # also bound failed decodes and empty files
                        relative = path.relative_to(root).as_posix()
                        key = _external_id(source, relative)
                        stamp = _stamp(info)
                        old = previous.get(key)
                        if old and old.stamp == stamp and old.path == relative:
                            rows[key] = old
                            continue
                        text = _load(path, stamp, _MAX_FILE)
                        if not text.strip():
                            continue
                        title, sections = _sections(text, source['kind'], path.stem)
                        rows[key] = _doc(key, title, relative, source['name'], source['kind'],
                                         date.fromtimestamp(info.st_mtime).isoformat(),
                                         [('', 'text', text)], meta=path.stem,
                                         source_id=source['id'], stamp=stamp, sections=sections)
                    except (ValueError, OSError, OverflowError):
                        issues['已跳过不可读文件'] += 1
        except (OSError, ValueError):
            issues['目录不可用，请检查权限或路径'] += 1
    return rows, ' · '.join(f'{key}（{num}）' for key, num in issues.items())


class _Frame(HTMLParser):
    """Original recap frames have HTML but no catalogue htmlText."""
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = set()

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'head', 'noscript', 'template'):
            self.skip.add(tag)

    def handle_endtag(self, tag):
        self.skip.discard(tag)

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.parts.append(data.strip())


def _words(*values):
    return '\n'.join(v for value in values
                     for v in (value if isinstance(value, (tuple, list)) else [value])
                     if isinstance(v, str) and v)


def _article(cat, key, entry, old):
    local = entry.get('local') or {}
    card = entry.get('card') or {}
    title = entry.get('title') or entry.get('topic') or key
    lib = entry.get('lib') or '馆藏'
    path = entry.get('file') or local.get('entry') or ''
    meta = _words(key, entry.get('topic'), entry.get('summary'), entry.get('tags'),
                  entry.get('labels'))
    card_fields = [(name, _words(card.get(name))) for name in
                   ('difference', 'angle', 'line', 'name', 'keywords', 'relation')]
    raw = entry.get('raw')
    full = (entry.get('full') or entry.get('fullText')
            or (getattr(cat, 'full', None) or {}).get(key))
    transcript = entry.get('transcript')
    # Both adapters expose validated sources. Never resolve relative fullFile
    # values or asset paths supplied by the client, and never execute full.js.
    source = (getattr(cat, 'sources', None) or {}).get(key)
    if not source and local.get('full'):
        source = (local['full'], 'full')
    src_stamp = None
    if source:
        filename, mode = source
        if mode in ('full', 'trans', 'entry') and not {
                'full': full, 'trans': transcript, 'entry': raw}[mode]:
            p = Path(filename)
            try:
                if p.suffix.lower() in _EXTENSIONS and not _excluded(p.name):
                    stamp = _stamp(_plain(p))
                    src_stamp = str(p), mode, stamp
                    cached = old and old.stamp[0] == src_stamp
                    value = (next((part.text for part in old.parts if part.field == mode), '')
                             if cached else _load(p, stamp, 32 * 1024 * 1024))
                    if mode == 'full':
                        full = value
                    elif mode == 'trans':
                        transcript = value
                    else:
                        raw = value
            except (OSError, ValueError):
                src_stamp = None
    recap = entry.get('htmlText') or entry.get('recapText')
    frame = ''
    if not entry.get('htmlText'):
        frame = ((getattr(cat, 'html', None) or {}).get(key)
                 or (getattr(cat, 'frames', None) or {}).get(entry.get('recapKey')) or '')
    sig = (src_stamp, title, path, lib, entry.get('date'), meta, raw, full, transcript,
           entry.get('note'), entry.get('digest'), recap, frame, card_fields)
    if old and old.stamp == sig:
        return old
    if frame:
        parser = _Frame()
        try:
            parser.feed(frame)
            parser.close()
            recap = '\n'.join(parser.parts) or recap
        except (ValueError, AssertionError):
            pass
    fields = [('full', 'full', full), ('text', 'trans', transcript),
              ('raw', 'entry', raw), ('note', 'note', entry.get('note')),
              ('recap', 'recap', recap), ('digest', 'digest', entry.get('digest'))]
    fields.extend(('note', 'card.' + name, value) for name, value in card_fields)
    return _doc(key, title, path, lib, 'article', entry.get('date'), fields,
                meta=meta, stamp=sig)


def _quote(row, old):
    key = row['id']
    text = row.get('text') or ''
    source = row.get('source') or '金句'
    meta = _words(key, row.get('tags'), source)
    sig = text, row.get('context'), meta, row.get('date')
    if old and old.stamp == sig:
        return old
    return _doc(key, text[:80] or source, '', source, 'quote', row.get('date'),
                [('', 'text', text), ('', 'context', row.get('context'))],
                meta=meta, stamp=sig)


def _extract(batch, old):
    task = batch.get('task') or batch
    key = task['batchId']
    title = task.get('topic') or task.get('question') or '专题萃取'
    meta = _words(task.get('question'), batch.get('includedIds'))
    body = batch.get('body')
    sig = title, meta, body, batch.get('created')
    if old and old.stamp == sig:
        return old
    return _doc(key, title, '', '萃取', 'extract', batch.get('created'),
                [('', 'body', body)], meta=meta, stamp=sig)


def _file_version(path):
    try:
        return _stamp(path.lstat())
    except FileNotFoundError:
        return None


def _revision(store):
    value = getattr(store, 'rev', None)
    return (id(store), value) if value is not None else None


def _update(pool, scope, store):
    """Read only the subset in scope, and only when its authoritative inputs change."""
    if store is None:
        pool.sync({})
        pool.version = None
        return
    version = _revision(store)
    if scope == 'quotes' and getattr(store, '_paths', None):
        version = tuple((p, _file_version(p)) for p in store._paths.values())
    if version is not None and pool.version == version:
        return
    if scope == 'catalog':
        entries = store.entries if hasattr(store, 'entries') else store['entries']
        if isinstance(entries, list):
            entries = {e['id']: e for e in entries}
        rows = {k: _article(store, k, e, pool.rows.get(k)) for k, e in entries.items()}
    elif scope == 'quotes':
        snap = store.snapshot() if hasattr(store, 'snapshot') else store
        items = snap['items'] if isinstance(snap, dict) else snap
        rows = {r['id']: _quote(r, pool.rows.get(r['id'])) for r in items}
    else:
        state = getattr(store, 'state', None)
        if state is None:
            state = store.view() if hasattr(store, 'view') else store
        batches = state['batches']
        if isinstance(batches, dict):
            batches = batches.values()
        rows = {}
        for batch in batches:
            if batch.get('status') != 'completed':
                continue
            key = (batch.get('task') or batch)['batchId']
            rows[key] = _extract(batch, pool.rows.get(key))
    pool.sync(rows)
    pool.version = version


class MuseIndex:
    """POST /find adapter. All return values are JSON-ready, errors are ValueError."""
    def __init__(self, state_path: Path):
        self.state = Path(state_path).absolute()
        self.config = self.state / '检索来源.json'
        self.sources = {}
        self.external = _Pool()
        self.pools = {key: _Pool() for key in ('catalog', 'quotes', 'extract')}
        self.ready = False
        self.config_stamp = None

    def _ensure(self):
        stamp = _file_version(self.config)
        if self.ready and self.config_stamp == stamp:
            return
        sources = {}
        if stamp is not None:
            try:
                _check(stamp[2] <= 256 * 1024, '配置文件过大')
                saved = json.loads(_load(self.config, stamp, 256 * 1024))
                rows = saved['sources']
                _check(saved['version'] == 1 and isinstance(rows, list)
                       and len(rows) <= _MAX_SOURCES, '配置版本或数量有误')
                for row in rows:
                    key = row['id']
                    root = _root(row['path'], self.state)
                    _check(re.fullmatch('s_[0-9a-f]{32}', key) and key not in sources
                           and row['kind'] in _EXTERNAL, '来源格式有误')
                    name = _string(row['name'], 120, '名称')
                    sources[key] = dict(id=key, name=name, kind=row['kind'], path=str(root))
            except (ValueError, OSError, TypeError, KeyError) as error:
                raise ValueError('检索来源配置无法读取，请检查检索来源.json') from error
        self.sources = sources
        self.external.sync({})
        self._refresh()
        self.config_stamp = stamp
        self.ready = True

    def _save(self, sources):
        rows = [{k: source[k] for k in ('id', 'name', 'path', 'kind')}
                for source in sources.values()]
        data = json.dumps(dict(version=1, sources=rows), ensure_ascii=False, indent=2)
        self.state.mkdir(parents=True, exist_ok=True)
        _plain(self.state, directory=True)
        with tempfile.NamedTemporaryFile(dir=self.state, delete=False) as handle:
            tmp = Path(handle.name)
            try:
                handle.write(data.encode())
                handle.flush()
                os.fsync(handle.fileno())
                handle.close()
                _check(self.config_stamp == _file_version(self.config), '来源已更改，请刷新')
                os.replace(tmp, self.config)
            finally:
                handle.close()
                tmp.unlink(missing_ok=True)
        self.config_stamp = _file_version(self.config)
        self.sources = sources

    def _refresh(self):
        remaining = _MAX_TOTAL
        rows = {}
        for source in self.sources.values():
            found, issue = _scan(source, self.external.rows, min(remaining, _MAX_SOURCE))
            source.update(count=len(found), issue=issue)
            rows.update(found)
            remaining -= sum(row.stamp[2] for row in found.values())
        self.external.sync(rows)

    def _add(self, data):
        kind = data.get('kind')
        _check(kind in _EXTERNAL, '请选择对谈或文档')
        _check(len(self.sources) < _MAX_SOURCES, f'最多添加 {_MAX_SOURCES} 个目录')
        root = _root(data.get('path'), self.state)
        try:
            _plain(root, directory=True)
        except OSError as error:
            raise ValueError('目录不存在或无法读取') from error
        for source in self.sources.values():
            other = Path(source['path'])
            _check(not (root.is_relative_to(other) or other.is_relative_to(root)),
                   '已添加该目录或与已有目录重叠')
        name = _string(data.get('name', ''), 120, '名称', empty=True) or root.name[:120]
        key = 's_' + uuid.uuid4().hex
        source = dict(id=key, name=name, path=str(root), kind=kind)
        used = sum(row.stamp[2] for row in self.external.rows.values())
        rows, issue = _scan(source, {}, min(_MAX_TOTAL - used, _MAX_SOURCE))
        source.update(count=len(rows), issue=issue)
        self._save({**self.sources, key: source})
        self.external.sync({**self.external.rows, **rows})

    def _remove(self, data):
        key = _string(data.get('id'), 80, '来源编号')
        _check(key in self.sources, '来源已不存在')
        self._save({k: v for k, v in self.sources.items() if k != key})
        self.external.sync({k: v for k, v in self.external.rows.items() if v.source_id != key})

    def _current(self, row):
        path = Path(self.sources[row.source_id]['path']) / row.path
        try:
            return row.stamp == _stamp(_plain(path))
        except (OSError, ValueError):
            return False

    def _list(self, data):
        kind = data.get('kind')
        _check(kind in _EXTERNAL, '请选择对谈或文档')
        key = data.get('source')
        offset = _number(data, 'offset', 0)
        rows = [v for v in self.external.rows.values()
                if v.kind == kind and (not key or v.source_id == key)]
        rows.sort(key=lambda v: (-v.stamp[3], v.path.casefold(), v.id))
        return dict(items=[v.info() for v in rows[offset:offset + _PAGE]], total=len(rows))

    def _read(self, data):
        key = _string(data.get('id'), 80, '文件编号')
        row = self.external.rows.get(key)
        _check(row and self._current(row), '文件已变化或不可用，请刷新来源')
        absolute = Path(self.sources[row.source_id]['path']) / row.path
        return dict(**row.info(), absolute=str(absolute), text=row.parts[0].text, sections=[s.copy() for s in row.sections])

    def _search(self, data, cat, quotes, archive):
        query = _string(data.get('q', ''), 160, '搜索内容', empty=True)
        terms = _terms(query)
        scope = _string(data.get('scope', 'all'), 80, '搜索范围')
        lib = _string(data.get('lib', ''), 120, '库名', empty=True)
        limit = min(100, _number(data, 'limit', 36, 1))
        if not terms:
            return dict(items=[], total=0)
        pools = []
        if scope not in self.pools and not (scope == 'all' and lib):
            self._ensure()
            _check(scope == 'all' or scope in _EXTERNAL or scope in self.sources, '来源已不存在')
            pools.append(self.external)
        for name, store in (('catalog', cat), ('quotes', quotes), ('extract', archive)):
            if lib and name != 'catalog':
                continue
            if scope in ('all', name):
                pool = self.pools[name]
                _update(pool, name, store)
                pools.append(pool)
        phrase = _fold(query)

        def collect(words):
            hits = []
            for pool in pools:
                for doc in pool.candidates(words):
                    if pool is self.external and scope not in ('all', doc.kind, doc.source_id):
                        continue
                    if lib and (doc.kind != 'article' or doc.source != lib):
                        continue
                    score = _score(doc, words, phrase)
                    if score:
                        hits.append((doc, score))
            return hits

        hits = collect(terms)
        if not hits:
            concepts = _concepts(phrase)
            if concepts:
                hits = collect(concepts)
        if not hits:
            fuzzy = [_Term(t.word, fuzzy=True) for t in terms]
            if any(t.typo for t in fuzzy):
                hits = collect(fuzzy)
        broaden = data.get('broaden') is True
        if broaden:
            seen = {(doc.kind,doc.id) for doc, _ in hits}
            nearby = _memory_matches(pools,phrase,scope,lib)
            hits.extend((d,(s[0] / (s[0]+1), *s[1:])) for d,s in nearby
                        if (d.kind,d.id) not in seen)
        hits.sort(key=lambda pair: (pair[1][0], pair[0].date, pair[0].id), reverse=True)
        items = []
        total = len(hits)
        for doc, score in hits:
            if doc.source_id and not self._current(doc):
                total -= 1
                continue
            item = _result(doc, score)
            if score[0] < 1:
                item['approximate'] = True
            items.append(item)
            if len(items) == limit:
                break
        return dict(items=items, total=total)

    def handle(self, data, cat, quotes, archive):
        with _LOCK:
            _check(isinstance(data, dict), '检索请求格式有误')
            op = data.get('op')
            if op == 'search':
                return self._search(data, cat, quotes, archive)
            _check(op in ('sources', 'add', 'remove', 'refresh', 'list', 'read'), '未知检索操作')
            self._ensure()
            if op == 'list':
                return self._list(data)
            if op == 'read':
                return self._read(data)
            if op == 'add':
                self._add(data)
            elif op == 'remove':
                self._remove(data)
            elif op == 'refresh':
                self._refresh()
                for pool in self.pools.values():
                    pool.version = None
            return dict(sources=[s.copy() for s in self.sources.values()])
