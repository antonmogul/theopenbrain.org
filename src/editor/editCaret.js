// Rendering a paragraph and editing it use different DOM trees. Locate the
// clicked text run rather than trying to reuse a browser range after mount.
// An ambiguous run (two identical links, for example) uses the usual focus.
export function clickedText(event) {
  if (!event.detail) return null;
  const { clientX: x, clientY: y, currentTarget } = event;
  const point = document.caretPositionFromPoint?.(x, y);
  const range = point ? null : document.caretRangeFromPoint?.(x, y);
  const node = point?.offsetNode ?? range?.startContainer;
  const offset = point?.offset ?? range?.startOffset;
  if (
    node?.nodeType !== Node.TEXT_NODE ||
    !currentTarget.contains(node) ||
    !node.parentElement?.closest(
      ".bp-prose,.bp-list,.bp-heading,.bp-quote,.bp-subhead,.editable-content"
    ) ||
    node.parentElement.closest("sup,.figure-ref") ||
    !node.data.trim()
  )
    return null;
  return { text: node.data, offset };
}

export function textPosition(doc, click) {
  if (!click?.text) return null;
  const positions = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const from = node.text.indexOf(click.text);
    if (from < 0) return;
    if (node.text.indexOf(click.text, from + 1) !== -1) positions.push(null);
    positions.push(pos + from + click.offset);
  });
  return positions.length === 1 ? positions[0] : null;
}
