# Muse Shelf · 灵感收藏馆

[简体中文](README.md) · [Examples](examples/library) · [Agent skills](skills)

A local reading gallery for Markdown, voice transcripts and illustrated notes. Rediscover an article, compare a short insight card with its source, or ask a question across several articles. The interface and demo texts are in Chinese.

![Muse Shelf home](docs/home.webp)

## Run it

Use **Python 3.11+** and a recent Edge or Chrome. No pip packages, Node.js, database or model account required.

1. [Download the ZIP](https://github.com/xphaotian/muse-shelf/archive/refs/heads/main.zip) and extract it. On Windows, double-click `start.bat`. Alternatively, from the checkout run:

   ```sh
   python -B -X utf8 serve.py
   ```

2. Open [127.0.0.1:8779](http://127.0.0.1:8779/) if the browser does not open automatically. Use `python3` if needed. Stop with `Ctrl+C`.
3. Press `/` and search for `IDEA_001`. Try **蒸馏** (insight card), **图解纪要** (illustration), **原文** (source) and **对照** (side by side). Use the heart to save favorites and `Aa` to adjust typography.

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
- [Illustrate](skills/muse-recap/SKILL.md): offline HTML with 31 diagram types, 50 vector icons and nine layouts.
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

This is a single-user loopback service. Do not expose it to the public internet. Import only trusted HTML and check what a third-party agent can access. Git ignores `data/` and `inbox/`. Back up the entire `data/` folder. Reading history, position and appearance are stored in the browser for this origin. Never add private material to the public `examples/` directory.

The samples combine short reading-note excerpts on *Oppose Book Worship*, *On Practice* and *On Contradiction* with fictional exercises. They are not reproductions of the original essays. Covers were generated for this project. Fonts use local fallbacks.

Code: [MIT](LICENSE). The bundled [Marked renderer](vendor/LICENSE.md) retains its original license. Run tests with `python -B -m unittest discover -s tests`.
