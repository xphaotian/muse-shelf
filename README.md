# Muse Shelf · 灵感收藏馆

[English guide](README.en.md) · [示例馆藏](examples/library) · [配套技能](skills)

> **前台是一座精致、安静、好逛的私人灵感收藏馆；后台是一套可以由不同 Agent 持续维护、整理、蒸馏的本地知识系统。**
>
> 蒸馏让每篇文章值得留下，画画吧技能让每篇文章容易理解。

[**下载 Windows 桌面版（x64）**](https://github.com/xphaotian/muse-shelf/releases/latest/download/MuseShelf-Windows-x64.zip) · [版本与校验值](https://github.com/xphaotian/muse-shelf/releases/latest) · [从源码运行](#从源码运行)

![灵感收藏馆首页](docs/home.webp)

## 打开收藏馆

1. 在 Windows 10 / 11 x64 上将下载包**完整解压**到可写目录，双击火焰图标 `灵感收藏馆.exe`。保留旁边的 `runtime/` 和配置文件。已包含 Python，电脑需有 Microsoft Edge WebView2 Runtime 和 .NET Framework 4.7.2 或更新版本。发行包未签名，请核对来源及 SHA-256。
2. 按 `/` 搜索 `IDEA_001`，依次看 **蒸馏 → 图解纪要 → 原文 → 对照**。点心形加入精品，按 `Aa` 调整字体、字号和行宽。
3. 点 **×** 收到系统托盘，再次双击图标唤醒。右键托盘火焰可同步录音、打开知识库、重启或彻底退出。开机启动、`Ctrl + Alt + M` 唤醒默认关闭。

**从旧版切换**：先关掉旧命令行服务。右键托盘 → **从浏览器导入阅读记录**，在原浏览器确认。默认浏览器不对时，先不要回应弹窗，把桌面版显示的临时地址粘贴到原浏览器确认，3 分钟内有效。只复制一次：合并历史，保留桌面版已有的单篇进度，采用浏览器的外观。原记录不删除。精品和归档跟随 `data/`，无须重复导入。

**更新**：从托盘退出，备份 `data/`、`inbox/` 和自定义配置。解压新版到新目录，首次启动前复制回这些目录，或继续指向原来的 `MUSE_SHELF_DATA`。保持端口不变；如果换了位置，重新设置桌面快捷方式和开机启动。不要用两份应用同时修改同一份数据。

## 从源码运行

[下载源码](https://github.com/xphaotian/muse-shelf/archive/refs/heads/main.zip) 后解压。需要 Python 3.11+ 和近期版本的 Edge 或 Chrome，无需安装第三方 Python 包、Node.js、数据库或模型服务。源码不含 EXE；[桌面构建说明](desktop/README.md)。

```sh
python -B -X utf8 serve.py
```

浏览器将打开 [127.0.0.1:8779](http://127.0.0.1:8779/)。若系统命令为 `python3`，请替换上面的 `python`。按 `Ctrl+C` 停止服务。

![图解与原文对照](docs/compare.webp)

## 加入自己的内容

首次启动会将 `examples/` 复制到 `data/`，以后不会覆盖。新建 `data/library/旅行/TRIP_001.md`，保存以下 UTF-8 文本：

```md
# 一条步行路线

<!-- 2026-06-21 | 观察 城市 -->

今天从河岸走到老车站，记下三个适合停留的地方。
```

- 文件夹名就是知识库名称。文件名必须是**大写英文字母、下划线、数字**，全馆唯一；`VOICE_` 留给录音。不要复用旧编号。日期和空格分隔的标签可省略。
- 图片、视频放在同库的 `assets/TRIP_001/` 下。专题配置见 `data/config/topics.json`。页面在前台约每 10 秒检查一次，也可刷新。
- 不想要示例？第一次启动**之前**先创建空 `data/`。已有数据请先备份。可用 `MUSE_SHELF_DATA` 指定独立的绝对路径，`MUSE_SHELF_PORT` 改端口。

## 用 Agent 加工内容（可选）

阅读页 `···` 可复制提示词，交给能访问本机文件的 Agent。直接使用仓库内的技能，无需全局安装。工作台不会自动调用模型；脚本负责读取、校验和发布，判断与写作由 Agent 完成。

| 操作 | 怎么用 |
| --- | --- |
| [单篇蒸馏](skills/muse-distill/SKILL.md) | 从一篇原文生成认知卡、证据、适用边界与关系标签。 |
| [画画吧 2.0](skills/muse-recap/SKILL.md) | 按原文关系选择图形，生成离线 HTML。含 31 种结构化图形、50 个矢量图标和 9 套版式。 |
| 专题萃取 | 在「专题」选择至少两篇，填写问题，复制任务给 Agent。工作台校验成果后仅归档实际纳入的来源。支持回溯、单篇恢复和批次撤销。 |
| [微信输入法同步](skills/wetype-sync/SKILL.md) | 只读导入已导出的逐字稿和纪要，可手动同步或在前台持续监听。 |

**蒸馏、重做图解都不会归档。** 归档不会删除文件，仍可全局搜索。

## 同步微信输入法录音

把已导出的内容按 `inbox/每条录音的文件夹/transcript.txt` 放好，同级可选 `recap.html`，均为 UTF-8。也可将 `MUSE_SHELF_WETYPE` 设为已有明文导出的父目录。点击 **声音 → 同步录音**，或运行：

```sh
python -B -X utf8 wetype_sync.py          # 单次同步
python -B -X utf8 wetype_sync.py --watch  # 每 30 秒检查一次，Ctrl+C 停止
```

导入器按来源文件夹路径区分录音；重复导入只更新变化的文件。移动或改名会产生新条目。不会删除原件或因来源消失而删除已导入的记录。此项目仅处理**已导出的明文**，不读取客户端内部存储，不捆绑第三方导出器或后台服务。兼容的独立上游项目：[wetype-voice-notes](https://github.com/SHN-SHiNe/wetype-voice-notes)。

## 隐私、备份与许可

- 仅绑定本机回环地址，供个人使用。不要暴露到公网。仅导入可信 HTML。交给外部 Agent 前检查材料和本机路径是否适合共享。
- `data/` 和 `inbox/` 已被 Git 忽略。备份请复制整个 `data/`；浏览器与桌面版分别保存阅读进度、历史和外观。桌面版的本机配置、阅读状态和日志在 `%LOCALAPPDATA%\MuseShelf\8779`（按端口区分），不包含在 `data/` 中。不要把私人内容放到公开的 `examples/`。
- 样例引用了《反对本本主义》《实践论》《矛盾论》的**阅读笔记片段**，配以新编应用示例，并非原著全文或逐字引文。封面为本项目生成的插画。字体使用本机回退，不分发字体文件。
- 代码按 [MIT](LICENSE) 发布。内置 Markdown 渲染器 [Marked](vendor/LICENSE.md) 保留原许可。运行测试：`python -B -m unittest discover -s tests`。
