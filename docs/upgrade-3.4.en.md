# Muse Shelf and Muse Visual 3.4

[中文](upgrade-3.4.md) · [Downloads and checksums](https://github.com/xphaotian/muse-shelf/releases/tag/v3.4) · [3.0 guide](upgrade-3.0.en.md)

## Pick one package

- **MuseShelf-Windows-x64.zip** includes the reader, quotes, topics, projects and visual boards. Existing Shelf users can open 素材 from the top bar.
- **MuseVisual-Windows-x64.zip** runs independently. Open `灵感素材馆.exe` to organize images, videos and AI creations. You can start with empty folders. See the [standalone guide](../灵感素材馆使用说明.md#english).

Both portable packages include Python and offline Source Han fonts. Windows 10/11 x64 requires WebView2 and .NET Framework 4.7.2 or later. The executables are unsigned. Check the release hashes before opening them.

## Changes since 3.0

- **Boards** map to top-level folders inside 图片素材 for references and AI资产库 for your own creations. Article images appear only when collected. Previously imported images remain available.
- **Images** support numbered sets, optional captions and prompts, long-image reading, click-to-zoom, side-by-side comparisons, saved crops and moodboards. Click a blank margin to close.
- **Videos** preview on hover and loop on open. Scroll to skip stills or use the arrow keys for all media. Capture frames, set covers, return to a timestamp, bookmark clips or copy a storyboard or shot-analysis brief. Nothing is submitted to a model automatically. Optional FFmpeg and FFprobe enable embedded cover extraction, fallback playback and MP4 export.
- **Editing and windows** include formatted Markdown editing with autosave, conflict checks and ten previous versions in Shelf. The desktop window fits the current monitor’s working area. The Shelf menu closes about 0.3 seconds after the pointer leaves.
- **Recovery** shows up to 12 source files for confirmation before moving them to the Windows Recycle Bin. Ctrl+Z restores the previous batch. Each library keeps 50 batches during the session. After quitting, restore from the Recycle Bin. Deletion requires a local fixed disk with hard-link and Recycle Bin support. Use 隐藏素材 to hide an item while keeping the file in place.

## Keep your data

1. Quit from the system tray. Back up `data/`, `inbox/`, custom settings and the desktop state in `%LOCALAPPDATA%\MuseShelf\8779`. Substitute your actual data path and port.
2. Extract to a new writable folder. Restore the folders **before first launch** or keep the existing `MUSE_SHELF_DATA` location. Keep the port unchanged. Refresh shortcuts and startup settings if the app moved.
3. Check progress, favorites, archives and imported pictures. A copy on a different drive may have different file identifiers. Keep your previous installation and backup until verified. Run one application at a time against the same data.
4. Muse Visual defaults to `我的素材/` and `个人数据/`. Preserve both folders, any external media and optional `素材目录.txt`. See [storage options](../灵感素材馆使用说明.md#english) for switching between editions.

There is no required migration or reprocessing of existing notes. Article distillation and visual recaps leave reading progress and archives intact. A validated thematic extraction archives only the sources included in the result.

In Shelf, open ··· → 验收与反馈 for the [checklist](../验收清单.html). In Visual, try a temporary board with two clips and a still. Scroll between clips, capture a frame, save a favorite and reopen the board. Practice deletion and undo with disposable copies.
