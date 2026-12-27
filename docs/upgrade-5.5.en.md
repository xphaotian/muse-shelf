# Muse Shelf 5.5 · First launch and WorkBuddy

[Home](../README.en.md) · [中文](upgrade-5.5.md) · [Upgrading](#upgrading)

**Just reading?** Download the full Windows ZIP, verify it, extract everything, open `灵感收藏馆.exe`. Local reading needs neither a library nor a WorkBuddy account. Press Ctrl+O or drop a book onto Home. The interface is in Chinese.

## Try these in 5.5

- **Start with a blank file.** In the desktop app with a library configured, open an empty `.md` or `.markdown` file and click 开始写作. Pause to save to the original, or use Ctrl+S. Autosave will not overwrite existing text with an empty document.
- **Read without distractions.** In the book reader, leave the pointer still for 45 seconds to hide the top, bottom and side controls. Scrolling does not reveal them; move the mouse or pin the controls. The article flame now sits lower on the same axis as the editing tools.
- **Folders and projects.** Use ＋ under 全部馆藏 to link local folders. Manage, hide or unlink them under 馆藏管理. In 项目, use 只看改动 to compare Markdown with your last acknowledged version.
- Right-click a folder of Markdown or TXT documents and choose 作为一本书阅读. Organize chapters by folder, type or custom groups. Reflowable ebooks have page and layout controls under Aa; PDFs keep their fixed pages.
- Link a single project folder. INDEX.md or README.md is the starting point when available. Follow matching file paths. Marking a document read updates its comparison baseline; clear the local record if needed. Project views are read-only. To edit, open the original separately in the desktop app.
- Manage up to nine main navigation items via “…”. Replay the three-page tour in settings, preview the seasonal flame or turn off animation. Hover a board to hide it with the eye; hidden boards can be restored.
- Unlinking a folder leaves files intact. Keep the desktop profile and port for reading progress, linked folders, comparisons and navigation preferences. Pre-library reading and read-only browser previews do not gain write access.

## Paste this into a normal WorkBuddy task

```text
Help me install Muse Shelf 5.5 for the first time on Windows x64. Download only MuseShelf-Windows-x64.zip and SHA256SUMS.txt from https://github.com/xphaotian/muse-shelf/releases/tag/v5.5. Verify the matching SHA-256 before extracting everything into a new writable folder. Stop for upgrade instructions if there is an existing library.
In MuseShelf follow docs/upgrade-5.5.en.md. Run runtime\python.exe -B -X utf8 install_zabu.py to install muse-zabu. Use 维护/扎布专家.txt verbatim to create my private 藏书人｜扎布 expert. Check name conflicts; never overwrite. Do not launch the app or backend, elevate privileges, disable protections, read my files, fill in a receipt or schedule tasks. Give me the folder path. I will double-click 灵感收藏馆.exe in Windows Explorer. Then guide me through setup, sending the start message and 核对并连接.
```

The installation task is **not** your reading conversation. Let WorkBuddy finish what its permissions allow. Pick up at the first unfinished step.

## 1. Install the full edition

1. On Windows 10/11 x64 with WebView2 Runtime and .NET Framework 4.7.2 or later, download [MuseShelf-Windows-x64.zip](https://github.com/xphaotian/muse-shelf/releases/download/v5.5/MuseShelf-Windows-x64.zip) and [SHA256SUMS.txt](https://github.com/xphaotian/muse-shelf/releases/download/v5.5/SHA256SUMS.txt). Source code has no launcher; standalone Muse Visual has no reading room.
2. The app is unsigned. In the downloads folder, compare `Get-FileHash .\MuseShelf-Windows-x64.zip -Algorithm SHA256` with the matching filename in SHA256SUMS.txt, ignoring case. Stop on a mismatch. Do not disable OS protections.
3. Extract **all** files to a new writable location. Open `MuseShelf/灵感收藏馆.exe`. For library features or Zabu, accept the default data location or select an empty folder outside the application. Leave examples checked to try the sample library. Select 在这里建馆 → 先接上专属对话. Existing libraries skip setup. Reopen it through the top-left flame → 更多 → 专属对话.

![First launch: choose 先接上专属对话](zabu-start.png)

## 2. Install the guide and create a private expert

In PowerShell in the extracted MuseShelf folder, if needed:

```powershell
.\runtime\python.exe -B -X utf8 .\install_zabu.py
```

This only copies the [guide](../skills/muse-zabu/SKILL.md) into the current user’s `.workbuddy/skills/` directory. It does not access your account, network or library, or replace a different version. Confirm WorkBuddy recognizes it. Restart the client if needed or import the entire `skills/muse-zabu` directory manually.

In WorkBuddy → 我的专家 check for an expert created from this template. Do not overwrite a name collision. If absent, use 还没有专家？ → 复制建专家词 in Shelf, then WorkBuddy’s 创建专家. The [public template](../维护/扎布专家.txt) is included in the ZIP. For a form, set profession **藏书人**, nickname **扎布**, identifier **zhabu**, visibility **private**, and paste the instructions from 你是扎布 to the end without shortening them. Associate muse-zabu if available. If your client cannot create a private expert, use copy mode. Installing a skill does not create an expert.

![Copy the public instructions for a new private expert](zabu-expert.png)

## 3. Connect your room

![Generate the start message for this room](zabu-connect.png)

1. Start a conversation from **我的专家 → 藏书人｜扎布**. Look for 藏书人 next to the input. Renaming an ordinary task is not enough.
2. In Shelf → 专属对话, choose **生成启动词 → 复制启动词**. Replace any example in that expert chat and send once. This carries one fictional character and a one-use code, not your notes or history by default. It expires in two hours; generating another invalidates the previous one.
3. Rename the conversation **扎布 · 我的书房** or use another unique title. Pin it and leave it visible in the expanded sidebar. Copy the **last line of the expert’s reply**, not the number in your start message. Return to Shelf, match the title, paste the receipt and select **核对并连接**.
4. Return to 专属对话 → **检查连接** to check the title and expert label without sending anything. If desired, ask a harmless question and confirm it arrives in the same conversation.

Only the template is public. Never post your start message, receipt, room files or chats to GitHub. Updating the local guide does not update the expert automatically.

## Open a file

1. Right-click a supported file in Explorer → **Open with** → browse to the full edition’s `灵感收藏馆.exe`. Try it once, then choose Always for that type only if desired. Check the target after upgrades. It works before setup, with the app running or closed.
2. Click **♡** to like without copying. Click **☆** to keep a local copy of an outside file. Undo or group it from the notice. Identical content reuses the copy; a different file with the same name is never overwritten. Unstarring keeps the original and the copy. Existing articles stay in place.
3. **收藏** groups saved items, likes and favorites (both). Old favorites start with both marks and keep their albums under 精品 → 文章专辑. Change the destination for future copies under 收藏夹 → 收藏位置.
4. **阅读足迹** follows 项目 or appears under More. Incognito mode skips new progress. Clearing history clears positions but preserves bookmarks, quotes, likes and saved files. Before setup use 收藏与足迹. Reselect the original if permission lapses.
5. The pin fixes both toolbars. Back returns to the previous list, Home to the gallery or setup. Try green paper, adjustable line widths and chapter return for reflowable books. PDF pages keep their layout.

**Storage**: copies default to `收藏夹/` beside the EXE, created on demand. Saving supports up to 512 MB per document; individual formats may have lower opening limits. Desktop setup moves the pre-library index from `.muse-reading/自由阅读.json` to `个人数据/自由阅读.json` inside the data root without moving the files. Incognito mode still permits intentional saves.


- Use the folder icon → **打开文件** or press **Ctrl+O** for Markdown, PDF, Word, ebooks and TXT. Cancel to stay in the same panel. The previous Ctrl+Alt+O shortcut still works.
- Markdown is read-only before setup. After setup the desktop app supports article editing and filing. Browser file selection previews Markdown read-only. Pasted paths and **打开文件夹** (Ctrl+Shift+O) are for Markdown articles and folders. Books and documents stay local and are not added to the reading room automatically.

## Desktop startup

- If an agent launched the app, save your work and quit from the tray. Double-click the standard EXE in Windows Explorer, not through the agent. Do not repeatedly relaunch, disable security features or assume a navigation error means a port conflict.
- Choose **复制诊断** on the recovery screen or **复制启动诊断** in the tray. This copies current startup milestones, version, port and error codes, not book titles, text or personal paths. Review before sharing; do not post entire historical logs.
- With a verified service you can choose **在浏览器中继续**. The launcher checks again before opening the browser. Progress and preferences can differ. Zabu is copy-only in a browser. Quit from the tray when finished. If the service was already running independently, stop it separately when appropriate.

## Reading and troubleshooting

- Hover over the reading flame or press Alt + J. Save selected text to 金句, or ask Zabu. Review the question and selected material first. Sending uses the clipboard and may consume client credits. Local reading does not call a model.
- Use 书架 to read books from linked folders without moving them. Reopen a matching original if access lapses. Save quotes and PDF regions; scanned pages have no selectable text without OCR. See [format limitations](upgrade-3.5.en.md).
- Prefer pinning a Markdown folder in 位置与资料整理. Moving articles changes their actual location; preview the selection first. Unchanged moves can be undone. Distillation never archives a source.
- Rename the steward or change the flame under 称呼与偏好. Reconnect under 更多连接方式 to share updated settings or approved memories. Recurring journal entries are off by default; verify any later scheduling or cancellation in WorkBuddy.
- Missing launcher? Check the ZIP name, full extraction, writable location, WebView2 and tray. For desktop sending keep the matching desktop helper files. Browser mode is copy-only. If scripts are restricted use copy mode instead of changing system policy. Doubao Work is an ordinary alternative, not the same expert.
- Connection failed? Stay logged in, leave one WorkBuddy window with the unique title visible, no pending draft or running reply, and avoid keyboard or mouse input during verification. Try 检查连接. For a stale receipt, generate a new start message. If delivery is uncertain, check the chat before retrying. Use manual copy if the client UI is incompatible.
- This checks a room receipt, visible title and expert label, **not** a platform account or conversation ID. Use different titles across rooms and recheck after switching accounts. External context retention is not guaranteed.

## Upgrading

**From 5.1, 5.0, 4.5, 4.4, 4.3 or the 01–03 trials**, use the complete 5.5 ZIP. Do not copy test launchers or diagnostic helpers. Keep the existing expert and skill. The 书房接入·4.3 handshake is a protocol identifier, not the application version.

1. Save your work, then quit via the tray (× only hides the window). Stop any separately started old backend. Back up the entire old folder, external data and the desktop profile (normally `%LOCALAPPDATA%\MuseShelf\8779`). Preserve the WebView profile for reading progress.
2. Verify and fully extract into a **new empty folder**. Do not start yet. Keep the same absolute data path and port: Zabu identifies a room by data location. Never run two copies against one library.
   - **Default data**: Rename the old `MuseShelf` folder as a backup. Put the clean new `MuseShelf` at the original path. Restore the complete `data/` and `inbox/` folders (if present) and your settings before launch, not old programs, scripts or runtime files.
   - **External library**: Keep the original data directory. Copy the hidden `.muse-library.json` next to the new EXE without adding a second `data/` folder. If set, keep `MUSE_SHELF_DATA` unchanged; it takes precedence.
   - **Saved documents**: preserve `收藏夹/`, `.muse-reading/` if present and every custom collection location at the original paths. Do not let older versions write to the new data.
3. Double-click `灵感收藏馆.exe` in Explorer. Check favorites, progress and Zabu. If setup appears unexpectedly, quit and check the data path instead of creating a new library. Changing paths may require reconnection.

[Muse Visual](../灵感素材馆使用说明.md#english) has separate upgrade steps and no reader or Zabu.
