/*
 * Chapter/ReaderShell/NotebookLectureNotes — the Notebook's "Lecture notes"
 * layer (OPENBRAIN-59): the notes a reader took on lecture slides made from
 * this chapter, one labelled set per lecture session. The same lecture
 * attended twice gives two sets.
 */
import NotebookLectureNotes from "../NotebookLectureNotes.vue";
import {
  chapterAnchors,
  lectureLayers,
  placeLectureNotes,
} from "@/helper/lectureNotes.js";
import {
  LECTURE_CHAPTER_ROWS,
  LECTURE_NOTE_ROWS,
} from "@/stories/lectureFixtures.js";

// The chapter as the anchoring sees it: its paragraph ids and section slugs.
const anchors = chapterAnchors({
  sections: LECTURE_CHAPTER_ROWS.sections.map((s) => ({
    ...s,
    paragraphs: LECTURE_CHAPTER_ROWS.paragraphs.filter(
      (p) => p.section_id === s.id
    ),
  })),
});
const layersOf = (rows) => lectureLayers(placeLectureNotes(rows, anchors));

export default {
  title: "Chapter/ReaderShell/NotebookLectureNotes",
  component: NotebookLectureNotes,
  parameters: { layout: "padded" },
  argTypes: {
    layers: {
      control: "object",
      description: "lectureLayers(placeLectureNotes(...)), a set per session.",
    },
  },
  render: (args) => ({
    components: { NotebookLectureNotes },
    setup() {
      return { args };
    },
    template: `
      <div style="width:min(420px,100%);padding:0 18px;border:1px solid rgb(var(--color-line));background:rgb(var(--color-paper))">
        <NotebookLectureNotes v-bind="args" />
      </div>`,
  }),
};

/** Two sessions of one lecture: two labelled sets. */
export const TwoSessions = { args: { layers: layersOf(LECTURE_NOTE_ROWS) } };

/** One lecture attended once. */
export const OneSession = {
  args: { layers: layersOf(LECTURE_NOTE_ROWS.slice(0, 2)) },
};

/** No lecture notes: the layer isn't drawn. */
export const None = { args: { layers: [] } };
