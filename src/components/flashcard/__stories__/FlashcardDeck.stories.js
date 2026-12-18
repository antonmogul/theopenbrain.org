import { fn } from "storybook/test";
import FlashcardDeck from "../FlashcardDeck.vue";
import { moduleFixture } from "@/stories/openBrainFixtures";

export default {
  title: "Student/Flashcards/FlashcardDeck",
  component: FlashcardDeck,
  tags: ["autodocs"],
  argTypes: {
    moduleId: { control: "text" },
    moduleTitle: { control: "text" },
    onStart: { description: "Emitted with the module id." },
  },
  args: {
    moduleId: moduleFixture.id,
    stats: { totalCards: 1, dueCards: 1, masteredCards: 0 },
    moduleTitle: "Foundations key terms",
    onStart: fn(),
  },
  render: (args) => ({
    components: { FlashcardDeck },
    setup: () => ({ args }),
    template: `<div style="max-width:420px;"><FlashcardDeck v-bind="args" /></div>`,
  }),
};

/** One new card, due now. */
export const Default = {};

/** A twelve-card deck part-way through: most due, two mastered. */
export const LargeDeck = {
  args: {
    stats: {
      totalCards: 12,
      dueCards: 9,
      masteredCards: 2,
      lastStudied: new Date().toISOString(),
    },
  },
};

/** Nothing authored yet — the start button is disabled. */
export const EmptyDeck = {
  args: { stats: { totalCards: 0, dueCards: 0, masteredCards: 0 } },
};

/** Never studied: no "last studied" line. */
export const NoHistory = {
  args: { stats: { totalCards: 12, dueCards: 12, masteredCards: 0 } },
};
