/*
 * Slides from chapter content (OPENBRAIN-58): the outline the picker shows
 * and the entries it makes, against the Retina as the reader stories load it
 * (src/stories/retinaFullReaderData.json, an export of the published
 * chapter).
 */
import { describe, expect, it } from "vitest";
import retina from "@/stories/retinaFullReaderData.json";
import { safeSlides } from "@/components/deck/slides/layouts.js";
import { normalizeSlide, validateDeck } from "../validate.js";
import {
  chapterOutline,
  clip,
  pickableKeys,
  plainText,
  sentences,
  slideSource,
  slideTextFrom,
  slidesFromOutline,
  uploadedSlideEntry,
} from "../lecture.js";

const outline = chapterOutline(retina, {
  widgetThumbs: {
    "upload:retina-photoreceptors": "/thumbs/photoreceptors.jpg",
  },
});
const section = (slug) => outline.sections.find((s) => s.slug === slug);
const errors = (problems) => problems.filter((p) => p.level === "error");

describe("plainText", () => {
  it("drops citation numbers, tags and entities", () => {
    expect(
      plainText(
        'Rods &amp; cones<sup class="citation-ref" data-ref="3">3</sup> respond to <em>light</em>&nbsp;.'
      )
    ).toBe("Rods & cones respond to light.");
  });

  it("skips a tag whose attribute holds a sentence with > in it", () => {
    expect(
      plainText(
        `with <span class='hoverImg' data-hover-text="He wrote a > b. It's quoted.">Alcmeon</span> first`
      )
    ).toBe("with Alcmeon first");
  });

  it("keeps superscripts that aren't citations", () => {
    expect(plainText("Ca<sup>2+</sup> enters")).toBe("Ca 2+ enters");
  });

  it("takes anything", () => {
    expect(plainText(null)).toBe("");
    expect(plainText(12)).toBe("");
  });
});

describe("sentences and slideTextFrom", () => {
  it("doesn't end a sentence on an abbreviation", () => {
    expect(
      sentences(
        "Rods saturate (e.g. in daylight). Cones do not, see Fig. 3. Baden et al. showed this."
      )
    ).toEqual([
      "Rods saturate (e.g. in daylight).",
      "Cones do not, see Fig. 3.",
      "Baden et al. showed this.",
    ]);
  });

  it("leads with the first sentence and fills two blocks with whole sentences", () => {
    const first = "Light enters the eye at the cornea.";
    const more = Array.from(
      { length: 12 },
      (_, i) =>
        `Sentence number ${i + 1} says something about the lens and the retina.`
    );
    const { lead, paragraphs, rest } = slideTextFrom(
      [first, ...more].join(" ")
    );
    expect(lead).toBe(first);
    expect(paragraphs).toHaveLength(2);
    for (const p of paragraphs) {
      expect(p.length).toBeLessThanOrEqual(260);
      expect(p.endsWith(".")).toBe(true);
    }
    expect(rest).toBeGreaterThan(0);
    // Nothing is invented or reordered.
    expect([lead, ...paragraphs].join(" ")).toBe(
      [first, ...more]
        .join(" ")
        .slice(0, [lead, ...paragraphs].join(" ").length)
    );
  });

  it("keeps a single sentence as the body, cut at a word when it is too long", () => {
    expect(slideTextFrom("One short sentence.")).toEqual({
      lead: "",
      paragraphs: ["One short sentence."],
      rest: 0,
    });
    const long = `${"word ".repeat(80)}end.`;
    const { paragraphs } = slideTextFrom(long);
    expect(paragraphs).toHaveLength(1);
    expect(paragraphs[0].length).toBeLessThanOrEqual(260);
    expect(paragraphs[0].endsWith("…")).toBe(true);
  });

  it("clips at a word", () => {
    expect(clip("Amacrine and ganglion cells", 12)).toBe("Amacrine…");
    expect(clip("short", 12)).toBe("short");
  });
});

