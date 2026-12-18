// A filter on the write closes the gap between a read and the save.
// PostgREST expects a literal plus in timestamp offsets to be escaped.
const filter = (value) =>
  value == null ? "is.null" : "eq." + encodeURIComponent(value);

export const matchVersion = (updatedAt) => "&updated_at=" + filter(updatedAt);

// A figure and the paragraph's words are independent edits. Match only the
// two binding fields when changing a figure or restoring one through Undo.
// A concurrent text edit can then succeed without being replaced.
export function figureBinding(row) {
  return {
    animation_id: row.animation_id ?? null,
    animation_trigger: row.animation_trigger ?? null,
  };
}
export function matchFigure(row) {
  return (
    "&animation_id=" +
    filter(row.animation_id) +
    "&animation_trigger=" +
    filter(row.animation_trigger)
  );
}
