/*
 * Deck/Editor/AddFromChapterDialog — slides made from the book
 * (OPENBRAIN-58): pick a chapter, tick sections or single paragraphs and
 * figures, and see the slides they become before adding them. Each slide
 * keeps the paragraph it came from, which is where a student's notes on it
 * turn up in the chapter. The story reads a small chapter from
 * src/stories/lectureFixtures.js; nothing asks the network. The dialog
 * teleports to <body>; the story keeps a button that reopens it.
 */
import { ref } from "vue";
import AddFromChapterDialog from "../AddFromChapterDialog.vue";
import { Button } from "@/components/dashboard/shared";
import { creatorParameters } from "@/stories/deckFixtures.js";
import { lectureChapterSource } from "@/stories/lectureFixtures.js";

const render = (sourceOptions) => (args) => ({
  components: { AddFromChapterDialog, Button },
  setup() {
    const open = ref(args.open);
    const last = ref("");
    return {
      args,
      open,
      last,
      source: lectureChapterSource(sourceOptions),
      add: (entries) => {
        last.value = `${entries.length} slides added: ${entries
          .map((e) => e.label)
          .join(", ")}`;
        open.value = false;
      },
    };
  },
  template: `
    <div>
      <Button size="sm" @click="open = true">Add from chapter</Button>
      <p v-if="last" style="font: var(--ui-size-13) var(--font-ui)">{{ last }}</p>
      <AddFromChapterDialog
        :open="open"
        :existing-ids="args.existingIds"
        :source="source"
        @add="add"
        @close="open = false"
      />
    </div>`,
});

export default {
  title: "Deck/Editor/AddFromChapterDialog",
  component: AddFromChapterDialog,
  parameters: creatorParameters(),
  argTypes: {
    open: { control: "boolean" },
    existingIds: {
      control: false,
      description: "Slide ids already in the deck, so new ones don't repeat.",
    },
    source: {
      control: false,
      description:
        "Story-only: the chapter loader (useLectureChapter by default).",
    },
  },
  args: { open: true, existingIds: [] },
};

/** The chapter loaded: open a section and tick what should become slides. */
export const Default = { render: render() };

/** The chapter couldn't be read. */
export const LoadFailed = { render: render({ state: "error" }) };
