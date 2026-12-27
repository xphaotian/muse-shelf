# Windows desktop / Windows 桌面构建

Each launcher is a WinForms window over an in-process WebView2 control. It starts the same `serve.py` or `serve_visual.py` used by the browser, with a hidden console and an ownership pipe. Closing the window hides it. Quitting closes the pipe; a service started independently is never terminated. Only one window runs per port. The desktop reads the same library and favorites as the browser, but has separate WebView storage under `%LOCALAPPDATA%\MuseShelf\<port>`.

在 Windows x64 上，使用 Python 3.11+ 和系统 .NET Framework C# 编译器，从项目根目录执行以下命令。第一条在本地生成两个 EXE；第二条从同一个 Git HEAD 导出两个干净的发布包，不打包工作区中的个人资料。运行窗口需要 WebView2 Runtime。

On Windows x64 with Python 3.11+ and the .NET Framework C# compiler, run from the project root:

```powershell
# Build in place from the current sources
python -B -X utf8 desktop/build.py
# Package the committed sources from a clean Git export
python -B -X utf8 desktop/build.py --package MuseShelf-Windows-x64.zip --visual-package MuseVisual-Windows-x64.zip
```

The initial build downloads the pinned CPython embedded distribution and Microsoft WebView2 SDK. Both archives are checked against SHA-256 before extraction. Keep the launcher, its `.exe.config`, `runtime/`, `fonts/` and other application assets together. Packaging validates both [offline fonts and their licenses](../fonts/README.md) against pinned SHA-256 hashes. Runtime licenses ship in `runtime/LICENSE.txt`, `runtime/WebView2-LICENSE.txt` and `runtime/WebView2-NOTICE.txt`. No browser profile, SDK cache, installed fonts, local test output, or working copy of `data/` is needed to build a release. Review the tracked files before publishing; do not commit personal data.

发布前检查：解压至新目录，启动、重复打开、收起、唤醒、从托盘退出；确认进程退出后本机端口释放。再用独立测试数据核对导入、阅读记录、图解和归档。不要将测试数据或私人配置加入 Git。


## 版本与文件范围 / Release boundaries

两个包共用一个 Git 标签。发布前核对 `VERSION` 和 `Shelf.Release`，采用一位小数（如 `5.5`）。在 Git 上提交审核过的源码，再制作发布包。独立版使用 [文件清单](独立版文件.py) 从干净副本取文件，不带文章、示例、编辑器、技能或用户设置。两个程序分别启动自己的入口，默认不共享个人数据。

Both packages use one Git tag. Match `VERSION` with `Shelf.Release` before building. The visual-only package is assembled from an explicit allowlist in a clean export. It runs without the catalog, article editor, samples, skills or user settings. The source checkout can build both launchers. The full ZIP starts Muse Shelf and includes its visual boards under 素材. The standalone ZIP starts Muse Visual.

As of 3.5, a named event owns single-instance activation. An optional session-only memory mapping assists foreground activation; no PID file is read or written. A WebView profile write check uses a unique, delete-on-close probe. The tray reports a fallback profile without moving existing records. See [profile recovery](../docs/upgrade-3.5.en.md).

5.5：桌面关联目录须先经系统选择与用户确认，只读句柄保留在此桌面配置。升级时保留整个配置和端口；不要把目录授权文件打包。

## 5.5 · 自由阅读 / Direct file opening

只有完整版接收 Windows「打开方式」和单文件拖入。请求按程序实际目录区分，冷启动直接交接，已在运行则唤醒。未建馆时以只读文件交接；已建馆的 Markdown 沿用本机文章通道。不要将 `收藏夹/`、`.muse-reading/`、个人数据或桌面配置加入 Git。

Test both first launch and an existing library with disposable files. Check that a like does not copy a document and that a star creates just one local copy. Keep the data root, port and existing WebView profile when upgrading. The launcher does not change Windows associations.

    python -B -X utf8 -m unittest discover -s tests
    node --test tests/open-file.test.cjs tests/reader-nav.test.cjs

## 4.5 · 统一打开文件 / One file picker

完整版的「打开文件」、Ctrl+O 与旧的 Ctrl+Alt+O 共用 `books/launch.js`。桌面 Markdown 通过 WebView2 的文件对象桥接保留原路径，其他读物只交给本地阅读器。不要把电子书路径发给只支持 Markdown 的临时阅读服务。目录浏览与书房批量关联仍分开。

Run `node --test tests/open-file.test.cjs` to check selection, cancellation, shortcuts and routing without accessing a real library.

## 4.4 · 桌面启动 / Desktop startup

从文件夹双击正式入口，不在安装工具中代启。两版都先校验目录与后台进程，首次导航直达本地根页。仅临时故障复核后重试一次（完整版 index.html、独立版 visual.html）。成功不依赖网页发消息；失败不重置用户配置。右键托盘火焰可复制本次诊断。完整版可复用同一安装目录的独立服务，不接管其生命周期；独立版仍要求独占端口。

Run the following offline checks after building or from the full Windows ZIP. They replay navigation IDs, timeouts, retries, process loss and recovery in both editions without launching a browser or reading personal data.

    powershell.exe -NoProfile -NonInteractive -STA -File .\tests\Test-Startup.ps1

## WorkBuddy

完整版需保留同一版本的 `desktop/ReadingTask.ps1` 和 `desktop/ReadingControls.cs`。不能核对时只复制，不更改执行策略。离线检查不会打开客户端或发送内容：

    powershell.exe -NoProfile -NonInteractive -STA -File .\desktop\Test-ReadingTask42.ps1
    node --test tests/zabu-core.test.cjs tests/zabu-handoff.test.cjs

Run the Windows checks after building in place or in the extracted full ZIP. Keep the two desktop helpers together. Neither the skill nor the helpers are required by Muse Visual.
