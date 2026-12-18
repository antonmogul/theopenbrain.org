/*
 * Views/Student/FlashcardView — a study session at /flashcards/:moduleId.
 *
 * No props: the deck is loaded from `flashcards?` with the student's
 * latest response on each card for scheduling; ratings write to the Storybook API
 * double only.
 */
import ViewStoryShell from "@/stories/ViewStoryShell.vue";
import FlashcardView from "../FlashcardView.vue";
import { apiFixtures } from "@/stories/openBrainFixtures";

import { paged } from "@/stories/dashboardFixtures.mjs";

export default {
  title: "Views/Student/FlashcardView",
  component: FlashcardView,
  parameters: {
    layout: "fullscreen",
    auth: { authenticated: true, role: "student" },
    api: { ...apiFixtures, "flashcards?": paged(apiFixtures["flashcards?"]) },
  },
  render: () => ({
    components: { FlashcardView, ViewStoryShell },
    template: `<ViewStoryShell label="FlashcardView" path="/flashcards/module-foundations"><FlashcardView /></ViewStoryShell>`,
  }),
};

/** The Foundations deck, one card due. */
export const Default = {};

const failing = () =>
  Promise.reject(Object.assign(new Error("API Error 500"), { status: 500 }));

/**
 * The deck didn't load (OPENBRAIN-73): plain words and "Try again". The
 * server's reply stays in the console.
 */
export const LoadFailed = {
  parameters: { api: { ...apiFixtures, "flashcards?": failing } },
};

/** A chapter with no deck: nothing to study, and nothing is recorded. */
export const NoDeck = {
  parameters: { api: { ...apiFixtures, "flashcards?": [] } },
};
