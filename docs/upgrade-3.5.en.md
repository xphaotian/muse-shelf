# Muse Shelf and Muse Visual 3.5

[简体中文](upgrade-3.5.md) · [Downloads and checksums](https://github.com/xphaotian/muse-shelf/releases/tag/v3.5) · [3.4 features](upgrade-3.4.en.md)

## Access denied on window.pid

Neither launcher needs this file anymore. Do not delete your old profile or run as administrator. Quit the previous app from the tray. Extract the **entire** Windows x64 ZIP into a new writable folder. Choose MuseShelf for reading and visual boards, or MuseVisual for visual boards only. GitHub's automatic source archives do not contain the executables.

The original profile is preferred. If it is not writable, the tray identifies an alternate profile under `.muse-desktop/<product>/<port>` in your user folder. It does not move or merge the previous reading history. If necessary, set `MUSE_DESKTOP_HOME` to a writable, persistent private directory. This setting does not change the library path.

## Offline reader (full app)

Choose the book icon or **··· → 电子书与文档**, press **Ctrl+Alt+O**, or drop one file on Home. Use the arrows, mouse wheel or progress bar. Choose 换一本 to switch files and Esc to close the outline or return. The interface is in Chinese.

- **Books:** unencrypted EPUB 2/3, MOBI, compatible AZW/AZW3, FB2, FBZ and FB2.ZIP. Use the book's outline when available. Reflowable books support type size and light/dark reading. Fixed-layout books and CBZ picture archives keep their layout.
- **PDF** (up to 384 MB): zoom, jump to a page or bookmark and select existing text. Pages keep their original colors. No OCR.
- **Word** (up to 100 MB): DOCX and DOCM reflow headings, text, tables and common embedded images. Macros never run. Classic binary DOC is body text only. For complex layouts, export to PDF first.
- **TXT** (up to 16 MB): UTF-8, UTF-16 with a byte order mark, or GB18030.

Open trusted files only. Passwords, DRM, KFX, remote resources and scripted books are not supported. No document uploads, edits, automatic imports or archives. Re-select the original file to resume. The current profile remembers up to 100 fingerprints and positions, not names, paths or content. Disabling history bypasses these records; Clear history removes them.

## Preserve your data

Back up `data/`, `inbox/`, custom configuration and the desktop profile (default `%LOCALAPPDATA%\MuseShelf\8779`). Restore data before the first launch or keep using your existing `MUSE_SHELF_DATA`. Keep the same port. For Muse Visual, preserve `我的素材/`, `个人数据/`, `素材目录.txt` and external media folders as described in the [standalone guide](../灵感素材馆使用说明.md#english). Keep your backup until you have verified the new copy. Do not run two writers against the same library. Recreate shortcuts if you move the app.
