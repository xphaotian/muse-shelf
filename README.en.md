# Muse Shelf 5.5 · 灵感收藏馆

[简体中文](README.md) · [Start with Zabu / upgrade](docs/upgrade-5.5.en.md) · [Muse Visual guide](灵感素材馆使用说明.md#english) · [Acceptance checklist](验收清单.html) · [Examples](examples/library) · [Agent skills](skills)

> **On the surface, a refined, quiet private gallery of inspiration that invites you to wander. Behind it, a local knowledge system that different agents can keep maintaining, organizing and distilling.**
>
> Distillation makes each article worth keeping. The Visual Recap skill (画画吧) makes each one easier to understand.

**5.5 · Read first, collect by choice.** Right-click a PDF in Windows → **Open with** → select `灵感收藏馆.exe` from the full edition. No need to start the app, create a library, change defaults or configure an assistant first.

- **Start with a blank file.** In the desktop app with a library configured, open an empty `.md` or `.markdown` file and click 开始写作. Pause to save to the original, or use Ctrl+S. Autosave will not overwrite existing text with an empty document.
- **Read without distractions.** In the book reader, leave the pointer still for 45 seconds to hide the top, bottom and side controls. Scrolling does not reveal them; move the mouse or pin the controls. The article flame now sits lower on the same axis as the editing tools.
- **Folders and projects.** Use ＋ under 全部馆藏 to link local folders. Manage, hide or unlink them under 馆藏管理. In 项目, use 只看改动 to compare Markdown with your last acknowledged version.
- **♡ 点赞** means “I like this”. **☆ 收藏** saves a local copy of an outside document. Switch on both for **收藏 → 精品**. Existing favorites and albums carry over.
- **阅读足迹** (history) follows 项目, or moves to More on narrow windows. Clearing it does not remove your collection.
- Pin the top and right toolbars together, or leave them out of the way. Back returns to your list; Home opens the gallery or first-run screen. Try green paper and adjustable text widths under **Aa**.

## Start with WorkBuddy · Windows x64

Paste the entire block into one normal WorkBuddy desktop task. It can handle download and setup where permitted. **You confirm your own room and chat.** Already installed? [Upgrade without losing data](docs/upgrade-5.5.en.md#upgrading).

```text
Help me install Muse Shelf 5.5 for the first time on Windows x64. Download only MuseShelf-Windows-x64.zip and SHA256SUMS.txt from https://github.com/xphaotian/muse-shelf/releases/tag/v5.5. Verify the matching SHA-256 before extracting everything into a new writable folder. Stop for upgrade instructions if there is an existing library.
In MuseShelf follow docs/upgrade-5.5.en.md. Run runtime\python.exe -B -X utf8 install_zabu.py to install muse-zabu. Use 维护/扎布专家.txt verbatim to create my private 藏书人｜扎布 expert. Check name conflicts; never overwrite. Do not launch the app or backend, elevate privileges, disable protections, read my files, fill in a receipt or schedule tasks. Give me the folder path. I will double-click 灵感收藏馆.exe in Windows Explorer. Then guide me through setup, sending the start message and 核对并连接.
```

[Step-by-step tutorial](docs/upgrade-5.5.en.md) · [Private expert template](维护/扎布专家.txt) · [Zabu guide](skills/muse-zabu/SKILL.md)

Open the flame → 更多 → 专属对话 → 生成启动词. Send that message in your private expert chat, pin the unique title, paste the last line of the reply into Shelf and select **核对并连接**. For offline reading, skip WorkBuddy and download the full app below.

## Choose one download · Windows x64

| What you want to do | Download 5.5 | After extraction, open |
| --- | --- | --- |
| Read books, PDFs and Word files, highlight, build projects and collect images and videos | [Muse Shelf · Full](https://github.com/xphaotian/muse-shelf/releases/download/v5.5/MuseShelf-Windows-x64.zip) | `灵感收藏馆.exe` |
| Organize visual references and your own AI creations | [Muse Visual · Standalone](https://github.com/xphaotian/muse-shelf/releases/download/v5.5/MuseVisual-Windows-x64.zip) | `灵感素材馆.exe` |

**Muse Shelf already includes the visual boards.** Muse Visual runs on its own, without the article index. They use separate storage by default. Both portable packages include Python and offline fonts. The interface is in Chinese.

[Release notes and SHA-256](https://github.com/xphaotian/muse-shelf/releases/tag/v5.5) · [Upgrading](docs/upgrade-5.5.en.md) · [Run from source](#run-from-source)

![Muse Shelf home](docs/home.webp)

## Open the gallery

1. On Windows 10/11 x64, **extract the entire ZIP** to a writable folder. Double-click the flame icon `灵感收藏馆.exe`. Keep the adjacent configuration file and the `runtime/` and `fonts/` folders. Python is included. Microsoft Edge WebView2 Runtime and .NET Framework 4.7.2 or newer are required. The app is unsigned; verify the source and SHA-256 checksum.
2. To read a file, press Ctrl+O. To try the samples, accept the default library or choose an external empty folder. Keep the samples checked for this walkthrough. Press `/` and search for `IDEA_001`. Try **蒸馏** (insight card), **图解纪要** (visual recap), **原文** (source) and **对照** (side by side). Tap both the heart and star to add a favorite or `Aa` to adjust typography. Open 图解纪要 on `IDEA_002` to try the new interactive questions and exercises.
3. **×** hides the window in the tray. Open the app again to bring it back. Right-click the tray flame to sync transcripts, open the library, restart or quit (**退出收藏馆**). Launch at login and `Ctrl + Alt + M` are opt-in.

**Coming from the browser?** Stop the old console server first. Right-click the tray icon → **从浏览器导入阅读记录**. Confirm in the browser you used before. If the default browser is wrong, leave its prompt unanswered and paste the temporary address shown in the desktop window into your old browser within three minutes. This one-time copy merges history, keeps existing desktop positions, and applies the browser’s appearance settings. The original stays intact. Favorites and archives live in `data/`.

**Try 5.5.** Open the home menu → 验收与反馈 for a local checklist. In a project, select only the materials you need, then preview the handoff and approximate token count. Local paths are opt-in.

**Home** picks up to five unarchived articles, mixing favorites, frequent reads, longer texts, illustrated pieces and surprises. Hover at the top right of the cover to pin a slot or replace the image. Shuffling keeps pinned slots. Random reading still draws from the available articles. Missing covers get local artwork. Reframe or reset a custom cover without editing the original.

**Offline typography** works without installation or network access. Article titles use locally available FangZheng QingKeBen YueSong or Lemi YueYingSong, falling back to bundled Source Han Serif SC 400. Gold headings use Source Han Serif SC 900. Body text prefers local PingFang and falls back to bundled Source Han Sans SC. Use `Aa` for Light, Regular, Medium or serif text.

**From 5.1, 5.0, 4.5, 4.4, 4.3 or the 03 trial:** Save and quit from the tray. [Back up and upgrade](docs/upgrade-5.5.en.md#upgrading) without changing the data path, port or profile. Use only the standard launcher. No trial patch or new expert needed.

## Reading room, quotes and Zabu

Open **书架** from the main navigation. To read a local file, press **Ctrl+O** (Ctrl+Alt+O still works) or drop a file onto Home. Ctrl+Shift+O browses a Markdown folder. Esc returns to the gallery. Select the same file again to resume. Save a passage to 金句, return to its source, or review what will go to your private expert before sending. Browser mode is copy-only.

- Read unencrypted EPUB 2/3, MOBI, compatible AZW/AZW3, FB2, FBZ, FB2.ZIP, CBZ and TXT. Use an available outline or adjust reflowable text.
- Zoom, jump and select existing PDF text. DOCX/DOCM reflow headings, tables and common embedded images; classic DOC is body text only.
- Books stay local and read-only. Only an explicit star saves a copy. No Office installation needed. See [limits and upgrades](docs/upgrade-5.5.en.md) and [open-source components](维护/reader/README.md).

**Access denied on window.pid?** Both launchers no longer depend on that file. Quit the old app and extract a fresh Windows ZIP to a writable folder. No need to delete your profile or run as administrator.

## Visual boards, AI assets and Markdown editing

Choose **素材** in the main navigation. The gallery adapts to your window. Reading width stays under the Aa control.

![Muse Visual showing the project's public illustrations in the AI library](docs/visual.png)

- Each direct subfolder of `data/图片素材/` is a reference board. Drag in images and videos, file them from 采集箱 (inbox), or link one picture to several boards. The heart marks a favorite independently. Use 收进素材馆 in the article image viewer to add one picture or its whole set.
- Numbered pictures such as `Forest (1).webp` and `Forest (2).webp` form a set. A matching Markdown file supplies its caption. The first picture’s caption can be shared. Hover at the right edge for text and SREF codes. Pin the panel, scroll tall images or compare two side by side.
- The optional Inspiration Collector browser extension works independently. In 画板与目录, grant access to the 图片素材 folder and enable 采集到画板. Ordinary downloads stay separate. Without permission, move the entire group containing `muse.json` from `Downloads/灵感收集器-画板待搬入/图片素材/` into your board. The active gallery checks for changes about every six seconds.
- 局部收藏 saves a PNG with a link back to its source. Select several pictures for 情绪板 (moodboard), arrange them, choose reference roles, copy the brief and export a PNG. Visual matching uses local color and composition analysis.
- AI 资产库 stores your images and videos in `data/AI资产库/`. Record the model, prompt and notes. Playback depends on available codecs. Replace `data` with your configured data folder when using `MUSE_SHELF_DATA`. Back up both media folders and the personal data folder.
- Hover to preview a video, click to loop it and scroll between videos. Save a frame as a cover or add it to a moodboard. Mark a clip with I / O. Copy a storyboard brief or shot analysis prompt. MP4 export, embedded poster extraction and fallback playback require optional FFmpeg and FFprobe. See the [visual guide](灵感素材馆使用说明.md#english).
- Deleting a local asset moves the source file to the Windows Recycle Bin after confirmation. Ctrl+Z restores the last batch while the app is running. Use 隐藏素材 to hide an item without moving it.
- After creating a library, use the brush to edit formatted Markdown directly. Changes write to the source after about one second of inactivity. Use Ctrl+S to save immediately or 历史 for the last ten backups. Compare conflicting versions before saving. Library backups live in `个人数据/.md-editor-backups/`. The desktop picker preserves Markdown editing and filing. Browser file selection gives a read-only preview; paste a local Markdown path in 临时阅读 for article tools.

## From collecting to reuse

- **Find** material with two keywords. Add read-only text or conversation folders under 检索来源. Files stay in place.
- **Collect** articles, excerpts, quotes and ideas in a project. Filter media by color, compare images and add up to 12 items at once.
- **Hand off** only the items you select. Preview excerpts, full text, source indexes or custom text. Copy or export a ZIP. Nothing is sent to a model automatically.
- **Publish privately** under ··· → 私人出版. Save a quote poster, Markdown or an offline HTML edition. Use the browser's print dialog to save a PDF.

![Quote poster editor](docs/poster.webp)

## Quotes

Select text in the reader and choose **收为金句** for a quick capture. Use **编辑后收录** to keep the original alongside a shorter version. You can also add text on **金句**. Search by text, context, source or tag. Click the linked source to revisit a passage without replacing the saved reading position. In immersive mode, use the arrow keys to browse and Escape to exit.

Quick captures live in `data/金句/金句待整理.md`. Select one or two registered tags to promote a capture to `data/金句/金句库.md`. Keep both files and `data/个人数据/金句定位.json` together when backing up. The app checks for file changes while open. Local agents should preserve the original text and attribution, check for duplicates, append and verify the tagged row before retiring a draft. Removed quotes are backed up in `data/个人数据/金句回收站/`. Quote capture is independent of article archiving.

## Run from source

[Download the source ZIP](https://github.com/xphaotian/muse-shelf/archive/refs/heads/main.zip) and extract it. Use Python 3.11+ and a recent Edge or Chrome. No pip packages, Node.js, database or model account required. Source archives do not contain an EXE; see the [desktop build notes](desktop/README.md).

```sh
python -B -X utf8 serve.py         # Full edition
python -B -X utf8 serve_visual.py  # Or standalone on 127.0.0.1:8789
```

Open [Shelf on port 8779](http://127.0.0.1:8779/) or [Visual on port 8789](http://127.0.0.1:8789/). Use `python3` if needed. Stop with `Ctrl+C`.

![An illustrated explanation beside the original article](docs/compare.webp)

## Add your own writing

The desktop app offers examples at first launch. The source CLI seeds the default data folder only when missing. To start empty, create `data/` before the first launch. To add a library, create a file such as `data/library/Travel/TRIP_001.md` in UTF-8:

```md
# A walk through the city

<!-- 2026-06-21 | walking city -->

Three places to pause between the river and the old station.
```

The folder names the library. Use a globally unique, stable ID in the form `LETTERS_123`, with uppercase letters only. `VOICE_` is reserved. The date and space-separated tags are optional. Put media in `Travel/assets/TRIP_001/`. Edit `data/config/topics.json` for curated reading lists. The active page checks for changes about every 10 seconds.

`MUSE_SHELF_DATA` selects a separate absolute data path. `MUSE_SHELF_PORT` changes the port.

## Optional agent workflow

Use `···` in the reader to copy a prompt into a trusted local-file agent. The bundled skills work directly in the checkout. The reader itself does not call a model. The agent writes the content; scripts validate and publish it.

- [Zabu](skills/muse-zabu/SKILL.md): reading assistance, local notes and optional journaling. No scheduled jobs by default.
- [Distill](skills/muse-distill/SKILL.md): one card per source, including evidence, applicability and differences from related entries.
- [Illustrate 3.0](skills/muse-recap/SKILL.md) creates offline chapters with exercises, source references and support for legacy recaps. It includes 31 diagram types, 50 vector icons and nine layouts.
- **专题** (topics): select at least two sources, ask a question and copy the task prompt. Only sources included in a validated synthesis are automatically archived. Reopen a source from the report, restore an individual item or undo the batch. Single-article processing never changes archive status.
- [WeType sync](skills/wetype-sync/SKILL.md): import existing plain-text exports without changing the originals.

## Import WeType recordings

Put each exported recording in `inbox/<recording>/transcript.txt` with an optional sibling `recap.html`, both UTF-8. Alternatively, set `MUSE_SHELF_WETYPE` to the parent of your exported folders. Select **声音 → 同步录音** or run:

```sh
python -B -X utf8 wetype_sync.py
python -B -X utf8 wetype_sync.py --watch
```

The watcher checks every 30 seconds until `Ctrl+C`. Repeated imports update changed files only. IDs are based on folder paths; moving a source creates a new entry. Missing sources do not delete prior imports. The adapter reads **plain exports only**, not the client's internal storage. No third-party exporter or background service is bundled. Compatible standalone upstream: [wetype-voice-notes](https://github.com/SHN-SHiNe/wetype-voice-notes).

## Privacy and license

This is a single-user loopback service. Do not expose it to the public internet. Import only trusted HTML and check what a third-party agent can access. Git ignores `data/`, `inbox/`, `收藏夹/` and the pre-library `.muse-reading/`. Back up these folders, your actual data root and any custom collection locations. Restore to the same paths. Browser and desktop reading histories, positions and appearance are separate. Desktop state and logs live under `%LOCALAPPDATA%\MuseShelf\8779` (per port), not in `data/`. Never add private material to the public `examples/` directory.

The samples combine short reading-note excerpts on *Oppose Book Worship*, *On Practice* and *On Contradiction* with fictional exercises. They are not reproductions of the original essays. Covers were generated for this project. The bundled Source Han fonts have separate [SIL OFL 1.1 licenses](fonts/README.md).

Code: [MIT](LICENSE). Bundled [Marked, ProseMirror, DOMPurify, KaTeX and highlight.js](vendor/) retain their own licenses. Run tests with `python -B -m unittest discover -s tests`.
