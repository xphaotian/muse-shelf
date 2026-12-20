# Muse Shelf 4.3 · First launch and WorkBuddy

[Home](../README.en.md) · [中文](upgrade-4.3.md) · [Upgrading](#upgrading)

**Just reading?** Download the full Windows ZIP, verify it, extract everything, open `灵感收藏馆.exe`, choose a library and select 随便逛逛. Local reading needs no WorkBuddy account. Drag a book onto Home or use the book icon. The interface is in Chinese.

## Paste this into a normal WorkBuddy task

```text
Help me set up Muse Shelf 4.3 and Zabu on Windows x64. Download only MuseShelf-Windows-x64.zip and SHA256SUMS.txt from https://github.com/xphaotian/muse-shelf/releases/tag/v4.3. Match the ZIP's SHA-256 before extracting everything into a new writable folder. Never overwrite an installation, elevate privileges or disable security protections.
In MuseShelf follow docs/upgrade-4.3.en.md. Run runtime\python.exe -B -X utf8 install_zabu.py to install muse-zabu. Use 维护/扎布专家.txt verbatim to create my private 藏书人｜扎布 expert. Stop on a name conflict; explain any manual step. Start 灵感收藏馆.exe and guide me through choosing a library, sending its start message and 核对并连接. Do not read or move my files, share the expert, supply a receipt or schedule tasks. Report only completed steps and my next click.
```

The installation task is **not** your reading conversation. Let WorkBuddy finish what its permissions allow. Pick up at the first unfinished step.

## 1. Install the full edition

1. On Windows 10/11 x64 with WebView2 Runtime and .NET Framework 4.7.2 or later, download [MuseShelf-Windows-x64.zip](https://github.com/xphaotian/muse-shelf/releases/download/v4.3/MuseShelf-Windows-x64.zip) and [SHA256SUMS.txt](https://github.com/xphaotian/muse-shelf/releases/download/v4.3/SHA256SUMS.txt). Source code has no launcher; standalone Muse Visual has no reading room.
2. The app is unsigned. In the downloads folder, compare `Get-FileHash .\MuseShelf-Windows-x64.zip -Algorithm SHA256` with the matching filename in SHA256SUMS.txt, ignoring case. Stop on a mismatch. Do not disable OS protections.
3. Extract **all** files to a new writable location. Open `MuseShelf/灵感收藏馆.exe`. Accept the default data location or select an empty folder outside the application. Leave examples checked to try the sample library. Select 在这里建馆 → 先接上专属对话. Existing libraries skip setup. Reopen it through the top-left flame → 更多 → 专属对话.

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

## Reading and troubleshooting

- Hover over the reading flame or press Alt + J. Save selected text to 金句, or ask Zabu. Review the question and selected material first. Sending uses the clipboard and may consume client credits. Local reading does not call a model.
- Link books in 书房 without moving them. Reopen a matching original if access lapses. Save quotes and PDF regions; scanned pages have no selectable text without OCR. See [format limitations](upgrade-3.5.en.md).
- Prefer pinning a Markdown folder in 位置与资料整理. Moving articles changes their actual location; preview the selection first. Unchanged moves can be undone. Distillation never archives a source.
- Rename the steward or change the flame under 称呼与偏好. Reconnect under 更多连接方式 to share updated settings or approved memories. Recurring journal entries are off by default; verify any later scheduling or cancellation in WorkBuddy.
- Missing launcher? Check the ZIP name, full extraction, writable location, WebView2 and tray. For desktop sending keep the matching desktop helper files. Browser mode is copy-only. If scripts are restricted use copy mode instead of changing system policy. Doubao Work is an ordinary alternative, not the same expert.
- Connection failed? Stay logged in, leave one WorkBuddy window with the unique title visible, no pending draft or running reply, and avoid keyboard or mouse input during verification. Try 检查连接. For a stale receipt, generate a new start message. If delivery is uncertain, check the chat before retrying. Use manual copy if the client UI is incompatible.
- This checks a room receipt, visible title and expert label, **not** a platform account or conversation ID. Use different titles across rooms and recheck after switching accounts. External context retention is not guaranteed.

## Upgrading

Quit from the tray first; × hides the window. Back up `data/`, `inbox/`, custom configuration and the desktop profile (normally `%LOCALAPPDATA%\MuseShelf\8779`). Bookshelf metadata, marks and progress may also depend on the desktop profile or browser site storage.

Extract into a **new** folder. Before starting, restore the data and inbox folders or reuse `MUSE_SHELF_DATA`. For external storage, preserve the real directory and copy `.muse-library.json` alongside the launcher instead of adding a second data folder. An explicit environment setting takes precedence. Keep the same port. Do not run two copies against one library. If existing data is missing, stop and check the location. A changed path can require reconnection.

[Muse Visual](../灵感素材馆使用说明.md#english) follows its own upgrade steps. Version 4.3 aligns the launchers without adding the reader or Zabu to the standalone package.
