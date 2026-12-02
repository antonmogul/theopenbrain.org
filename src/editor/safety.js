import { htmlToInline, inlineToHtml } from "./blocks";

// Compare source markup independently of ProseMirror. Attribute order and
// equivalent bold/italic tags do not matter; characters, anchors and all
// attributes do. Unsupported markup refuses editing instead of disappearing
// on the next keystroke. Empty anchor elements matter too.
function fingerprint(html) {
  const root = document.createElement("div");
  root.innerHTML = html || "";
  const runs = [];
  function walk(node, marks = []) {
    if (node.nodeType === 3) {
      for (const char of node.data) runs.push([char, [...marks].sort()]);
    } else if (node.nodeType === 1) {
      let tag = node.tagName.toLowerCase();
      tag = { b: "strong", i: "em" }[tag] || tag;
      const key = JSON.stringify([
        tag,
        [...node.attributes].map((a) => [a.name, a.value]).sort(),
      ]);
      // Legacy text blocks sometimes have a redundant <p> wrapper.
      const next =
        tag === "p" && !node.attributes.length ? marks : [...marks, key];
      if (!node.childNodes.length) runs.push(["", next.slice().sort()]);
      node.childNodes.forEach((n) => walk(n, next));
    }
  }
  root.childNodes.forEach((n) => walk(n));
  return JSON.stringify(runs);
}

export function chapterLockReason(blocks) {
  try {
    for (const block of blocks || []) {
      const html = [
        "text",
        "paragraph",
        "heading",
        "blockquote",
        "reference",
        "footnote",
      ].includes(block.type)
        ? [block.content]
        : block.type === "list"
          ? block.items || []
          : [];
      for (const value of html) {
        if (
          fingerprint(value) !== fingerprint(inlineToHtml(htmlToInline(value)))
        )
          return "This paragraph has formatting this editor cannot safely keep. Editing is disabled; its text and figure links have not been changed.";
      }
    }
    return null;
  } catch {
    return "This paragraph cannot be safely opened in this editor. Its text and figure links have not been changed.";
  }
}
