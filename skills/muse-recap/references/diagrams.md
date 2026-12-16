# 选图与可复制的图形对象

选取符合原文关系的示例，替换内容。3.0 在章节对象中补齐 tag、intro 和 refs，再放入 chapters。2.0 草稿沿用 blocks。所有示例只演示语法，不是待处理文章的证据。图的方向、轻重、连线和先后也都是陈述。若原文只给并列项，不画因果、趋势或闭环。一个场景说清楚就停，不要凑图数。

通用：`title` 提问或给阅读线索，≤36 字；`caption` 可选图注，≤68 字；`point` 可选≤70 字，帮读者看见一个条件或反例。短标签尽量 2–6 个汉字，放不下就缩成词组，把解释移到图外。顺序编号均从 1 开始。只填这些数据，不写 SVG、脚本、样式或外链。数字图的 `basis` 替代 `caption`。


## 优先识别的四类关系

- **balance** 两种选择的代价或优先级。`heavier` = `left` / `right` / `equal`，重的一端下沉；两侧 `label`、`description` 必填，`outcome` 可同时省略。砝码只示意轻重，不代表倍数。作者没有比较轻重时改 `compare`。
- **hub** 谁围绕谁工作。`center` ≤7 个汉字；`boundary` 写系统或范围；`items` 为 2–8 个同级节点，左右交替。无方向，不表示流程。
- **curve** 原文明确有起落、没有数值。3–7 个 `[阶段,解释,示意高度]`，每个短语建议≤4 字；高度 0–5 的整数仅供构图，`highlight` 可选。图上自动注明非实测；只有先后时用 `roadmap`。
- **story** 原文有人、有动作、有转折。`people` 两人按左右排列；气泡指向左侧，`speech` ≤9 字，写动作概述或真实短句；`icon` 可选；`items` 为 2–6 个动作，自左向右逐行阅读。不能把个案结果写成承诺。

```json
{"type":"balance","title":"不做 AI，和销售停工，哪件事更难承受？","left":{"label":"AI 降本增效","description":"锦上添花","outcome":"暂时不做，业务照常"},"right":{"label":"业务停摆","description":"不能冒的险","outcome":"销售撂挑子，业务就停了"},"heavier":"right"}
```

```json
{"type":"hub","title":"模型之外，谁在支撑执行？","center":"模型","boundary":"Agent Harness · 执行支持系统","items":["运行环境","工具设计","上下文管理","任务状态","错误恢复","结果验证"]}
```

```json
{"type":"curve","title":"势的六个阶段，哪一段容易被看错？","highlight":5,"items":[["初难知","萌芽难察",1],["二多誉","崭露获誉",3],["三多凶","风险挑战",2],["四多惧","谨慎行事",1],["五多功","成功收获",5],["上易知","趋势衰退",1]]}
```

```json
{"type":"story","title":"从电梯里搭话，到办公室里聊了一小时","people":["创业者","投资人"],"speech":"介绍业务","icon":"office","items":["电梯里搭话","受邀去办公室","聊了一个小时","拿到天使轮"]}
```


## 动作与隐喻

`iconflow` 取 2–5 个 `[图标名,动作]`。下列其余七图均用两个标签：`iceberg` 表象/隐层，`lever` 施力/结果，`bridge` 起点/终点加 `via`，`reservoir` 流入/流出加存量 `center`，`venn` 两集合加 `shared` 交集，`bottleneck` 入口/出口加 `limit` 限制，`gears` 两个互相带动的环节。隐喻不暗示实际大小或比例。

```json
{"type":"iconflow","title":"验证一个猜想","items":[["bulb","提出猜想"],["search","寻找证据"],["pen","修正结论"]]}
```

```json
{"type":"iceberg","title":"看得见的延误，藏在水下的等待","items":["发货延误","等三人确认"]}
```

```json
{"type":"lever","title":"小改动撬动大结果","items":["统一模板","少做重复工作"]}
```

```json
{"type":"bridge","title":"从读过到能用","via":"脱稿讲给别人听","items":["读过","能用"]}
```

```json
{"type":"reservoir","title":"待办为什么越来越多？","center":"待办任务","items":["新需求","已交付"]}
```

```json
{"type":"venn","title":"两种条件的交集","shared":"选题","items":["读者想看","我有经验"]}
```

```json
{"type":"bottleneck","title":"订单卡在哪里？","limit":"打包人手","items":["收到订单","寄出包裹"]}
```

```json
{"type":"gears","title":"两种能力互相带动","items":["提问","倾听"]}
```


## 层次、反馈与约束

每图 3–5 个标签。`pyramid`、`funnel` 自上而下；`stairs` 从左到右；`target`、`rings` 从外到内；`tree` 根节点 `center` 分出各项。`flywheel` 另填 `center`，仅用于末项会推动首项的反馈。`bucket` 的 `weak` 指向有依据的短板。

```json
{"type":"pyramid","title":"从材料到判断","items":["判断","证据","原始材料"]}
```

