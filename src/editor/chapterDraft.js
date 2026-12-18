// One recoverable block per chapter in this browser tab. A copy is never
// submitted to the API, including when the chapter is already published.
const prefix = "ob.chapterDraft.v1.";

export function draftKey(owner, chapter) {
  if (!owner || !chapter) return "";
  return prefix + encodeURIComponent(owner) + ":" + encodeURIComponent(chapter);
}

export function clearChapterDrafts(owner) {
  if (!owner) return;
  try {
    const own = prefix + encodeURIComponent(owner) + ":";
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(own)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage can be blocked by the browser. Sign-out must still succeed.
  }
}

export function readDraft(key) {
  if (!key) return null;
  try {
    const row = JSON.parse(sessionStorage.getItem(key));
    if (!row?.sectionId || typeof row.text !== "string") return null;
    // A failed conversion should not lose a writer's words, or let a
    // malformed list break the editor on the next page load.
    const valid =
      Array.isArray(row.blocks) &&
      row.blocks.every(
        (block) =>
          typeof block?.type === "string" &&
          (block.type !== "list" ||
            (Array.isArray(block.items) &&
              block.items.every((item) => typeof item === "string")))
      );
    return valid ? row : { ...row, blocks: null };
  } catch {
    // Never prevent an author from opening the chapter.
  }
  return null;
}

export function storeDraft(key, row) {
  if (!key) return false;
  try {
    if (row) sessionStorage.setItem(key, JSON.stringify(row));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    // If a write exceeds quota, an older copy could otherwise look current.
    // A smaller, text-only backup is still useful for a large media block.
    if (row) {
      try {
        sessionStorage.removeItem(key);
        sessionStorage.setItem(
          key,
          JSON.stringify({
            sectionId: row.sectionId,
            text: row.text,
            blocks: null,
          })
        );
      } catch {
        // Storage disabled or still full. The editor will show a warning.
      }
    }
    return false;
  }
}

// Store neighbour ids, not just an index which could now point at unrelated
// text. Other people may have moved the insertion point since the last load.
export function insertAnchor(rows, index) {
  return { left: rows[index - 1]?.id ?? null, right: rows[index]?.id ?? null };
}

export function restoreTarget(copy, rows) {
  if (!copy || !rows) return null;
  if (copy.id) {
    const row = rows.find((p) => p.id === copy.id);
    if (!row || copy.original !== JSON.stringify(row.content?.blocks || []))
      return null;
    return { id: row.id };
  }
  const index =
    copy.right === null
      ? rows.length
      : rows.findIndex((row) => row.id === copy.right);
  if (index < 0 || insertAnchor(rows, index).left !== copy.left) return null;
  return { sectionId: copy.sectionId, index, kind: copy.kind };
}
