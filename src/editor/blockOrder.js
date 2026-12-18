// Within a section, a header or a change in indentation starts another
// group. Don't detach the children of a subsection by dragging its header.
function peers(a, b) {
  return (
    !!a &&
    !!b &&
    a.section_id === b.section_id &&
    !a.is_subsection_header &&
    !b.is_subsection_header &&
    (a.subsection_level || 0) === (b.subsection_level || 0)
  );
}

export function canPosition(rows, i) {
  return peers(rows[i], rows[i - 1]) || peers(rows[i], rows[i + 1]);
}

export function blockPositions(rows, id) {
  const at = rows.findIndex((row) => row.id === id);
  if (at < 0 || !canPosition(rows, at)) return [];
  let first = at,
    last = at;
  while (peers(rows[at], rows[first - 1])) first--;
  while (peers(rows[at], rows[last + 1])) last++;
  return rows
    .slice(first, last + 1)
    .map((row, i) => ({ row, index: i + first }));
}

// Destination is the final index in the section, including the moved row.
// Only the affected slice and its versions have to travel to the server.
export function movePlan(rows, id, destination) {
  const from = rows.findIndex((row) => row.id === id);
  if (
    from < 0 ||
    !Number.isInteger(destination) ||
    !rows[destination] ||
    from === destination
  )
    return null;
  const range = rows.slice(
    Math.min(from, destination),
    Math.max(from, destination) + 1
  );
  if (!range.every((row) => peers(rows[from], row))) return null;
  const order = range.map((row) => row.id);
  if (from < destination) order.push(order.shift());
  else order.unshift(order.pop());
  return { range, order, from };
}

// A drop is in a gap. Once the source is removed, later gaps move up one.
export function dropPosition(from, over, below) {
  const gap = over + (below ? 1 : 0);
  return gap > from ? gap - 1 : gap;
}
