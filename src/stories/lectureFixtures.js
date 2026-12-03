/*
 * Fixtures for the lecture stories (OPENBRAIN-58/59): a small chapter to
 * pick slides from, the deck they make, two sessions of it, a student's
 * notes, and in-memory stand-ins for what the components ask the network.
 * No request leaves the page.
 *
 *   LECTURE_CHAPTER_ROWS   { module, sections, paragraphs, animations }: what
 *                          fetchChapterRows returns, two short sections
 *   LECTURE_OUTLINE        chapterOutline(LECTURE_CHAPTER_ROWS)
 *   LECTURE_SLIDES         the deck entries the picker makes from all of it
 *   LECTURE_SESSIONS       two sessions of that deck (3 and 10 Dec 2026)
 *   LECTURE_NOTE_ROWS      rpc/my_lecture_notes rows: both sessions
 *   lectureChapterSource() what AddFromChapterDialog's `source` prop takes
 *   lectureSessionsSource()what DeckLecturesDialog's `source` prop takes
 *   lectureApi(options)    parameters.api for LectureView: rpc/get_lecture,
 *                          rpc/save_lecture_note and the chapter catalog
 */
import { ref } from "vue";
import {
  chapterOutline,
  pickableKeys,
  slidesFromOutline,
} from "@/data/decks/lecture.js";
import {
  HELD_LECTURE_MESSAGE,
  lectureHeld,
} from "@/composables/useLectureSessions";
import { STORY_IMAGES } from "./deckFixtures.js";

const MODULE = {
  id: "5f0c1d7e-2a41-4b8f-9d2e-6a3b4c5d6e70",
  slug: "the-retina",
  title: "The Retina",
  order_index: 2,
  status: "published",
};

const P = {
  intro: "a1000000-0000-4000-8000-000000000001",
  rods: "a1000000-0000-4000-8000-000000000002",
  cones: "a1000000-0000-4000-8000-000000000003",
  ganglion: "a1000000-0000-4000-8000-000000000004",
  onOff: "a1000000-0000-4000-8000-000000000005",
};
const S = {
  photo: "b1000000-0000-4000-8000-000000000001",
  ganglion: "b1000000-0000-4000-8000-000000000002",
};
const A = {
  still: "c1000000-0000-4000-8000-000000000001",
  lottie: "c1000000-0000-4000-8000-000000000002",
};

const text = (html) => ({ blocks: [{ type: "text", content: html }] });

