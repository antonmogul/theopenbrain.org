/*
 * Chapter/ReaderShell/LectureNoteMarks — a reader's lecture notes beside the
 * paragraphs their slides came from (OPENBRAIN-59). Each paragraph with
 * notes gets a mark; pressing it opens the notes as a card, labelled with
 * the lecture's title and date. The marks are a fixed layer measured from
 * the live paragraphs, so the text never moves. The story draws three
 * paragraphs with the fixture's ids for the marks to find.
 */
import { ref } from "vue";
import LectureNoteMarks from "../LectureNoteMarks.vue";
import {
  chapterAnchors,
  lectureMarks,
  placeLectureNotes,
} from "@/helper/lectureNotes.js";
import {
  LECTURE_CHAPTER_ROWS,
  LECTURE_NOTE_ROWS,
} from "@/stories/lectureFixtures.js";

const paragraphs = LECTURE_CHAPTER_ROWS.paragraphs.map((p) => ({
  id: p.id,
  text: p.content_text,
}));
const marksOf = (rows) =>
  lectureMarks(
    placeLectureNotes(rows, chapterAnchors({ sections: [{ paragraphs }] }))
  );
const ALL = marksOf(LECTURE_NOTE_ROWS);

const render = (args) => ({
  components: { LectureNoteMarks },
  setup() {
    const open = ref(args.open);
    return { args, open, paragraphs };
  },
  template: `
    <div style="max-width:34rem;margin:5rem auto 12rem;padding:0 1rem;font:var(--ui-size-16)/1.6 var(--font-body)">
      <p v-for="p in paragraphs" :id="p.id" :key="p.id" style="margin:0 0 20px">{{ p.text }}</p>
      <LectureNoteMarks v-model:open="open" :marks="args.marks" />
    </div>`,
});

export default {
  title: "Chapter/ReaderShell/LectureNoteMarks",
  component: LectureNoteMarks,
  parameters: { layout: "fullscreen" },
  render,
  argTypes: {
    marks: {
      control: "object",
      description: "lectureMarks(placeLectureNotes(...)).",
    },
    open: {
      control: "text",
      description: "The key of the mark whose card is showing.",
    },
  },
  args: { marks: ALL, open: null },
};

/** Marks beside the paragraphs that have notes; press one to read them. */
export const Default = {};

/** A card open: two sessions' notes on the same paragraph, each labelled. */
export const Open = { args: { open: ALL[0].key } };
