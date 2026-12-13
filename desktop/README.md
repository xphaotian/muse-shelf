# Windows desktop / Windows 桌面构建

The launcher is a WinForms window over an in-process WebView2 control. It starts the same `serve.py` used by the browser, with a hidden console and an ownership pipe. Closing the window hides it. Quitting closes the pipe; a service started independently is never terminated. Only one window runs per port. The desktop reads the same library and favorites as the browser, but has separate WebView storage under `%LOCALAPPDATA%\MuseShelf\<port>`.

在 Windows x64 上，使用 Python 3.11+ 和系统 .NET Framework C# 编译器，从项目根目录执行以下命令。第一条在本地生成 EXE；第二条从已提交的 Git HEAD 导出干净的发布包，不打包工作区中的个人资料。运行窗口需要 WebView2 Runtime。

On Windows x64 with Python 3.11+ and the .NET Framework C# compiler, run from the project root:

```powershell
# Build in place from the current sources
python -B -X utf8 desktop/build.py
# Package the committed sources from a clean Git export
python -B -X utf8 desktop/build.py --package MuseShelf-Windows-x64.zip
```

The initial build downloads the pinned CPython embedded distribution and Microsoft WebView2 SDK. Both archives are checked against SHA-256 before extraction. Keep the launcher, its `.exe.config`, `runtime/`, `fonts/` and other application assets together. Packaging validates both [offline fonts and their licenses](../fonts/README.md) against pinned SHA-256 hashes. Runtime licenses ship in `runtime/LICENSE.txt`, `runtime/WebView2-LICENSE.txt` and `runtime/WebView2-NOTICE.txt`. No browser profile, SDK cache, installed fonts, local test output, or working copy of `data/` is needed to build a release. Review the tracked files before publishing; do not commit personal data.

发布前检查：解压至新目录，启动、重复打开、收起、唤醒、从托盘退出；确认进程退出后本机端口释放。再用独立测试数据核对导入、阅读记录、图解和归档。不要将测试数据或私人配置加入 Git。
