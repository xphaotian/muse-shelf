# 离线阅读依赖 / Offline reader dependencies

Only maintainers rebuilding the checked-in files in `vendor/books/` need Node.js, Git and npm. The app does not fetch packages or use a CDN at runtime. The visual-only build excludes these files.

| Source | Purpose |
| --- | --- |
| [foliate-js](https://github.com/johnfactotum/foliate-js/tree/78914aef4466eb960965702401634c2cb348e9b1) | EPUB, MOBI/KF8, FB2, CBZ. Pinned commit, bundled with [zip.js](https://github.com/gildas-lormeau/zip.js) and [fflate](https://github.com/101arrowz/fflate). |
| [Mozilla PDF.js](https://github.com/mozilla/pdf.js) | pdfjs-dist 6.5.438, legacy ESM, worker, text selection rules, CMaps, ICC, Foxit standard fonts and image decoders. No PDF scripting sandbox or Liberation fonts. |
| [Mammoth](https://github.com/mwilliamson/mammoth.js) | DOCX to reflowable text, tables and images; output sanitized by the existing DOMPurify bundle. |
| [word-extractor](https://github.com/morungos/node-word-extractor) | Binary DOC body only, using the in-memory reader and browser stream shims. |

Run in this directory from a clean checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
git clone https://github.com/johnfactotum/foliate-js.git
git -C foliate-js checkout --detach 78914aef4466eb960965702401634c2cb348e9b1
node build.cjs
```

The bundle adapts Foliate to Chromium without allowing scripts inside books. It uses local PDF dispatch, checks encrypted MOBI and oversized archive members, and normalizes image suffixes. Keep these changes and the reader CSP together. The Word parsers run in a disposable worker. Review diffs, dependency licenses and smoke-test local files before shipping. [Notices](../../vendor/books/NOTICES.txt) and the license files adjacent to PDF resources are part of the full distribution.
