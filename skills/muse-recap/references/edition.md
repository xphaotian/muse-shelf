# 阅读版草稿

先读 [完整可改写示例](example.json)。用自己的原文重做，别保留示例的标题和证据。默认 2–5 节，短材料 1 节也行。每节给一个新发现，长篇或真正的合集最多 8 节。按需补充主线以外的限制。

- 顶层 tag 是小栏目名（≤16 字），kind 是类型或节选范围（≤12 字），by 是来源（≤44 字）。title ≤40 字，focus 可选，必须逐字出现在标题内。lead ≤110 字，写具体动作和问题。end ≤96 字，给一个可以做的决定。
- chapters 每节填 tag ≤12 字、title ≤36 字、intro ≤170 字、type、refs。可选 point ≤105 字，说明转折、边界或应用，勿重复本节标题。可选 focus 同上。每节一个内容模块，标签 ≤20 字、描述 ≤96 字，单据值 ≤36 字。practice 的描述会变成输入提示，reveal 可点开看解释。
- 也可把 diagrams.md 的图形对象直接作为章节，补全 tag、intro、refs。照片用 type=photo，写 path 和 caption，在 media 登记同一文件。每节先确定一条关系，再决定用什么图。相邻两节避免使用同一模块。
- 只使用新版 chapters 格式，无需 blocks。成品仍使用 muse.recap/1，renderer 为 3.0。

## 版式和插图

art 选一件与文章相关的物象。style 通常写 auto，按插图得到以下版式。可显式指定任一版式，连续同题时手选另一种构图。

| art | auto 版式 | 适用主题 |
|---|---|---|
| order | ledger | 订单、报价、商业决策 |
| file | dispatch | 文件、项目复盘、组织协作 |
| moon | tide | 月下小舟、关系、情绪 |
| peak | alpine | 山路、进阶、人生转折 |
| book | letter | 书页、阅读、写作 |
| signal | lens | 观察、技术、辨别信号 |
| talk | pop | 沟通、对话、反差 |
| garden | leaf | 培育、长期成长、习惯 |

style 也可以用 studio 手账纸，适合练习。所有文字都是纯文本，不写 HTML、脚本、样式或绘图代码。

## 原文依据

将 id、sourceHash、noteHash 从 muse.py read 首行复制。无有效新版认知卡时 noteHash 为空字符串。evidence 写 1–18 个连续原句片段，每段 6–100 字。纯素材可用空 evidence 和 media，例如 `[{"file":"image/01.jpg","where":"左下角","observation":"实际画面细节"}]`。视频注明时间点和看到的内容。每个内容单元写 refs，如 [1,3] 表示第 1 和第 3 条依据，media 排在 evidence 后面接着数。脚本校验来源、位置与文件指纹，编辑仍需确认引文确实支持本段。不要复用示例中的个人经历。

## 内容模块

items 是若干 [短标签,具体描述]。ticket 用 2–5 行并另填 stamp（≤14 字），金额、来源、设想、限制放在单据里。contrast 为同一条件下的两种做法，stage 为两种视角，各 2 行。exchange 为 2–5 段对话或内心独白。route 有 2–5 步。margin 适合 1–4 条批注。network3 固定三个角色，另填 center（≤14 字）。practice 用 2–4 个问题。reveal 用 2–5 个问答。模拟对话或转化练习要在标题或导语写明。
