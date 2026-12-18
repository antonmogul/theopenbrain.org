# Retina text editing — OPENBRAIN-110

Stuart's 27 November question: “if I want to change a few sentences here and there in the retina chapter, is creator mode ready enough that I can try editing the text myself?”

The shared editor preserves the exported Retina chapter’s text, citations and figure settings. Changes to a published chapter are live when you save. The local recovery copy and the Undo list are temporary.

## Guide for Stuart

1. Sign in with your creator account. Open **Dashboard → Chapters**, then **Edit chapter** on **The Retina** (the chapter's block page, `/dashboard/chapters/the-retina`). You can also choose **Edit chapter** in the reader, then **Blocks & widgets ↗** to reach that page.
2. Choose **Find** to search the whole chapter. Outside a text field, Cmd+K or Ctrl+K opens Find. Use the arrow keys and Enter to jump to a result. **Back to edit** returns to the open block.
3. Click where you want to write. On the first change to a published chapter, choose **Continue** after checking the notice. **Preview** inside the block shows your unsaved words. **Preview in reader** opens the last saved version in another tab.
4. Use **Save** or Cmd+S / Ctrl+S. **Save & next** or Cmd+Enter / Ctrl+Enter opens the following editable block after a successful save. If you have unsaved changes, **Cancel** or Escape asks before discarding them.
5. While you type on the block page, a copy is kept in this browser tab when storage is available. After reloading, choose **Resume editing**. If the block changed or a new paragraph’s neighbours moved, copy the recovered text or choose **Keep for later**. **Review draft** brings it back. The copy covers one block per chapter and account. It does not cover chapter details or edits made directly in the reader. Saving or discarding that block, or signing out, clears its copy.
6. Box paragraphs and references are on the same page. Image captions, widget titles/descriptions/credits, film descriptions, blind-spot instructions and further-reading link labels have labelled fields when you open their block. For an image in the figure pane, use its **Figure settings** button to change the caption; the figure's looping video is retained.
7. Drag the move handle or select it to choose a position. Moves stay within a run of paragraphs at the same level in one section. A section heading stops the move.
8. **Save changes the published chapter immediately.** There is no draft approval or separate Publish step for these edits. Use the page's **Undo** button to reverse the latest saved change. The last 20 changes remain available until you reload or leave the page. There is no durable paragraph version/restore screen. Keep a copy of an old sentence if you may want it back after leaving the page.

In the reader, **Edit chapter** opens the same paragraph editor. Section titles use a plain text field. Enter saves a title. For a body paragraph, choose **Figure…** to search the chapter’s figures or switch to the full library. Check the figure name before confirming. This saves the figure separately and leaves unfinished words in the open editor. **Done** checks every open edit before leaving. The reader keeps its own Undo list. The dashboard block page is the route tested for opening **every** Retina paragraph, including back matter and boxes; use it for full coverage.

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

The block page saves against the paragraph version it opened. A stale save reads the newer row. A placement or timing change can be preserved automatically. A text conflict shows both versions with the changed passage highlighted. **Save mine anyway** replaces only the version shown. A second change during comparison asks for another decision.

Reader block edits compare the original text with current storage before sending a version-checked PATCH. A rejected change leaves the editor open so the author can copy the text before reloading. Both paths preserve other content keys, including `animationFlags` and `explore`. Text saves never change the figure binding, subsection flags, order, publication status or `content_versions`. Undo checks the saved text again before restoring the previous blocks and plain text.

Apply `supabase/migrations/20261218190000_move_paragraph_to.sql` before releasing the position picker and drag controls. The function uses the caller’s permissions and checks the entire affected range in one transaction. Existing neighbouring moves remain available on older databases.

Chapter details, covers and section names also use the row version on save and Undo. When the database declines an outdated change, copy your edits before reloading. A figure timing change checks the version of the text it is preserving, and Undo refuses to replace a newer timing. Discarding an unrelated title change keeps a deferred block draft.

## Anything still not editable here

- Citation chip numbers and figure-reference bindings are protected markers, rather than freely editable prose. Their surrounding sentences and the numbered reference text are editable.
- Text painted inside artwork, Lottie animations or uploaded widget programs is outside the paragraph editor. The paragraph editor preserves those assets and configurations. Figure settings exposes only the fields that figure supports.
- Unknown structured blocks without supported copy controls are explicitly labelled as kept unchanged. Unsupported inline formatting refuses the whole paragraph rather than corrupting it; no current Retina paragraph is refused.
- `content.explore` card title/prompt/legend fields are preserved and explicitly marked read-only on the dashboard if present. The exported Retina has **zero** such cards. Titles/descriptions on its widget cards are editable and tested. Synthetic tests retain `explore` metadata across a prose edit.
- No durable undo after reload/navigation, and no draft/version staging. Those remain product limitations, not claims of this PR.

## Repeating the checks

`node scripts/retina-editor-export.mjs` refreshes `src/editor/__tests__/fixtures/retina.editor.json` using GET only with the local publishable key. CI uses the committed fixture and needs no production authentication. The fixture intentionally includes public chapter data only, with author/account bookkeeping and credentials removed.

The Vitest tests open every row in the real ParagraphEditor, assert an exact no-edit return, edit one word in every prose/heading/reference row through a real TipTap model, and check independent source markup. Every exposed structured text field is changed separately and must change exactly one value. The save tests stub all REST access, check that only one paragraph changes, preserve every other row and figure binding, assert no versions calls, and test Undo. Figure caption tests preserve complete frame settings and restore them through Undo.

Use the public fixture for a local browser check. Start Vite in one terminal and run the script in another.

```sh
VITE_SUPABASE_URL=https://dashboard-fixture.supabase.co VITE_SUPABASE_ANON_KEY=dashboard-fixture ./node_modules/.bin/vite --host 127.0.0.1 --port 4210 --strictPort
node scripts/retina-editor-browser.mjs http://127.0.0.1:4210
```

The script uses a synthetic creator session and intercepts all REST requests. It verifies preview, search, recovery after reload, a single save and Undo at desktop and phone sizes. Screenshots and JSON go into the temporary directory printed at startup. Set `EDITOR_OUT` to keep them elsewhere or `EDITOR_WIDTH` to select one width. This test covers the browser workflow. It cannot establish production access or deployment.

## Original release handoff

The original OPENBRAIN-110 validation passed 4,223 unit tests. It skipped 208 SQL tests because PGlite was unavailable. That original change included no migrations. `lint:ci` passed with 11 existing warnings, `format:check` passed, and the production build passed. Browser results and the full smoke log are recorded with the PR handoff.

## Suggested CLAUDE.md paragraph (for the coordinator; file not edited)

Chapter text editing (OPENBRAIN-110): the shared editor retains each node's source blocks in editor-only attributes, returning unchanged blocks byte-for-byte and preserving unknown metadata during edits. Authored inline citation markup is kept intact; references/footnotes have editable prose and structured cards expose copy fields. `chapterLockReason` refuses a paragraph whose inline markup cannot survive parsing. No-edit saves make no write. Text edits still PATCH the live paragraph, never `content_versions`; Undo holds the last 20 actions in the open page only. Image figure-caption edits must preserve all frame options, especially `loop`, `youtube` and playback configuration. The public Retina editing fixture and mocked save/UI tests cover all 206 current paragraph rows.

## Reusable lesson for coordinator curation

A parse/serialize test must compare the source independently, not compare against a “normalizer” using the same lossy parser. Test a real editor instance, a no-edit return and an actual word change; new metadata on widget/image records can be silently lost by allowlisted converters even when the reader still renders correctly.