describe("chapterOutline", () => {
  it("lists the chapter's teaching sections in reading order", () => {
    expect(outline).toMatchObject({
      moduleSlug: "the-retina",
      moduleTitle: "The Retina",
      number: 2,
    });
    const slugs = outline.sections.map((s) => s.slug);
    expect(slugs.slice(0, 4)).toEqual([
      "introduction",
      "story-of-the-eye",
      "organization-and-cell-types-in-the-retina",
      "photoreceptors-and-phototransduction",
    ]);
    // Lists aren't teaching content.
    expect(slugs).not.toContain("further-reading");
    expect(slugs).not.toContain("references");
    expect(outline.sections.some((s) => s.isBox)).toBe(true);
  });

  it("offers each paragraph as text, with its figure after it", () => {
    const items = section("story-of-the-eye").items;
    expect(items[0]).toMatchObject({
      key: "retina-section-story-of-the-eye-p0",
      kind: "text",
      paragraphId: "retina-section-story-of-the-eye-p0",
    });
    expect(
      items[0].text.startsWith("It is believed that the ancient Greeks")
    ).toBe(true);
    // No markup and no citation numbers reach a slide.
    expect(items[0].text).not.toMatch(/<|&#|anatomy 1\./);
    expect(items[0].excerpt.length).toBeLessThanOrEqual(140);
    expect(items[1]).toMatchObject({
      key: "retina-section-story-of-the-eye-p0#figure",
      kind: "figure",
      media: "lottie",
      title: "Eye structure",
      eyebrow: "Figure 2",
      image: { src: "" },
      placeholder: "Animated figure: open it in the chapter",
    });
  });

  it("finds a still for image figures, inline images and video posters", () => {
    const figures = outline.sections
      .flatMap((s) => s.items)
      .filter((i) => i.kind === "figure");
    const opponency = figures.find((f) => f.title === "Color Opponency");
    expect(opponency).toMatchObject({
      media: "image",
      eyebrow: "Figure 18",
      image: {
        src: "/publicAssets/images/the-retina/figures/colour-opponency.png",
      },
    });
    expect(opponency.caption).toMatch(/^Stare at the cross/);
    // An image block's key becomes the path the reader loads.
    expect(
      figures.find((f) => f.title === "Starburst amacrine cells").image.src
    ).toBe("/publicAssets/images/GABAergic.png");
    expect(figures.find((f) => f.title === "Tom Baden")).toMatchObject({
      media: "video",
      image: { src: "/publicAssets/videos/baden.webp" },
    });
    // A widget shows its thumbnail when one was captured, else a placeholder.
    expect(figures.find((f) => f.title === "Photoreceptors")).toMatchObject({
      media: "widget",
      image: { src: "/thumbs/photoreceptors.jpg" },
    });
    expect(
      figures.find((f) => f.title === "Synaptic architecture")
    ).toMatchObject({ media: "widget", image: { src: "" } });
  });

  it("offers a figure shared by paragraphs in a row once", () => {
    for (const s of outline.sections) {
      const keys = s.items.map((i) => i.key);
      expect(new Set(keys).size, s.slug).toBe(keys.length);
    }
    const rows = retina.paragraphs.filter((p) => p.animation_id);
    const runs = rows.filter(
      (p, i) =>
        i > 0 &&
        rows[i - 1].animation_id === p.animation_id &&
        rows[i - 1].section_id === p.section_id &&
        rows[i - 1].order_index === p.order_index - 1
    );
    const figureKeys = new Set(
      outline.sections.flatMap((s) => s.items).map((i) => i.key)
    );
    for (const p of runs) expect(figureKeys.has(`${p.id}#figure`)).toBe(false);
  });

  it("shows subsection headings without offering them", () => {
    const s = section(
      "amacrine-and-ganglion-cells-circuits-computations-and-output"
    );
    expect(s.items.some((i) => i.kind === "heading")).toBe(true);
    expect(pickableKeys(s).some((k) => k.endsWith("#heading"))).toBe(false);
  });

  it("takes empty or missing rows", () => {
    expect(chapterOutline(null).sections).toEqual([]);
    expect(
      chapterOutline({ module: {}, sections: [{ id: 1 }] }).sections
    ).toEqual([]);
  });
});

describe("slidesFromOutline", () => {
  const picked = [
    ...pickableKeys(section("story-of-the-eye")),
    ...pickableKeys(section("photoreceptors-and-phototransduction")),
    ...pickableKeys(
      section("amacrine-and-ganglion-cells-circuits-computations-and-output")
    ),
  ];
  const entries = slidesFromOutline(outline, picked);

  it("makes three sections of the Retina into a deck that publishes", () => {
    expect(entries.length).toBeGreaterThan(10);
    expect(entries.length).toBeLessThanOrEqual(100);
    expect(errors(validateDeck(entries))).toEqual([]);
    // Every entry is what the database would hand back and renders.
    for (const e of entries) expect(normalizeSlide(e)).toEqual(e);
    expect(safeSlides(entries).problems).toEqual([]);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
  });

  it("fits the layouts' text lengths, so the editor's only warnings are figures still missing a picture", () => {
    const everything = slidesFromOutline(
      outline,
      outline.sections.flatMap((s) => pickableKeys(s))
    ).slice(0, 100);
    const codes = new Set(validateDeck(everything).map((p) => p.code));
    expect([...codes].filter((c) => c !== "W_PLACEHOLDER")).toEqual([]);
  });

  it("opens each section with a divider and uses a text slide per paragraph, an image slide per figure", () => {
    expect(entries[0]).toMatchObject({
      layout: "section",
      label: "Story of the eye",
      props: { eyebrow: "Chapter 2 · The Retina", title: "Story of the eye" },
      source: {
        moduleSlug: "the-retina",
        sectionSlug: "story-of-the-eye",
        paragraphId: null,
      },
    });
    expect(entries.filter((e) => e.layout === "section")).toHaveLength(3);
    expect(entries[1]).toMatchObject({
      layout: "text",
      props: { eyebrow: "Story of the eye", title: "Story of the eye" },
    });
    expect(entries[2]).toMatchObject({
      layout: "image",
      props: {
        eyebrow: "Figure 2",
        title: "Eye structure",
        image: { placeholder: "Animated figure: open it in the chapter" },
      },
    });
    expect(new Set(entries.map((e) => e.layout))).toEqual(
      new Set(["section", "text", "image", "widget"])
    );
  });

  it("records where every slide came from", () => {
    for (const e of entries) {
      const src = slideSource(e);
      expect(src.moduleSlug).toBe("the-retina");
      expect(section(src.sectionSlug), e.label).toBeTruthy();
      expect(src.moduleTitle).toBe("The Retina");
      expect(src.sectionTitle).toBe(section(src.sectionSlug).title);
      if (e.layout === "section") expect(src.paragraphId).toBeNull();
      else
        expect(
          retina.paragraphs.some((p) => p.id === src.paragraphId),
          e.label
        ).toBe(true);
    }
    // A paragraph's text and its figure point at the same paragraph.
    expect(slideSource(entries[1]).paragraphId).toBe(
      "retina-section-story-of-the-eye-p0"
    );
    expect(slideSource(entries[2]).paragraphId).toBe(
      "retina-section-story-of-the-eye-p0"
    );
  });

  it("puts a paragraph's first sentences on the slide and all of it in the speaker notes", () => {
    const slide = entries[1];
    const full = section("story-of-the-eye").items[0].text;
    const shown = [slide.props.lead, ...slide.props.paragraphs]
      .filter(Boolean)
      .join(" ");
    expect(full.startsWith(shown)).toBe(true);
    expect(shown.length).toBeLessThan(full.length);
    expect(slide.notes).toBe(full);
    for (const p of slide.props.paragraphs)
      expect(p.length).toBeLessThanOrEqual(260);
  });

  it("titles a paragraph under a subsection heading with that heading", () => {
    const under = entries.find(
      (e) => e.layout === "text" && e.props.title === "Circuit computations"
    );
    // The section's long title is cut at a word for the eyebrow.
    expect(under.props.eyebrow).toBe("Amacrine and ganglion cells…");
  });

  it("makes only what was picked, in reading order whatever the pick order", () => {
    const two = slidesFromOutline(
      outline,
      [
        "retina-section-story-of-the-eye-p1",
        "retina-section-story-of-the-eye-p0#figure",
      ],
      { dividers: false }
    );
    expect(two.map((e) => e.layout)).toEqual(["image", "text"]);
    expect(slidesFromOutline(outline, [])).toEqual([]);
    expect(slidesFromOutline(outline, ["no-such-key"])).toEqual([]);
  });

  it("gives ids that don't collide with the deck's", () => {
    const first = slidesFromOutline(outline, picked.slice(0, 3));
    const again = slidesFromOutline(outline, picked.slice(0, 3), {
      existingIds: first.map((e) => e.id),
    });
    expect(first.some((e) => again.some((x) => x.id === e.id))).toBe(false);
  });
});

describe("slideSource", () => {
  it("reads only a source with a chapter", () => {
    expect(slideSource({})).toBeNull();
    expect(slideSource({ source: { chapter: "the-retina" } })).toBeNull();
    expect(slideSource({ source: "the-retina" })).toBeNull();
    expect(
      slideSource({
        source: { moduleSlug: " the-retina ", sectionSlug: "", paragraphId: 7 },
      })
    ).toEqual({
      moduleSlug: "the-retina",
      sectionSlug: null,
      paragraphId: "7",
      moduleTitle: "",
      sectionTitle: "",
    });
  });

  it("survives normalising, as the database round trip does", () => {
    const entry = slidesFromOutline(outline, [
      "retina-section-story-of-the-eye-p0",
    ])[1];
    expect(slideSource(normalizeSlide(entry))).toEqual(slideSource(entry));
  });
});

describe("uploadedSlideEntry", () => {
  it("makes a full-picture slide named after the file", () => {
    const entry = uploadedSlideEntry({
      src: "https://x.supabase.co/storage/v1/object/public/chapter-media/decks/d/week-3_recap.png",
      name: "week-3_recap.png",
      existingIds: ["s-00000000"],
    });
    expect(entry).toMatchObject({
      label: "week 3 recap",
      layout: "image",
      props: { full: true, title: "week 3 recap" },
    });
    expect(entry.source).toBeUndefined();
    expect(errors(validateDeck([entry]))).toEqual([]);
  });
});
