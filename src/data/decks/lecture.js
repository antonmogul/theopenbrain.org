/**
 * Slides made from chapter content (OPENBRAIN-58): what the deck editor's
 * "Add from chapter" picker offers, and the deck entries it makes. Plain
 * data in, plain data out; nothing here imports Vue or asks the network.
 *
 * chapterOutline(rows) turns a chapter's database rows (the module, its
 * sections, their paragraphs and the figure records those name) into what a
 * teacher can pick: per section, its paragraphs and their figures, images,
 * widgets and videos, in reading order.
 *
 * slidesFromOutline(outline, picked) makes one deck entry per picked item,
 * with existing layouts: a paragraph is a `text` slide (its first sentences;
 * the whole paragraph goes into the speaker notes), anything with a picture
 * is an `image` slide, and each section that contributes opens with a
 * `section` divider. Every entry records where it came from:
 *
 *   source: { moduleSlug, sectionSlug, paragraphId, moduleTitle, sectionTitle }
 *
 * `paragraphId` is null on a divider. The lecture page shows the source as a
 * link into the chapter, and a student's note on the slide is filed in the
 * chapter at that paragraph (save_lecture_note() copies the first three keys
 * onto the note). slideSource() reads it back from any entry, safely.
 */
import lateral from "@/widgets/figures/lateral-organization/schema.js";
import { imageUrl } from "@/editor/media.mjs";
import { newSlideId } from "./validate.js";
import { isSlideWidget } from "./widget.js";
import { initialSelectOf } from "@/widgets/uploaded/widgetHost";

// What fits a text slide at its design size (TextSlide.vue: a 40px lead and
// 32px paragraphs in an 1100px column). Past this the slide overflows, so
// the rest of the paragraph stays in the speaker notes and in the chapter.
const LEAD_MAX = 120; // fields.js: text.lead maxChars
const BODY_MAX = 260; // fields.js: text.paragraphs maxChars
const BODY_COUNT = 2;
const TITLE_MAX = 60;
const DIVIDER_TITLE_MAX = 40;
const LABEL_MAX = 40;
const EYEBROW_MAX = 40;
const CAPTION_MAX = 320;
const EXCERPT_MAX = 140;
const NOTES_MAX = 4000;

// Sections that are lists, not teaching content.
const SKIPPED_SECTIONS = new Set([
  "references",
  "further-reading",
  "footnotes",
]);

const isObject = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => (typeof v === "string" ? v : "");

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  deg: "°",
  micro: "µ",
};

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (code[0] === "#") {
      const n =
        code[1].toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000
        ? String.fromCodePoint(n)
        : "";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/**
 * A paragraph's HTML as the words a slide can show: citation superscripts
 * go (a "12" in the middle of a sentence means nothing on a slide), tags go,
 * entities are decoded and white space is single. Tags are skipped with
 * their quoted attributes, which in this book hold whole sentences (a
 * hover image's caption) and may contain ">".
 */
export function plainText(html) {
  const source = text(html).replace(
    /<sup\b[^>]*class=(["'])[^"']*citation-ref[^"']*\1[^>]*>[\s\S]*?<\/sup>/gi,
    ""
  );
  let out = "";
  let quote = "";
  let inTag = false;
  for (const ch of source) {
    if (inTag) {
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") {
        inTag = false;
        out += " ";
      }
    } else if (ch === "<") inTag = true;
    else out += ch;
  }
  return decodeEntities(out)
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?)])/g, "$1")
    .trim();
}

