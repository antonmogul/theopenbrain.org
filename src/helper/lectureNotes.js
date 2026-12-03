/**
 * Lecture notes in the reader (OPENBRAIN-59). A student's note on a lecture
 * slide carries where that slide came from in the book (module, section,
 * paragraph); these pure functions decide where it shows in the chapter and
 * how it is labelled. Nothing here touches the DOM or the network.
 *
 * A note row, as rpc/my_lecture_notes returns it:
 *   { id, session_id, slide_id, slide_label, slide_number, content,
 *     module_slug, section_slug, paragraph_id, updated_at,
 *     lecture_title, held_on, share_token }
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "3 Dec 2026" from YYYY-MM-DD, read as a calendar day. */
export function lectureDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  if (!m) return "";
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : "";
}

/** "Retina, week 3 · 3 Dec 2026": how a lecture's notes are named. */
export function lectureLabel(note) {
  const title = String(note?.lecture_title || "").trim() || "Lecture";
  const date = lectureDate(note?.held_on);
  return date ? `${title} · ${date}` : title;
}

/** The link back to the slide the note was taken on. */
export function lectureSlidePath(note) {
  if (!note?.share_token) return "";
  const n = Number(note.slide_number);
  return `/lecture/${note.share_token}${Number.isFinite(n) && n > 1 ? `#${n}` : ""}`;
}

/**
 * Every id and slug in a chapter tree (useText().text): what a note can be
 * anchored to. The tree nests paragraphs under sections, subsections and
 * boxes; a note only needs to know whether its paragraph or section is in
 * the chapter the reader has open.
 */
export function chapterAnchors(text) {
  const ids = new Set();
  const slugs = new Set();
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node.id === "string" && node.id) ids.add(node.id);
    if (typeof node.slug === "string" && node.slug) slugs.add(node.slug);
    for (const value of Object.values(node))
      if (value && typeof value === "object") walk(value);
  };
  walk(text);
  // The reader's intro is the "introduction" section without its slug, and
  // its element carries none: a note on that section stands at the intro's
  // first paragraph.
  const targets = new Map();
  const intro = Array.isArray(text?.intro) ? text.intro[0] : null;
  if (intro && !slugs.has("introduction")) {
    slugs.add("introduction");
    const first = (intro.paragraphs || []).find(
      (p) => typeof p?.id === "string" && p.id
    );
    if (first) targets.set("introduction", first.id);
  }
  return { ids, slugs, targets };
}

/**
 * Where a note shows in this chapter:
 *   paragraph  beside the paragraph its slide came from
 *   section    at the section's heading (a divider slide, or the paragraph
 *              has since been removed from the chapter); `target` names the
 *              element when the section's own slug is not on the page
 *   chapter    in the Notebook only: nothing left to stand beside
 */
export function anchorOf(note, anchors) {
  const ids = anchors?.ids;
  const slugs = anchors?.slugs;
  if (note?.paragraph_id && ids?.has(note.paragraph_id))
    return { kind: "paragraph", id: note.paragraph_id };
  if (note?.section_slug && slugs?.has(note.section_slug)) {
    const target = anchors.targets?.get(note.section_slug);
    return {
      kind: "section",
      id: note.section_slug,
      ...(target ? { target } : {}),
    };
  }
  return { kind: "chapter", id: null };
}

const byLecture = (a, b) =>
  String(a.held_on || "").localeCompare(String(b.held_on || "")) ||
  String(a.session_id || "").localeCompare(String(b.session_id || "")) ||
  (Number(a.slide_number) || 0) - (Number(b.slide_number) || 0);

/**
 * The chapter's lecture notes, each with its anchor, label and slide link,
 * oldest lecture first and in slide order within one. Notes for another
 * chapter (when `moduleSlug` is given) and empty notes are left out.
 */
export function placeLectureNotes(notes, anchors, { moduleSlug } = {}) {
  return (Array.isArray(notes) ? notes : [])
    .filter(
      (n) =>
        n &&
        n.id &&
        String(n.content || "").trim() !== "" &&
        (!moduleSlug || !n.module_slug || n.module_slug === moduleSlug)
    )
    .slice()
    .sort(byLecture)
    .map((n) => ({
      ...n,
      anchor: anchorOf(n, anchors),
      label: lectureLabel(n),
      slidePath: lectureSlidePath(n),
    }));
}

/**
 * One layer per lecture session, for the Notebook: the same deck taught
 * twice is two sessions, so two labelled sets.
 * @returns {Array<{ sessionId, label, title, heldOn, slidePath, notes }>}
 */
export function lectureLayers(placed) {
  const layers = new Map();
  for (const note of Array.isArray(placed) ? placed : []) {
    const key = note.session_id || note.label;
    if (!layers.has(key))
      layers.set(key, {
        sessionId: note.session_id || null,
        label: note.label,
        title: String(note.lecture_title || "").trim() || "Lecture",
        heldOn: note.held_on || "",
        lecturePath: note.share_token ? `/lecture/${note.share_token}` : "",
        notes: [],
      });
    layers.get(key).notes.push(note);
  }
  return [...layers.values()];
}

/**
 * The notes that stand beside something on the page, grouped by what they
 * stand beside, in the order given (so two sessions' notes on one paragraph
 * keep their lecture order).
 * @returns {Array<{ key, kind, id, target, notes }>}
 */
export function lectureMarks(placed) {
  const marks = new Map();
  for (const note of Array.isArray(placed) ? placed : []) {
    if (!note.anchor || note.anchor.kind === "chapter") continue;
    const key = `${note.anchor.kind}:${note.anchor.id}`;
    if (!marks.has(key))
      marks.set(key, {
        key,
        kind: note.anchor.kind,
        id: note.anchor.id,
        // What to look for on the page (findReaderAnchor).
        target: note.anchor.target || note.anchor.id,
        notes: [],
      });
    marks.get(key).notes.push(note);
  }
  return [...marks.values()];
}

/**
 * Rows for the timeline's notes lane: paragraph-anchored notes only (the
 * lane places by paragraph), each saying which lecture it is from.
 */
export function lectureTimelineNotes(placed) {
  return (Array.isArray(placed) ? placed : [])
    .filter((n) => n.anchor?.kind === "paragraph")
    .map((n) => ({
      id: `lecture-${n.id}`,
      paragraph_id: n.anchor.id,
      content: `${n.label}: ${n.content}`,
    }));
}