export const LECTURE_CHAPTER_ROWS = {
  module: MODULE,
  sections: [
    {
      id: S.photo,
      module_id: MODULE.id,
      slug: "photoreceptors",
      title: "Photoreceptors",
      order_index: 1,
    },
    {
      id: S.ganglion,
      module_id: MODULE.id,
      slug: "ganglion-cells",
      title: "Ganglion cells",
      order_index: 2,
    },
  ],
  paragraphs: [
    {
      id: P.intro,
      section_id: S.photo,
      order_index: 1,
      content: text(
        "<p>Photoreceptors turn light into a change of voltage. They are the only cells in the retina that are sensitive to light, and everything the brain sees starts with them.</p>"
      ),
      content_text:
        "Photoreceptors turn light into a change of voltage. They are the only cells in the retina that are sensitive to light, and everything the brain sees starts with them.",
      animation_id: A.still,
    },
    {
      id: P.rods,
      section_id: S.photo,
      order_index: 2,
      content: text(
        "<p>Rods work in dim light. A single photon is enough to change a rod's voltage, but rods saturate in daylight and say nothing about colour.</p>"
      ),
      content_text:
        "Rods work in dim light. A single photon is enough to change a rod's voltage, but rods saturate in daylight and say nothing about colour.",
    },
    {
      id: P.cones,
      section_id: S.photo,
      order_index: 3,
      content: text(
        "<p>Cones need more light and come in three kinds. Comparing their signals is how the retina begins to tell wavelengths apart.</p>"
      ),
      content_text:
        "Cones need more light and come in three kinds. Comparing their signals is how the retina begins to tell wavelengths apart.",
      animation_id: A.lottie,
    },
    {
      id: P.ganglion,
      section_id: S.ganglion,
      order_index: 1,
      content: text(
        "<p>Ganglion cells are the retina's output. Their axons form the optic nerve, and their spikes are all the brain ever receives from the eye.</p>"
      ),
      content_text:
        "Ganglion cells are the retina's output. Their axons form the optic nerve, and their spikes are all the brain ever receives from the eye.",
    },
    {
      id: P.onOff,
      section_id: S.ganglion,
      order_index: 2,
      content: text(
        "<p>ON cells fire when light increases at the centre of their receptive field, OFF cells when it decreases. The split starts one synapse earlier, at the bipolar cells.</p>"
      ),
      content_text:
        "ON cells fire when light increases at the centre of their receptive field, OFF cells when it decreases. The split starts one synapse earlier, at the bipolar cells.",
    },
  ],
  animations: [
    {
      id: A.still,
      animation_key: "image-photoreceptors",
      title: "Rods and cones",
      description: "The two kinds of photoreceptor, drawn to the same scale.",
      media_type: "image",
      image_file_url: STORY_IMAGES.colourVision,
      config: {},
    },
    {
      id: A.lottie,
      animation_key: "animationConeMosaic",
      title: "The cone mosaic",
      description: "Three kinds of cone, scattered across the fovea.",
      media_type: "lottie",
      config: {},
    },
  ],
};

export const LECTURE_OUTLINE = chapterOutline(LECTURE_CHAPTER_ROWS);

export const LECTURE_SLIDES = slidesFromOutline(
  LECTURE_OUTLINE,
  LECTURE_OUTLINE.sections.flatMap((s) => pickableKeys(s))
);

export const LECTURE_SESSIONS = [
  {
    id: "d1000000-0000-4000-8000-000000000002",
    deck_id: "0b7e9a52-1c34-4f0e-9d1a-5b2e6c7f8a90",
    title: "Retina, week 3",
    held_on: "2026-12-10",
    share_token: "b0b1b2b3b4b5b6b7b8b9babbbcbdbebf",
    created_at: "2026-12-09T09:00:00Z",
  },
  {
    id: "d1000000-0000-4000-8000-000000000001",
    deck_id: "0b7e9a52-1c34-4f0e-9d1a-5b2e6c7f8a90",
    title: "Retina, week 3",
    held_on: "2026-12-03",
    share_token: "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf",
    created_at: "2026-12-02T09:00:00Z",
  },
];

const slideOf = (paragraphId, layout) =>
  LECTURE_SLIDES.find(
    (s) => s.layout === layout && s.source?.paragraphId === paragraphId
  );
const noteRow = (id, session, slide, content) => ({
  id,
  session_id: session.id,
  slide_id: slide.id,
  slide_label: slide.label,
  slide_number: LECTURE_SLIDES.indexOf(slide) + 1,
  content,
  module_slug: slide.source.moduleSlug,
  section_slug: slide.source.sectionSlug,
  paragraph_id: slide.source.paragraphId,
  updated_at: `${session.held_on}T10:20:00Z`,
  lecture_title: session.title,
  held_on: session.held_on,
  share_token: session.share_token,
});
const [SECOND, FIRST] = LECTURE_SESSIONS;

/** A student's notes on both sessions, as rpc/my_lecture_notes returns them. */
export const LECTURE_NOTE_ROWS = [
  noteRow(
    "e1000000-0000-4000-8000-000000000001",
    FIRST,
    slideOf(P.rods, "text"),
    "Rods saturate in daylight, so day vision is all cones."
  ),
  noteRow(
    "e1000000-0000-4000-8000-000000000002",
    FIRST,
    slideOf(P.onOff, "text"),
    "ON/OFF starts at the bipolar cells, not the ganglion cells. Exam question?"
  ),
  noteRow(
    "e1000000-0000-4000-8000-000000000003",
    SECOND,
    slideOf(P.rods, "text"),
    "Second time round: one photon is enough. Ask about dark adaptation."
  ),
];