/** `s` cut at a word to at most `max` characters, with an ellipsis. */
export function clip(s, max) {
  const str = text(s).trim();
  if ([...str].length <= max) return str;
  const cut = [...str].slice(0, max - 1).join("");
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, "")}…`;
}

// Abbreviations a sentence doesn't end on.
const NOT_AN_END =
  /(?:\b(?:e\.g|i\.e|et al|Fig|Figs|vs|Dr|Prof|approx|ca|cf|No)|\b[A-Z])\.$/;

/** Plain text split into sentences (a full stop inside "e.g." or "et al." is not an end). */
export function sentences(plain) {
  const out = [];
  let current = "";
  for (const part of text(plain).split(
    /(?<=[.!?…]["’”)]?)\s+(?=["‘“(]?[A-Z0-9])/
  )) {
    current = current ? `${current} ${part}` : part;
    if (NOT_AN_END.test(current)) continue;
    out.push(current);
    current = "";
  }
  if (current) out.push(current);
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * A paragraph as a text slide's `lead` and `paragraphs`: the first sentence
 * leads when it is short enough, then whole sentences fill up to two blocks.
 * `rest` says how many sentences were left for the notes and the chapter.
 */
export function slideTextFrom(plain) {
  const list = sentences(plain);
  let lead = "";
  if (list.length > 1 && [...list[0]].length <= LEAD_MAX) lead = list.shift();
  const paragraphs = [];
  let block = "";
  while (list.length && paragraphs.length < BODY_COUNT) {
    const next = block ? `${block} ${list[0]}` : list[0];
    if ([...next].length <= BODY_MAX) {
      block = next;
      list.shift();
      continue;
    }
    if (block) {
      paragraphs.push(block);
      block = "";
      continue;
    }
    // One sentence longer than a block: it is cut, and nothing follows it.
    paragraphs.push(clip(list.shift(), BODY_MAX));
    break;
  }
  if (block && paragraphs.length < BODY_COUNT) paragraphs.push(block);
  else if (block) list.unshift(block);
  return { lead, paragraphs, rest: list.length };
}

// ── the outline ─────────────────────────────────────────────────────────────
const blocksOf = (paragraph) =>
  Array.isArray(paragraph?.content?.blocks) ? paragraph.content.blocks : [];

const KIND_PLACEHOLDER = {
  lottie: "Animated figure: open it in the chapter",
  widget: "Interactive figure: open it in the chapter",
  video: "Video: play it in the chapter",
  youtube: "Video: play it in the chapter",
  image: "Figure: open it in the chapter",
};

// A figure record's still, when it has one: its first image, its image URL,
// or a video's poster. Lotties and most widgets have none.
function stillOf(record) {
  const config = isObject(record?.config) ? record.config : {};
  const first = Array.isArray(config.images) ? config.images[0] : null;
  const src =
    text(isObject(first) ? first.src : first) || text(record?.image_file_url);
  return {
    src,
    alt: text(isObject(first) ? first.alt : "") || text(record?.title),
    caption: text(config.caption) || text(isObject(first) ? first.caption : ""),
  };
}

function figureItem(paragraph, record, widgetThumbs) {
  const config = isObject(record.config) ? record.config : {};
  const still = stillOf(record);
  const widgetId =
    text(config.widgetId) ||
    (text(record.animation_key).startsWith("widget-upload:")
      ? record.animation_key.replace(/^widget-upload:/, "upload:")
      : "");
  const kind =
    record.media_type === "widget" || (widgetId && !still.src)
      ? "widget"
      : ["video", "youtube"].includes(record.media_type)
        ? "video"
        : still.src
          ? "image"
          : "lottie";
  const src = still.src || text(widgetThumbs?.[widgetId]);
  // This split figure has no single file. Each still pairs the left and
  // right Lotties at the midpoint of the reader's captioned frame range.
  let gallery = Array.isArray(config.images) ? config.images : [];
  if (!gallery.length && record.animation_key === lateral.animationKey)
    gallery = lateral.layers.map((_, i) => ({
      src: `/publicAssets/images/the-retina/figures/lateral-organization-${i}.jpg`,
      caption: [
        text(config.infos?.[i]),
        text(config.sources?.[i]) || lateral.defaults.sources[i],
      ]
        .filter(Boolean)
        .join(" "),
      alt: text(config.infos?.[i]) || lateral.defaults.infos[i],
    }));
  const number = Number(config.figureNumber);
  return {
    key: `${paragraph.id}#figure`,
    kind: "figure",
    media: kind,
    ...(isSlideWidget(widgetId)
      ? { widgetId, select: initialSelectOf({ ...config, ...record }) }
      : {}),
    paragraphId: paragraph.id,
    title: text(record.title) || "Figure",
    eyebrow: Number.isFinite(number) && number > 0 ? `Figure ${number}` : "",
    caption: still.caption,
    // PowerPoint needs the complete gallery, not just the editor thumbnail.
    gallery,
    legend: text(config.caption) || text(record.description),
    videoUrl: text(record.video_file_url),
    lottieUrl: text(record.lottie_file_url),
    credit: text(config.credit) || text(config.source),
    image: { src, alt: still.alt },
    placeholder: KIND_PLACEHOLDER[kind],
  };
}

