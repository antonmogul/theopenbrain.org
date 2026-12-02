# Retina text editing — OPENBRAIN-110

Stuart's 27 November question: “if I want to change a few sentences here and there in the retina chapter, is creator mode ready enough that I can try editing the text myself?”

The fixes in this PR make the exported Retina text safe to round-trip through the chapter editor. They do not add a draft publishing workflow or a permanent revision history. Production was read-only throughout this investigation.

## Guide for Stuart

1. Sign in with your creator account. Open **Dashboard → Chapters**, then **Edit chapter** on **The Retina** (the chapter's block page, `/dashboard/chapters/the-retina`). You can also choose **Edit chapter** in the reader, then **Blocks & widgets ↗** to reach that page.
2. Click a paragraph or subsection heading. For this published chapter, the page first explains that saved changes go live; choose **Continue** to open the editor. Change your words and choose **Save**, or press Cmd+S on Mac / Ctrl+S on Windows. Typing alone does not save. **Cancel** or Escape discards the open paragraph's unsaved changes.
3. Box paragraphs and references are on the same page. Image captions, widget titles/descriptions/credits, film descriptions, blind-spot instructions and further-reading link labels have labelled fields when you open their block. For an image in the figure pane, use its **Figure settings** button to change the caption; the figure's looping video is retained.
4. **Save changes the published chapter immediately.** There is no draft approval or separate Publish step for these edits. Use the page's **Undo** button to reverse the latest saved change. It retains up to 20 changes while this page stays open; reloading or leaving clears that undo history. There is no durable paragraph version/restore screen. Keep a copy of an old sentence if you may want it back after leaving the page.

The reader's Edit chapter mode uses the same paragraph editor and also offers session-only Undo. The dashboard block page is the route tested for opening **every** Retina paragraph, including back matter and boxes; use it for full coverage.

## What was found and fixed

- A fresh anonymous GET export on 2 December contains 20 sections, seven breakout boxes, 206 paragraph rows and 27 linked figure records. There are 70 text blocks, 16 heading blocks, eight inline images, nine widgets, 106 references and the chapter's other media/back-matter blocks. No paragraph currently has `content.explore` metadata.
- Before the fixes, 59 of the 206 actual-editor round trips failed the independent source comparison. Inline citation chips discarded the commas and accessibility markup inside authored `<sup class="citation-ref">` markers. Widget serialization discarded newer keys such as `railPart` and `kicker`.
- Unchanged editor nodes now return their exact original blocks. Changed nodes serialize their edited fields, preserving unknown block keys and untouched sibling blocks. Inline citations retain their complete authored markup, including commas. Superscripts, bold/italic, links, hover spans and `.animationMarker` IDs are covered by source-independent character/markup assertions.
- Reference and footnote prose is now editable while its number remains data. Structured copy fields edit only their named value, retaining widget IDs, routes, image paths and all other settings.
- The image-figure caption form and saver discarded per-frame extras, including Retinal development's `loop` movie configuration. Both now retain those extras. Tests exercise the real image figure records through the form, saver and Undo.
- No-edit saves make no PATCH, preserving legacy `content_text` as well as exact `content`.
- Unsupported inline markup is checked before opening the editor. If parsing would alter characters, tags, attributes or empty anchors, the editor gives a clear refusal and disables Save. All paragraphs in the current Retina fixture pass this check.
- Nested editor grids now constrain their columns on phones. Previously the chapter could expand to over 1100 CSS pixels in a 390px viewport and obscure the Save control.
- Mobile autofocus no longer dispatches a transaction captured before native focus changed the editor selection. Reference entry numbers/structure cannot be flattened by a formatting command; Save refuses that change with an explanation.

## Save and restore boundary

Both `useChapterEditor.saveBlocks` and `saveInlineEdit` re-read the paragraph and PATCH that row's `content.blocks` and derived `content_text`; the dashboard also updates `updated_at`. All other `content` keys, including `animationFlags` and hypothetical `explore`, are merged back unchanged. The row's figure binding (`animation_id`, `animation_trigger`), subsection flags and order are not written by text saves.

Neither path creates or updates `content_versions`, clones a draft module, or changes publication status. Undo re-reads the row and puts back its previous blocks and plain text while retaining other content keys changed meanwhile. The stacks are in Vue memory, limited to 20 entries. They are not a durable backup or a concurrent-edit conflict resolver: two people should avoid editing the same paragraph simultaneously.

## Anything still not editable here

- Citation chip numbers and figure-reference bindings are protected markers, rather than freely editable prose. Their surrounding sentences and the numbered reference text are editable.
- Text painted inside artwork, Lottie animations or uploaded widget programs is outside the paragraph editor. The paragraph editor preserves those assets and configurations. Figure settings exposes only the fields that figure supports.
- Unknown structured blocks without supported copy controls are explicitly labelled as kept unchanged. Unsupported inline formatting refuses the whole paragraph rather than corrupting it; no current Retina paragraph is refused.
- `content.explore` card title/prompt/legend fields are preserved and explicitly marked read-only on the dashboard if present. The exported Retina has **zero** such cards. Titles/descriptions on its widget cards are editable and tested. Synthetic tests retain `explore` metadata across a prose edit.
- No durable undo after reload/navigation, and no draft/version staging. Those remain product limitations, not claims of this PR.

## Repeating the checks

`node scripts/retina-editor-export.mjs` refreshes `src/editor/__tests__/fixtures/retina.editor.json` using GET only with the local publishable key. CI uses the committed fixture and needs no production authentication. The fixture intentionally includes public chapter data only, with author/account bookkeeping and credentials removed.

The Vitest tests open every row in the real ParagraphEditor, assert an exact no-edit return, edit one word in every prose/heading/reference row through a real TipTap model, and check independent source markup. Every exposed structured text field is changed separately and must change exactly one value. The save tests stub all REST access, check that only one paragraph changes, preserve every other row and figure binding, assert no versions calls, and test Undo. Figure caption tests preserve complete frame settings and restore them through Undo.

`node scripts/retina-editor-browser.mjs http://127.0.0.1:4210` runs the real app with the public fixture, a fake local creator session and in-memory REST writes at 1920×947, 1470×749, 1024px, Chromium 390px touch and WebKit iPhone 13. It opens the published chapter, confirms the live-edit notice, changes a word, saves once and undoes it. All Supabase REST calls are intercepted; no authenticated production request is sent. Screenshots and its JSON results go to `/Volumes/Brain/artifacts/feedback-2026-12-02/OPENBRAIN-110/`.

Anonymous production screenshots at Stuart's two desktop sizes establish the published reader baseline. They do not prove authenticated production authoring, RLS, deployment or Stuart's acceptance. No migration is required.

Local validation on the final code: 4,223 unit tests passed; 208 SQL-harness tests skipped without PGlite (no SQL or migrations changed). `lint:ci` passed with 11 existing warnings, `format:check` passed, and the production build passed. Browser results and the full smoke log are recorded with the PR handoff.

## Suggested CLAUDE.md paragraph (for the coordinator; file not edited)

Chapter text editing (OPENBRAIN-110): the shared editor retains each node's source blocks in editor-only attributes, returning unchanged blocks byte-for-byte and preserving unknown metadata during edits. Authored inline citation markup is kept intact; references/footnotes have editable prose and structured cards expose copy fields. `chapterLockReason` refuses a paragraph whose inline markup cannot survive parsing. No-edit saves make no write. Text edits still PATCH the live paragraph, never `content_versions`; Undo holds the last 20 actions in the open page only. Image figure-caption edits must preserve all frame options, especially `loop`, `youtube` and playback configuration. The public Retina editing fixture and mocked save/UI tests cover all 206 current paragraph rows.

## Reusable lesson for coordinator curation

A parse/serialize test must compare the source independently, not compare against a “normalizer” using the same lossy parser. Test a real editor instance, a no-edit return and an actual word change; new metadata on widget/image records can be silently lost by allowlisted converters even when the reader still renders correctly.
