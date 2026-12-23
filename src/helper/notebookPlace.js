/*
 * Where a highlight or note sits in the book, as the Notebook's meta line
 * prints it: "1.1" (chapter, section). Pure, so the panel and its tests agree.
 */
import { sectionLabelMap } from "@/composables/useChapterOutline";

// The section (of text.sections) that holds the paragraph with this id, at any depth.
function holds(node, id) {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some((n) => holds(n, id));
  if (node.id === id) return true;
  return Object.values(node).some(
    (v) => v && typeof v === "object" && holds(v, id)
  );
}

/** The section's label ("1", "2"... or a box's letter) for a paragraph id, or "". */
export function sectionLabelOf(chapter, paragraphId) {
  if (!paragraphId || !chapter?.sections) return "";
  const labels = sectionLabelMap(chapter.sections);
  const section = chapter.sections.find((s) => holds(s, paragraphId));
  if (!section) return "";
  if (section.kind === "box")
    return String(labels[section.id || section.title]);
  return String(labels[section.id || section.title] ?? "");
}

/** The chapter number from a reader path (`/chapter/2/the-retina`), or "". */
export function chapterNumberOf(pathname) {
  const m = /^\/chapter\/(\d+)(?:\/|$)/.exec(pathname || "");
  return m ? m[1] : "";
}

/** "2.1", or the section alone when the chapter number is not known. */
export function placeLabel(chapter, paragraphId, chapterNumber) {
  const section = sectionLabelOf(chapter, paragraphId);
  if (!section) return "";
  const number = chapterNumber ? String(chapterNumber) : "";
  // A breakout box is lettered (A, B...), not a numbered step.
  return number && /^\d+$/.test(section) ? `${number}.${section}` : section;
}

/** `#tags` written in a note, in order, without the hash, no repeats. */
export function hashtagsIn(text) {
  const tags = [];
  for (const m of String(text || "").matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    if (!tags.includes(m[1])) tags.push(m[1]);
  }
  return tags;
}
