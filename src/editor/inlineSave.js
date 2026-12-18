/**
 * Save one inline edit from the reader (OPENBRAIN-58).
 *
 * Re-reads the stored paragraph, refuses to overwrite anything the inline
 * editor can't keep (readerLockReason), and replaces only `content.blocks`,
 * keeping every other key (animationFlags). `rest(path, init)` performs an
 * authenticated PostgREST request and resolves to the parsed JSON body.
 */
import { readerLockReason, withBlocks } from "./editability.mjs";
import { blocksToPlainText } from "./plainText";
import { matchVersion } from "./saveConditions";

export const PARAGRAPH_SAVES = new Set([
  "paragraph",
  "intro",
  "subSubParagraph",
  "subsection-title",
]);

// Block payloads are database snapshots, including unsupported attributes
// the editor preserves. Match against what was actually opened, then guard
// the write against another edit between GET and PATCH.
const sameBlocks = (a, b) =>
  JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
const unchanged = (id, time) => `paragraphs?id=eq.${id}${matchVersion(time)}`;
export const stripTags = (html) => String(html ?? "").replace(/<[^>]*>/g, "");

/**
 * Undo a blocks edit: put back the blocks and plain text it replaced
 * (saveInlineEdit's `previous`) into the row as it is now, so a key changed
 * since in another tab (a figure's hold set in the chapter editor) is kept.
 * Edits only ever replace `blocks`, so this is their exact inverse.
 * @returns {Promise<object>} the content now stored.
 */
export async function undoInlineEdit(rest, paragraphId, previous, expected) {
  const [row] = await rest(
    `paragraphs?id=eq.${paragraphId}&select=content,updated_at`
  );
  if (!row)
    throw new Error("This paragraph no longer exists. Reload the chapter.");
  if (expected && !sameBlocks(row.content?.blocks, expected))
    throw new Error("This block has newer text. Reload to review the change.");
  const content = withBlocks(row.content, previous?.content?.blocks ?? []);
  const saved = await rest(unchanged(paragraphId, row.updated_at), {
    method: "PATCH",
    body: JSON.stringify({ content, content_text: previous?.content_text }),
  });
  if (!saved?.length)
    throw new Error(
      "The database didn't allow this change. The text or your access may have changed. Copy your edits before reloading."
    );
  return content;
}

/**
 * @returns {Promise<{ previous: object, content?: object }>} what was stored
 *   before (for Undo) and, for paragraph edits, the content now stored.
 */
export async function saveInlineEdit(
  rest,
  {
    paragraphId,
    content,
    blocks: editedBlocks,
    originalBlocks,
    originalTitle,
    type,
  }
) {
  if (
    !(Array.isArray(editedBlocks) && PARAGRAPH_SAVES.has(type)) &&
    typeof content !== "string"
  )
    throw new Error("The edit is missing its text. Nothing was saved.");
  // Edit mode (OPENBRAIN-64) sends blocks from the lossless schema: replace
  // them, keep every other content key, nothing to refuse.
  if (Array.isArray(editedBlocks) && PARAGRAPH_SAVES.has(type)) {
    const [row] = await rest(
      `paragraphs?id=eq.${paragraphId}&select=content,content_text,updated_at`
    );
    if (!row)
      throw new Error("This paragraph no longer exists. Reload the chapter.");
    if (sameBlocks(row.content?.blocks, editedBlocks))
      return { content: row.content };
    if (originalBlocks && !sameBlocks(row.content?.blocks, originalBlocks))
      throw new Error(
        "This block changed elsewhere. Copy your edits before reloading to review the newer version."
      );
    const next = withBlocks(row.content, editedBlocks);
    const saved = await rest(unchanged(paragraphId, row.updated_at), {
      method: "PATCH",
      body: JSON.stringify({
        content: next,
        content_text: blocksToPlainText(editedBlocks),
      }),
    });
    if (!saved?.length)
      throw new Error(
        "The database didn't allow this change. The text or your access may have changed. Copy your edits before reloading."
      );
    return {
      previous: { content: row.content, content_text: row.content_text },
      content: saved[0].content ?? next,
    };
  }
  if (PARAGRAPH_SAVES.has(type)) {
    const [row] = await rest(`paragraphs?id=eq.${paragraphId}&select=content`);
    if (!row)
      throw new Error("This paragraph no longer exists. Reload the chapter.");
    const current = row.content?.blocks || [];
    let blocks;
    if (type === "subsection-title") {
      // Subsection titles live in a header row: keep its single block's type
      // (text or heading) and replace only the words.
      const only = current[0];
      if (
        current.length > 1 ||
        (only && !["text", "paragraph", "heading"].includes(only.type))
      ) {
        throw new Error(
          readerLockReason(row.content) ||
            "This title can't be edited here yet."
        );
      }
      blocks = [
        {
          ...(only || { type: "text" }),
          content: only?.type === "heading" ? stripTags(content) : content,
        },
      ];
    } else {
      const reason = readerLockReason(row.content);
      if (reason) throw new Error(reason);
      blocks = [{ type: "text", content }];
    }
    const saved = await rest(`paragraphs?id=eq.${paragraphId}`, {
      method: "PATCH",
      body: JSON.stringify({
        content: withBlocks(row.content, blocks),
        content_text: stripTags(content),
      }),
    });
    // RLS answers a refused update with 0 rows, not an error.
    if (!saved?.length)
      throw new Error("The database didn't allow this change.");
    return;
  }
  if (type === "section-title" || type === "intro-title") {
    const path = `sections?id=eq.${paragraphId}`;
    const plain = typeof originalTitle === "string";
    const title = plain ? content : stripTags(content);
    if (!title.trim()) throw new Error("Enter a section title.");
    let filter = "";
    if (plain) {
      const [row] = await rest(path + "&select=title,updated_at");
      if (!row)
        throw new Error("This section no longer exists. Reload the chapter.");
      if (row.title === title) return { title };
      if (row.title !== originalTitle)
        throw new Error(
          "This title changed elsewhere. Copy your title before reloading."
        );
      filter = matchVersion(row.updated_at);
    }
    const saved = await rest(path + filter, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    });
    if (!saved?.length)
      throw new Error(
        "The database didn't allow this change. The title or your access may have changed."
      );
    return { title, previousTitle: originalTitle };
  }
  throw new Error(`Unknown edit type "${type}".`);
}
