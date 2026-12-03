import { describe, expect, it } from "vitest";
import fixture from "@/stories/retinaFullReaderData.json";
import { transformModuleToChapterFormat } from "@/composables/chapterTransform.mjs";
import { chapterOutline, slidesFromOutline } from "@/data/decks/lecture.js";
import {
  anchorOf,
  chapterAnchors,
  lectureDate,
  lectureLabel,
  lectureLayers,
  lectureMarks,
  lectureSlidePath,
  lectureTimelineNotes,
  placeLectureNotes,
} from "../lectureNotes.js";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const GONE = "99999999-9999-4999-8999-999999999999";

const text = {
  intro: [{ id: "intro-id", slug: "introduction", paragraphs: [{ id: P1 }] }],
  sections: [
    {
      id: "s1",
      slug: "photoreceptors",
      paragraphs: [
        { id: "h1", subSection: [{ id: "sub", paragraphs: [{ id: P2 }] }] },
      ],
    },
  ],
};

const note = (over = {}) => ({
  id: "n1",
  session_id: "sess-a",
  slide_id: "slide-1",
  slide_label: "Rods and cones",
  slide_number: 3,
  content: "Rods saturate in daylight.",
  module_slug: "the-retina",
  section_slug: "photoreceptors",
  paragraph_id: P2,
  updated_at: "2026-12-03T10:00:00Z",
  lecture_title: "Retina, week 3",
  held_on: "2026-12-03",
  share_token: "a".repeat(32),
  ...over,
});

describe("labels", () => {
  it("reads the date as a calendar day", () => {
    expect(lectureDate("2026-12-03")).toBe("3 Dec 2026");
    expect(lectureDate("2026-01-31T23:59:59Z")).toBe("31 Jan 2026");
    expect(lectureDate("")).toBe("");
    expect(lectureDate("2026-13-01")).toBe("");
  });

  it("names a lecture by its title and date", () => {
    expect(lectureLabel(note())).toBe("Retina, week 3 · 3 Dec 2026");
    expect(lectureLabel(note({ held_on: null }))).toBe("Retina, week 3");
    expect(lectureLabel(note({ lecture_title: " " }))).toBe(
      "Lecture · 3 Dec 2026"
    );
  });

  it("links back to the slide", () => {
    expect(lectureSlidePath(note())).toBe(`/lecture/${"a".repeat(32)}#3`);
    expect(lectureSlidePath(note({ slide_number: 1 }))).toBe(
      `/lecture/${"a".repeat(32)}`
    );
    expect(lectureSlidePath(note({ slide_number: null }))).toBe(
      `/lecture/${"a".repeat(32)}`
    );
    expect(lectureSlidePath(note({ share_token: null }))).toBe("");
  });
});

describe("anchoring", () => {
  const anchors = chapterAnchors(text);

  it("collects every id and slug in the chapter tree, however deep", () => {
    expect(anchors.ids.has(P1)).toBe(true);
    expect(anchors.ids.has(P2)).toBe(true);
    expect(anchors.slugs.has("photoreceptors")).toBe(true);
    expect(anchors.slugs.has("introduction")).toBe(true);
    expect(chapterAnchors(null).ids.size).toBe(0);
  });

  it("puts a note beside its paragraph when the chapter still has it", () => {
    expect(anchorOf(note(), anchors)).toEqual({ kind: "paragraph", id: P2 });
  });

  it("falls back to the section when the paragraph is gone or was never set", () => {
    expect(anchorOf(note({ paragraph_id: GONE }), anchors)).toEqual({
      kind: "section",
      id: "photoreceptors",
    });
    expect(anchorOf(note({ paragraph_id: null }), anchors)).toEqual({
      kind: "section",
      id: "photoreceptors",
    });
  });

  it("keeps a note with nothing to stand beside for the Notebook", () => {
    expect(
      anchorOf(note({ paragraph_id: GONE, section_slug: "removed" }), anchors)
    ).toEqual({ kind: "chapter", id: null });
    expect(anchorOf(note(), null)).toEqual({ kind: "chapter", id: null });
  });
});

describe("placeLectureNotes", () => {
  const anchors = chapterAnchors(text);

  it("leaves out empty notes and notes for another chapter", () => {
    const placed = placeLectureNotes(
      [
        note(),
        note({ id: "n2", content: "  " }),
        note({ id: "n3", module_slug: "stress" }),
        null,
      ],
      anchors,
      { moduleSlug: "the-retina" }
    );
    expect(placed.map((n) => n.id)).toEqual(["n1"]);
    expect(placed[0]).toMatchObject({
      anchor: { kind: "paragraph", id: P2 },
      label: "Retina, week 3 · 3 Dec 2026",
      slidePath: `/lecture/${"a".repeat(32)}#3`,
    });
  });

  it("orders by lecture date, then slide", () => {
    const placed = placeLectureNotes(
      [
        note({ id: "late", held_on: "2026-12-10", session_id: "sess-b" }),
        note({ id: "s5", slide_number: 5 }),
        note({ id: "s2", slide_number: 2 }),
      ],
      anchors
    );
    expect(placed.map((n) => n.id)).toEqual(["s2", "s5", "late"]);
  });

  it("is safe on nothing", () => {
    expect(placeLectureNotes(null, anchors)).toEqual([]);
    expect(lectureLayers(null)).toEqual([]);
    expect(lectureMarks(null)).toEqual([]);
    expect(lectureTimelineNotes(null)).toEqual([]);
  });
});