/** AddFromChapterDialog's `source`: the chapter above, already loaded. */
export function lectureChapterSource({ state = "ready" } = {}) {
  const status = ref(state === "ready" ? "idle" : state);
  const outline = ref(null);
  const error = ref(
    state === "error" ? "The chapter couldn't load. Try again." : ""
  );
  return {
    chapters: ref([MODULE]),
    loadChapters: async () => [MODULE],
    status,
    error,
    outline,
    load: async () => {
      if (state !== "ready") return null;
      outline.value = LECTURE_OUTLINE;
      status.value = "ready";
      return LECTURE_OUTLINE;
    },
  };
}

/**
 * DeckLecturesDialog's `source`, creating and deleting in memory. Like the
 * database it refuses to delete a lecture that has been held.
 */
export function lectureSessionsSource({
  sessions = LECTURE_SESSIONS,
  state = "ready",
} = {}) {
  const list = ref([]);
  const status = ref("idle");
  const error = ref("");
  const busy = ref(false);
  let made = 0;
  return {
    sessions: list,
    status,
    error,
    busy,
    load: async () => {
      status.value = state;
      if (state === "missing-table")
        error.value =
          "Lectures need a database update. Run `supabase db push` for 20261203650000_lecture_sessions.sql.";
      list.value = state === "ready" ? sessions.map((s) => ({ ...s })) : [];
    },
    create: async ({ deckId, title, heldOn }) => {
      made += 1;
      const row = {
        id: `d2000000-0000-4000-8000-00000000000${made}`,
        deck_id: deckId,
        title,
        held_on: heldOn,
        share_token: `c${made}`.padEnd(32, "0"),
        created_at: new Date().toISOString(),
      };
      list.value = [row, ...list.value].sort((a, b) =>
        b.held_on.localeCompare(a.held_on)
      );
      return row;
    },
    remove: async (id) => {
      error.value = "";
      if (lectureHeld(list.value.find((s) => s.id === id))) {
        error.value = HELD_LECTURE_MESSAGE;
        return null;
      }
      list.value = list.value.filter((s) => s.id !== id);
      return true;
    },
  };
}

/**
 * parameters.api for LectureView. `notes` seeds the reader's own notes by
 * slide id; `fail: true` makes saving fail; the token of FIRST opens the
 * lecture and any other answers null (the link isn't available).
 */
export function lectureApi({ notes = {}, fail = false } = {}) {
  const mine = new Map(Object.entries(notes));
  return {
    "rpc/get_lecture": (endpoint) =>
      endpoint.includes(FIRST.share_token)
        ? {
            id: FIRST.id,
            title: FIRST.title,
            held_on: FIRST.held_on,
            deck_title: "Retina, week 3",
            slides: LECTURE_SLIDES.map((s) => {
              const rest = { ...s };
              delete rest.notes;
              return rest;
            }),
            notes: [...mine].map(([slide_id, content]) => ({
              slide_id,
              content,
              updated_at: "2026-12-03T10:20:00Z",
            })),
          }
        : null,
    "rpc/save_lecture_note": (_endpoint, options) => {
      if (fail)
        throw Object.assign(new Error("API Error 500"), {
          status: 500,
          response: "",
        });
      const body = JSON.parse(options.body || "{}");
      if (String(body.p_content || "").trim() === "") {
        mine.delete(body.p_slide_id);
        return null;
      }
      mine.set(body.p_slide_id, body.p_content);
      return { slide_id: body.p_slide_id, content: body.p_content };
    },
    "modules?": [MODULE],
  };
}

export const LECTURE_TOKEN = FIRST.share_token;
export const LECTURE_NOTED_SLIDE = slideOf(P.rods, "text");
