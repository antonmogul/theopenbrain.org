/*
 * Deck/Editor/DeckLecturesDialog — a deck's lectures (OPENBRAIN-58): dated
 * links to the deck's published slides, for students. The same lecture
 * given twice is two links. From the day of its first lecture the deck is
 * locked (OPENBRAIN-65). A new lecture's date starts at the next weekday,
 * and one dated today or earlier is made only after a confirmation
 * (OPENBRAIN-73: AsksBeforeLocking). A held lecture is permanent: it has no
 * Delete, and a line under the list says why. The story creates and deletes in memory
 * (src/stories/lectureFixtures.js). The dialog teleports to <body>; the
 * story keeps a button that reopens it.
 */
import { ref } from "vue";
import DeckLecturesDialog from "../DeckLecturesDialog.vue";
import { Button } from "@/components/dashboard/shared";
import { SHARE_ROWS, creatorParameters } from "@/stories/deckFixtures.js";
import { todayIso } from "@/composables/useLectureSessions";
import {
  LECTURE_SESSIONS,
  lectureSessionsSource,
} from "@/stories/lectureFixtures.js";

// One lecture held today and one a week away, whatever day the story runs.
const inDays = (n) => {
  const day = new Date();
  day.setDate(day.getDate() + n);
  return todayIso(day);
};
const heldAndUpcoming = () => [
  { ...LECTURE_SESSIONS[0], held_on: inDays(7) },
  { ...LECTURE_SESSIONS[1], held_on: inDays(0) },
];

const render =
  (row, sourceOptions, lockedOn = null) =>
  (args) => ({
    components: { DeckLecturesDialog, Button },
    setup() {
      const open = ref(args.open);
      const last = ref("");
      return {
        args,
        open,
        last,
        deck: row,
        lockedOn,
        source: lectureSessionsSource(sourceOptions),
      };
    },
    template: `
    <div>
      <Button size="sm" @click="open = true">Lectures</Button>
      <p v-if="last" style="font: var(--ui-size-13) var(--font-ui)">{{ last }}</p>
      <DeckLecturesDialog
        :open="open"
        :deck="deck"
        :source="source"
        :locked-on="lockedOn"
        @copy="last = 'Link copied'"
        @copy-failed="last = 'Copy the selected link by hand'"
        @close="open = false"
      />
    </div>`,
  });

export default {
  title: "Deck/Editor/DeckLecturesDialog",
  component: DeckLecturesDialog,
  parameters: creatorParameters(),
  argTypes: {
    open: { control: "boolean" },
    deck: { control: false, description: "The deck row." },
    lockedOn: {
      control: false,
      description: "The day the deck was first taught, when it is locked.",
    },
    source: {
      control: false,
      description:
        "Story-only: the sessions store (useLectureSessions by default).",
    },
  },
  args: { open: true },
};

/** A published deck taught twice: two dated links. */
export const TwoSessions = { render: render(SHARE_ROWS.pinned) };

/**
 * One lecture held today, one next week. Only next week's can be deleted:
 * students' notes belong to a held lecture.
 */
export const HeldAndUpcoming = {
  render: (args) =>
    render(SHARE_ROWS.pinned, { sessions: heldAndUpcoming() }, inDays(0))(args),
};

/** Taught on 3 Dec: the deck is locked, and still takes more lectures. */
export const DeckLocked = {
  render: render(SHARE_ROWS.pinned, undefined, "2026-12-03"),
};

/** Published, no lecture made yet. The date starts at the next weekday. */
export const NoneYet = {
  render: render(SHARE_ROWS.pinned, { sessions: [] }),
};

// Type into a field the way a person would, so v-model hears it.
const fill = (el, value) => {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const settle = () => new Promise((done) => setTimeout(done, 50));
const asksAbout = (day) => async () => {
  await settle();
  fill(document.querySelector("#lec-date"), day);
  await settle();
  document.querySelector('[data-testid="lec-create"]').click();
  await settle();
};

/**
 * The date was moved to today on a deck never taught: the dialog asks
 * before it makes the lecture, because that locks the deck for good.
 */
export const AsksBeforeLocking = {
  render: render(SHARE_ROWS.pinned, { sessions: [] }),
  play: asksAbout(inDays(0)),
};

/**
 * The same on a deck already locked: only the lecture is permanent, and
 * the question says that.
 */
export const AsksBeforeAHeldLecture = {
  render: render(SHARE_ROWS.pinned, undefined, "2026-12-03"),
  play: asksAbout("2026-12-03"),
};

/** Not published: a lecture shows the published slides, so publish first. */
export const DeckNotPublished = {
  render: render(SHARE_ROWS.draft, { sessions: [] }),
};

/** Before the migration is pushed: the dialog says what to run. */
export const DatabaseNotReady = {
  render: render(SHARE_ROWS.pinned, { state: "missing-table" }),
};
