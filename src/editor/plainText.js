/**
 * Plain text for paragraphs.content_text (search, stats, subsection titles):
 * what the reader shows for these blocks, without tags (OPENBRAIN-60/64).
 */
import { plainText } from "@/helper/chapterTimeline";
import { contentBlocksToHTML } from "@/composables/chapterTransform.mjs";

export function blocksToPlainText(blocks) {
  const html = contentBlocksToHTML(blocks).text;
  if (typeof document === "undefined") return html.replace(/<[^>]*>/g, "");
  const el = document.createElement("template");
  el.innerHTML = html;
  return el.content.textContent || "";
}

// Some imports store only a 200-character excerpt in content_text.
// Full search and the writing stats must see the rest of each paragraph.
// Use the reader's text rules for entities, list boundaries and citations.
export function paragraphText(row) {
  const blocks = row.content?.blocks;
  if (!Array.isArray(blocks) || !blocks.length) return row.content_text || "";
  const html = contentBlocksToHTML(blocks).text;
  const notes = blocks
    .filter((b) => b?.type === "footnote")
    .map((b) => b.content);
  return plainText([html, ...notes].join(" ")) || row.content_text || "";
}