describe("two sessions of one lecture", () => {
  const anchors = chapterAnchors(text);
  const placed = placeLectureNotes(
    [
      note({ id: "a1" }),
      note({ id: "a2", slide_number: 4, paragraph_id: P1 }),
      note({
        id: "b1",
        session_id: "sess-b",
        held_on: "2026-12-10",
        share_token: "b".repeat(32),
        content: "Second time: the Purkinje shift.",
      }),
      note({
        id: "b2",
        session_id: "sess-b",
        held_on: "2026-12-10",
        share_token: "b".repeat(32),
        slide_number: 1,
        paragraph_id: null,
      }),
    ],
    anchors
  );

  it("gives two labelled sets in the Notebook", () => {
    const layers = lectureLayers(placed);
    expect(layers.map((l) => l.label)).toEqual([
      "Retina, week 3 · 3 Dec 2026",
      "Retina, week 3 · 10 Dec 2026",
    ]);
    expect(layers.map((l) => l.notes.map((n) => n.id))).toEqual([
      ["a1", "a2"],
      ["b2", "b1"],
    ]);
    expect(layers[1].lecturePath).toBe(`/lecture/${"b".repeat(32)}`);
  });

  it("shows both sessions' notes beside the same paragraph, in lecture order", () => {
    const marks = lectureMarks(placed);
    const onP2 = marks.find((m) => m.id === P2);
    expect(onP2.kind).toBe("paragraph");
    expect(onP2.notes.map((n) => n.id)).toEqual(["a1", "b1"]);
    expect(onP2.notes.map((n) => n.label)).toEqual([
      "Retina, week 3 · 3 Dec 2026",
      "Retina, week 3 · 10 Dec 2026",
    ]);
    expect(marks.find((m) => m.id === P1).notes.map((n) => n.id)).toEqual([
      "a2",
    ]);
    // A divider slide's note stands at the section heading.
    expect(marks.find((m) => m.kind === "section")).toMatchObject({
      id: "photoreceptors",
      target: "photoreceptors",
      notes: [expect.objectContaining({ id: "b2" })],
    });
  });

  it("feeds the timeline's notes lane paragraph notes only, labelled", () => {
    const rows = lectureTimelineNotes(placed);
    expect(rows.map((r) => r.id)).toEqual([
      "lecture-a1",
      "lecture-a2",
      "lecture-b1",
    ]);
    expect(rows[2]).toEqual({
      id: "lecture-b1",
      paragraph_id: P2,
      content: "Retina, week 3 · 10 Dec 2026: Second time: the Purkinje shift.",
    });
  });
});

describe("with the Retina as the reader renders it", () => {
  // The whole trip: a slide made from a paragraph by the picker, a note on
  // it, and the reader's chapter tree built from the same rows.
  const { module, sections, paragraphs, animations } = fixture;
  const outline = chapterOutline({ module, sections, paragraphs, animations });
  const section = outline.sections.find((s) =>
    s.items.some((i) => i.kind === "text")
  );
  const item = section.items.find((i) => i.kind === "text");
  const [divider, slide] = slidesFromOutline(outline, [item.key]);
  // Assembled as useChapter does before the transform.
  const chapter = transformModuleToChapterFormat({
    ...module,
    sections: sections.map((s) => ({
      ...s,
      paragraphs: paragraphs.filter((p) => p.section_id === s.id),
    })),
  });
  const anchors = chapterAnchors(chapter);

  it("anchors a paragraph slide's note to that paragraph", () => {
    expect(slide.source.paragraphId).toBe(item.paragraphId);
    const placed = placeLectureNotes(
      [
        note({
          paragraph_id: slide.source.paragraphId,
          section_slug: slide.source.sectionSlug,
          module_slug: slide.source.moduleSlug,
        }),
      ],
      anchors,
      { moduleSlug: module.slug }
    );
    expect(placed[0].anchor).toEqual({
      kind: "paragraph",
      id: item.paragraphId,
    });
  });

  it("anchors a divider slide's note to its section", () => {
    expect(divider.source.paragraphId).toBeNull();
    const placed = placeLectureNotes(
      [
        note({
          paragraph_id: null,
          section_slug: divider.source.sectionSlug,
          module_slug: divider.source.moduleSlug,
        }),
      ],
      anchors,
      { moduleSlug: module.slug }
    );
    expect(placed[0].anchor).toMatchObject({
      kind: "section",
      id: section.slug,
    });
    // The intro has no slug on the page: its note stands at its first
    // paragraph.
    if (section.slug === "introduction")
      expect(anchors.ids.has(placed[0].anchor.target)).toBe(true);
    expect(lectureMarks(placed)[0].target).toBe(
      placed[0].anchor.target || section.slug
    );
  });
});