function blockItem(paragraph, block, index, widgetThumbs) {
  const key = `${paragraph.id}#block${index}`;
  const base = {
    key,
    kind: "figure",
    paragraphId: paragraph.id,
    eyebrow: block.figureNumber ? `Figure ${block.figureNumber}` : "",
  };
  if (block.type === "image")
    return {
      ...base,
      media: "image",
      title: text(block.title) || "Image",
      caption: text(block.caption),
      credit: text(block.credit) || text(block.source),
      image: {
        src: imageUrl(text(block.src)),
        alt: text(block.alt) || text(block.title),
      },
      placeholder: KIND_PLACEHOLDER.image,
    };
  if (block.type === "widget")
    return {
      ...base,
      media: "widget",
      ...(isSlideWidget(block.widgetId)
        ? { widgetId: block.widgetId, select: initialSelectOf(block) }
        : {}),
      title: text(block.title) || "Interactive figure",
      caption: text(block.blurb),
      credit: "",
      image: {
        src:
          text(widgetThumbs?.[text(block.widgetId)]) ||
          text(widgetThumbs?.[text(block.fallbackWidgetId)]),
        alt: text(block.title),
      },
      placeholder: KIND_PLACEHOLDER.widget,
    };
  if (block.type === "break_video")
    return {
      ...base,
      media: "video",
      title: text(block.title) || text(block.speaker) || "Video",
      caption: text(block.text),
      credit: "",
      image: { src: text(block.poster), alt: text(block.title) },
      placeholder: KIND_PLACEHOLDER.video,
    };
  return null;
}

/**
 * What a teacher can pick from a chapter.
 *
 * @param {{ module: object, sections: object[], paragraphs: object[],
 *   animations?: object[] }} rows  database rows (useLectureChapter)
 * @param {{ widgetThumbs?: Record<string, string> }} [opts]
 * @returns {{ moduleSlug, moduleTitle, number, sections: Array<{
 *   id, slug, title, isBox, items: Array<object> }> }}
 *   An item is { key, kind: 'heading'|'text'|'figure', paragraphId, … };
 *   headings are shown, never picked.
 */
export function chapterOutline(rows, { widgetThumbs = {} } = {}) {
  const module = rows?.module || {};
  const records = new Map(
    (rows?.animations || []).map((a) => [String(a.id), a])
  );
  const bySection = new Map();
  for (const p of rows?.paragraphs || []) {
    const key = String(p.section_id);
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key).push(p);
  }
  const order = (a, b) => (a.order_index ?? 0) - (b.order_index ?? 0);

  const sections = [];
  for (const section of [...(rows?.sections || [])].sort(order)) {
    if (SKIPPED_SECTIONS.has(section.slug)) continue;
    const items = [];
    let lastFigure = null;
    for (const p of (bySection.get(String(section.id)) || []).sort(order)) {
      const blocks = blocksOf(p);
      if (p.is_subsection_header) {
        const heading = plainText(
          blocks.find((b) => b.type === "heading")?.content ?? p.content_text
        );
        if (heading)
          items.push({
            key: `${p.id}#heading`,
            kind: "heading",
            title: heading,
          });
      } else {
        const plain = blocks
          .filter((b) => b.type === "text")
          .map((b) => plainText(b.content))
          .filter(Boolean)
          .join(" ");
        if (plain)
          items.push({
            key: String(p.id),
            kind: "text",
            paragraphId: p.id,
            text: plain,
            excerpt: clip(plain, EXCERPT_MAX),
          });
      }
      // One figure on several paragraphs in a row is one figure.
      const record = p.animation_id
        ? records.get(String(p.animation_id))
        : null;
      if (record && String(p.animation_id) !== lastFigure)
        items.push(figureItem(p, record, widgetThumbs));
      lastFigure = p.animation_id ? String(p.animation_id) : null;
      blocks.forEach((block, i) => {
        const item = isObject(block)
          ? blockItem(p, block, i, widgetThumbs)
          : null;
        if (item) items.push(item);
      });
    }
    if (!items.some((item) => item.kind !== "heading")) continue;
    sections.push({
      id: section.id,
      slug: text(section.slug),
      title: plainText(section.title) || "Untitled section",
      isBox: Boolean(section.parent_section_id),
      items,
    });
  }
  return {
    moduleSlug: text(module.slug),
    moduleTitle: text(module.title),
    number: Number.isFinite(Number(module.order_index))
      ? Number(module.order_index)
      : null,
    sections,
  };
}