```json
{"type":"funnel","title":"筛选的三道门","items":["初选","复核","入选"]}
```

```json
{"type":"stairs","title":"练习的三个台阶","items":["模仿","独立完成","教会别人"]}
```

```json
{"type":"target","title":"从外圈找到重点","items":["候选","相关","核心"]}
```

```json
{"type":"rings","title":"由大到小看组织","items":["公司","团队","小组"]}
```

```json
{"type":"tree","title":"预算分到哪里？","center":"项目预算","items":["制作","发行","售后"]}
```

```json
{"type":"flywheel","title":"反馈怎样回到下一轮？","center":"迭代","items":["试讲","收到反馈","改稿","再次练习"]}
```

```json
{"type":"bucket","title":"哪一环拖慢交付？","weak":3,"items":["选题","拍摄","剪辑","发布"]}
```


## 关系与路线

`matrix` 填 `x`、`y` 两个轴的正方向，依次左上、右上、左下、右下。可选 `highlight` 为 1–4 的一个重点象限，默认不强调。`roadmap` 3–6 步；`network` 3–6 个节点，`edges` 为 1–14 条不重复的无向边，每条 `[编号,编号]`；`lanes` 两个角色 2–5 行，每行两个同步动作；`converge` 2–4 个输入汇入 `center`。复杂网络优先取有解释力的子图。

```json
{"type":"matrix","title":"按影响和难度拆解任务","x":"影响更大","y":"难度更高","items":["长期计划","重点攻关","顺手处理","优先执行"]}
```

```json
{"type":"roadmap","title":"第一次上台前","items":["写稿","试讲","演练","上台"]}
```

```json
{"type":"network","title":"三个角色如何协作？","edges":[[1,2],[2,3],[1,3]],"items":["负责人","现场同事","外部顾问"]}
```

```json
{"type":"lanes","title":"先听完，再回应","people":["讲述者","倾听者"],"items":[["讲述经历","听完再开口"],["补充细节","确认理解"]]}
```

```json
{"type":"converge","title":"哪些线索共同支持判断？","center":"需求判断","items":["客户访谈","使用记录","回访意见"]}
```


## 可查的数据

`columns` 比较类别，`line`、`area` 用于按顺序、等间隔且可比较的数据。每图 2–6 组 `[名称,非负数]`，至少一个非零；`unit` 与 `basis` 必填。百分比使用 `%`，按 40 而非 0.4 填 40%。`donut`、`portion` 只画同一个整体中互斥且完整的比例，合计 100%。核对每个数的原句、单位、对象、分母和时间；脚本只查数值出现，不能核实含义。不要用推算、拼接或抽样片段假装完整统计。无数字时回到关系图。

```json
{"type":"columns","title":"比较两期占比","unit":"%","basis":"演示数据：40% 和 60%，实际使用时须换成原文同口径占比。","items":[["上月",40],["本月",60]]}
```

```json
{"type":"line","title":"两期占比走势","unit":"%","basis":"演示数据：40% 和 60%，实际使用时须换成原文同口径占比。","items":[["上月",40],["本月",60]]}
```

```json
{"type":"area","title":"两期占比的变化","unit":"%","basis":"演示数据：40% 和 60%，实际使用时须换成原文同口径占比。","items":[["上月",40],["本月",60]]}
```

```json
{"type":"donut","title":"两类读者的构成","unit":"%","basis":"演示数据：40% 和 60%，实际使用时须换成原文同口径占比。","items":[["新客",40],["老客",60]]}
```

```json
{"type":"portion","title":"整体如何拆分？","unit":"%","basis":"演示数据：40% 和 60%，实际使用时须换成原文同口径占比。","items":[["新客",40],["老客",60]]}
```


## 受限自定义画布（最后选择）

预制图都不合适且能检查预览时才用 `canvas`。画布 540×320，原点左上。`shapes` 按绘制顺序 2–40 行 `[类型,x,y,内容,色名]`，坐标为整数。`text` 居中短句，至少一行；`icon` 给图标名；`circle` 给半径 1–150；`box` 给右下角 `[X,Y]`；`line`、`arrow` 给终点 `[X,Y]`。色名只选 `ink accent soft muted second paper line`。检查叠压、边缘和深色对比；脚本能拦越界，不能判断所有遮挡。

```json
{"type":"canvas","title":"一个想法如何存下来？","shapes":[["circle",120,132,62,"soft"],["icon",120,132,"bulb","accent"],["text",120,232,"灵感","ink"],["arrow",203,132,[337,132],"muted"],["box",352,70,[488,194],"soft"],["icon",420,132,"book","second"],["text",420,232,"写进笔记","ink"]]}
```

## 可用图标名

`person group chat mail phone laptop desk store factory office box cart bag coin wallet chart up down road pin flag compass seed tree sun cloud water book note pen bulb search eye clock calendar camera video chip data tool link check alert lock key heart battery cup gift map`
