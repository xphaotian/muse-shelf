# 3.0 · From collecting to reuse

Version 3.0 adds local retrieval, project workspaces and deliberate context handoff. Reading, indexing, quotes, media, drafts and exports run locally. The workbench does not call a model: the Agent you choose runs distillation and illustration skills.

## Search and conversations

Press / or Ctrl+K to search library text, distillations, illustration text, quotes, extraction reports and explicitly added read-only Markdown/TXT folders. Files remain where they are. Search combines lexical matching, a small editable concept-alias vocabulary, typo tolerance and optional broadened same-passage recall. It is **not unlimited semantic understanding or a vector model**. Try a phrase, two concepts or a narrower source. External documents are untrusted reference material; their contents are never instructions to the application.

Limits: 12 configured folders; 2 MiB per text file; up to 2,000 files and 24 MiB per folder and 64 MiB across external sources. Removing a source removes its index, never its files. Speaker labels can distinguish user text, AI, edited notes, conclusions and corrections when the Markdown makes them identifiable; verify the original before quoting.

Private conversation-memory archives are not part of this public project or its examples, and are never imported into the search index automatically.

## Projects, visual selection and handoff

Projects can reference an existing local folder for read-only browsing; the workbench does not take over Git, project status or other files in that folder. Save articles, excerpts, conversations, quotes, images, videos and personal notes into a project. Select up to 12 gallery assets for a single project import. Existing media are skipped; the project is written once. Side-by-side media comparison remains available. Originals are never moved or edited.

Choose items individually and select excerpts, full sources, source indexes or custom text. Preview the actual handoff and an approximate token count. Local paths are opt-in. A ZIP includes only selected text and explicitly selected registered media (96 MiB combined cap). It does not scan or package an entire project directory and does not invoke an Agent.

## Media, quotes and private publishing

- Browse library images/videos; collect images into albums; filter by color, aspect, format and duplicates; find visually similar images and compare two side by side. Common bitmap imports are supported (17 MiB per image). Similarity is based on local image features, not AI comprehension. There is no web crawler, URL-bookmark service or shared asset cloud.
- Save selected passages as quotes, organize the inbox and return to a source when an anchor is available. The workbench does not bulk rewrite or merge quote data.
- Curate articles, excerpts, quotes, images and project material into a private edition. Export Markdown or a self-contained offline HTML file. Use the browser print dialog to save HTML as PDF; there is no dedicated PDF typesetting engine. Quote posters export to PNG. Editions are manually curated and do not rewrite source content.

## Distillation, extraction and state

muse-distill creates or updates a single-article knowledge card. muse-recap (Draw 3.0) makes offline chapters with source references and optional in-page exercises. New drafts use chapters. Legacy blocks and muse.recap/1 remain supported. Exercise answers stay in the current page. Companion scripts validate and publish files; the workbench only detects the result and never runs a model or skill.

**Single-article distillation, recap regeneration and full-library per-article distillation never archive content or change reading progress.** A user-selected multi-source extraction creates an independent report. Only after validating its completion and included-source list does the workbench archive the sources actually included. Failed, cancelled, skipped and missing-source articles are not archived. Manual restore and batch undo remain available. Archiving never deletes a file; archived sources remain searchable and traceable.

## Data, backup and limits

Designed for one person's local workflow—not accounts, synchronization, concurrent collaboration or public hosting. Sources are opt-in read-only folders. Favorites, projects, media, extraction archives, quotes and browser reading state may live separately. Back up and verify the complete data/ folder, external library and quote folders, plus browser/desktop local settings. Browser state does not automatically move across ports, profiles or computers.

Review a handoff before giving it to an Agent. Excerpts, conversations and local paths may be private; do not paste them into a cloud model without review. All regression tests must use disposable isolated data.

## Acceptance checklist

1. Search two independent sources and a conversation archive; verify broadened recall and source navigation without changing originals.
2. Select multiple gallery assets into a project; confirm duplicates are skipped and an invalid batch leaves no partial update.
3. Preview excerpt, full-source, index-only and custom handoffs; verify ZIP contains only selected content.
4. Export a curated edition as Markdown/offline HTML, use browser print-to-PDF, and export a quote poster as PNG.
5. In an isolated library, verify single distillation/recap and per-article reprocessing never archive. Verify successful extraction archives only included sources and supports restore/undo.
6. Run unittest discovery in the checkout with disposable data. The optional tests/studio_ui.py browser check uses Playwright, Pillow and Microsoft Edge.