/** Every key a teacher can pick in a section (headings are not picks). */
export const pickableKeys = (section) =>
  (section?.items || [])
    .filter((item) => item.kind !== "heading")
    .map((item) => item.key);

// ── the slides ──────────────────────────────────────────────────────────────
function chapterLabel(outline) {
  const title = outline.moduleTitle || "Chapter";
  return clip(
    outline.number ? `Chapter ${outline.number} · ${title}` : title,
    EYEBROW_MAX
  );
}

/**
 * Deck entries for the picked items of an outline, in reading order.
 *
 * @param {ReturnType<typeof chapterOutline>} outline
 * @param {Iterable<string>} picked  item keys
 * @param {{ dividers?: boolean, existingIds?: string[] }} [opts]  `dividers`:
 *   open each contributing section with a section slide (default true).
 */
export function slidesFromOutline(
  outline,
  picked,
  { dividers = true, existingIds = [] } = {}
) {
  const wanted = new Set(picked);
  const ids = [...existingIds];
  const nextId = () => {
    const id = newSlideId(ids);
    ids.push(id);
    return id;
  };
  const eyebrow = chapterLabel(outline);
  const entries = [];

  for (const section of outline?.sections || []) {
    const source = (paragraphId) => ({
      moduleSlug: outline.moduleSlug,
      sectionSlug: section.slug,
      paragraphId: paragraphId == null ? null : String(paragraphId),
      moduleTitle: outline.moduleTitle,
      sectionTitle: section.title,
    });
    let heading = "";
    let opened = false;
    for (const item of section.items) {
      if (item.kind === "heading") {
        heading = item.title;
        continue;
      }
      if (!wanted.has(item.key)) continue;
      if (dividers && !opened)
        entries.push({
          id: nextId(),
          label: clip(section.title, LABEL_MAX),
          layout: "section",
          props: { eyebrow, title: clip(section.title, DIVIDER_TITLE_MAX) },
          source: source(null),
        });
      opened = true;

      if (item.kind === "text") {
        const title = heading || section.title;
        const { lead, paragraphs } = slideTextFrom(item.text);
        entries.push({
          id: nextId(),
          label: clip(title, LABEL_MAX),
          notes: clip(item.text, NOTES_MAX),
          layout: "text",
          props: {
            eyebrow: clip(section.title, EYEBROW_MAX),
            title: clip(title, TITLE_MAX),
            ...(lead ? { lead } : {}),
            paragraphs,
            note: null,
          },
          source: source(item.paragraphId),
        });
      } else {
        const props = {
          eyebrow: item.eyebrow || clip(section.title, EYEBROW_MAX),
          title: clip(item.title, TITLE_MAX),
          caption: clip(item.caption, CAPTION_MAX),
          credit: clip(item.credit, 60),
          [item.widgetId ? "still" : "image"]: {
            src: item.image.src,
            alt: item.image.alt,
            placeholder: item.placeholder,
          },
          ...(item.widgetId
            ? { widgetId: item.widgetId, select: item.select }
            : {}),
        };
        entries.push({
          id: nextId(),
          label: clip(item.title, LABEL_MAX),
          ...(item.caption ? { notes: clip(item.caption, NOTES_MAX) } : {}),
          layout: item.widgetId ? "widget" : "image",
          props,
          source: source(item.paragraphId),
        });
      }
    }
  }
  return entries;
}

/**
 * Where a deck entry came from in the book, or null: the three keys notes
 * are filed under, plus the titles the lecture page shows.
 */
export function slideSource(entry) {
  const s = entry?.source;
  if (!isObject(s) || !text(s.moduleSlug).trim()) return null;
  const id = s.paragraphId;
  return {
    moduleSlug: s.moduleSlug.trim(),
    sectionSlug: text(s.sectionSlug).trim() || null,
    paragraphId:
      typeof id === "string" && id.trim()
        ? id.trim()
        : typeof id === "number"
          ? String(id)
          : null,
    moduleTitle: text(s.moduleTitle).trim(),
    sectionTitle: text(s.sectionTitle).trim(),
  };
}

/** An uploaded picture as a slide of its own: the minimum "bring my slides". */
export function uploadedSlideEntry({ src, name = "", existingIds = [] }) {
  const label = clip(
    text(name)
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ") || "Uploaded slide",
    LABEL_MAX
  );
  return {
    id: newSlideId(existingIds),
    label,
    layout: "image",
    props: {
      full: true,
      title: label,
      image: { src: text(src), alt: label },
    },
  };
}
