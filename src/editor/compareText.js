// Find the changed passage without a quadratic diff on large imports. Keep
// whitespace and whole words so both sides reproduce the exact original.
// Disjoint edits share one highlight from the first through the last change.
export function compareText(saved, draft) {
  const a = saved.split(/(\s+)/u);
  const b = draft.split(/(\s+)/u);
  let first = 0;
  let endA = a.length;
  let endB = b.length;
  while (first < Math.min(endA, endB) && a[first] === b[first]) first++;
  while (endA > first && endB > first && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  function parts(words, end) {
    return {
      before: words.slice(0, first).join(""),
      change: words.slice(first, end).join(""),
      after: words.slice(end).join(""),
    };
  }
  return [parts(a, endA), parts(b, endB)];
}
