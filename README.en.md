# Muse Shelf · 灵感收藏馆

[简体中文](README.md) · [Version 3.0 guide](docs/upgrade-3.0.en.md) · [Acceptance checklist](验收清单.html) · [Examples](examples/library) · [Agent skills](skills)

> **On the surface, a refined, quiet private gallery of inspiration that invites you to wander. Behind it, a local knowledge system that different agents can keep maintaining, organizing and distilling.**
>
> Distillation makes each article worth keeping. The Visual Recap skill (画画吧) makes each one easier to understand.

[**Download for Windows x64**](https://github.com/xphaotian/muse-shelf/releases/latest/download/MuseShelf-Windows-x64.zip) · [Release notes & checksum](https://github.com/xphaotian/muse-shelf/releases/latest) · [Run from source](#run-from-source)

![Muse Shelf home](docs/home.webp)

## Open the gallery

1. On Windows 10/11 x64, **extract the entire ZIP** to a writable folder. Double-click the flame icon `灵感收藏馆.exe`. Keep the adjacent configuration file and the `runtime/` and `fonts/` folders. Python is included. Microsoft Edge WebView2 Runtime and .NET Framework 4.7.2 or newer are required. The app is unsigned; verify the source and SHA-256 checksum.
2. The interface and examples are in Chinese. Press `/` and search for `IDEA_001`. Try **蒸馏** (insight card), **图解纪要** (visual recap), **原文** (source) and **对照** (side by side). Tap the heart to save a favorite or `Aa` to adjust typography. Open 图解纪要 on `IDEA_002` to try the new interactive questions and exercises.
3. **×** hides the window in the tray. Open the app again to bring it back. Right-click the tray flame to sync transcripts, open the library, restart or quit (**退出收藏馆**). Launch at login and `Ctrl + Alt + M` are opt-in.

**Coming from the browser?** Stop the old console server first. Right-click the tray icon → **从浏览器导入阅读记录**. Confirm in the browser you used before. If the default browser is wrong, leave its prompt unanswered and paste the temporary address shown in the desktop window into your old browser within three minutes. This one-time copy merges history, keeps existing desktop positions, and applies the browser’s appearance settings. The original stays intact. Favorites and archives live in `data/`.

**Try 3.0.** Open the home menu → 验收与反馈 for a local checklist. In a project, select only the materials you need, then preview the handoff and approximate token count. Local paths are opt-in.

**Home** picks up to five unarchived articles, mixing favorites, frequent reads, longer texts, illustrated pieces and surprises. Hover at the top right of the cover to pin a slot or replace the image. Shuffling keeps pinned slots. Random reading still draws from the available articles. Missing covers get local artwork. Reframe or reset a custom cover without editing the original.

**Offline typography** works without installation or network access. Article titles use locally available FangZheng QingKeBen YueSong or Lemi YueYingSong, falling back to bundled Source Han Serif SC 400. Gold headings use Source Han Serif SC 900. Body text prefers local PingFang and falls back to bundled Source Han Sans SC. Use `Aa` for Light, Regular, Medium or serif text.

**Updating:** Quit from the tray and back up `data/`, `inbox/` and custom configuration. Extract the new version to a separate folder. Copy your folders back before launching, or reuse your existing `MUSE_SHELF_DATA` location. Keep the same port. Recreate shortcuts and re-enable launch at login if you move the app. Never run two copies against the same data.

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
python -B -X utf8 serve.py
```

Open [127.0.0.1:8779](http://127.0.0.1:8779/) if necessary. Use `python3` if needed. Stop with `Ctrl+C`.

![An illustrated explanation beside the original article](docs/compare.webp)

## Add your own writing

The first launch copies `examples/` to `data/` only if `data/` does not exist. To start empty, create `data/` before the first launch. To add a library, create a file such as `data/library/Travel/TRIP_001.md` in UTF-8:

```md
# A walk through the city

<!-- 2026-06-21 | walking city -->

Three places to pause between the river and the old station.
```

The folder names the library. Use a globally unique, stable ID in the form `LETTERS_123`, with uppercase letters only. `VOICE_` is reserved. The date and space-separated tags are optional. Put media in `Travel/assets/TRIP_001/`. Edit `data/config/topics.json` for curated reading lists. The active page checks for changes about every 10 seconds.

`MUSE_SHELF_DATA` selects a separate absolute data path. `MUSE_SHELF_PORT` changes the port.

## Optional agent workflow

Use `···` in the reader to copy a prompt into a trusted local-file agent. The bundled skills work directly in the checkout. The reader itself does not call a model. The agent writes the content; scripts validate and publish it.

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

This is a single-user loopback service. Do not expose it to the public internet. Import only trusted HTML and check what a third-party agent can access. Git ignores `data/` and `inbox/`. Back up the entire `data/` folder. Browser and desktop reading histories, positions and appearance are separate. Desktop state and logs live under `%LOCALAPPDATA%\MuseShelf\8779` (per port), not in `data/`. Never add private material to the public `examples/` directory.

The samples combine short reading-note excerpts on *Oppose Book Worship*, *On Practice* and *On Contradiction* with fictional exercises. They are not reproductions of the original essays. Covers were generated for this project. The bundled Source Han fonts have separate [SIL OFL 1.1 licenses](fonts/README.md).

Code: [MIT](LICENSE). The bundled [Marked renderer](vendor/LICENSE.md) retains its original license. Run tests with `python -B -m unittest discover -s tests`.
